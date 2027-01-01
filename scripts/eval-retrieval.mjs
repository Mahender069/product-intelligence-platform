import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDeterministicMlClient } from '../packages/core/dist/index.js';
import { modeLists, reciprocalRankFusion } from '../packages/core/dist/index.js';
import { createDb, createRetrievalRepository } from '../packages/db/dist/index.js';
import { loadEnvironment } from '../packages/shared/dist/index.js';

loadEnvironment();
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const datasetPath = path.join(root, 'evals', 'datasets', 'retrieval.jsonl');
const reportPath = path.join(root, 'evals', 'reports', 'retrieval-latest.json');
const databaseUrl = globalThis.process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL is required for retrieval evaluation');

const lines = (await readFile(datasetPath, 'utf8')).trim().split(/\r?\n/).filter(Boolean);
const questions = lines.map((line, index) => {
  const value = JSON.parse(line);
  if (!value.id || !['dev', 'test'].includes(value.split) || typeof value.question !== 'string' || !Array.isArray(value.relevant) || value.reviewed !== true && value.reviewed !== false) throw new Error(`Invalid evaluation row ${index + 1}`);
  return value;
});
if (questions.filter((question) => question.split === 'dev').length !== 40 || questions.filter((question) => question.split === 'test').length !== 20) throw new Error('Evaluation dataset must contain 40 dev and 20 test questions');

const db = createDb(databaseUrl);
const repository = createRetrievalRepository(db);
const ml = createDeterministicMlClient();
const workspace = await db.workspace.findFirst({ where: { name: 'ProjectFlow Demo' }, select: { id: true } });
if (!workspace) throw new Error('ProjectFlow Demo workspace not found; run pnpm seed first');
const modes = ['vector', 'text', 'hybrid', 'hybrid_rerank'];
const results = {};

try {
  for (const mode of modes) {
    const rows = [];
    for (const question of questions) {
      const started = globalThis.performance.now();
      const vector = (await ml.embed([question.question], 'query')).vectors[0] ?? null;
      const lists = await repository.search({ workspaceId: workspace.id, role: 'admin' }, question.filters ?? {}, vector, question.question);
      let ranked = reciprocalRankFusion(modeLists(mode, lists));
      if (mode === 'hybrid_rerank') {
        const scores = await ml.rerank(question.question, ranked.map((hit) => hit.text));
        ranked = ranked.map((hit, index) => ({ ...hit, score: scores[index] ?? 0 })).filter((hit) => hit.score >= 0.2).sort((a, b) => b.score - a.score || a.chunkId.localeCompare(b.chunkId));
      }
      const documentIds = [...new Set(ranked.map((hit) => hit.externalId))];
      rows.push({ question, documentIds, latencyMs: globalThis.performance.now() - started });
    }
    results[mode] = { dev: summarize(rows.filter((row) => row.question.split === 'dev')), test: summarize(rows.filter((row) => row.question.split === 'test')) };
  }
} finally { await db.$disconnect(); }

const datasetHash = createHash('sha256').update(await readFile(datasetPath)).digest('hex');
const report = {
  schemaVersion: 1,
  status: questions.some((question) => !question.reviewed) ? 'awaiting_human_review' : 'complete',
  commit: gitCommit(),
  dataset: { path: path.relative(root, datasetPath), sha256: datasetHash, total: questions.length, dev: 40, test: 20, reviewed: questions.filter((question) => question.reviewed).length },
  modes: results,
  note: 'Official metrics include only rows with reviewed=true. Unreviewed labels are excluded.',
};
await mkdir(path.dirname(reportPath), { recursive: true });
await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);
globalThis.console.log(`Wrote ${path.relative(root, reportPath)} (${report.status}; ${report.dataset.reviewed}/${report.dataset.total} labels reviewed)`);

function summarize(rows) {
  const reviewed = rows.filter((row) => row.question.reviewed && row.question.relevant.length > 0 && row.question.answerable !== false);
  if (!reviewed.length) return { reviewedQuestions: 0, metrics: null, latencyMs: latency(rows.map((row) => row.latencyMs)) };
  return {
    reviewedQuestions: reviewed.length,
    metrics: {
      recallAt5: average(reviewed.map((row) => recall(row, 5))), recallAt10: average(reviewed.map((row) => recall(row, 10))),
      precisionAt5: average(reviewed.map((row) => precision(row, 5))), meanReciprocalRank: average(reviewed.map(reciprocalRank)), ndcgAt10: average(reviewed.map((row) => ndcg(row, 10))),
    },
    latencyMs: latency(rows.map((row) => row.latencyMs)),
  };
}
function relevant(row) { return new Map(row.question.relevant.map((item) => [item.externalId, item.grade])); }
function recall(row, k) { const labels = relevant(row); return [...labels.keys()].filter((id) => row.documentIds.slice(0, k).includes(id)).length / labels.size; }
function precision(row, k) { const labels = relevant(row); return row.documentIds.slice(0, k).filter((id) => labels.has(id)).length / k; }
function reciprocalRank(row) { const labels = relevant(row); const index = row.documentIds.findIndex((id) => labels.has(id)); return index < 0 ? 0 : 1 / (index + 1); }
function ndcg(row, k) { const labels = relevant(row); const actual = row.documentIds.slice(0, k).map((id) => labels.get(id) ?? 0); const ideal = [...labels.values()].sort((a, b) => b - a).slice(0, k); return dcg(actual) / (dcg(ideal) || 1); }
function dcg(grades) { return grades.reduce((sum, grade, index) => sum + (2 ** grade - 1) / Math.log2(index + 2), 0); }
function average(values) { return values.reduce((sum, value) => sum + value, 0) / values.length; }
function latency(values) { const sorted = [...values].sort((a, b) => a - b); return { p50: percentile(sorted, 0.5), p95: percentile(sorted, 0.95) }; }
function percentile(values, fraction) { if (!values.length) return null; return Number(values[Math.min(values.length - 1, Math.floor(values.length * fraction))].toFixed(2)); }
function gitCommit() { try { return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(); } catch { return 'unknown'; } }

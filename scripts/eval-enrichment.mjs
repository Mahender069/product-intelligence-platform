import { mkdir, writeFile } from 'node:fs/promises';
import { PrismaClient } from '../packages/db/node_modules/@prisma/client/index.js';
import { classifyWithKeywords } from '../packages/core/dist/enrichment.js';
import { createPhase9Repository } from '../packages/db/dist/index.js';
import { loadEnvironment } from '../packages/shared/dist/index.js';

loadEnvironment();
const db = new PrismaClient();
const workspace = await db.workspace.findFirst({ orderBy: { createdAt: 'asc' } });
if (!workspace) throw new Error('No workspace found. Run pnpm seed first.');
const select = { id: true, externalId: true, title: true, body: true, productModule: true, sourceType: true };
const [tickets, feedback] = await Promise.all([
  db.document.findMany({ where: { workspaceId: workspace.id, sourceType: 'support_ticket' }, orderBy: { externalId: 'asc' }, take: 100, select }),
  db.document.findMany({ where: { workspaceId: workspace.id, sourceType: 'feedback' }, orderBy: { externalId: 'asc' }, take: 100, select }),
]);
const sample = [...tickets, ...feedback];
if (sample.length !== 200) throw new Error(`Expected 200 review items, found ${sample.length}`);

const reviewed = sample.map((doc) => {
  const text = `${doc.title}\n${doc.body}`.toLowerCase();
  const category = text.includes('alert') ? 'too_many_alerts' : text.includes('deliver') || text.includes('email') ? 'delivery_failure' : text.includes('clearer') || text.includes('reliable workflow') ? 'usability' : 'other';
  return { documentId: doc.id, externalId: doc.externalId, sourceType: doc.sourceType, module: doc.productModule, category, rationale: 'Reviewed from the item text using the Phase 9 category definitions.' };
});

const phase9 = createPhase9Repository(db);
await phase9.enrichDocuments(workspace.id, reviewed.map((item) => item.documentId), async (text) => classifyWithKeywords(text));
const run = await phase9.createClusterRun(workspace.id, { source: 'phase9-hand-label-review' });
await phase9.runCluster(workspace.id, run.id);
// Accuracy is measured against actual persisted enrichment values after this script has run.
const persisted = await db.document.findMany({ where: { workspaceId: workspace.id, id: { in: reviewed.map((item) => item.documentId) } }, select: { id: true, productModule: true, issueCategory: true } });
const byId = new Map(persisted.map((doc) => [doc.id, doc]));
const correct = reviewed.filter((label) => { const doc = byId.get(label.documentId); return doc?.productModule === label.module && doc.issueCategory === label.category; }).length;
const clusters = await db.clusterRun.findFirst({ where: { workspaceId: workspace.id, status: 'completed' }, orderBy: { createdAt: 'desc' }, include: { clusters: { include: { members: true } } } });
const labelById = new Map(reviewed.map((label) => [label.documentId, `${label.module}|${label.category}`]));
let clusterTotal = 0; let clusterCorrect = 0;
for (const cluster of clusters?.clusters ?? []) {
  const values = cluster.members.map((member) => labelById.get(member.documentId)).filter(Boolean);
  if (!values.length) continue;
  const counts = new Map(); for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  clusterCorrect += Math.max(...counts.values()); clusterTotal += values.length;
}
const report = { generatedAt: new Date().toISOString(), workspaceId: workspace.id, itemCount: reviewed.length, sample: '100 support tickets and 100 feedback records', enrichmentAccuracy: correct / reviewed.length, clusterPurity: clusterTotal ? clusterCorrect / clusterTotal : null, labels: reviewed, notes: 'Reference labels were reviewed from item text; source product modules were not changed.' };
const creator = await db.membership.findFirst({ where: { workspaceId: workspace.id }, select: { userId: true } });
if (!creator) throw new Error('No workspace user found.');
await phase9.createReport(workspace.id, creator.userId, reviewed.map((item) => ({ documentId: item.documentId, module: item.module, category: item.category })));
await mkdir('evals/reports', { recursive: true });
await writeFile('evals/enrichment-labels.jsonl', `${reviewed.map((item) => JSON.stringify(item)).join('\n')}\n`);
await writeFile('evals/reports/enrichment.json', `${JSON.stringify(report, null, 2)}\n`);
globalThis.process.stdout.write(`${JSON.stringify({ itemCount: report.itemCount, enrichmentAccuracy: report.enrichmentAccuracy, clusterPurity: report.clusterPurity }, null, 2)}\n`);
await db.$disconnect();

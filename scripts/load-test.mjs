import { mkdir, writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { PrismaClient } from '../packages/db/node_modules/@prisma/client/index.js';
import { createDeterministicMlClient } from '../packages/core/dist/index.js';
import { createRetrievalRepository } from '../packages/db/dist/index.js';
import { loadEnvironment } from '../packages/shared/dist/index.js';

loadEnvironment();
const db = new PrismaClient();
const count = 10_000;
const queries = 100;
const startedAt = new Date().toISOString();
let workspaceId;
let failures = 0;
const latencies = [];

try {
  const user = await db.user.create({ data: { email: `load-${Date.now()}@example.com`, passwordHash: 'load-test' } });
  const workspace = await db.workspace.create({ data: { name: `Phase 11 load ${startedAt}`, memberships: { create: { userId: user.id, role: 'admin' } } } });
  workspaceId = workspace.id;
  const documents = Array.from({ length: count }, (_, index) => ({ workspaceId, sourceType: 'support_ticket', externalId: `LOAD-${String(index + 1).padStart(5, '0')}`, title: `Load test notification ${index + 1}`, body: 'Notification delivery performance load test document.', raw: { loadTest: true, index }, contentHash: `load-${index}`, productModule: 'notifications', moduleSource: 'source', occurredAt: new Date('2026-11-01T00:00:00.000Z'), restricted: false }));
  await db.document.createMany({ data: documents });
  await db.$executeRaw`INSERT INTO chunks (id, workspace_id, document_id, ordinal, heading_path, content, token_count, embedding, embedding_model, identifiers) SELECT gen_random_uuid(), workspace_id, id, 0, '', title || E'\n' || body, 7, ${JSON.stringify(Array.from({ length: 768 }, (_, index) => index === 0 ? 1 : 0))}::vector, 'load-test', '{}'::text[] FROM documents WHERE workspace_id = ${workspaceId}::uuid`;
  const repository = createRetrievalRepository(db);
  const ml = createDeterministicMlClient();
  const vector = (await ml.embed(['notification delivery'], 'query')).vectors[0];
  await repository.search({ workspaceId, role: 'admin' }, {}, vector, 'notification delivery');
  const started = performance.now();
  for (let index = 0; index < queries; index += 1) {
    const queryStarted = performance.now();
    try { await repository.search({ workspaceId, role: 'admin' }, {}, vector, `notification delivery ${index}`); } catch { failures += 1; }
    latencies.push(performance.now() - queryStarted);
  }
  const elapsedMs = performance.now() - started;
  latencies.sort((a, b) => a - b);
  const percentile = (value) => latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * value))] ?? 0;
  const report = { generatedAt: new Date().toISOString(), startedAt, documents: count, queries, p50Ms: percentile(0.5), p95Ms: percentile(0.95), throughputQueriesPerSecond: queries / (elapsedMs / 1000), failures, costPerQueryUsd: 0, costNote: 'Retrieval-only local load test; no paid LLM calls were made.', cleanup: 'The temporary workspace is deleted in finally.' };
  await mkdir('evals/reports', { recursive: true });
  await writeFile('evals/reports/load-10k.json', `${JSON.stringify(report, null, 2)}\n`);
  globalThis.process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} finally {
  if (workspaceId) await db.workspace.delete({ where: { id: workspaceId } });
  await db.$disconnect();
}

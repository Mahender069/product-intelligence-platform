import { createHash } from 'node:crypto';
import { PrismaClient } from '../packages/db/node_modules/@prisma/client/index.js';
import { generateDataset } from '../data/generator/index.mjs';
import { hashPassword } from '../packages/core/dist/index.js';
import { loadEnvironment } from '../packages/shared/dist/index.js';

loadEnvironment();
const db = new PrismaClient();
const seed = globalThis.process.env.SEED ?? 'projectflow-demo';
const demoPasswordHash = await hashPassword('projectflow-demo');
const dataset = generateDataset(seed);
const uuid = (name) => {
  const hex = createHash('sha256').update(`${seed}:${name}`).digest('hex').slice(0, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${(parseInt(hex.slice(16, 18), 16) & 0x3f | 0x80).toString(16).padStart(2, '0')}${hex.slice(18, 20)}-${hex.slice(20, 32)}`;
};
const vector = (text) => {
  const values = Array.from({ length: 768 }, () => 0);
  for (let i = 0; i < text.length; i += 1) values[text.charCodeAt(i) % 768] += 1;
  const norm = Math.sqrt(values.reduce((sum, value) => sum + value * value, 0)) || 1;
  return values.map((value) => Number((value / norm).toFixed(8)));
};

try {
  await db.$transaction(async (tx) => {
    await tx.clusterMember.deleteMany(); await tx.cluster.deleteMany(); await tx.clusterRun.deleteMany();
    await tx.enrichmentReport.deleteMany();
    await tx.decision.deleteMany(); await tx.chunk.deleteMany(); await tx.document.deleteMany();
    await tx.jobItem.deleteMany(); await tx.ingestionJob.deleteMany(); await tx.customer.deleteMany();
    await tx.membership.deleteMany(); await tx.user.deleteMany(); await tx.workspace.deleteMany();
    const workspaceId = uuid('workspace');
    const userId = uuid('user');
    await tx.user.create({ data: { id: userId, email: 'demo@projectflow.local', passwordHash: demoPasswordHash } });
    await tx.workspace.create({ data: { id: workspaceId, name: 'ProjectFlow Demo' } });
    await tx.membership.create({ data: { userId, workspaceId, role: 'admin' } });
    await tx.customer.createMany({ data: dataset.customers.map((customer) => ({ workspaceId, externalId: customer.external_id, name: customer.name, segment: customer.segment })) });
    for (const item of dataset.documents) {
      const documentId = uuid(`document:${item.externalId}`);
      const raw = { ...item, seed };
      await tx.document.create({ data: { id: documentId, workspaceId, sourceType: item.sourceType, externalId: item.externalId, title: item.title, body: item.body, raw, contentHash: createHash('sha256').update(JSON.stringify(raw)).digest('hex'), occurredAt: new Date(item.occurredAt), productModule: item.productModule, moduleSource: item.productModule ? 'source' : null, restricted: item.restricted } });
      if (item.sourceType === 'decision_record') await tx.decision.create({ data: { workspaceId, documentId, featureKey: item.featureKey ?? item.externalId, title: item.title, status: item.status ?? 'planned', reason: item.reason ?? 'not recorded', constraints: item.constraints ?? [], decidedAt: new Date(item.occurredAt) } });
      const content = `${item.title}\n${item.body}`;
      const identifiers = [...new Set(content.match(/\b[A-Z]{2,}(?:[_-][A-Z0-9]+)+\b/g) ?? [])];
      await tx.$executeRaw`INSERT INTO chunks (id, workspace_id, document_id, ordinal, heading_path, content, token_count, embedding, embedding_model, identifiers) VALUES (${uuid(`chunk:${item.externalId}`)}::uuid, ${workspaceId}::uuid, ${documentId}::uuid, 0, '', ${content}, ${content.trim().split(/\s+/).length}, ${JSON.stringify(vector(content))}::vector, 'deterministic-768', ${identifiers})`;
    }
  }, { timeout: 120000 });
  globalThis.console.log(`Seeded ${dataset.customers.length} customers and ${dataset.documents.length} documents with seed ${seed}`);
} finally { await db.$disconnect(); }

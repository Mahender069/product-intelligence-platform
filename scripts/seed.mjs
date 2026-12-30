import { createHash } from 'node:crypto';
import { PrismaClient } from '../packages/db/node_modules/@prisma/client/index.js';

const db = new PrismaClient();
const seed = globalThis.process.env.SEED ?? 'projectflow-demo';
const uuid = (name) => {
  const hex = createHash('sha256').update(`${seed}:${name}`).digest('hex').slice(0, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${(parseInt(hex.slice(16, 18), 16) & 0x3f | 0x80).toString(16).padStart(2, '0')}${hex.slice(18, 20)}-${hex.slice(20, 32)}`;
};
const vector = (text) => {
  const values = Array.from({ length: 384 }, () => 0);
  for (let i = 0; i < text.length; i += 1) values[text.charCodeAt(i) % 384] += 1;
  const norm = Math.sqrt(values.reduce((sum, value) => sum + value * value, 0)) || 1;
  return values.map((value) => Number((value / norm).toFixed(8)));
};

try {
  await db.$transaction(async (tx) => {
    await tx.clusterMember.deleteMany(); await tx.cluster.deleteMany(); await tx.clusterRun.deleteMany();
    await tx.decision.deleteMany(); await tx.chunk.deleteMany(); await tx.document.deleteMany();
    await tx.jobItem.deleteMany(); await tx.ingestionJob.deleteMany(); await tx.customer.deleteMany();
    await tx.membership.deleteMany(); await tx.user.deleteMany(); await tx.workspace.deleteMany();
    const workspaceId = uuid('workspace');
    const userId = uuid('user');
    await tx.user.create({ data: { id: userId, email: 'demo@projectflow.local', passwordHash: 'seed-password-not-for-login' } });
    await tx.workspace.create({ data: { id: workspaceId, name: 'ProjectFlow Demo' } });
    await tx.membership.create({ data: { userId, workspaceId, role: 'admin' } });
    for (let i = 1; i <= 20; i += 1) await tx.customer.create({ data: { workspaceId, externalId: `CUS-${String(i).padStart(3, '0')}`, name: `Customer ${i}`, segment: ['enterprise', 'mid_market', 'smb', 'free'][i % 4] } });
    const samples = [
      ['support_ticket', 'TKT-1001', 'Notification delivery failure', 'ERR_NOTIFICATION_402 affects notification delivery for enterprise users.', '2026-09-12T00:00:00.000Z'],
      ['feedback', 'FB-1001', 'Alert overload', 'Enterprise customers report too many alerts after the September release.', '2026-09-18T00:00:00.000Z'],
      ['product_doc', 'DOC-1001', 'Notifications guide', '## Delivery\nNotifications retry when delivery fails.\n\n## Rules\nCustom notification rules are supported.', '2026-09-20T00:00:00.000Z'],
      ['release_note', 'REL-1001', '2026.09', 'September release improves collaboration and notifications.', '2026-09-01T00:00:00.000Z'],
      ['decision_record', 'DEC-1001', 'Bulk export capacity', 'Bulk export is postponed because queue capacity is constrained.', '2026-09-25T00:00:00.000Z'],
    ];
    for (const [sourceType, externalId, title, body, occurredAt] of samples) {
      const documentId = uuid(`document:${externalId}`);
      await tx.document.create({ data: { id: documentId, workspaceId, sourceType, externalId, title, body, raw: { sourceType, externalId, title, body, seed }, contentHash: createHash('sha256').update(`${sourceType}:${externalId}:${body}`).digest('hex'), occurredAt: new Date(occurredAt), restricted: false } });
      await tx.$executeRaw`INSERT INTO chunks (id, workspace_id, document_id, ordinal, heading_path, content, token_count, embedding, embedding_model, identifiers) VALUES (${uuid(`chunk:${externalId}`)}::uuid, ${workspaceId}::uuid, ${documentId}::uuid, 0, '', ${`${title}\n${body}`}, ${`${title} ${body}`.split(/\s+/).length}, ${JSON.stringify(vector(`${title}\n${body}`))}::vector, 'deterministic-384', ${sourceType === 'support_ticket' ? ['ERR_NOTIFICATION_402'] : []})`;
    }
  });
  globalThis.console.log(`Seeded ProjectFlow demo with seed ${seed}`);
} finally { await db.$disconnect(); }

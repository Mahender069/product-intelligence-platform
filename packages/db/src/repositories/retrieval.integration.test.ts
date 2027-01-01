import { afterAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { createDeterministicMlClient, modeLists, reciprocalRankFusion } from '@pip/core';
import { createDb, createRetrievalRepository } from '../index.js';

const databaseUrl = process.env.DATABASE_URL;
const describeIntegration = databaseUrl ? describe : describe.skip;

describeIntegration('retrieval repository', () => {
  const db = databaseUrl ? createDb(databaseUrl) : undefined;
  const repository = db ? createRetrievalRepository(db) : undefined;
  const ml = createDeterministicMlClient();

  afterAll(async () => { if (db) await db.$disconnect(); });

  it('scopes vector, text and identifier search and excludes restricted documents for viewers', async () => {
    if (!db || !repository) return;
    const workspace = await db.workspace.findFirstOrThrow({ where: { name: 'ProjectFlow Demo' } });
    const vector = (await ml.embed(['ERR_NOTIFICATION_402'], 'query')).vectors[0] ?? null;
    const result = await repository.search({ workspaceId: workspace.id, role: 'viewer' }, {}, vector, 'ERR_NOTIFICATION_402');
    expect(result.identifier[0]?.externalId).toBe('TKT-00001');
    expect(result.text.length).toBeGreaterThan(0);
    expect(result.vector.length).toBeGreaterThan(0);
    expect(reciprocalRankFusion(modeLists('hybrid', result))[0]?.externalId).toMatch(/^TKT-/);

    const restricted = await db.document.create({ data: { workspaceId: workspace.id, sourceType: 'support_ticket', externalId: 'TKT-RESTRICTED', title: 'Restricted', body: 'SECRET_CODE_999', raw: { ticket_id: 'TKT-RESTRICTED' }, contentHash: 'restricted', occurredAt: new Date('2026-09-01'), restricted: true } });
    await db.$executeRaw`INSERT INTO chunks (id, workspace_id, document_id, ordinal, heading_path, content, token_count, embedding, embedding_model, identifiers) VALUES (${randomUUID()}::uuid, ${workspace.id}::uuid, ${restricted.id}::uuid, 0, '', 'SECRET_CODE_999', 1, ${JSON.stringify(Array.from({ length: 768 }, () => 0))}::vector, 'test', ARRAY['SECRET_CODE_999']::text[])`;
    const restrictedResult = await repository.search({ workspaceId: workspace.id, role: 'viewer' }, {}, vector, 'SECRET_CODE_999');
    expect(restrictedResult.identifier.some((item) => item.documentId === restricted.id)).toBe(false);
    await db.document.delete({ where: { id: restricted.id } });
  });
});

import { afterAll, describe, expect, it } from 'vitest';
import { createDb, createDecisionRepository } from '../index.js';

const databaseUrl = process.env.DATABASE_URL;
const describeIntegration = databaseUrl ? describe : describe.skip;

describeIntegration('decision repository', () => {
  const db = databaseUrl ? createDb(databaseUrl) : undefined;
  const repository = db ? createDecisionRepository(db) : undefined;
  afterAll(async () => { if (db) await db.$disconnect(); });

  it('finds the seeded bulk export decision with tenant and visibility scope', async () => {
    if (!db || !repository) return;
    const workspace = await db.workspace.findFirstOrThrow({ where: { name: 'ProjectFlow Demo' } });
    const result = await repository.find({ workspaceId: workspace.id, role: 'viewer' }, 'Why was bulk export postponed?', 'bulk_export');
    expect(result?.decision.title).toBe('Bulk export capacity');
    expect(result?.decision.status).toBe('postponed');
    expect(result?.decision.reason.toLowerCase()).toContain('queue capacity');
    expect(result?.evidence[0]?.sourceType).toBe('decision_record');
  });
});

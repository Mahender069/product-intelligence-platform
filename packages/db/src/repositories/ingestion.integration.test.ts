import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb, createIngestionRepository } from '../index.js';

const databaseUrl = process.env.DATABASE_URL;
const describeIntegration = databaseUrl ? describe : describe.skip;

describeIntegration('support ticket ingestion repository', () => {
  const db = databaseUrl ? createDb(databaseUrl) : undefined;
  const repository = db ? createIngestionRepository(db) : undefined;
  let workspaceId = '';
  let userId = '';

  beforeAll(async () => {
    if (!db) return;
    const user = await db.user.create({
      data: { email: `phase2-${Date.now()}@example.com`, passwordHash: 'test' },
    });
    userId = user.id;
    const workspace = await db.workspace.create({
      data: {
        name: 'Phase 2 test',
        memberships: { create: { userId, role: 'admin' } },
      },
    });
    workspaceId = workspace.id;
  });

  afterAll(async () => {
    if (!db) return;
    if (workspaceId) await db.workspace.delete({ where: { id: workspaceId } });
    if (userId) await db.user.delete({ where: { id: userId } });
    await db.$disconnect();
  });

  it('imports 1,000 rows, re-imports without new documents, and isolates a bad row', async () => {
    const rows = Array.from({ length: 1000 }, (_, index) => ({
      ticket_id: `TKT-${index}`,
      subject: `Subject ${index}`,
      message: `Message ${index}`,
      created_at: '2026-11-15T00:00:00Z',
    }));
    if (!db || !repository) return;
    const firstJob = await repository.createJob({
      workspaceId,
      createdBy: userId,
      sourceType: 'support_ticket',
      fileName: 'tickets.csv',
      filePath: 'tickets.csv',
      fileSha256: 'first',
    });
    await repository.parseJob(firstJob.id, rows);
    const firstItems = await db.jobItem.findMany({
      where: { jobId: firstJob.id },
      select: { id: true },
      orderBy: { itemIndex: 'asc' },
    });
    await repository.processItems(
      firstJob.id,
      firstItems.map((item) => item.id),
    );
    expect(await db.document.count({ where: { workspaceId } })).toBe(1000);

    const secondJob = await repository.createJob({
      workspaceId,
      createdBy: userId,
      sourceType: 'support_ticket',
      fileName: 'tickets.csv',
      filePath: 'tickets.csv',
      fileSha256: 'second',
    });
    await repository.parseJob(secondJob.id, rows);
    const secondItems = await db.jobItem.findMany({
      where: { jobId: secondJob.id },
      select: { id: true },
      orderBy: { itemIndex: 'asc' },
    });
    await repository.processItems(
      secondJob.id,
      secondItems.map((item) => item.id),
    );
    expect(await db.document.count({ where: { workspaceId } })).toBe(1000);

    const badJob = await repository.createJob({
      workspaceId,
      createdBy: userId,
      sourceType: 'support_ticket',
      fileName: 'bad.csv',
      filePath: 'bad.csv',
      fileSha256: 'bad',
    });
    await repository.parseJob(badJob.id, [
      {
        ticket_id: 'TKT-good',
        subject: 'Good',
        message: 'Good message',
        created_at: '2026-11-15T00:00:00Z',
      },
      {
        ticket_id: 'TKT-bad',
        subject: '',
        message: 'Bad message',
        created_at: 'not-a-date',
      },
    ]);
    const badItems = await db.jobItem.findMany({
      where: { jobId: badJob.id },
      select: { id: true },
      orderBy: { itemIndex: 'asc' },
    });
    await repository.processItems(
      badJob.id,
      badItems.map((item) => item.id),
    );
    expect(
      (
        await db.jobItem.findMany({
          where: { jobId: badJob.id },
          orderBy: { itemIndex: 'asc' },
        })
      ).map((item) => item.status),
    ).toEqual(['processed', 'failed']);
    expect(
      (await db.ingestionJob.findUniqueOrThrow({ where: { id: badJob.id } }))
        .status,
    ).toBe('completed_with_errors');
  }, 120000);
});

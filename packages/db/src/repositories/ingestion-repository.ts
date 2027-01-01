import type { Prisma, PrismaClient } from '@prisma/client';
import { chunkDocument, createDeterministicMlClient, normalizeSource, type MlClient, type NormalizedDocument } from '@pip/core';
import type { SourceType } from '@pip/shared';

export type ImportJobInput = {
  workspaceId: string;
  createdBy: string;
  sourceType: SourceType;
  fileName: string;
  filePath: string;
  fileSha256: string;
  metadata?: Prisma.InputJsonValue;
};

export type IngestionRepository = ReturnType<typeof createIngestionRepository>;

export function createIngestionRepository(db: PrismaClient, ml: MlClient = createDeterministicMlClient()) {
  return {
    createJob: (input: ImportJobInput) =>
      db.$transaction(async (tx) => {
        const job = await tx.ingestionJob.create({
          data: { ...input, status: 'queued' },
        });
        await tx.outbox.create({
          data: { routingKey: 'ingest.parse', payload: { jobId: job.id } },
        });
        return job;
      }),

    parseJob: async (jobId: string, rawItems: unknown[]) => {
      if (rawItems.length > 20000)
        throw new Error('Import exceeds the 20,000 row limit');
      await db.$transaction(async (tx) => {
        await tx.ingestionJob.update({
          where: { id: jobId },
          data: { status: 'parsing', totalItems: rawItems.length },
        });
        if (rawItems.length > 0) {
          await tx.jobItem.createMany({
            data: rawItems.map((raw, itemIndex) => ({
              jobId,
              itemIndex,
              raw: raw as Prisma.InputJsonValue,
            })),
          });
        }
        const items = await tx.jobItem.findMany({
          where: { jobId, status: 'pending' },
          select: { id: true },
          orderBy: { itemIndex: 'asc' },
        });
        for (const batch of batches(
          items.map((item) => item.id),
          50,
        )) {
          await tx.outbox.create({
            data: {
              routingKey: 'ingest.process',
              payload: { jobId, itemIds: batch },
            },
          });
        }
        await tx.ingestionJob.update({
          where: { id: jobId },
          data: {
            status: rawItems.length ? 'processing' : 'completed',
            finishedAt: rawItems.length ? null : new Date(),
          },
        });
      });
    },

    failParse: (jobId: string, error: string) =>
      db.ingestionJob.update({
        where: { id: jobId },
        data: { status: 'failed', error, finishedAt: new Date() },
      }),

    getJobForWorker: (jobId: string) =>
      db.ingestionJob.findUnique({
        where: { id: jobId },
        select: { filePath: true, fileName: true, sourceType: true, metadata: true },
      }),

    failItems: async (
      jobId: string,
      itemIds: string[],
      errorCode: string,
      errorMessage: string,
    ) => {
      await db.jobItem.updateMany({
        where: { jobId, id: { in: itemIds }, status: 'pending' },
        data: { status: 'failed', errorCode, errorMessage },
      });
      await finaliseJob(db, jobId);
    },

    processItems: async (jobId: string, itemIds: string[]) => {
      const job = await db.ingestionJob.findUniqueOrThrow({
        where: { id: jobId },
        select: { workspaceId: true, sourceType: true },
      });
      for (const itemId of itemIds)
        await processOne(db, ml, jobId, itemId, job.workspaceId, job.sourceType as SourceType);
      await finaliseJob(db, jobId);
    },

    getJob: (workspaceId: string, jobId: string) =>
      db.ingestionJob.findFirst({
        where: { id: jobId, workspaceId },
        include: { _count: { select: { items: true } } },
      }),
    getJobItems: (workspaceId: string, jobId: string) =>
      db.jobItem.findMany({
        where: { jobId, job: { workspaceId }, status: 'failed' },
        orderBy: { itemIndex: 'asc' },
      }),
    listJobs: (workspaceId: string) =>
      db.ingestionJob.findMany({
        where: { workspaceId },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),

    retryFailed: async (workspaceId: string, jobId: string) => {
      await db.$transaction(async (tx) => {
        const job = await tx.ingestionJob.findFirst({
          where: { id: jobId, workspaceId },
        });
        if (!job) return;
        await tx.jobItem.updateMany({
          where: { jobId, status: 'failed' },
          data: { status: 'pending', errorCode: null, errorMessage: null },
        });
        const items = await tx.jobItem.findMany({
          where: { jobId, status: 'pending' },
          select: { id: true },
          orderBy: { itemIndex: 'asc' },
        });
        for (const batch of batches(
          items.map((item) => item.id),
          50,
        ))
          await tx.outbox.create({
            data: {
              routingKey: 'ingest.process',
              payload: { jobId, itemIds: batch },
            },
          });
        await tx.ingestionJob.update({
          where: { id: jobId },
          data: { status: 'processing', error: null, finishedAt: null },
        });
      });
    },
  };
}

async function processOne(
  db: PrismaClient,
  ml: MlClient,
  jobId: string,
  itemId: string,
  workspaceId: string,
  sourceType: SourceType,
): Promise<void> {
  const rows = await db.$queryRaw<
      Array<{ id: string; raw: unknown; status: string }>
    >`SELECT id, raw, status FROM job_items WHERE id = ${itemId}::uuid AND job_id = ${jobId}::uuid`;
  const item = rows[0];
  if (!item || item.status !== 'pending') return;
  let normalized: NormalizedDocument;
  let chunks: ReturnType<typeof chunkDocument>;
  let tokenCounts: number[];
  let embeddings: Awaited<ReturnType<MlClient['embed']>>;
  try {
    normalized = normalizeSource(sourceType, item.raw);
    chunks = chunkDocument(normalized);
    const embeddedTexts = chunks.map((chunk) => `${normalized.title}\n${chunk.headingPath}\n${chunk.content}`);
    tokenCounts = await ml.tokenize(chunks.map((chunk) => chunk.content));
    const embeddedTokenCounts = await ml.tokenize(embeddedTexts);
    if (tokenCounts.some((count) => count > 400) || embeddedTokenCounts.some((count) => count > 512)) throw new Error('Chunk exceeds ML model limit');
    embeddings = await ml.embed(embeddedTexts, 'passage');
    if (embeddings.vectors.length !== chunks.length || embeddings.vectors.some((vector) => vector.length !== 768)) throw new Error('ML returned invalid embedding dimensions; expected 768');
  } catch (error) {
    if (isPermanent(error)) {
      await db.jobItem.update({ where: { id: itemId }, data: { status: 'failed', errorCode: 'INVALID_ROW', errorMessage: error instanceof Error ? error.message : 'Invalid row' } });
      return;
    }
    throw error;
  }
  await db.$transaction(async (tx) => {
    const lockedRows = await tx.$queryRaw<
      Array<{ id: string; status: string }>
    >`SELECT id, status FROM job_items WHERE id = ${itemId}::uuid AND job_id = ${jobId}::uuid FOR UPDATE`;
    const lockedItem = lockedRows[0];
    if (!lockedItem || lockedItem.status !== 'pending') return;
    await tx.jobItem.update({
      where: { id: itemId },
      data: { attempts: { increment: 1 } },
    });
    try {
      const existing = await tx.document.findUnique({
        where: {
          workspaceId_sourceType_externalId: {
            workspaceId,
            sourceType: normalized.sourceType,
            externalId: normalized.externalId,
          },
        },
      });
      if (existing && existing.contentHash === normalized.contentHash) {
        await tx.jobItem.update({
          where: { id: itemId },
          data: { status: 'skipped', documentId: existing.id },
        });
        if (!existing.productModule || !existing.issueCategory)
          await tx.outbox.create({ data: { routingKey: 'ingest.enrich', payload: { workspaceId, documentIds: [existing.id] } } });
        if (sourceType === 'decision_record') await upsertDecision(tx, workspaceId, existing.id, normalized);
        return;
      }
      const document = existing
        ? await tx.document.update({
            where: { id: existing.id },
            data: documentData(normalized, existing),
          })
        : await tx.document.create({
            data: { workspaceId, ...documentData(normalized) },
          });
      await tx.chunk.deleteMany({ where: { documentId: document.id } });
      for (const [index, chunk] of chunks.entries()) {
        const embedding = embeddings.vectors[index];
        const tokenCount = tokenCounts[index] ?? chunk.tokenCount;
        await tx.$executeRaw`INSERT INTO chunks (id, workspace_id, document_id, ordinal, heading_path, content, token_count, embedding, embedding_model, identifiers) VALUES (gen_random_uuid(), ${workspaceId}::uuid, ${document.id}::uuid, ${chunk.ordinal}, ${chunk.headingPath}, ${chunk.content}, ${tokenCount}, ${JSON.stringify(embedding)}::vector, ${embeddings.model}, ${chunk.identifiers})`;
      }
      await tx.jobItem.update({
        where: { id: itemId },
        data: { status: 'processed', documentId: document.id },
      });
      if (sourceType === 'decision_record') await upsertDecision(tx, workspaceId, document.id, normalized);
      if (!document.productModule || !document.issueCategory)
        await tx.outbox.create({ data: { routingKey: 'ingest.enrich', payload: { workspaceId, documentIds: [document.id] } } });
    } catch (error) {
      if (isPermanent(error)) {
        await tx.jobItem.update({
          where: { id: itemId },
          data: {
            status: 'failed',
            errorCode: 'INVALID_ROW',
            errorMessage:
              error instanceof Error ? error.message : 'Invalid row',
          },
        });
        return;
      }
      throw error;
    }
  });
}

async function upsertDecision(tx: Prisma.TransactionClient, workspaceId: string, documentId: string, document: NormalizedDocument): Promise<void> {
  const existing = await tx.decision.findFirst({ where: { workspaceId, documentId } });
  const data = { workspaceId, documentId, featureKey: document.decisionFeatureKey ?? document.externalId, title: document.title, status: decisionStatus(document.raw), reason: document.decisionReason ?? 'not recorded', constraints: document.decisionConstraints ?? [], decidedAt: document.occurredAt };
  if (existing) await tx.decision.update({ where: { id: existing.id }, data });
  else await tx.decision.create({ data });
}

function decisionStatus(raw: unknown): 'approved' | 'postponed' | 'rejected' | 'planned' | 'shipped' {
  const value = typeof raw === 'object' && raw !== null && 'status' in raw ? raw.status : 'planned';
  return value === 'approved' || value === 'postponed' || value === 'rejected' || value === 'planned' || value === 'shipped' ? value : 'planned';
}

function documentData(
  document: NormalizedDocument,
  existing?: { productModule: string | null; moduleSource: string | null; issueCategory: string | null; categorySource: string | null },
): Pick<
  Prisma.DocumentUncheckedCreateInput,
  | 'sourceType'
  | 'externalId'
  | 'title'
  | 'body'
  | 'raw'
  | 'contentHash'
  | 'customerExternalId'
  | 'productModule'
  | 'moduleSource'
  | 'issueCategory'
  | 'categorySource'
  | 'priority'
  | 'rating'
  | 'occurredAt'
  | 'restricted'
> {
  return {
    sourceType: document.sourceType,
    externalId: document.externalId,
    title: document.title,
    body: document.body,
    raw: document.raw as Prisma.InputJsonValue,
    contentHash: document.contentHash,
    customerExternalId: document.customerExternalId,
    productModule: existing?.moduleSource && existing.moduleSource !== 'llm' ? existing.productModule : document.productModule ?? existing?.productModule ?? null,
    moduleSource: existing?.moduleSource && existing.moduleSource !== 'llm' ? existing.moduleSource : document.productModule ? 'source' : existing?.moduleSource ?? null,
    issueCategory: existing?.categorySource && existing.categorySource !== 'llm' ? existing.issueCategory : document.issueCategory ?? existing?.issueCategory ?? null,
    categorySource: existing?.categorySource && existing.categorySource !== 'llm' ? existing.categorySource : document.issueCategory ? 'source' : existing?.categorySource ?? null,
    priority: document.priority,
    rating: document.rating,
    occurredAt: document.occurredAt,
    restricted: document.restricted,
  };
}

async function finaliseJob(db: PrismaClient, jobId: string): Promise<void> {
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM ingestion_jobs WHERE id = ${jobId}::uuid FOR UPDATE`;
    const counts = await tx.jobItem.groupBy({
      by: ['status'],
      where: { jobId },
      _count: { _all: true },
    });
    const pending =
      counts.find((count) => count.status === 'pending')?._count._all ?? 0;
    if (pending > 0) return;
    const failed =
      counts.find((count) => count.status === 'failed')?._count._all ?? 0;
    await tx.ingestionJob.update({
      where: { id: jobId },
      data: {
        status: failed ? 'completed_with_errors' : 'completed',
        finishedAt: new Date(),
      },
    });
  });
}

function batches<T>(items: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let index = 0; index < items.length; index += size)
    result.push(items.slice(index, index + size));
  return result;
}

function isPermanent(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === 'ZodError' || error.message.includes('Invalid'))
  );
}

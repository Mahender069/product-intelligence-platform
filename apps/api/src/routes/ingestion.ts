import { createHash, randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Router } from 'express';
import multer from 'multer';
import type { CustomerRepository, IngestionRepository } from '@pip/db';
import { parseCsv } from '@pip/core';
import type { SourceType } from '@pip/shared';
import { requireRole, requireScope } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rate-limit.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
});

export function registerIngestionRoutes(
  router: Router,
  jwtSecret: string,
  findMembership: Parameters<typeof requireScope>[1],
  ingestion: IngestionRepository,
  customers: CustomerRepository,
  uploadDir: string,
): void {
  const scoped = requireScope(jwtSecret, findMembership);
  const pm = requireRole('admin', 'pm');
  const importLimit = rateLimit({ windowMs: 60_000, max: 30 });

  router.post(
    '/sources/:sourceType/imports',
    importLimit,
    scoped,
    pm,
    upload.single('file'),
    async (request, response) => {
      const sourceType = request.params.sourceType as SourceType;
      if (!['support_ticket', 'feedback', 'product_doc', 'release_note', 'decision_record'].includes(sourceType))
        return void response.status(400).json({
          error: {
            code: 'UNSUPPORTED_SOURCE',
            message: 'Unsupported source type',
          },
        });
      if (!request.file)
        return void response.status(400).json({
          error: {
            code: 'FILE_REQUIRED',
            message: 'multipart field file is required',
          },
        });
      await mkdir(uploadDir, { recursive: true });
      const storedName = `${randomUUID()}${path.extname(request.file.originalname).toLowerCase() === '.json' ? '.json' : '.csv'}`;
      const filePath = path.resolve(uploadDir, storedName);
      await writeFile(filePath, request.file.buffer, { flag: 'wx' });
      const metadata = sourceType === 'product_doc'
        ? { doc_id: stringField(request.body.doc_id), title: stringField(request.body.title), updated_at: stringField(request.body.updated_at), product_module: stringField(request.body.product_module), restricted: booleanField(request.body.restricted) }
        : undefined;
      const job = await ingestion.createJob({
        workspaceId: request.scope!.workspaceId,
        createdBy: request.scope!.userId,
        sourceType,
        fileName: request.file.originalname,
        filePath,
        fileSha256: createHash('sha256')
          .update(request.file.buffer)
          .digest('hex'),
        ...(metadata ? { metadata } : {}),
      });
      response.status(202).json({ jobId: job.id });
    },
  );

  router.post(
    '/customers/import',
    importLimit,
    scoped,
    pm,
    upload.single('file'),
    async (request, response) => {
      if (!request.file)
        return void response.status(400).json({
          error: {
            code: 'FILE_REQUIRED',
            message: 'multipart field file is required',
          },
        });
      try {
        const rows = parseCsv(request.file.buffer.toString('utf8'));
        response.json(
          await customers.importRows(request.scope!.workspaceId, rows),
        );
      } catch (error) {
        response.status(400).json({
          error: {
            code: 'INVALID_CSV',
            message: error instanceof Error ? error.message : 'Invalid CSV',
          },
        });
      }
    },
  );

  router.get('/jobs', scoped, pm, async (request, response) => {
    response.json({
      jobs: await ingestion.listJobs(request.scope!.workspaceId),
    });
  });

  router.get('/jobs/:id', scoped, pm, async (request, response) => {
    const jobId = getId(request.params.id);
    const job = await ingestion.getJob(request.scope!.workspaceId, jobId);
    if (!job)
      return void response
        .status(404)
        .json({ error: { code: 'NOT_FOUND', message: 'Job not found' } });
    response.json({ job });
  });

  router.get('/jobs/:id/errors', scoped, pm, async (request, response) => {
    response.json({
      errors: await ingestion.getJobItems(
        request.scope!.workspaceId,
        getId(request.params.id),
      ),
    });
  });

  router.post('/jobs/:id/retry', scoped, pm, async (request, response) => {
    const jobId = getId(request.params.id);
    await ingestion.retryFailed(request.scope!.workspaceId, jobId);
    response.status(202).json({ jobId, status: 'processing' });
  });

  router.get('/jobs/:id/events', scoped, pm, async (request, response) => {
    response.setHeader('Content-Type', 'text/event-stream');
    response.setHeader('Cache-Control', 'no-cache');
    response.setHeader('Connection', 'keep-alive');
    response.flushHeaders();
    const jobId = getId(request.params.id);
    const send = async (): Promise<void> => {
      const job = await ingestion.getJob(request.scope!.workspaceId, jobId);
      if (!job) {
        response.write(
          `event: error\ndata: ${JSON.stringify({ code: 'NOT_FOUND' })}\n\n`,
        );
        response.end();
        return;
      }
      response.write(`event: progress\ndata: ${JSON.stringify(job)}\n\n`);
      if (['completed', 'completed_with_errors', 'failed'].includes(job.status))
        response.end();
    };
    await send();
    const timer = setInterval(() => void send(), 1000);
    response.on('close', () => clearInterval(timer));
  });
}

function getId(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

function stringField(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function booleanField(value: unknown): boolean | undefined {
  if (value === true || value === 'true') return true;
  if (value === false || value === 'false') return false;
  return undefined;
}

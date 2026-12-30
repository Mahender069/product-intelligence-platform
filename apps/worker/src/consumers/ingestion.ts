import { readFile } from 'node:fs/promises';
import type { Channel, ConsumeMessage } from 'amqplib';
import type { IngestionRepository } from '@pip/db';
import { type JobMessage, type ProcessMessage } from '@pip/shared';
import { parseSourceFile, type MlClient } from '@pip/core';
import { queues } from '../queue.js';

type ConsumerDeps = {
  repository: IngestionRepository;
  channel: Channel;
  uploadDir: string;
  ml: MlClient;
};

export async function consumeIngestion(deps: ConsumerDeps): Promise<void> {
  await deps.channel.consume(
    queues.parse,
    (message) => void handleParse(message, deps),
  );
  await deps.channel.consume(
    queues.process,
    (message) => void handleProcess(message, deps),
  );
}

async function handleParse(
  message: ConsumeMessage | null,
  deps: ConsumerDeps,
): Promise<void> {
  if (!message) return;
  try {
    const payload = JSON.parse(message.content.toString()) as JobMessage;
    const job = await deps.repository.getJobForWorker(payload.jobId);
    if (!job) return deps.channel.ack(message);
    const file = await readFile(job.filePath);
    const sourceType = job.sourceType as Parameters<typeof parseSourceFile>[2];
    const rawItems = job.fileName.toLowerCase().endsWith('.pdf')
      ? [{ ...(job.metadata as Record<string, unknown> | null ?? {}), body: (await deps.ml.pdfText(file, job.fileName)).join('\n\n') }]
      : parseSourceFile(file, job.fileName, sourceType);
    await deps.repository.parseJob(payload.jobId, rawItems);
    deps.channel.ack(message);
  } catch (error) {
    const payload = JSON.parse(message.content.toString()) as JobMessage;
    await deps.repository.failParse(
      payload.jobId,
      error instanceof Error ? error.message : 'File parsing failed',
    );
    deps.channel.ack(message);
  }
}

async function handleProcess(
  message: ConsumeMessage | null,
  deps: ConsumerDeps,
): Promise<void> {
  if (!message) return;
  const payload = JSON.parse(message.content.toString()) as ProcessMessage;
  try {
    await deps.repository.processItems(payload.jobId, payload.itemIds);
    deps.channel.ack(message);
  } catch {
    const attempts = Number(message.properties.headers?.['x-attempts'] ?? 0);
    if (attempts >= 2) {
      await deps.repository.failItems(
        payload.jobId,
        payload.itemIds,
        'RETRY_EXHAUSTED',
        'Transient processing failed after retries',
      );
      deps.channel.publish('pip.ingest', queues.processDlq, message.content, {
        persistent: true,
      });
      deps.channel.ack(message);
      return;
    }
    const retryQueue =
      attempts === 0
        ? queues.processRetry10
        : attempts === 1
          ? queues.processRetry60
          : queues.processRetry300;
    deps.channel.sendToQueue(retryQueue, message.content, {
      persistent: true,
      headers: { 'x-attempts': attempts + 1 },
    });
    deps.channel.ack(message);
  }
}

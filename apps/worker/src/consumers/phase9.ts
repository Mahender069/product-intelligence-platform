import type { Channel, ConsumeMessage } from 'amqplib';
import type { Phase9Repository } from '@pip/db';
import type { Logger } from '@pip/shared';
import { queues } from '../queue.js';

type Deps = { phase9: Phase9Repository; channel: Channel; logger: Logger };
export async function consumePhase9(deps: Deps): Promise<void> {
  await deps.channel.consume(queues.enrich, (message) => void handleEnrich(message, deps));
  await deps.channel.consume(queues.cluster, (message) => void handleCluster(message, deps));
}
async function handleEnrich(message: ConsumeMessage | null, deps: Deps): Promise<void> {
  if (!message) return;
  let payload: { workspaceId: string; documentIds: string[] } | undefined;
  try {
    payload = JSON.parse(message.content.toString()) as { workspaceId: string; documentIds: string[] };
    await deps.phase9.enrichDocuments(payload.workspaceId, payload.documentIds);
    deps.logger.info(
      { workspaceId: payload.workspaceId, documentCount: payload.documentIds.length },
      'enrichment completed',
    );
    deps.channel.ack(message);
  } catch (error) {
    deps.logger.error(
      { err: error, workspaceId: payload?.workspaceId },
      'enrichment failed',
    );
    deps.channel.nack(message, false, false);
  }
}
async function handleCluster(message: ConsumeMessage | null, deps: Deps): Promise<void> {
  if (!message) return;
  let payload: { workspaceId: string; runId: string } | undefined;
  try {
    payload = JSON.parse(message.content.toString()) as { workspaceId: string; runId: string };
    await deps.phase9.runCluster(payload.workspaceId, payload.runId);
    deps.logger.info(
      { workspaceId: payload.workspaceId, runId: payload.runId },
      'clustering completed',
    );
    deps.channel.ack(message);
  } catch (error) {
    deps.logger.error(
      { err: error, workspaceId: payload?.workspaceId, runId: payload?.runId },
      'clustering failed',
    );
    deps.channel.nack(message, false, false);
  }
}

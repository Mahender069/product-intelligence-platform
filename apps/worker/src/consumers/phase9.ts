import type { Channel, ConsumeMessage } from 'amqplib';
import type { Phase9Repository } from '@pip/db';
import { queues } from '../queue.js';

type Deps = { phase9: Phase9Repository; channel: Channel };
export async function consumePhase9(deps: Deps): Promise<void> {
  await deps.channel.consume(queues.enrich, (message) => void handleEnrich(message, deps));
  await deps.channel.consume(queues.cluster, (message) => void handleCluster(message, deps));
}
async function handleEnrich(message: ConsumeMessage | null, deps: Deps): Promise<void> {
  if (!message) return;
  try {
    const payload = JSON.parse(message.content.toString()) as { workspaceId: string; documentIds: string[] };
    await deps.phase9.enrichDocuments(payload.workspaceId, payload.documentIds);
    deps.channel.ack(message);
  } catch {
    deps.channel.nack(message, false, false);
  }
}
async function handleCluster(message: ConsumeMessage | null, deps: Deps): Promise<void> {
  if (!message) return;
  try {
    const payload = JSON.parse(message.content.toString()) as { workspaceId: string; runId: string };
    await deps.phase9.runCluster(payload.workspaceId, payload.runId);
    deps.channel.ack(message);
  } catch {
    deps.channel.nack(message, false, false);
  }
}

import amqp from 'amqplib';
import { createDb, createIngestionRepository, createPhase9Repository } from '@pip/db';
import { createLogger, loadConfig, loadEnvironment } from '@pip/shared';
import { createHttpMlClient, createOllamaEmbeddingMlClient } from '@pip/core';
import { consumeIngestion } from './consumers/ingestion.js';
import { relayOutbox } from './outbox/relay.js';
import { declareIngestionTopology } from './queue.js';
import { consumePhase9 } from './consumers/phase9.js';

loadEnvironment();
const config = loadConfig();
const logger = createLogger(process.env, 'worker');
// RabbitMQ 4 rejects the legacy AMQP default frame size used by amqplib.
const rabbitUrl = new URL(config.RABBITMQ_URL);
rabbitUrl.searchParams.set('frameMax', '131072');
const connection = await amqp.connect(rabbitUrl.toString());
const channel = await connection.createChannel();
const confirmChannel = await connection.createConfirmChannel();
await channel.prefetch(config.WORKER_PREFETCH);
await declareIngestionTopology(channel);
const db = createDb(config.DATABASE_URL);
const ml = config.EMBEDDING_PROVIDER === 'ollama' ? createOllamaEmbeddingMlClient(config.ML_URL, config.EMBEDDING_BASE_URL, config.EMBEDDING_MODEL) : createHttpMlClient(config.ML_URL);
const repository = createIngestionRepository(db, ml);
const phase9 = createPhase9Repository(db);
await consumeIngestion({
  repository,
  channel,
  uploadDir: config.UPLOAD_DIR,
  ml,
  logger,
});
await consumePhase9({ phase9, channel, logger });
let relayInFlight: Promise<void> | undefined;
const relay = async (): Promise<void> => {
  if (relayInFlight) return relayInFlight;
  relayInFlight = relayOutbox(db, confirmChannel)
    .then((count) => {
      if (count > 0) logger.info({ count }, 'outbox messages published');
    })
    .catch((error: unknown) => logger.error({ err: error }, 'outbox relay failed'))
    .finally(() => { relayInFlight = undefined; });
  return relayInFlight;
};
const relayTimer = setInterval(() => void relay(), 500);
await relay();
logger.info(
  { prefetch: config.WORKER_PREFETCH },
  'worker connected to rabbitmq',
);

const shutdown = async (): Promise<void> => {
  clearInterval(relayTimer);
  await channel.close();
  await confirmChannel.close();
  await connection.close();
  await db.$disconnect();
};
process.once('SIGINT', () => void shutdown().then(() => process.exit(0)));
process.once('SIGTERM', () => void shutdown().then(() => process.exit(0)));

import type { Channel } from 'amqplib';

export const INGEST_EXCHANGE = 'pip.ingest';
export const queues = {
  parse: 'ingest.parse',
  process: 'ingest.process',
  processRetry10: 'ingest.process.retry.10s',
  processRetry60: 'ingest.process.retry.60s',
  processRetry300: 'ingest.process.retry.5m',
  processDlq: 'ingest.process.dlq',
  enrich: 'ingest.enrich',
  enrichRetry10: 'ingest.enrich.retry.10s',
  cluster: 'cluster.run',
} as const;

export async function declareIngestionTopology(
  channel: Channel,
): Promise<void> {
  await channel.assertExchange(INGEST_EXCHANGE, 'direct', { durable: true });
  await channel.assertQueue(queues.parse, { durable: true });
  await channel.bindQueue(queues.parse, INGEST_EXCHANGE, queues.parse);
  await channel.assertQueue(queues.process, { durable: true });
  await channel.bindQueue(queues.process, INGEST_EXCHANGE, queues.process);
  await channel.assertQueue(queues.enrich, { durable: true });
  await channel.bindQueue(queues.enrich, INGEST_EXCHANGE, queues.enrich);
  await channel.assertQueue(queues.cluster, { durable: true });
  await channel.bindQueue(queues.cluster, INGEST_EXCHANGE, queues.cluster);
  for (const [queue, ttl] of [
    [queues.processRetry10, 10000],
    [queues.processRetry60, 60000],
    [queues.processRetry300, 300000],
  ] as const) {
    await channel.assertQueue(queue, {
      durable: true,
      arguments: {
        'x-message-ttl': ttl,
        'x-dead-letter-exchange': INGEST_EXCHANGE,
        'x-dead-letter-routing-key': queues.process,
      },
    });
  }
  await channel.assertQueue(queues.processDlq, { durable: true });
  await channel.bindQueue(
    queues.processDlq,
    INGEST_EXCHANGE,
    queues.processDlq,
  );
}

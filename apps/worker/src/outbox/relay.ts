import type { ConfirmChannel } from 'amqplib';
import type { Db } from '@pip/db';
import { INGEST_EXCHANGE } from '../queue.js';

export async function relayOutbox(
  db: Db,
  channel: ConfirmChannel,
): Promise<number> {
  return db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<
      Array<{ id: bigint; routing_key: string; payload: unknown }>
    >`SELECT id, routing_key, payload FROM outbox WHERE published_at IS NULL ORDER BY id LIMIT 100 FOR UPDATE SKIP LOCKED`;
    for (const row of rows) {
      const payload = Buffer.from(JSON.stringify(row.payload));
      await new Promise<void>((resolve, reject) => {
        channel.publish(
          INGEST_EXCHANGE,
          row.routing_key,
          payload,
          { persistent: true },
          (error) => (error ? reject(error) : resolve()),
        );
      });
      await tx.outbox.update({
        where: { id: row.id },
        data: { publishedAt: new Date() },
      });
    }
    return rows.length;
  }, { maxWait: 10_000, timeout: 60_000 });
}

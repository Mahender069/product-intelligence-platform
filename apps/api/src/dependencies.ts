import type { Config } from '@pip/shared';
import { Socket } from 'node:net';

type Check = { status: 'up' | 'down'; latencyMs: number; error?: string };

function endpoint(url: string): { host: string; port: number } {
  const parsed = new URL(url);
  return {
    host: parsed.hostname,
    port: Number(parsed.port) || (parsed.protocol === 'redis:' ? 6379 : 5672),
  };
}

async function tcpCheck(url: string): Promise<Check> {
  const started = Date.now();
  const { host, port } = endpoint(url);
  return await new Promise((resolve) => {
    const socket = new Socket();
    const finish = (check: Check): void => {
      socket.destroy();
      resolve(check);
    };
    socket.setTimeout(1000);
    socket.once('connect', () =>
      finish({ status: 'up', latencyMs: Date.now() - started }),
    );
    socket.once('timeout', () =>
      finish({
        status: 'down',
        latencyMs: Date.now() - started,
        error: 'timeout',
      }),
    );
    socket.once('error', (error: Error) =>
      finish({
        status: 'down',
        latencyMs: Date.now() - started,
        error: error.message,
      }),
    );
    socket.connect(port, host);
  });
}

async function httpCheck(url: string): Promise<Check> {
  const started = Date.now();
  try {
    const response = await fetch(`${url}/health`, {
      signal: AbortSignal.timeout(1000),
    });
    return {
      status: response.ok ? 'up' : 'down',
      latencyMs: Date.now() - started,
      ...(response.ok ? {} : { error: `HTTP ${response.status}` }),
    };
  } catch (error) {
    return {
      status: 'down',
      latencyMs: Date.now() - started,
      error: error instanceof Error ? error.message : 'request failed',
    };
  }
}

export async function dependencyChecks(
  config: Config,
): Promise<Record<string, Check>> {
  const [database, rabbitmq, redis, ml] = await Promise.all([
    tcpCheck(config.DATABASE_URL),
    tcpCheck(config.RABBITMQ_URL),
    tcpCheck(config.REDIS_URL),
    httpCheck(config.ML_URL),
  ]);
  return { database, rabbitmq, redis, ml };
}

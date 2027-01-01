import { pino } from 'pino';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from './app.js';

const environment = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://pip:pip@localhost:5432/pip',
  RABBITMQ_URL: 'amqp://pip:pip@localhost:5672',
  REDIS_URL: 'redis://localhost:6379',
  JWT_SECRET: 'a-test-secret-that-is-long-enough',
  ML_URL: 'http://localhost:8000',
  API_PORT: '3000',
  WORKER_PREFETCH: '10',
};

describe('health endpoints', () => {
  it('returns health without checking dependencies', async () => {
    const response = await request(createApp(environment)).get('/health');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });

  it('logs completed requests with a request id and omits cookies', async () => {
    const lines: string[] = [];
    const logger = pino(
      { level: 'info' },
      { write: (line: string) => { lines.push(line); } },
    );
    const response = await request(createApp(environment, { logger }))
      .get('/health')
      .set('X-Request-Id', 'test-request-1')
      .set('Cookie', 'pip_session=secret-cookie');
    expect(response.headers['x-request-id']).toBe('test-request-1');
    const entry = lines
      .map((line) => JSON.parse(line) as Record<string, unknown>)
      .find((line) => line.msg === 'request completed');
    expect(entry).toMatchObject({
      requestId: 'test-request-1',
      method: 'GET',
      path: '/health',
      statusCode: 200,
    });
    expect(JSON.stringify(entry)).not.toContain('secret-cookie');
  });

  it('reports unavailable dependencies as not ready', async () => {
    const unavailableEnvironment = {
      ...environment,
      DATABASE_URL: 'postgresql://127.0.0.1:59991/pip',
      ML_URL: 'http://127.0.0.1:59992',
    };
    const unavailableResponse = await request(
      createApp(unavailableEnvironment),
    ).get('/ready');
    expect(unavailableResponse.status).toBe(503);
    expect(unavailableResponse.body.status).toBe('not_ready');
    expect(Object.keys(unavailableResponse.body.checks)).toEqual([
      'database',
      'rabbitmq',
      'redis',
      'ml',
    ]);
  });
});

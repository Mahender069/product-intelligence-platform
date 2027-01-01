import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { rateLimit } from './rate-limit.js';

describe('rateLimit', () => {
  it('rejects requests beyond the configured window', async () => {
    const app = express();
    app.get('/limited', rateLimit({ windowMs: 60_000, max: 1 }), (_request, response) => response.json({ ok: true }));
    expect((await request(app).get('/limited')).status).toBe(200);
    const second = await request(app).get('/limited');
    expect(second.status).toBe(429);
    expect(second.body.error.code).toBe('RATE_LIMITED');
  });
});

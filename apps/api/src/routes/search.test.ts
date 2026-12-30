import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { signSession, type MlClient } from '@pip/core';
import type { RetrievalRepository } from '@pip/db';
import { registerSearchRoutes } from './search.js';

const secret = 'a-test-secret-that-is-long-enough';
const hit = { chunkId: 'chunk-1', documentId: 'doc-1', sourceType: 'support_ticket', externalId: 'TKT-1', title: 'Ticket', occurredAt: new Date('2026-09-01'), text: 'Notification delivery failed', tokenCount: 4, score: 1 };

describe('POST /search', () => {
  it('returns RRF evidence when reranking is unavailable', async () => {
    const router = express.Router();
    const retrieval = { search: async () => ({ vector: [hit], text: [], identifier: [] }) } as unknown as RetrievalRepository;
    const ml: MlClient = {
      embed: async () => ({ vectors: [Array.from({ length: 384 }, () => 0)], model: 'test' }),
      tokenize: async () => [1],
      pdfText: async () => [],
      rerank: async () => { throw new Error('reranker offline'); },
    };
    registerSearchRoutes(router, secret, async () => ({ role: 'viewer' }), retrieval, ml);
    const app = express(); app.use(express.json()); app.use(router);
    const token = await signSession({ userId: 'user-1' }, secret);
    const response = await request(app).post('/search').set('Cookie', `pip_session=${token}`).set('X-Workspace-Id', 'workspace-1').set('X-Requested-With', 'web').send({ query: 'why are notifications late?', mode: 'hybrid_rerank' });
    expect(response.status).toBe(200);
    expect(response.body.degraded).toEqual(['rerank']);
    expect(response.body.results[0].ref).toBe('S1');
  });
});

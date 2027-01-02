import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { signSession, type MlClient } from '@pip/core';
import { registerEmbeddingRoutes } from './embeddings.js';

const secret = 'a-test-secret-that-is-long-enough';
const token = await signSession({ userId: 'user-1' }, secret);

function setup(embed: MlClient['embed']) {
  const router = express.Router();
  const ml: MlClient = {
    embed,
    tokenize: async () => [1],
    rerank: async () => [],
    pdfText: async () => [],
  };
  registerEmbeddingRoutes(router, secret, async () => ({ role: 'viewer' }), ml);
  const app = express();
  app.use(express.json());
  app.use(router);
  return request(app)
    .post('/embeddings')
    .set('Cookie', `pip_session=${token}`)
    .set('X-Workspace-Id', 'workspace-1')
    .set('X-Requested-With', 'web');
}

describe('POST /embeddings', () => {
  it('converts texts to vectors and reports cosine similarity', async () => {
    const response = await setup(async (texts) => ({
      model: 'fake-embed',
      vectors: texts.map((text) => (text === 'first' ? [1, 0] : [1, 1])),
    })).send({ texts: ['first', 'second'] });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ model: 'fake-embed', dimensions: 2 });
    expect(response.body.items[0]).toMatchObject({ text: 'first', vector: [1, 0], norm: 1 });
    expect(response.body.similarities[0][0]).toBe(1);
    expect(response.body.similarities[0][1]).toBeCloseTo(0.7071, 4);
    expect(response.body.similarities[1][0]).toBeCloseTo(0.7071, 4);
  });

  it('rejects empty text lists and blank strings', async () => {
    const empty = await setup(async () => ({ model: 'fake', vectors: [] })).send({ texts: [] });
    expect(empty.status).toBe(400);
    const blank = await setup(async () => ({ model: 'fake', vectors: [] })).send({ texts: ['   '] });
    expect(blank.status).toBe(400);
  });

  it('returns 503 when the embedding provider fails', async () => {
    const response = await setup(async () => { throw new Error('provider offline'); }).send({ texts: ['hello'] });
    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('EMBEDDING_UNAVAILABLE');
  });
});

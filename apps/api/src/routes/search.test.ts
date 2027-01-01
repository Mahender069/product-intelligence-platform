import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { FakeLlm, signSession, type MlClient } from '@pip/core';
import type { AnalyticsRepository, DecisionRepository, QueryRunRepository, RetrievalRepository } from '@pip/db';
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

describe('POST /query', () => {
  const setup = (llm: FakeLlm | undefined) => {
    const router = express.Router();
    const retrieval = { search: async () => ({ vector: [hit], text: [], identifier: [] }) } as unknown as RetrievalRepository;
    const ml: MlClient = { embed: async () => ({ vectors: [Array.from({ length: 384 }, () => 0)], model: 'test' }), tokenize: async () => [1], pdfText: async () => [], rerank: async () => [] };
    const finished: Record<string, unknown>[] = [];
    const queryRuns = { create: async () => ({ id: 'run-1' }), finish: async (_id: string, data: Record<string, unknown>) => { finished.push(data); } } as unknown as QueryRunRepository;
    registerSearchRoutes(router, secret, async () => ({ role: 'viewer' }), retrieval, ml, llm, queryRuns);
    const app = express(); app.use(express.json()); app.use(router);
    return { app, finished };
  };

  it('returns only resolved citations and records usage', async () => {
    const llm = new FakeLlm({ answer: { insufficient: false, blocks: [{ type: 'finding', text: 'Delivery failed.', citations: ['S1', 'S99'] }] }, model: 'fake', inputTokens: 10, outputTokens: 4, costUsd: 0.001 });
    const { app, finished } = setup(llm);
    const token = await signSession({ userId: 'user-1' }, secret);
    const response = await request(app).post('/query').set('Cookie', `pip_session=${token}`).set('X-Workspace-Id', 'workspace-1').set('X-Requested-With', 'web').send({ question: 'Why did delivery fail?' });
    expect(response.status).toBe(200);
    expect(response.body.status).toBe('partial');
    expect(response.body.blocks[0].citations).toEqual(['S1']);
    expect(finished[0]).toMatchObject({ inputTokens: 10, outputTokens: 4, costUsd: 0.001, model: 'fake', promptVersion: 'answer-v1' });
  });

  it('returns evidence only when the LLM is unavailable', async () => {
    const { app } = setup(new FakeLlm(new Error('offline')));
    const token = await signSession({ userId: 'user-1' }, secret);
    const response = await request(app).post('/query').set('Cookie', `pip_session=${token}`).set('X-Workspace-Id', 'workspace-1').set('X-Requested-With', 'web').send({ question: 'Why?' });
    expect(response.body.status).toBe('evidence_only');
    expect(response.body.degraded).toContain('llm');
    expect(response.body.evidence[0].ref).toBe('S1');
    expect(response.body.blocks).toEqual([]);
  });

  it('routes a valid count plan to analytics and cites Q results', async () => {
    const router = express.Router();
    const retrieval = { search: async () => ({ vector: [], text: [], identifier: [] }) } as unknown as RetrievalRepository;
    const ml: MlClient = { embed: async () => ({ vectors: [[]], model: 'test' }), tokenize: async () => [1], pdfText: async () => [], rerank: async () => [] };
    const llm = { calls: 0, answer: async function () { this.calls += 1; return this.calls === 1
      ? { answer: { route: 'sql', filters: {}, keywords: ['tickets', 'count'], querySpecs: [{ metric: 'count_documents', sourceTypes: ['support_ticket'], groupBy: [], filters: {} }], featureKey: null }, model: 'planner' }
      : { answer: { insufficient: false, blocks: [{ type: 'finding', text: 'There are 42 tickets.', citations: ['Q1'] }] }, model: 'answer' }; } };
    const queryRuns = { create: async (data: Record<string, unknown>) => ({ id: 'run-sql', ...data }), finish: async () => undefined } as unknown as QueryRunRepository;
    const analytics = { run: async () => [{ value: 42 }] } as unknown as AnalyticsRepository;
    registerSearchRoutes(router, secret, async () => ({ role: 'viewer' }), retrieval, ml, llm, queryRuns, analytics);
    const app = express(); app.use(express.json()); app.use(router);
    const token = await signSession({ userId: 'user-1' }, secret);
    const response = await request(app).post('/query').set('Cookie', `pip_session=${token}`).set('X-Workspace-Id', 'workspace-1').set('X-Requested-With', 'web').send({ question: 'How many support tickets are there?', filters: { modules: ['notifications'] } });
    expect(response.status).toBe(200);
    expect(response.body.route).toBe('sql');
    expect(response.body.results).toEqual([{ ref: 'Q1', columns: ['value'], rows: [[42]] }]);
    expect(response.body.blocks[0].citations).toEqual(['Q1']);
  });

  it('returns a structured decision response with related feedback and unknown constraint status', async () => {
    const router = express.Router();
    const retrieval = { search: async () => ({ vector: [], text: [], identifier: [] }) } as unknown as RetrievalRepository;
    const ml: MlClient = { embed: async () => ({ vectors: [[]], model: 'test' }), tokenize: async () => [1], pdfText: async () => [], rerank: async () => [] };
    const llm = new FakeLlm({ answer: { route: 'decision', filters: {}, keywords: ['bulk', 'export'], querySpecs: [], featureKey: 'bulk_export' }, model: 'planner' });
    const queryRuns = { create: async () => ({ id: 'run-decision' }), finish: async () => undefined } as unknown as QueryRunRepository;
    const decisions = { find: async () => ({ decision: { title: 'Bulk export capacity', status: 'postponed', reason: 'Queue capacity is constrained.', decidedAt: new Date('2026-09-25T00:00:00.000Z') }, evidence: [{ documentId: '00000000-0000-0000-0000-000000000001', sourceType: 'decision_record', externalId: 'DEC-1', title: 'Bulk export capacity', occurredAt: new Date('2026-09-25T00:00:00.000Z'), text: 'Bulk export was postponed.' }], feedback: [{ documentId: '00000000-0000-0000-0000-000000000002', sourceType: 'feedback', externalId: 'FB-1', title: 'Export request', occurredAt: new Date('2026-09-20T00:00:00.000Z'), text: 'Customers requested bulk export.' }] }) } as unknown as DecisionRepository;
    registerSearchRoutes(router, secret, async () => ({ role: 'viewer' }), retrieval, ml, llm, queryRuns, undefined, decisions);
    const app = express(); app.use(express.json()); app.use(router);
    const token = await signSession({ userId: 'user-1' }, secret);
    const response = await request(app).post('/query').set('Cookie', `pip_session=${token}`).set('X-Workspace-Id', 'workspace-1').set('X-Requested-With', 'web').send({ question: 'Why was bulk export postponed?' });
    expect(response.status).toBe(200);
    expect(response.body.decision).toMatchObject({ originalRequest: 'Bulk export capacity', decision: 'postponed', reason: 'Queue capacity is constrained.', evidence: ['S1', 'S2'], constraintStillRelevant: 'unknown' });
    expect(response.body.decision.relatedFeedback[0].ref).toBe('S2');
  });
});

import type { Router } from 'express';
import { answerPrompt, buildContext, modeLists, reciprocalRankFusion, validateAnswer, verifyCitations, type LlmClient, type MlClient } from '@pip/core';
import { queryRequestSchema, searchRequestSchema } from '@pip/shared';
import type { QueryRunRepository, RetrievalRepository } from '@pip/db';
import { requireScope } from '../middleware/auth.js';

export function registerSearchRoutes(router: Router, jwtSecret: string, findMembership: Parameters<typeof requireScope>[1], retrieval: RetrievalRepository, ml: MlClient, llm?: LlmClient, queryRuns?: QueryRunRepository): void {
  const scoped = requireScope(jwtSecret, findMembership);
  router.post('/search', scoped, async (request, response) => {
    const parsed = searchRequestSchema.safeParse(request.body);
    if (!parsed.success) return void response.status(400).json({ error: { code: 'INVALID_SEARCH', message: 'Invalid search request', details: parsed.error.flatten() } });
    const { query, mode, filters } = parsed.data;
    const degraded: string[] = [];
    let queryVector: number[] | null = null;
    try {
      queryVector = (await ml.embed([query], 'query')).vectors[0] ?? null;
    } catch { degraded.push('vector'); }
    const lists = await retrieval.search({ workspaceId: request.scope!.workspaceId, role: request.scope!.role }, filters, queryVector, query);
    const ranked = reciprocalRankFusion(modeLists(mode, lists));
    let rerankScores: number[] | undefined;
    if (mode === 'hybrid_rerank') {
      try {
        rerankScores = await ml.rerank(query, ranked.map((hit) => hit.text));
      } catch { degraded.push('rerank'); }
    }
    const evidence = buildContext(ranked, rerankScores ? { rerankScores } : {});
    response.json({ mode, degraded, results: evidence, appliedFilters: filters });
  });

  router.post('/query', scoped, async (request, response) => {
    const parsed = queryRequestSchema.safeParse(request.body);
    if (!parsed.success) return void response.status(400).json({ error: { code: 'INVALID_QUERY', message: 'Invalid query request', details: parsed.error.flatten() } });
    if (!llm || !queryRuns) return void response.status(503).json({ error: { code: 'QUERY_UNAVAILABLE', message: 'Query service is not configured' } });
    const started = Date.now();
    const { question, filters } = parsed.data;
    const run = await queryRuns.create({ workspaceId: request.scope!.workspaceId, userId: request.scope!.userId, question, route: 'rag', status: 'running' });
    const degraded: string[] = [];
    let queryVector: number[] | null = null;
    try { queryVector = (await ml.embed([question], 'query')).vectors[0] ?? null; } catch { degraded.push('vector'); }
    const lists = await retrieval.search({ workspaceId: request.scope!.workspaceId, role: request.scope!.role }, filters, queryVector, question);
    const evidence = buildContext(reciprocalRankFusion(modeLists('hybrid', lists)));
    const refs = new Set(evidence.map((item) => item.ref));
    const publicEvidence = evidence.map(({ ref, documentId, sourceType, externalId, title, occurredAt, text }) => ({ ref, documentId, sourceType, externalId, title, occurredAt, snippet: text }));
    if (evidence.length === 0) {
      const answer = { insufficient: true, blocks: [{ type: 'caveat' as const, text: 'There is not enough evidence to answer this question.', citations: [] }] };
      await queryRuns.finish(run.id, { retrieved: publicEvidence, answer, status: 'insufficient_evidence', degraded: degraded.length > 0, latencyMs: { total: Date.now() - started } });
      return void response.json({ runId: run.id, route: 'rag', status: 'insufficient_evidence', degraded, blocks: answer.blocks, evidence: publicEvidence, results: [], appliedFilters: filters });
    }
    let answer: ReturnType<typeof validateAnswer>;
    let completion: Awaited<ReturnType<LlmClient['answer']>> | undefined;
    try {
      const evidenceText = evidence.map((item) => `${item.ref} [${item.sourceType}/${item.externalId}] ${item.title}: ${item.text}`).join('\n');
      completion = await llm.answer(answerPrompt.render(question, evidenceText));
      answer = validateAnswer(completion.answer);
    } catch {
      degraded.push('llm');
      await queryRuns.finish(run.id, { retrieved: publicEvidence, status: 'evidence_only', degraded: true, latencyMs: { total: Date.now() - started }, ...(completion ? { inputTokens: completion.inputTokens, outputTokens: completion.outputTokens, costUsd: completion.costUsd ?? 0, model: completion.model, promptVersion: answerPrompt.version } : {}) });
      return void response.json({ runId: run.id, route: 'rag', status: 'evidence_only', degraded, blocks: [], evidence: publicEvidence, results: [], appliedFilters: filters });
    }
    const checked = verifyCitations(answer, refs);
    answer = checked.answer;
    const status = answer.insufficient ? 'insufficient_evidence' : checked.partial ? 'partial' : 'answered';
    await queryRuns.finish(run.id, { retrieved: publicEvidence, answer, status, degraded: degraded.length > 0, latencyMs: { total: Date.now() - started }, ...(completion.inputTokens === undefined ? {} : { inputTokens: completion.inputTokens }), ...(completion.outputTokens === undefined ? {} : { outputTokens: completion.outputTokens }), costUsd: completion.costUsd ?? 0, model: completion.model, promptVersion: answerPrompt.version });
    return void response.json({ runId: run.id, route: 'rag', status, degraded, blocks: answer.blocks, evidence: publicEvidence, results: [], appliedFilters: filters });
  });

  router.get('/query-runs/:id', scoped, async (request, response) => {
    if (!queryRuns) return void response.status(503).json({ error: { code: 'QUERY_UNAVAILABLE', message: 'Query service is not configured' } });
    const runId = request.params.id;
    if (typeof runId !== 'string') return void response.status(400).json({ error: { code: 'INVALID_QUERY_RUN', message: 'Invalid query run id' } });
    const run = await queryRuns.findVisible(runId, request.scope!.workspaceId, request.scope!.userId, request.scope!.role === 'admin');
    if (!run) return void response.status(404).json({ error: { code: 'NOT_FOUND', message: 'Query run not found' } });
    response.json(run);
  });
}

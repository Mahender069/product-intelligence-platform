import type { Router } from 'express';
import { answerPrompt, buildContext, fallbackPlan, modeLists, plannerPrompt, reciprocalRankFusion, validateAnswer, validatePlan, verifyCitations, type LlmClient, type MlClient } from '@pip/core';
import { decisionResponseSchema, queryRequestSchema, searchRequestSchema, type QueryFilters, type QueryPlan } from '@pip/shared';
import type { AnalyticsRepository, DecisionRepository, QueryRunRepository, RetrievalRepository } from '@pip/db';
import { requireScope } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rate-limit.js';

export function registerSearchRoutes(router: Router, jwtSecret: string, findMembership: Parameters<typeof requireScope>[1], retrieval: RetrievalRepository, ml: MlClient, llm?: LlmClient, queryRuns?: QueryRunRepository, analytics?: AnalyticsRepository, decisions?: DecisionRepository): void {
  const scoped = requireScope(jwtSecret, findMembership);
  const queryLimit = rateLimit({ windowMs: 60_000, max: 60 });
  router.post('/search', queryLimit, scoped, async (request, response) => {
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

  router.post('/query', queryLimit, scoped, async (request, response) => {
    const parsed = queryRequestSchema.safeParse(request.body);
    if (!parsed.success) return void response.status(400).json({ error: { code: 'INVALID_QUERY', message: 'Invalid query request', details: parsed.error.flatten() } });
    if (!llm || !queryRuns) return void response.status(503).json({ error: { code: 'QUERY_UNAVAILABLE', message: 'Query service is not configured' } });
    const started = Date.now();
    const { question, filters } = parsed.data;
    const degraded: string[] = [];
    let plan: QueryPlan = fallbackPlan(question);
    try {
      plan = validatePlan((await llm.answer(plannerPrompt.render(question))).answer);
      if ((plan.route === 'sql' || plan.route === 'hybrid') && plan.querySpecs.length === 0) plan = fallbackPlan(question);
    } catch { degraded.push('planner'); }
    const appliedFilters = mergeFilters(plan.filters, filters);
    const run = await queryRuns.create({ workspaceId: request.scope!.workspaceId, userId: request.scope!.userId, question, route: plan.route, plan, status: 'running' });
    if (plan.route === 'decision' && decisions) {
      const match = await decisions.find({ workspaceId: request.scope!.workspaceId, role: request.scope!.role }, question, plan.featureKey);
      if (!match) {
        const answer = { insufficient: true, blocks: [{ type: 'caveat' as const, text: 'No matching decision record was found.', citations: [] }] };
        await queryRuns.finish(run.id, { answer, status: 'insufficient_evidence', degraded: false, latencyMs: { total: Date.now() - started } });
        return void response.json({ runId: run.id, route: 'decision', status: 'insufficient_evidence', degraded, blocks: answer.blocks, evidence: [], results: [], appliedFilters, decision: null });
      }
      const items = [...match.evidence, ...match.feedback];
      const publicEvidence = items.map((item, index) => ({ ref: `S${index + 1}`, documentId: item.documentId, sourceType: item.sourceType, externalId: item.externalId, title: item.title, occurredAt: item.occurredAt?.toISOString() ?? null, snippet: item.text }));
      const decision = decisionResponseSchema.parse({ originalRequest: match.decision.title, decision: match.decision.status, reason: match.decision.reason || 'not recorded', evidence: publicEvidence.map((item) => item.ref), relatedFeedback: publicEvidence.slice(1), constraintStillRelevant: 'unknown' });
      await queryRuns.finish(run.id, { retrieved: publicEvidence, answer: decision, status: 'answered', degraded: false, latencyMs: { total: Date.now() - started } });
      return void response.json({ runId: run.id, route: 'decision', status: 'answered', degraded, blocks: [], evidence: publicEvidence, results: [], appliedFilters, decision });
    }
    let queryVector: number[] | null = null;
    const shouldRetrieve = plan.route === 'rag' || plan.route === 'hybrid' || plan.route === 'decision';
    let evidence: ReturnType<typeof buildContext> = [];
    if (shouldRetrieve) {
      try { queryVector = (await ml.embed([question], 'query')).vectors[0] ?? null; } catch { degraded.push('vector'); }
      const lists = await retrieval.search({ workspaceId: request.scope!.workspaceId, role: request.scope!.role }, appliedFilters, queryVector, plan.keywords.join(' '));
      evidence = buildContext(reciprocalRankFusion(modeLists('hybrid', lists)));
    }
    let results: Array<{ ref: string; columns: string[]; rows: unknown[][] }> = [];
    if ((plan.route === 'sql' || plan.route === 'hybrid') && analytics) {
      for (const [index, spec] of plan.querySpecs.entries()) {
        const rows = await analytics.run({ workspaceId: request.scope!.workspaceId, role: request.scope!.role }, { ...spec, filters: mergeFilters(spec.filters, appliedFilters) });
        const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
        results.push({ ref: `Q${index + 1}`, columns, rows: rows.map((row) => columns.map((column) => row[column] ?? null)) });
      }
    }
    const refs = new Set([...evidence.map((item) => item.ref), ...results.map((item) => item.ref)]);
    const publicEvidence = evidence.map(({ ref, documentId, sourceType, externalId, title, occurredAt, text }) => ({ ref, documentId, sourceType, externalId, title, occurredAt, snippet: text }));
    if (evidence.length === 0 && results.length === 0) {
      const answer = { insufficient: true, blocks: [{ type: 'caveat' as const, text: 'There is not enough evidence to answer this question.', citations: [] }] };
      await queryRuns.finish(run.id, { retrieved: publicEvidence, answer, status: 'insufficient_evidence', degraded: degraded.length > 0, latencyMs: { total: Date.now() - started } });
      return void response.json({ runId: run.id, route: plan.route, status: 'insufficient_evidence', degraded, blocks: answer.blocks, evidence: publicEvidence, results, appliedFilters });
    }
    if (request.header('accept')?.includes('text/event-stream') && llm.stream) {
      response.status(200).set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      response.flushHeaders();
      response.write(`event: meta\ndata: ${JSON.stringify({ runId: run.id, route: plan.route, evidence: publicEvidence, results, appliedFilters })}\n\n`);
      let generated = '';
      try {
        const evidenceText = evidence.map((item) => `${item.ref} [${item.sourceType}/${item.externalId}] ${item.title}: ${item.text}`).join('\n');
        const resultsText = results.map((result) => `${result.ref} ${result.columns.join(',')}: ${JSON.stringify(result.rows)}`).join('\n');
        for await (const token of llm.stream(answerPrompt.render(question, evidenceText, resultsText))) {
          generated += token;
          response.write(`event: token\ndata: ${JSON.stringify(token)}\n\n`);
        }
        const streamedAnswer = validateAnswer(JSON.parse(generated));
        const checked = verifyCitations(streamedAnswer, new Set([...evidence.map((item) => item.ref), ...results.map((item) => item.ref)]));
        const status = checked.answer.insufficient ? 'insufficient_evidence' : checked.partial ? 'partial' : 'answered';
        await queryRuns.finish(run.id, { retrieved: publicEvidence, answer: checked.answer, status, degraded: degraded.length > 0, latencyMs: { total: Date.now() - started } });
        response.write(`event: done\ndata: ${JSON.stringify({ runId: run.id, route: plan.route, status, degraded, blocks: checked.answer.blocks, evidence: publicEvidence, results, appliedFilters })}\n\n`);
      } catch {
        await queryRuns.finish(run.id, { retrieved: publicEvidence, status: 'evidence_only', degraded: true, latencyMs: { total: Date.now() - started } });
        response.write(`event: done\ndata: ${JSON.stringify({ runId: run.id, route: plan.route, status: 'evidence_only', degraded: [...degraded, 'llm'], blocks: [], evidence: publicEvidence, results, appliedFilters })}\n\n`);
      }
      response.end();
      return;
    }
    let answer: ReturnType<typeof validateAnswer>;
    let completion: Awaited<ReturnType<LlmClient['answer']>> | undefined;
    try {
      const evidenceText = evidence.map((item) => `${item.ref} [${item.sourceType}/${item.externalId}] ${item.title}: ${item.text}`).join('\n');
      const resultsText = results.map((result) => `${result.ref} ${result.columns.join(',')}: ${JSON.stringify(result.rows)}`).join('\n');
      completion = await llm.answer(answerPrompt.render(question, evidenceText, resultsText));
      answer = validateAnswer(completion.answer);
    } catch {
      degraded.push('llm');
      await queryRuns.finish(run.id, { retrieved: publicEvidence, status: 'evidence_only', degraded: true, latencyMs: { total: Date.now() - started }, ...(completion ? { inputTokens: completion.inputTokens, outputTokens: completion.outputTokens, costUsd: completion.costUsd ?? 0, model: completion.model, promptVersion: answerPrompt.version } : {}) });
      return void response.json({ runId: run.id, route: plan.route, status: 'evidence_only', degraded, blocks: [], evidence: publicEvidence, results, appliedFilters });
    }
    const checked = verifyCitations(answer, refs);
    answer = checked.answer;
    const status = answer.insufficient ? 'insufficient_evidence' : checked.partial ? 'partial' : 'answered';
    await queryRuns.finish(run.id, { retrieved: publicEvidence, answer, status, degraded: degraded.length > 0, latencyMs: { total: Date.now() - started }, ...(completion.inputTokens === undefined ? {} : { inputTokens: completion.inputTokens }), ...(completion.outputTokens === undefined ? {} : { outputTokens: completion.outputTokens }), costUsd: completion.costUsd ?? 0, model: completion.model, promptVersion: answerPrompt.version });
    return void response.json({ runId: run.id, route: plan.route, status, degraded, blocks: answer.blocks, evidence: publicEvidence, results, appliedFilters });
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

function mergeFilters(planner: QueryFilters, ui: QueryFilters): QueryFilters {
  return {
    ...planner,
    ...Object.fromEntries(Object.entries(ui).filter(([, value]) => value !== undefined)),
  } as QueryFilters;
}

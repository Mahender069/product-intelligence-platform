import type { Router } from 'express';
import { buildContext, modeLists, reciprocalRankFusion, type MlClient } from '@pip/core';
import { searchRequestSchema } from '@pip/shared';
import type { RetrievalRepository } from '@pip/db';
import { requireScope } from '../middleware/auth.js';

export function registerSearchRoutes(router: Router, jwtSecret: string, findMembership: Parameters<typeof requireScope>[1], retrieval: RetrievalRepository, ml: MlClient): void {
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
}

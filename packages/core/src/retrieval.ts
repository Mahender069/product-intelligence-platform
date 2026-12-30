import type { RetrievalMode } from '@pip/shared';

export type RetrievalHit = {
  chunkId: string;
  documentId: string;
  sourceType: string;
  externalId: string;
  title: string;
  occurredAt: Date | null;
  text: string;
  tokenCount: number;
  score: number;
};

export type ContextEvidence = RetrievalHit & { ref: string; score: number; matchCount?: number };

export function reciprocalRankFusion(lists: RetrievalHit[][], limit = 30): RetrievalHit[] {
  const byChunk = new Map<string, RetrievalHit & { rrf: number }>();
  for (const list of lists) {
    list.forEach((hit, index) => {
      const current = byChunk.get(hit.chunkId);
      const contribution = 1 / (60 + index + 1);
      if (current) current.rrf += contribution;
      else byChunk.set(hit.chunkId, { ...hit, rrf: contribution });
    });
  }
  return [...byChunk.values()]
    .sort((a, b) => b.rrf - a.rrf || dateValue(b.occurredAt) - dateValue(a.occurredAt) || a.chunkId.localeCompare(b.chunkId))
    .slice(0, limit)
    .map((hit) => ({ ...hit, score: hit.rrf }));
}

export function buildContext(hits: RetrievalHit[], options: { rerankScores?: number[]; threshold?: number; tokenBudget?: number; maxResults?: number } = {}): ContextEvidence[] {
  const reranked = options.rerankScores !== undefined;
  const threshold = options.threshold ?? 0.2;
  const budget = options.tokenBudget ?? 3500;
  const maxResults = options.maxResults ?? 10;
  const byText = new Map<string, ContextEvidence>();
  hits.forEach((hit, index) => {
    const rerankScore = options.rerankScores?.[index];
    if (reranked && (rerankScore === undefined || rerankScore < threshold)) return;
    const score = rerankScore ?? hit.score;
    const current = byText.get(hit.text);
    if (current) { current.matchCount = (current.matchCount ?? 1) + 1; return; }
    byText.set(hit.text, { ...hit, ref: '', score });
  });
  const selected: ContextEvidence[] = [];
  const perDocument = new Map<string, number>();
  let tokens = 0;
  for (const hit of [...byText.values()].sort((a, b) => b.score - a.score || a.chunkId.localeCompare(b.chunkId))) {
    const count = perDocument.get(hit.documentId) ?? 0;
    if (count >= 2) continue;
    const hitTokens = hit.tokenCount || hit.text.trim().split(/\s+/).filter(Boolean).length;
    if (selected.length >= maxResults || tokens + hitTokens > budget) continue;
    perDocument.set(hit.documentId, count + 1);
    tokens += hitTokens;
    selected.push(hit);
  }
  return selected.map((hit, index) => ({ ...hit, ref: `S${index + 1}` }));
}

export function modeLists(mode: RetrievalMode, lists: { vector: RetrievalHit[]; text: RetrievalHit[]; identifier: RetrievalHit[] }): RetrievalHit[][] {
  if (mode === 'vector') return [lists.vector];
  if (mode === 'text') return [lists.text];
  if (mode === 'hybrid') return [lists.vector, lists.text, lists.identifier];
  return [lists.vector, lists.text, lists.identifier];
}

function dateValue(date: Date | null): number { return date?.getTime() ?? 0; }

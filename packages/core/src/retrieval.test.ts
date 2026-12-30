import { describe, expect, it } from 'vitest';
import { buildContext, modeLists, reciprocalRankFusion, type RetrievalHit } from './retrieval.js';

const hit = (chunkId: string, documentId: string, text: string, score = 1): RetrievalHit => ({ chunkId, documentId, sourceType: 'support_ticket', externalId: chunkId, title: chunkId, occurredAt: new Date('2026-09-01'), text, tokenCount: text.split(/\s+/).length, score });

describe('retrieval ranking and context', () => {
  it('puts an exact identifier match first in hybrid RRF', () => {
    const identifier = hit('error', 'doc-error', 'ERR_NOTIFICATION_402 delivery failure');
    const broad = hit('broad', 'doc-broad', 'Notification delivery is delayed');
    const ranked = reciprocalRankFusion([[broad], [broad], [identifier, broad]]);
    expect(ranked[0]?.chunkId).toBe('broad');
    const identifierFirst = reciprocalRankFusion([[broad], [identifier], [identifier]]);
    expect(identifierFirst[0]?.chunkId).toBe('error');
  });

  it('supports paraphrase vector-only retrieval and context limits', () => {
    const paraphrase = hit('paraphrase', 'doc-1', 'Customers cannot receive alerts');
    expect(modeLists('vector', { vector: [paraphrase], text: [], identifier: [] })).toEqual([[paraphrase]]);
    const context = buildContext([paraphrase, hit('same-text', 'doc-2', paraphrase.text), hit('second', 'doc-1', 'Alerts are delayed')], { maxResults: 10 });
    expect(context[0]?.ref).toBe('S1');
    expect(context.find((item) => item.text === paraphrase.text)?.matchCount).toBe(2);
    expect(context.filter((item) => item.documentId === 'doc-1')).toHaveLength(2);
  });

  it('degrades to RRF results when rerank scores are unavailable', () => {
    const results = buildContext([hit('one', 'doc-1', 'one')]);
    expect(results).toHaveLength(1);
    expect(buildContext([hit('one', 'doc-1', 'one')], { rerankScores: [0.1] })).toEqual([]);
  });
});

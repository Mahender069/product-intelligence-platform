# Retrieval, routing and analytics

## Retrieval pipeline

1. **Plan** (`/query` only): the planner LLM receives the question and today's date and returns a
   `QueryPlan` validated by Zod. On planner failure/invalid output, the route records `planner` in
   `degraded` and uses a deterministic keyword fallback (route `decision` when the question contains
   `decision`, `decided`, `postponed`, `approved` or `rejected`; otherwise `rag`). `/search` does not
   call a planner.
2. **Candidate searches**, top 30 each, with workspace and role visibility and all filters applied in
   SQL:
   - **Vector**: cosine distance on 768-d chunks. Query embeddings come from the configured provider
     (`ollama` `/api/embed` with `nomic-embed-text` by default, or ML deterministic-768 fallback).
   - **Full-text**: query terms matching `[A-Za-z0-9_]+` are joined with `|` into
     `to_tsquery('english', ...)` and ranked by `ts_rank_cd`, giving OR semantics. Postgres full-text
     is not BM25.
   - **Identifier**: extracts codes matching `\b[A-Z]{2,}(?:[_-][A-Z0-9]+)+\b` and uses array overlap
     (`chunks.identifiers && codes`).
   `/query` uses the plan's keywords joined by spaces for text and identifier search and the original
   question for the vector query. `/search` uses its `query` for all three.
3. **RRF**: `score = sum(1 / (60 + rank))` per list, rank starting at 1; keep top 30. Ties break by
   newest `occurred_at`, then `chunkId`. `mode` selects lists: `vector` only vector, `text` only text,
   `hybrid` all three, `hybrid_rerank` all three followed by reranking.
4. **Rerank**: only for `/search` with `hybrid_rerank` (and the retrieval eval script). The ML
   `/rerank` endpoint is a lexical word-overlap scorer, not a cross-encoder. If it fails, `/search`
   keeps RRF order and adds `rerank` to `degraded`. `/query` never reranks.
5. **Context**: apply the 0.2 rerank threshold only when rerank scores exist; dedupe identical text
   (keeping `matchCount`); at most 2 chunks per document; sort by score then chunk id; stop at 10
   items or a 3500-word budget; assign refs `S1..Sn`.

If `/query` produces no evidence and no SQL rows, it returns `insufficient_evidence` without calling
the answer model. For broad questions, retrieval shows examples, not totals; frequency claims must
come from SQL or clusters.

## Routing

The planner returns:

```ts
{
  route: 'rag' | 'sql' | 'hybrid' | 'decision',
  filters: RetrievalFilters,
  keywords: string[],          // 2..8, required in the schema
  querySpecs: QuerySpec[],     // max 3
  featureKey: string | null
}
```

The planner prompt receives the escaped question and today's local UTC date only; allowed
modules/segments/categories are enforced by shared Zod enums rather than listed in the prompt. A
`sql` or `hybrid` plan with no `querySpecs` is replaced by the fallback plan.

## QuerySpec and compiler

```ts
{
  metric: 'count_documents' | 'count_customers' | 'avg_rating' | 'documents_per_100_customers',
  sourceTypes: SourceType[],
  groupBy: ('month' | 'week' | 'module' | 'segment' | 'category' | 'source_type')[], // max 2
  filters: RetrievalFilters,
  compare?:
    | { a: { from, to }, b: { from, to } }
    | { anchor: 'latest_release', windowDays: 1..365 }
}
```

Compiler rules:

- Grouping expressions are fixed fragments: month (`YYYY-MM`), week (week start `YYYY-MM-DD`),
  module/segment/category with `coalesce(..., 'unclassified')`, and `source_type`.
- Enum-like values (source types, modules, segments, group fields, metric) are validated by Zod and
  mapped to fixed SQL fragments; filter values and dates are bound parameters.
- Scope predicates (`workspace_id` and role visibility) are always included. Grouping and filtering
  join `customers` on `(workspace_id, external_id)` so late customer imports apply immediately.
- Metric defaults to `count_documents`; it counts distinct documents, not chunks.
- `compare` adds a `comparison` column (`a`/`b` for explicit ranges, or `before`/`after` around the
  latest release note within the workspace window). Explicit ranges restrict rows to both ranges;
  anchored comparison takes `windowDays` before and after the latest release date.
- Results are ordered by the first selected column and capped at 200 rows. The analytics repository
  sets `statement_timeout = 5000` for the transaction.

Answer rules (prompt guidance, not compiler enforcement): state when a comparison window is
incomplete, treat post-release changes as correlation rather than causation, report conflicts
between sources, and include raw and per-100-customers figures for segment questions. The
`documents_per_100_customers` denominator uses the customer count, filtered by segment when a segment
filter is present.

## Decisions

`/query` with route `decision` (or fallback decision questions) looks up the newest visible decision
where terms from `featureKey` and the question match feature key, title or reason. It collects:

- the decision record as `S1` (title, status, reason or `not recorded`, constraints are stored but not
  included in the response schema),
- up to 10 related non-restricted feedback documents whose body contains a search term and whose
  `occurredAt <= decidedAt`, newest first, as `S2..`.

The response includes `originalRequest` (the decision title), `decision` (status), `reason`,
`evidence` (all `S` refs), `relatedFeedback` (feedback evidence entries) and `constraintStillRelevant`.
The latter is currently always `unknown`: the later-evidence check is not implemented and the route
returns this structured lookup directly instead of calling `decisionPrompt`. When no decision
matches, the response has `status: insufficient_evidence`, `decision: null` and a caveat block.

## Notes and limitations

- Full-text search is simple OR term matching with `ts_rank_cd`, not a tuned ranking model.
- The committed retrieval baseline was produced with deterministic-768 embeddings against seeded
  deterministic chunks. After `pnpm embeddings:backfill`, stored chunks carry `nomic-embed-text`
  vectors, so re-seed before running the deterministic retrieval eval or the vectors will not match.
- `/query` does not rerank; reranking is currently only available through `/search` and the eval
  script. The ML service has no clustering endpoint.

# Retrieval, routing and analytics

## Pipeline
1. Plan: route, filters, keywords.
2. Three searches, top 30 each, same scope and filters:
   - **Vector**: cosine distance. For bge-small-en, prefix queries with its documented instruction.
   - **Full-text**: `ts_rank_cd`. Join planner keywords with OR. Passing the whole question to
     `plainto_tsquery` or `websearch_to_tsquery` ANDs every word and often returns nothing.
   - **Identifier**: exact overlap on `chunks.identifiers`.
3. RRF, keep top 30.
4. Cross-encoder rerank.
5. Build context (LLD).

Postgres full-text ranking is not BM25. Do not describe it as BM25.

For broad questions, retrieval shows examples, not totals. Frequency claims such as "most common"
must come from SQL or clusters.

## Routing
The planner returns:
```ts
{ route: 'rag'|'sql'|'hybrid'|'decision', filters: Filters, keywords: string[],
  querySpecs: QuerySpec[] /* max 3 */, featureKey: string | null }
```
It receives today's date and the allowed modules, segments and categories.

## QuerySpec
```ts
{ metric: 'count_documents'|'count_customers'|'avg_rating'|'documents_per_100_customers',
  sourceTypes: SourceType[],
  groupBy: ('month'|'week'|'module'|'segment'|'category'|'source_type')[],  // max 2
  filters: Filters,
  compare?: { a: Range, b: Range } | { anchor: 'latest_release', windowDays: number } }
```
Compiler rules: enums map to fixed SQL fragments, values are bound parameters, scope is always added,
rows capped at 200, statement timeout 5 s. Count documents, not chunks.

Honesty rules for results:
- Return the number of rows with null module or category as `unclassified`.
- When comparing periods, use equal lengths and state if one is incomplete.
- A change after a release is a correlation. The answer must not claim causation.
- Per-segment questions show raw and per-100-customers figures.

## Decisions
Match `featureKey` or search decision records. Gather the original requests, the decision, its reason
and constraints, related feedback, and later documents about the same constraint.
Response: originalRequest, decision, reason, evidence, relatedFeedback,
constraintStillRelevant (`yes|no|unknown`). Anything but `unknown` needs a citation dated after
the decision.

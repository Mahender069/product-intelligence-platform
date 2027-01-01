# Low level design

## Key types (`packages/shared`, `packages/core`)

```ts
type SourceType = 'support_ticket' | 'feedback' | 'product_doc' | 'release_note' | 'decision_record';
type Role = 'admin' | 'pm' | 'viewer';
type Scope = { workspaceId: string; userId: string; role: Role };

interface NormalizedDocument {
  sourceType: SourceType;
  externalId: string;
  title: string;
  body: string;
  raw: unknown;
  contentHash: string;                 // sha256 of stable JSON of normalized fields
  customerExternalId: string | null;
  productModule: string | null;
  issueCategory: string | null;
  priority: number | null;             // low=1, medium=2, high=3, urgent=4
  rating: number | null;
  occurredAt: Date;
  restricted: boolean;
  // decision records also carry feature key, reason and constraints internally
}

interface QueryPlan {
  route: 'rag' | 'sql' | 'hybrid' | 'decision';
  filters: RetrievalFilters;
  keywords: string[];                  // 2..8
  querySpecs: QuerySpec[];             // max 3
  featureKey: string | null;
}

type LlmClient = {
  answer(prompt: string): Promise<{ answer: unknown; model: string; inputTokens?: number; outputTokens?: number; costUsd?: number }>;
  stream?(prompt: string): AsyncGenerator<string>;
};

type MlClient = {
  embed(texts: string[], kind: 'query' | 'passage'): Promise<{ vectors: number[][]; model: string }>;
  tokenize(texts: string[]): Promise<number[]>;
  rerank(query: string, passages: string[]): Promise<number[]>;
  pdfText(file: Buffer, fileName: string): Promise<string[]>;
};
```

Connectors are functions (`parseSourceFile`, `parseCsv`, `normalizeSource`,
`normalizeSupportTicket`) rather than a class registry. There are no custom `AppError`/`PermanentError`
classes; errors are checked by `isPermanent` in the ingestion repository (Zod validation errors or
messages containing `Invalid`; otherwise transient). Parse failures of the whole file mark the job
failed; per-item validation errors mark only that item failed.

## Parsing and normalisation

- CSV is parsed by a small quoted-field parser. JSON arrays are accepted for tickets, feedback and any
  Markdown source type (`parseSourceFile` returns an array for JSON).
- Markdown metadata uses simple `key: value` frontmatter (not a full YAML parser). Missing ids get a
  deterministic hash-based `doc-*`/`release-*`/`decision-*` id; missing dates default to the Unix
  epoch; missing title/version defaults to a source prefix; missing decision status defaults to
  `planned`.
- Ticket priority maps to integer 1-4. `content_hash` is SHA-256 over JSON with sorted top-level keys
  of the normalized fields (excluding `raw`). The raw uploaded item is preserved in `documents.raw`
  (seed adds the seed value to `raw`).
- Decision records upsert a `decisions` row for their document, using `feature_key` or the external
  id, reason or `not recorded`, and constraints or `[]`.
- PDF imports are extracted by the ML service and joined into one Markdown-like raw item whose
  metadata comes from the upload form. PDF files are stored with a generated filename; `fileName` on
  the job (original upload name) determines PDF handling.

## Chunking

- Tickets and feedback: one section (`title\nbody`), split into chunks above 400 whitespace tokens;
  later chunks overlap the previous 50 tokens. Long feedback is therefore chunked like other sources.
- Docs, releases and decisions: body is split on Markdown headings and blank lines into sections,
  then each section is sliced at 400 whitespace tokens with 50-token overlap. Chunk `content` is the
  sliced body text; heading path is stored separately.
- Embedded text is `title\nheadingPath\ncontent`. Processing calls ML `/tokenize` for both chunk
  content and embedded text, rejects content above 400 tokens or embedded text above 512 tokens, and
  requires embedding vectors of length 768 and matching batch size. Token limits are enforced with
  the deterministic whitespace tokenizer exposed by the ML service, not the embedding model's
  tokenizer.
- Identifiers use `\b[A-Z]{2,}(?:[_-][A-Z0-9]+)+\b` on chunk content (e.g. `ERR_NOTIFICATION_402`,
  `TKT-1024`).

## Dedup and updates

- Unique key: `(workspace_id, source_type, external_id)`.
- Same key and same hash: item `skipped`; enrichment is still enqueued if module/category is missing,
  and a decision row is upserted for decision records.
- Same key with a new hash: document fields are updated and all chunks are deleted and re-inserted in
  one transaction. Existing source/human metadata is preserved; existing `llm`-sourced metadata may
  be replaced by new source values. If the new record has no module/category and the old value was
  LLM-derived, the old value and its `llm` source remain.
- Near duplicates are never deleted; analytics counts documents, not chunks.

## Retrieval and context

1. Repository runs vector, full-text and identifier searches scoped by workspace and role visibility,
   with same optional filters (`sourceTypes`, `modules`, `segments`, half-open `from`/`to`), 30 hits
   per list.
2. Vector uses cosine distance on 768-d embeddings. Full-text converts the query to terms matching
   `[A-Za-z0-9_]+`, joins them with `|` in `to_tsquery('english', ...)` and ranks with
   `ts_rank_cd` (OR semantics, not BM25). Identifiers use array overlap on extracted codes.
3. RRF: `sum 1 / (60 + rank)` where rank starts at 1, keep 30; ties by newest `occurredAt`, then
   `chunkId`.
4. Reranking: only `/search` with mode `hybrid_rerank` (and the eval script) calls ML `/rerank`.
   `/query` uses hybrid RRF without reranking.
5. Context building defaults: drop rerank scores below `0.2` only when rerank scores exist; dedupe
   identical text keeping `matchCount`; at most 2 chunks per document; sort by score then chunk id;
   stop at 10 results or 3500 whitespace-word tokens; assign `S1..Sn`.
6. If no evidence and no SQL rows, `/query` returns `insufficient_evidence` without calling the LLM.

## Citation verification

- Every cited ref must exist in `S*` or `Q*`; unknown refs are removed.
- A non-caveat block left with no citations is removed and marks `partial = true`.
- Caveats may have no citation and are kept.
- Status: `insufficient_evidence` when the validated answer has `insufficient: true`, otherwise
  `partial` when verification removed anything, otherwise `answered`. If `insufficient` is false and
  all blocks were removed, the response can be `partial` with an empty block list.
- This proves a citation reference exists, not that it supports the statement.

## Job finalisation

Item statuses commit first. A second transaction locks the job row (`SELECT ... FOR UPDATE`), counts
item statuses and leaves the job `processing` while any item is `pending`; otherwise it sets
`completed` or `completed_with_errors` and `finishedAt`. Progress is always derived from item
statuses. Retrying failed items resets them to `pending` and re-enqueues batches through the outbox.

## Outbox relay

Worker loop every 500 ms (single in-flight promise): select up to 100 unpublished outbox rows
`FOR UPDATE SKIP LOCKED`, publish persistent messages to direct exchange `pip.ingest` with publisher
confirms, set `publishedAt`, commit. Publishing at-least-once; consumers are idempotent. Retry and
DLQ handling for process messages bypasses the outbox and uses direct channel publishes to retry
queues/DLQ after acking the original message.

## Dates

Store UTC (`timestamptz`). Filter ranges are half-open `[from, to)`. The planner prompt receives
`today` from `new Date().toISOString().slice(0, 10)`; `SEED_REFERENCE_DATE` is not read anywhere.

## Providers

- LLM: default `ollama`, `qwen3:4b`, calling `/api/chat` with `format: "json"`, `think: false`,
  temperature 0, non-streaming and streaming. `gemini` and `grok` call OpenAI-compatible
  `/chat/completions` with `response_format: { type: "json_object" }`, temperature 0 and optional
  streaming; they require `LLM_API_KEY` at startup. Invalid JSON content is stored as a string and then
  rejected by Zod validation, causing the documented fallback. There is no automatic repair retry.
- Embeddings: `ollama` calls `${EMBEDDING_BASE_URL}/api/embed` with the configured model (default
  `nomic-embed-text`, 768 dims); `deterministic` calls ML `/embed` returning `deterministic-768`.
  Auxiliary tokenize/rerank/PDF calls always go to `ML_URL`. Query and chunk vectors must come from
  the same model/dimension; the schema and ingestion enforce 768 dimensions.

## Enrichment

Only documents missing `product_module` or `issue_category` are enriched. The consumer currently
uses the deterministic `classifyWithKeywords` classifier (despite `enrichPrompt` existing); it writes
`moduleSource`/`categorySource = 'llm'` when it fills a missing field and uses a conditional update
so existing values are not overwritten. Allowed modules: `tasks, collaboration, payments,
notifications, reporting, integrations`. Categories: `bug, delivery_failure, too_many_alerts,
usability, feature_gap, performance, billing, other`. The classifier can return `null`. No entity
extraction and no human document-metadata endpoint exist.

## Clustering

- Input: first chunk (`ordinal = 0`) of every non-restricted document in the workspace (all source
  types, not only tickets/feedback).
- Algorithm: greedy disjoint cosine similarity threshold `0.82` (function default, not config). For
  each unvisited item, gather unvisited items with similarity >= threshold; groups with more than one
  member become clusters; remaining items are noise. Embeddings are L2-normalised by the embedding
  providers, so the dot product is cosine similarity.
- Each run is a snapshot. Default labels are `Cluster N` with summary `Automatically grouped customer
  reports.` and `labelSource = 'llm'` (the enum has only `llm`/`human`; no LLM labeling call is made).
- A prior latest completed run's cluster is carried forward when at least 60% of the new cluster's
  members overlap it, preserving its label/summary/source.
- Human edits rename a cluster (1-6 words), merge two clusters in the same run, or move a member to
  another cluster in the same run; rename and the target of merge/move become `human`.

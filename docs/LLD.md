# Low level design

## Key types (`packages/shared`)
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
  customerExternalId: string | null;
  productModule: string | null;
  issueCategory: string | null;
  priority: 'low' | 'medium' | 'high' | 'urgent' | null;
  rating: number | null;
  occurredAt: Date;          // when it happened, not when imported
  restricted: boolean;
}

interface Connector {
  sourceType: SourceType;
  parse(file: Buffer, fileName: string): AsyncIterable<RawItem>;
  normalize(item: RawItem): NormalizedDocument;   // throws PermanentError
}

interface Filters {
  sourceTypes?: SourceType[]; modules?: string[]; segments?: string[];
  from?: string; to?: string;                     // ISO, [from, to)
}

interface Candidate { chunkId: string; documentId: string; rank: number; }
interface Evidence {
  ref: string;               // "S1"
  chunkId: string; documentId: string; sourceType: SourceType;
  externalId: string; title: string; occurredAt: string; text: string; score: number;
}

interface LlmClient {
  generateJson<T>(req: { system: string; user: string; schema: ZodType<T>; maxTokens: number }):
    Promise<{ data: T; inputTokens: number; outputTokens: number; model: string }>;
  stream?(prompt: string): AsyncGenerator<string>;
}
interface MlClient {
  embed(texts: string[], kind: 'query' | 'passage'): Promise<number[][]>;
  rerank(query: string, passages: string[]): Promise<number[]>;
}
```

## Errors
`AppError(code, httpStatus, message)`; `PermanentError` (do not retry); `TransientError` (retry).
Unknown errors are treated as transient until the attempt limit.

## Content hash and dedup
`content_hash = sha256` over a stable JSON of all normalized fields except `raw`.
- Unique key: `(workspace_id, source_type, external_id)`.
- Same key and hash: item `skipped`.
- Same key, new hash: update document and replace its chunks in one transaction.
  Human-set metadata is kept.
- Near duplicates are never deleted. Each ticket is a real report and counts in analytics.

## Chunking
- Tickets and feedback: one chunk (title + body); split only above 400 tokens.
- Docs, release notes, decisions: split on headings, then paragraphs; max 400 tokens,
  about 50 overlap; never split a code block or table if it fits.
- Embedded text = title + heading path + content, and the total stays under the model limit of 512.
- Count tokens with the embedding model's tokenizer through the ML service (`/tokenize`). Processing
  persists that count and rejects content over 400 tokens or embedded text over the model's 512-token limit.

## Identifiers
Extract with `\b[A-Z]{2,}(?:[_-][A-Z0-9]+)+\b` into `chunks.identifiers`. This catches
`ERR_NOTIFICATION_402` and `TKT-1024`, which English full-text parsing splits apart.

## RRF
`score(d) = sum over lists of 1 / (60 + rank_d)`, rank starting at 1.
Ties: newer `occurred_at`, then chunk id, so results are deterministic.

## Context building
1. Drop candidates below the rerank threshold (config, tuned on the dev split).
2. At most 2 chunks per document.
3. Collapse identical text, keeping a count of matching reports.
4. Add until top 10 or the token budget (default 3500).
5. Assign refs S1..Sn.
If nothing passes and there are no SQL rows: return `insufficient_evidence` without calling the LLM.

## Citation check
- Every cited ref must exist. Unknown refs are removed.
- A factual block left with no ref is removed, and the response is marked `partial`.
- If no factual block survives, return the evidence list with status `insufficient_evidence`.
This proves a citation exists, not that it supports the claim. Evaluation measures support.

## Job finalisation
Item statuses commit first. Then a second transaction locks the job row (`SELECT ... FOR UPDATE`),
counts pending items and sets `completed` or `completed_with_errors`. The lock prevents two workers
both seeing the other's last batch as pending and leaving the job stuck.
Progress is always computed from item statuses, never incremented.

## Outbox relay
Loop: select unpublished rows `FOR UPDATE SKIP LOCKED`, publish persistent messages with publisher
confirms, set `published_at`, commit. Duplicates are possible; consumers tolerate them.

## Dates
Store UTC. Ranges are half-open. The planner receives `today` so "last month" resolves correctly.
`SEED_REFERENCE_DATE` pins "today" for seeded demos and evals.

## Clustering
Input: tickets and feedback that are not restricted. PCA to at most 50 dimensions, L2 normalise,
HDBSCAN. Noise stays unclustered and is shown as a count. Each run is a new snapshot. Carry a human
label forward when at least 60% of members overlap (configurable).

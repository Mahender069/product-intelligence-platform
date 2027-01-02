# API

`/health` and `/ready` are mounted at the server root. All application routes are under `/api/v1`.
Requests and responses are JSON except multipart uploads and SSE streams. Errors use
`{ "error": { "code", "message", "details?" } }`.

## Authentication, scope and limits

- Session: JWT in an httpOnly, SameSite=Lax `pip_session` cookie (`path=/`, 7-day max age; `Secure`
  when `NODE_ENV=production`). Passwords use Argon2id and must be at least 12 characters.
- CSRF: `POST`, `PUT`, `PATCH` and `DELETE` requests must send `X-Requested-With: web`, except
  `/health` and `/ready`. Missing header returns `403 CSRF_REQUIRED`.
- Workspace scope: every scoped route requires `X-Workspace-Id`. The API checks the user's
  membership and builds `{ userId, workspaceId, role }`; missing header returns
  `400 WORKSPACE_REQUIRED`, non-membership returns `403 FORBIDDEN`.
- Roles: `admin`, `pm`, `viewer`. `admin`/`pm` can see restricted documents; `viewer` cannot.
- JSON bodies are limited to 1 MiB; uploads are limited to 20 MiB.
- Every response (including `/health`, `/ready` and errors) carries `X-Request-Id`. A supplied id is
  echoed only when it matches `^[A-Za-z0-9._-]{1,64}$`; otherwise the API generates a UUID. The API
  logs one `request completed` JSON line per request with requestId, method, query-stripped path,
  status code, duration, and authenticated userId/workspaceId when available. Auth events and
  unhandled 5xx errors are also logged without passwords, cookies, bodies or document text.
- Registration returns an account with no workspace memberships; the web client calls
  `POST /workspaces` immediately afterwards to create the first workspace. `POST /auth/logout`
  clears the cookie and returns `204` with no body.
- Pagination: there is no generic cursor API. Jobs return up to 100 recent rows, decisions up to 100,
  and enrichment reports the latest 20.

Rate limits are in-memory fixed windows per client IP (`request.ip`), inside each API process. They
do not use Redis, are not shared across API instances, and reset on restart. Exceeding a limit returns
`429 RATE_LIMITED` with `Retry-After`.

| Bucket | Shared by | Limit |
|---|---|---:|
| auth | `POST /auth/register`, `/auth/login`, `/auth/logout` | 10 requests/min |
| imports | `POST /sources/:sourceType/imports`, `POST /customers/import` | 30 requests/min |
| query | `POST /search`, `POST /query` | 60 requests/min |
| embeddings | `POST /embeddings` | 60 requests/min |

## Health

| Method | Path | Result |
|---|---|---|
| GET | `/health` | `200 { "status": "ok" }` without checking dependencies |
| GET | `/ready` | Checks database, RabbitMQ and Redis with a 1 s TCP connect and ML with `GET /health` (1 s timeout). Returns `200 { "status": "ready", "checks": {...} }` when every check is up, otherwise `503 { "status": "not_ready", "checks": {...} }`. Each check has `status: "up" | "down"`, `latencyMs`, and optional `error`. |

## Public API

| Method | Path | Role | Notes |
|---|---|---|---|
| POST | `/auth/register` | public | `{ email, password }` (email lowercased, password at least 12 characters); returns `201 { user, memberships: [] }` and sets the session cookie. |
| POST | `/auth/login` | public | Returns `{ user, memberships: [{ workspaceId, name, role }] }` and sets the cookie. |
| POST | `/auth/logout` | public | Clears the cookie; `204`. |
| GET | `/auth/me` | authenticated | Returns `{ user, memberships }`. Does not require `X-Workspace-Id`. |
| POST | `/workspaces` | authenticated | `{ name }` (1-120 trimmed chars). Creator becomes `admin`; returns `201 { workspace }`. |
| PUT | `/workspaces/current/members` | admin | `{ userId, role }`; inserts or updates membership; `204`. |
| POST | `/sources/:sourceType/imports` | admin, pm | Multipart `file`; `sourceType` is `support_ticket`, `feedback`, `product_doc`, `release_note` or `decision_record`. Returns `202 { jobId }`. Product-doc imports accept optional form fields `doc_id`, `title`, `updated_at`, `product_module`, `restricted` (used for PDF; Markdown uses frontmatter). |
| POST | `/customers/import` | admin, pm | Multipart `file` CSV with `external_id,name,segment`. Synchronous upsert; returns `{ imported, failed: [{ row, message }] }`. Invalid rows are reported individually and skipped. |
| GET | `/jobs` | admin, pm | Latest 100 jobs for the workspace with item counts. |
| GET | `/jobs/:id` | admin, pm | One job and its counts. |
| GET | `/jobs/:id/errors` | admin, pm | Failed job items, including item index, error code and message. |
| POST | `/jobs/:id/retry` | admin, pm | Resets failed items to `pending`, queues process batches through the outbox and sets the job to `processing`; returns `202 { jobId, status: "processing" }`. |
| GET | `/jobs/:id/events` | admin, pm | SSE. Sends `event: progress` with the job JSON immediately and every second, ending after a terminal status (`completed`, `completed_with_errors`, `failed`). Unknown job sends `event: error` and ends. Not backed by Redis. |
| POST | `/search` | any | Retrieval only; see below. |
| POST | `/query` | any | Routed answer; JSON by default, SSE when requested. |
| GET | `/query-runs/:id` | owner or workspace admin | Returns the stored trace. Admins can read any run in the workspace; other roles only their own runs. The stored snapshot is not re-filtered against current document visibility. |
| POST | `/cluster-runs` | admin, pm | Creates a `queued` run and enqueues `cluster.run` through the outbox; `202 { run }`. Optional `params` object is stored with the run but is not interpreted today. |
| GET | `/clusters` | any | Clusters from the latest completed run, including members and run metadata (`id`, `createdAt`, `noiseCount`). Returns `{ clusters: [] }` when no run is complete. |
| PATCH | `/clusters/:id` | admin, pm | `{ label }` with 1-6 words; sets `labelSource = human`. Returns `{ status: "updated" }`. |
| POST | `/clusters/:id/merge` | admin, pm | `{ targetClusterId }`; moves members into the target, marks its label human and deletes the source cluster. Clusters must belong to the same workspace and run. |
| POST | `/clusters/:id/members/:documentId/move` | admin, pm | `{ targetClusterId }`; moves one member and marks the target label human. Clusters must belong to the same workspace and run. |
| POST | `/enrichment-reports` | admin, pm | Body `{ labels }` with exactly 200 `{ documentId, module, category }` entries. Labels whose document is not in the workspace are dropped; counts, accuracy and purity are computed and saved. Returns `201 { report }`. |
| GET | `/enrichment-reports` | any | Latest 20 saved reports for the workspace. |
| GET | `/decisions` | any | Optional `?featureKey=&status=` (`approved`, `postponed`, `rejected`, `planned`, `shipped`). Role visibility applies; returns up to 100 newest decisions. |

There is no HTTP route to list or view documents, or to edit document metadata. Documents are exposed
through search results, query evidence and cluster members.

## POST /query

Request body:

```json
{
  "question": "Why are customers unhappy with notifications?",
  "filters": { "segments": ["enterprise"], "from": "2026-09-01T00:00:00.000Z", "to": "2026-11-01T00:00:00.000Z" }
}
```

`question` is 1-2000 characters. `filters` may contain `sourceTypes`, `modules`, `segments`, `from`,
`to` (ISO date-time, half-open range). Planner filters are merged with UI filters, with UI values
winning; `appliedFilters` is always returned. If the planner request or validation fails, the route
records `planner` in `degraded` and uses a keyword fallback: `decision` for questions containing
`decision`, `decided`, `postponed`, `approved` or `rejected`, otherwise `rag`. A `sql`/`hybrid` plan
with no `querySpecs` also falls back, without adding a degraded marker.

Response shape (also the `done` SSE payload):

```json
{
  "runId": "uuid",
  "route": "hybrid",
  "status": "answered",
  "degraded": [],
  "blocks": [
    { "type": "finding", "text": "...", "citations": ["S1", "Q1"] },
    { "type": "recommendation", "text": "...", "citations": ["S2"] }
  ],
  "evidence": [
    {
      "ref": "S1",
      "documentId": "uuid",
      "sourceType": "support_ticket",
      "externalId": "TKT-1024",
      "title": "...",
      "occurredAt": "2026-09-12T00:00:00.000Z",
      "snippet": "..."
    }
  ],
  "results": [{ "ref": "Q1", "columns": ["month", "value"], "rows": [["2026-09", 41]] }],
  "appliedFilters": {}
}
```

- `status`: `answered | partial | insufficient_evidence | evidence_only`.
- `degraded` can contain `planner`, `vector` and `llm`. A failed query embed skips only the vector list
  and marks `vector`; text and identifier retrieval still run using the plan keywords. A planner
  fallback is not repeated if the fallback route itself cannot answer data.
- `blocks`: `finding`, `recommendation` or `caveat`; non-caveat blocks must cite an existing `S*`/`Q*`
  ref. Unknown refs are removed. Non-caveat blocks left without a citation are dropped and the status
  becomes `partial`. Claim verification only proves the ref exists, not that the text supports it.
- RRF retrieval uses `plan.keywords` for text and identifier search and the original question for the
  vector query; `/query` does not rerank.
- If no evidence and no SQL results are produced, the route returns `insufficient_evidence` with a
  caveat and does not call the answer model.
- If answer generation or validation fails, the route returns `evidence_only`, adds `llm` to
  `degraded`, and returns the evidence and results with `blocks: []`.

Streaming: send `Accept: text/event-stream`. When the LLM client supports streaming (both built-in
providers do), the response is `text/event-stream` with:

1. `event: meta` - `{ runId, route, evidence, results, appliedFilters }`
2. `event: token` - JSON-encoded text fragment (tokens are model output tokens, not parsed JSON blocks;
   the complete streamed JSON is validated after the last token)
3. `event: done` - the full response shape above

The decision route always returns JSON, even with the SSE header. Streaming failures produce a `done`
event with `status: evidence_only`.

### Decision route response

When the planner selects `decision`, the API looks up the newest matching visible decision by terms
from `featureKey` and the question, then returns:

```json
{
  "runId": "uuid",
  "route": "decision",
  "status": "answered",
  "degraded": [],
  "blocks": [],
  "evidence": [{ "ref": "S1", "sourceType": "decision_record", "externalId": "DEC-BULK-EXPORT", "...": "..." }],
  "results": [],
  "appliedFilters": {},
  "decision": {
    "originalRequest": "Bulk export capacity",
    "decision": "postponed",
    "reason": "Queue capacity is constrained.",
    "evidence": ["S1", "S2"],
    "relatedFeedback": [{ "ref": "S2", "documentId": "uuid", "externalId": "FB-...", "title": "...", "occurredAt": "...", "snippet": "..." }],
    "constraintStillRelevant": "unknown"
  }
}
```

`evidence` contains the decision record (`S1`) followed by up to 10 non-restricted feedback documents
whose body matches a search term and whose `occurredAt <= decidedAt`. `decision` is `null` with status
`insufficient_evidence` when no decision matches. `constraintStillRelevant` is currently always
`unknown`; no later-evidence check is performed. The `decisionPrompt` template is not called by this
route.

### Query trace

`GET /query-runs/:id` returns the stored `query_runs` row. It records the plan, retrieved evidence,
answer (or decision response), status, degraded flag, total latency, and for non-streaming LLM
answers the token counts, model and `promptVersion: answer-v1`. Streaming completions and planner
calls do not populate token/cost fields; `sqlResults` is not populated today.

## POST /search

```json
{
  "query": "ERR_NOTIFICATION_402",
  "mode": "hybrid_rerank",
  "filters": { "sourceTypes": ["support_ticket"], "modules": ["notifications"] }
}
```

`query` is 1-2000 characters. `mode` defaults to `hybrid` and is one of `vector`, `text`, `hybrid`,
`hybrid_rerank`. Response:

```json
{ "mode": "hybrid_rerank", "degraded": [], "results": [], "appliedFilters": { "modules": ["notifications"] } }
```

Each result is a context evidence item with `ref`, `chunkId`, `documentId`, `sourceType`,
`externalId`, `title`, `occurredAt`, `text`, `score`, `tokenCount` and optional `matchCount`.
Embedding is attempted for every request; failure adds `vector` to `degraded` and leaves the vector
list empty. `hybrid_rerank` calls the ML reranker; failure adds `rerank` and keeps RRF order with no
threshold filtering. The default rerank threshold (`0.2`) is applied only when rerank scores are
present. Context selection keeps at most 2 chunks per document, collapses identical text (recording
`matchCount`), stops at 10 items or the 3500-word budget, and assigns `S1..Sn`. `/search` never uses
the LLM.

## POST /embeddings

A scoped endpoint for inspecting embedding output in the web app. Any workspace role can call it.

```json
{ "texts": ["Notification delivery failed for enterprise customers.", "Customers want fewer alerts."] }
```

`texts` is 1-16 non-empty strings, each up to 2000 characters. The API calls the configured embedding
provider for the workspace and returns the raw vectors plus pairwise cosine similarity:

```json
{
  "model": "nomic-embed-text",
  "dimensions": 768,
  "items": [{ "text": "Notification delivery failed for enterprise customers.", "vector": [0.0123], "norm": 1.024 }],
  "similarities": [[1, 0.7214], [0.7214, 1]]
}
```

Vectors are not truncated in the response; `similarities[i][j]` is the cosine similarity between
items `i` and `j`, rounded to 4 decimal places. A provider error or inconsistent vector lengths return
`503 EMBEDDING_UNAVAILABLE`. Invalid input returns `400 INVALID_INPUT`. Logs include only the model,
dimension and text count, never the text or vector values.

## ML service (internal only)

The FastAPI service in `services/ml` exposes deterministic fallback/auxiliary endpoints. When
`EMBEDDING_PROVIDER=ollama` (default), the API and worker call Ollama `/api/embed` directly for
embeddings and use this service only for tokenization, reranking (in `/search`) and PDF extraction.

| Method | Path | Body -> result |
|---|---|---|
| GET | `/health` | `{ "status": "ok" }` |
| POST | `/embed` | `{ texts (max 64), kind }` -> `{ vectors, model: "deterministic-768" }`; hash-based 768-d vectors, not semantic |
| POST | `/tokenize` | `{ texts }` -> `{ counts }`; whitespace-delimited word counts |
| POST | `/rerank` | `{ query, passages (max 50) }` -> `{ scores }`; lexical word-overlap fraction in 0..1, not a cross-encoder |
| POST | `/pdf/text` | multipart `file` -> `{ pages: string[] }`; pypdf extraction, rejects files over 200 pages with 413, falls back to latin1 text cleanup when extraction fails |

There is no `/cluster` endpoint; clustering is TypeScript code in `packages/core`.

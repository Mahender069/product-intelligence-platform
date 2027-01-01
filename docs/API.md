# API

Base `/api/v1`. JSON. Auth is a JWT in an httpOnly, SameSite=Lax cookie. Mutating requests require
`X-Requested-With: web`. Errors: `{ "error": { "code", "message", "details?" } }`.
Lists use `?cursor=&limit=` (max 100). The active workspace comes from `X-Workspace-Id` and is
checked against membership.

## Public API
| Method | Path | Role | Notes |
|---|---|---|---|
| POST | /auth/register, /auth/login, /auth/logout | public | rate limited |
| GET | /auth/me | any | user and memberships |
| POST | /workspaces | any | creator becomes admin |
| PUT | /workspaces/current/members | admin | add or change role |
| POST | /customers/import | pm | CSV, max 10k rows, synchronous |
| POST | /sources/:sourceType/imports | pm | multipart `file`; returns 202 `{jobId}` |
| GET | /jobs, /jobs/:id | pm | status and counts |
| GET | /jobs/:id/events | pm | SSE progress |
| POST | /cluster-runs | pm | Start a tenant-scoped cluster snapshot |
| GET | /clusters | any | Latest completed clusters |
| PATCH | /clusters/:id | pm | Human rename (1-6 words) |
| POST | /clusters/:id/merge | pm | Merge into targetClusterId |
| POST | /clusters/:id/members/:documentId/move | pm | Move into targetClusterId |
| POST | /enrichment-reports | pm | Save exactly 200 hand labels and metrics |
| GET | /enrichment-reports | any | Saved enrichment reports |
| GET | /jobs/:id/errors | pm | failed items |
| POST | /jobs/:id/retry | pm | failed items only |
| GET | /documents, /documents/:id | any | role visibility applied |
| PATCH | /documents/:id/metadata | pm | sets source `human` |
| POST | /search | any | retrieval only, with scores |
| POST | /query | any | full answer |
| GET | /query-runs/:id | owner, admin | trace; re-checks document visibility |
| POST | /cluster-runs | pm | 202 |
| GET | /clusters | any | latest completed run |
| PATCH | /clusters/:id | pm | rename, merge, move members |
| GET | /decisions | any | filter by feature, status |

Decision queries return `decision` with `originalRequest`, `decision`, `reason`, `evidence`,
`relatedFeedback`, and `constraintStillRelevant`. The latter is `unknown` unless later evidence
explicitly supports a different value.

## POST /query
Send `Accept: text/event-stream` to receive `meta`, incremental `token`, and final `done` SSE events. The final `done` payload has the same shape as the JSON response. Without that header, the endpoint returns completed JSON for compatibility.
```json
{ "question": "Why are customers unhappy with notifications?",
  "filters": { "segments": ["enterprise"], "from": "2026-09-01", "to": "2026-11-01" } }
```
```json
{ "runId": "uuid", "route": "hybrid", "status": "answered", "degraded": [],
  "blocks": [ { "type": "finding", "text": "...", "citations": ["S1", "Q1"] },
              { "type": "recommendation", "text": "...", "citations": ["S2"] } ],
  "evidence": [ { "ref": "S1", "documentId": "uuid", "sourceType": "support_ticket",
                  "externalId": "TKT-1024", "title": "...", "occurredAt": "...", "snippet": "..." } ],
  "results": [ { "ref": "Q1", "columns": ["month", "count"], "rows": [["2026-09", 41]] } ],
  "appliedFilters": {} }
```
`status`: `answered | partial | insufficient_evidence | evidence_only`.
UI filters override planner filters. Always show `appliedFilters`.

## POST /search
```json
{ "query": "ERR_NOTIFICATION_402", "mode": "hybrid_rerank",
  "filters": { "sourceTypes": ["support_ticket"], "modules": ["notifications"] } }
```
`mode` is one of `vector`, `text`, `hybrid`, or `hybrid_rerank`. The response contains `results` with
`ref`, chunk/document identifiers, text, score, and `appliedFilters`. `degraded` lists `vector` or
`rerank` when the ML service is unavailable; a reranker outage returns the deterministic RRF results.

## ML service (internal only)
| Method | Path | Body -> result |
|---|---|---|
| GET | /health | ready once models are loaded |
| POST | /embed | {texts (max 64), kind} -> {vectors, model} |
| POST | /tokenize | {texts} -> {counts} |
| POST | /rerank | {query, passages (max 50)} -> {scores in 0..1} |
| POST | /cluster | {ids, vectors, params} -> {assignments, noise} |
| POST | /pdf/text | multipart -> {pages: [string]} |

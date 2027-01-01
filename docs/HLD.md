# High level design

## Modules (`packages/core/src`)

The core package is flat files, not subdirectories.

| Module | Responsibility | Used by |
|---|---|---|
| `ingestion.ts` | CSV/JSON/Markdown parsing, source normalizers, content hashes, identifiers, chunking | API/customers import, worker, seed-adjacent tests |
| `retrieval.ts` | RRF fusion, mode selection, context building/dedup/limits | API search/query, eval script |
| `analytics.ts` | `QuerySpec` validation (shared schema), SQL compilation with scope/filter predicates | analytics repository |
| `llm.ts` | Prompt templates (`planner-v1`, `answer-v1`, `decision-v1`), plan/answer validation, citation verification, OpenAI-compatible and native Ollama chat clients, `FakeLlm` | API, evals, tests |
| `ml.ts` | HTTP client for ML service, Ollama direct embedding client, deterministic-768 fallback client | API, worker, tests |
| `enrichment.ts` | `enrich-v1` prompt and deterministic keyword classifier | Phase 9 repository |
| `clustering.ts` | Cosine-threshold greedy clustering with disjoint membership | Phase 9 repository |
| `auth.ts` | Argon2id password hashing and JWT session sign/verify (`jose`) | API auth, tests |

Query orchestration, including the decision route response and SSE handling, currently lives in
`apps/api/src/routes/search.ts`; there is no separate `packages/core/src/query` module.

Other packages:

- `packages/db/src/repositories/*`: auth, workspace, customer, ingestion, retrieval, analytics,
  query runs, Phase 9 clusters/reports, decisions. All SQL is parameterized raw SQL or Prisma.
- `packages/shared/src/*`: Zod schemas and types for config, auth, ingestion/retrieval and
  query/analytics/decision messages, plus env loading (`env.ts`) and pino logging (`logger.ts`).
- `apps/worker`: ingestion and phase-9 consumers plus outbox relay.
- `services/ml`: FastAPI endpoints listed in `API.md`.

## Two write and read paths

**Write**: upload -> `ingestion_jobs` + outbox `ingest.parse` -> worker parse -> `job_items` +
outbox `ingest.process` (batches of 50) -> worker process normalizes, chunks, embeds and upserts
document/chunks -> optional outbox `ingest.enrich` -> worker keyword enrichment. Cluster runs are
queued via outbox `cluster.run`.

**Read**: question -> planner (LLM + Zod, fallback keywords) -> route -> (hybrid retrieval and/or
compiled SQL and/or decision lookup) -> evidence context + result tables -> answer LLM (JSON, or
streamed token stream) -> citation check -> response + `query_runs` trace.

## Routes

| Route | Example | Data path |
|---|---|---|
| `rag` | What are customers saying about payments? | hybrid retrieval (vector + full-text + identifiers, RRF) |
| `sql` | How many payment complaints occurred? | analytics repository (parameterized compiled SQL) |
| `hybrid` | Why are payment complaints rising? | retrieval + analytics |
| `decision` | Why was bulk export postponed? | decision lookup + related feedback, structured response |

## Multi-tenancy

Shared tables with `workspace_id`. A `Scope { workspaceId, userId, role }` is built from the session
cookie and `X-Workspace-Id` membership lookup. Every repository query receives the scope; workspace
ids are never accepted from request bodies. Visibility (`restricted = false` for viewers) is added
inside retrieval, analytics, decision and cluster SQL before ranking/aggregation.

Current limits:

- The web client is a single React page focused on login/registration, workspace setup and
  selection, sign out, source import and Ask/trace; it does not expose cluster, enrichment-report,
  customer-import, decision-list or document-metadata screens.
- API rate limits are per-process memory. Multiple API instances would each have their own budget.
- The worker runs an in-process outbox relay (single active poll loop per worker); multiple workers
  can relay safely through `FOR UPDATE SKIP LOCKED`, with at-least-once publishing.

## Scaling notes

API and worker processes are stateless and can scale horizontally. PostgreSQL/pgvector is the
durable bottleneck; start with the existing HNSW/full-text indexes and revisit only when measurements
show a problem. The only load measurement is retrieval-only (`pnpm load:test`, 10k documents, 100
queries, p50 165.5 ms / p95 284.4 ms on the local machine). Public deployment and distributed rate
limiting are not implemented.

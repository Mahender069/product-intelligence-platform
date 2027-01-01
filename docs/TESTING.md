# Testing

## Current commands and suites

| Level | Command | Current coverage |
|---|---|---|
| Unit | `pnpm test` (`vitest run`) | 36 tests pass and 3 PostgreSQL integration tests are skipped when `DATABASE_URL` is unset. Covers auth/scope, CSRF/rate limit, config, env loading, request logging, health/readiness, retrieval/RRF/context, citations and fallbacks, analytics SQL compiler/planner fallback, ingestion parsing/chunk limits/hashes, keyword enrichment, greedy clustering, provider adapters/streaming, and API query/search/decision routes with fakes. No network or containers. |
| Integration | `pnpm test:int` (loads `.env` with `--env-file-if-exists`, or export `DATABASE_URL` first) | 3 tests against a real migrated, seeded PostgreSQL database: tenant/role-scoped vector/text/identifier search with a restricted document, seeded decision lookup, and 1,000-row ticket ingestion/re-import/bad-row isolation. Retrieval and decision tests expect the seeded `ProjectFlow Demo` workspace. No Testcontainers. |
| ML | `cd services/ml && python -m pytest` | 1 test: FastAPI `/health` returns `{status: "ok"}`. Embed/tokenize/rerank/PDF endpoints are not covered by pytest assertions. |
| E2E | `pnpm test:e2e` | 2 Playwright tests run against Vite on `127.0.0.1:4173` and mock all API routes: login -> import progress -> ask -> citation drawer -> trace, and register -> create workspace -> ask. They do not exercise the real API, ML, worker or database. |
| Evals | `pnpm eval:retrieval`, `pnpm eval:retrieval:check`, `pnpm eval:answers`, `pnpm eval:enrichment` | See `EVALUATION.md`. Retrieval needs a seeded database; answers is a deterministic smoke test; enrichment mutates the database. |

`pnpm test` includes `packages/**/*.integration.test.ts` files and reports their tests as skipped
when no `DATABASE_URL` is present. `pnpm test:int` selects only those integration files. Unit tests
use `FakeLlm`/`FakeMl` or mocked `fetch`; no paid API is called.

A real-browser smoke check was also run against the compiled API and web preview: register (`201`),
create workspace (`201`), authenticated `/auth/me` (`200`) and cleanup of the temporary account were
verified. That check is not automated in the repository; see `result/test-results.md` for the latest
recorded run.

## Coverage against the intended failure matrix

Implemented and automated:

- User A cannot reach workspace B through `requireScope`; viewer role excludes restricted
  documents in retrieval SQL; analytics compiler unit tests assert workspace and visibility
  predicates; decisions and cluster/report repositories carry workspace/role checks.
- A reranker outage returns RRF evidence with `degraded: ["rerank"]`; an LLM outage returns
  `evidence_only`; unknown citations are removed and citation-less factual blocks make the answer
  `partial`; planner errors fall back deterministically.
- 1,000-row ticket processing, idempotent re-import, and a bad row failing alone while the job ends
  `completed_with_errors`.
- Ingestion parsing for all connectors, chunk limits, duplicate hashes, identifier extraction,
  keyword enrichment escaping/null handling, greedy disjoint clustering, provider request shapes
  (native Ollama JSON/streaming, hosted API-key requirement).
- Env lookup/precedence/relative upload-dir resolution and API request logging with request ids and
  cookie omission.
- Web registration, workspace creation, login, workspace selection and sign out are present in the
  client; Playwright covers the mocked login and registration happy paths.

Not currently automated (documented as intended or manual checks only):

- Worker kill/restart recovery, concurrent final-batch races, outbox publishing across a RabbitMQ
  outage, and process retry/DLQ transitions.
- Changed-document chunk replacement while preserving human metadata; selective-filter HNSW recall;
  SQL-injection payloads in every filter; unknown-job SSE/error paths.
- Analytics integration tests against PostgreSQL, API HTTP integration tests with real auth
  cookies/CSRF, cluster edit/merge/move and enrichment report HTTP routes, and logout.
- ML endpoint tests for tokenize/embed/rerank/PDF, including the 200-page limit and extraction
  fallback.
- Real-browser E2E against the live API (Playwright mocks every API response), resumable session
  expiry/refresh testing, and load/performance tests at the HTTP layer.
- Live Gemini/Grok calls (no credentials were supplied); only their request construction and
  config validation are tested.

## Conventions

Write a failing test before fixing a bug. No sleeps in tests; wait on conditions. Unit tests must not
call paid APIs or require containers. Integration tests that depend on the seeded dataset should
state that prerequisite. Record command output in `result/test-results.md` after rerunning.

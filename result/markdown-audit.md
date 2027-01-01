# Markdown implementation audit

Generated 2027-01-01 from the current `feat/phase11-hardening-deploy` working tree. This audit
covers the project's Markdown files outside `node_modules`, `.git`, and caches. Dependency/vendor
Markdown was excluded because it describes third-party packages, not this product.

## Overall result

The implementation covers Phases 0-10 and the non-deployment, non-observability portion of Phase
11, including the follow-up `.env` loader, structured logging and complete web login/register/sign
out flow. Evidence was refreshed after those changes:

- `pnpm lint`, `pnpm typecheck`, `pnpm test` (36 passed, 3 integration skipped), `pnpm test:int`
  (3 passed), ML pytest (1 passed), and `pnpm test:e2e` (2 passed) all succeeded.
- A fresh temporary database applied all 4 migrations, seeded 200 customers and 2,003 documents,
  and verified the seeded demo password. The temporary database was dropped afterward.
- Live compiled API checks verified `/health`, seeded demo login (`200`, `ProjectFlow Demo`
  membership), register -> workspace -> `/auth/me` (`201`, `201`, `200`), logout (`204`), and
  post-logout `/auth/me` (`401`). Temporary users/workspaces were removed.
- API, Vite (`:5173`), ML (`:8000`) and Compose support services were running at the end of the
  audit. `pnpm audit --prod --audit-level high` exited successfully with 1 low and 5 moderate
  vulnerabilities.

Known incomplete or caveated areas (also recorded in the owner docs):

- Public production deployment, DNS/TLS, production secrets, proxy hardening and production
  observability remain deferred.
- Phase 5 labels all carry `reviewed: true`, but independent human-review provenance is not
  evidenced in the repository. Phase 9's enrichment report compares the keyword classifier with
  rule-generated labels, not independent hand labels. The committed retrieval baseline also uses
  deterministic-768 query vectors; the current local database contains `nomic-embed-text` vectors,
  so reseed before reproducing retrieval numbers.
- Playwright still mocks all API routes. The verified live auth flow used HTTP/API calls, not a
  real-browser automation run. The committed login screenshot is from an earlier preview.
- Automated coverage does not include worker-kill recovery, RabbitMQ outage/retry/DLQ transitions,
  changed-document metadata preservation, API HTTP integration with real auth/CSRF, cluster edit
  HTTP routes, ML endpoint edge cases beyond `/health`, live Gemini/Grok calls or HTTP-layer load.
- The web UI has no cluster, enrichment-report, customer-import, decision-list or document-metadata
  screens. Rate limits are in-memory per process; there is no persistent audit log, metrics,
  tracing or alerting. Redis is checked by `/ready` but unused on request paths.
- `pnpm eval:answers` is a two-case deterministic smoke test, not an LLM benchmark. The load test
  measures repository retrieval with synthetic vectors, not API/LLM concurrency.

## File-by-file findings

| Markdown file | Status | What was checked / evidence |
|---|---|---|
| `AGENTS.md` | Accurate | Stack, commands, boundaries, scoping/Zod/outbox/logging rules and definition of done match the changed code and docs. Historical process instructions are guidance only. |
| `CLAUDE.md` | Accurate | Repository instruction pointer only. |
| `DOCS.md` | Accurate | Documentation map points to existing owner files. |
| `README.md` | Accurate (deployment excluded) | Quick start, automatic `.env` loading, seeded local demo credentials, registration flow, commands, measured retrieval/load evidence and limitations match implementation/reports. Public deployment is explicitly not claimed. |
| `PROGRESS.md` | Accurate with caveats | Phase statuses, caveat notes, historical handoff log and latest env/logging/auth follow-up match the implementation and test evidence. |
| `docs/PRD.md` | Accurate for scope | Problem, roles, five sources, questions and targets match implemented scope; role wording no longer claims unsupported metadata editing. Targets are goals, not measured claims. |
| `docs/ARCHITECTURE.md` | Accurate | Components, boundaries, failure behavior and web/auth responsibilities match the source tree; deployment remains unverified. |
| `docs/HLD.md` | Accurate | Core/shared/worker/repository modules, read/write paths, routes, isolation and scaling limits match current source. |
| `docs/LLD.md` | Accurate for implemented paths | Types, errors, chunking, retrieval/RRF/context, citations, analytics, decisions and clustering match code and tests. |
| `docs/FLOW.md` | Accurate for implemented paths | Sequence diagrams match request, ingestion, retry, query and auth paths in source; no claim of unrun operational tests. |
| `docs/API.md` | Accurate | Registered routes, auth/session behavior, `X-Request-Id`, rate limits, health/readiness, ingestion/query/search/Phase 9/decision contracts and ML endpoints match route code and tests. No non-existent document routes are documented. |
| `docs/DATABASE.md` | Accurate | Schema, four migrations, pgvector/tsvector/raw-SQL indexes, query/SQL caveats and migration constraints match Prisma and migrations. |
| `docs/DATA.md` | Accurate | Generator counts/contents, seed reset behavior, loginable seeded demo account, fresh-demo caveat and embedding backfill match `data/generator` and `scripts`. |
| `docs/INGESTION.md` | Accurate | Five source formats, queue names/retry/DLQ rules, idempotency, upload caps, `config.UPLOAD_DIR` resolution, enrichment/clustering behavior and known limits match worker/core code. |
| `docs/RETRIEVAL.md` | Accurate | Scoped vector/text/identifier retrieval, RRF, lexical reranker degradation, QuerySpec compilation, routing, analytics, decision handling and context limits match core/repository code. |
| `docs/PROMPTS.md` | Accurate | Versioned prompt boundaries, schemas, escaping/citation rules and the "not called" notes for enrichment/decision prompt templates match core code. |
| `docs/EVALUATION.md` | Accurate with caveats | Dataset counts, committed metrics, gate behavior, deterministic answer smoke test, rule-generated enrichment labels, load scope and dependency audit match reports/scripts. Reproducibility and label-provenance limitations are explicit. |
| `docs/TESTING.md` | Accurate | Current suites/commands, 36/3 unit counts, 3 integration tests, 1 ML test, 2 mocked E2E tests, implemented coverage and missing failure-injection/real-browser coverage match this run. |
| `docs/SECURITY.md` | Accurate | Auth/password/cookie rules, roles, scoping, CSRF, headers, in-memory limits, upload caps, env loading, pino redaction/request logging and remaining production gaps match code. |
| `docs/DEPLOYMENT.md` | Accurate for local shape (production deferred) | Compose tags, `.env` discovery/precedence, local demo credentials, production checklist, logging/observability limits and CI behavior match repository files. |
| `docs/CONVENTIONS.md` | Accurate | Strict TS, layering, Zod, logger/env usage, injected fakes, algorithm constants, Python style, tests and commit conventions match repo configuration and code. |
| `docs/DECISIONS.md` | Accurate | Historical ADRs preserved; new records document the lexical reranker superseding cross-encoder, env loader, logging/request IDs, registration/demo login, evaluation limitations and pinned versions. |
| `docs/PHASES.md` | Accurate with open items | Checked items match implemented work; open checkboxes explicitly mark independent label review, independent hand-labelling and public deployment; status notes explain caveats. |
| `docs/FILE_STRUCTURE.md` | Accurate | Tree matches current app/package/script/test layout, including shared env/logger/tests, request logger, four migrations and documented generated/ignored paths. |
| `evals/README.md` | Accurate | Dataset counts, reviewed flags, scoring rows, baseline/gate pointers and label-provenance caveat match `EVALUATION.md` and dataset. |
| `result/test-results.md` | Accurate | Fresh command results, live API auth flow, fresh-database seed verification, running services and unverified items are recorded with caveats. |
| `result/provider-pipeline.md` | Historical, annotated | Records an earlier real Ollama pipeline run; note clarifies local chunk count later rose to 2,015 and no new live LLM call was made in the latest checks. |

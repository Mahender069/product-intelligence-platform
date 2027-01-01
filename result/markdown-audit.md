# Markdown implementation audit

Generated 2027-01-01 from the repository at the current Phase 11 branch. This audit covers all project Markdown files outside `node_modules`, `.git`, and the ML pytest cache. Dependency/vendor Markdown was excluded because it describes third-party packages, not this project.

## Overall result

The implemented application covers Phases 0–10 and the non-deployment portion of Phase 11. The main evidence is the source tree, the committed evaluation reports, the PostgreSQL integration suite, and the passing unit/ML/browser test commands recorded in `test-results.md`.

The following documented items remain incomplete or are only partially verified:

- Public production deployment, clean public-browser access, DNS/TLS, credentials, and production observability remain deferred by request.
- The browser acceptance test is mocked; the live frontend was reachable, but the API and ML services were not running during this audit, so real-browser authentication and API wiring were not proven.
- The Markdown test plan lists additional failure-injection/load cases beyond the tests currently present. The existing integration coverage proves the 1,000-row/re-import/bad-row scenario and the retrieval/decision scope cases, not every listed operational failure case.
- Redis and RabbitMQ are in Compose, and RabbitMQ is used by the worker/outbox path. This audit did not start the full application Compose stack, so readiness of every dependency was not re-proven in this run.

## File-by-file findings

| Markdown file | Status | What was checked / evidence |
|---|---|---|
| `AGENTS.md` | Verified as guidance; mixed as acceptance | The stated stack, boundaries, strict checks, tenant/role scoping, Zod validation, raw-document preservation, outbox/idempotency rules, and required commands match the implemented layout. Its “show command output” and focused-commit requirements are process instructions, not runtime features. |
| `CLAUDE.md` | Verified | Contains only the repository instruction pointer; no separate product feature claim. |
| `DOCS.md` | Verified | Documentation map points to the project docs that exist. |
| `README.md` | Partial | Quick start, architecture, Phase 11 hardening, load numbers, and committed report references exist. Public deployment is explicitly not complete and is excluded from this run. |
| `PROGRESS.md` | Verified with current caveat | Phases 0–10 are recorded complete and Phase 11 is in progress. The handoff log matches the implementation and reports. |
| `docs/PHASES.md` | Partial | Phase 0–10 acceptance items are implemented and supported by tests/reports. Phase 11 deployment acceptance remains open. The historical checkboxes for completed phases were not uniformly changed to `[x]`, so checkbox state is not a reliable implementation status by itself. |
| `docs/API.md` | Mostly verified | Health/readiness, auth, workspace, ingestion/jobs/SSE, search, query/query-runs, Phase 9 routes, and decision routes are registered. API prose for any endpoint not registered in `apps/api/src/app.ts` should be treated as design intent; no standalone `/documents` route is registered. |
| `docs/ARCHITECTURE.md` | Mostly verified | API/worker/ML/web/package boundaries and failure behavior match the source tree. Full operational deployment behavior was not re-run. |
| `docs/CONVENTIONS.md` | Verified by inspection | Naming, layering, validation, error, and testing conventions match the TypeScript package structure and existing tests. |
| `docs/DATA.md` | Verified | Synthetic ProjectFlow generator/seed and planted stories are implemented; Phase 3 seed checks recorded 2,003 chunks and the current database is migration-ready. |
| `docs/DATABASE.md` | Verified | Prisma schema plus raw vector/full-text/index migration are present; current PostgreSQL reports three migrations and “Database schema is up to date.” |
| `docs/DECISIONS.md` | Verified | ADR/version pins are present and match package manifests; no second vector database or prohibited framework was added. |
| `docs/DEPLOYMENT.md` | Deferred | Local/production deployment instructions exist, but public deployment was intentionally not attempted. |
| `docs/EVALUATION.md` | Mostly verified | Retrieval and answer evaluation scripts/reports exist, including the committed Phase 9 enrichment and Phase 11 load/audit reports. Not every operational metric or failure-injection case is exercised by the current test run. |
| `docs/FILE_STRUCTURE.md` | Mostly verified | The major apps/packages/services/scripts layout exists. Treat individual example paths as structural guidance; route registration is the source of truth. |
| `docs/FLOW.md` | Mostly verified | Ingestion, question answering, job states, and retry flows are represented in repository/core/route code. Live queue execution was not re-run because the full app services were not started for this audit. |
| `docs/HLD.md` | Mostly verified | Core modules, read/write paths, routes, tenant isolation, and scaling notes correspond to the source. Production scaling/deployment remains unverified. |
| `docs/INGESTION.md` | Mostly verified | Five source types, queues/outbox, idempotency, raw preservation, enrichment events, and job progress/retry code exist. RabbitMQ worker execution was not started in this run. |
| `docs/LLD.md` | Verified for implemented paths | Shared types, errors, deduplication, chunking, identifiers, RRF, context limits, citation checks, job finalization, outbox, dates, and clustering have corresponding code/tests. |
| `docs/PRD.md` | Mostly verified | The PM research-assistant scope, five synthetic sources, cited evidence, analytics, decisions, enrichment, and clustering are implemented. Product claims requiring a public demo are deferred with deployment. |
| `docs/PROMPTS.md` | Verified | Planner, answer, enrichment, cluster-label, decision, and evaluation prompt boundaries are represented by the LLM/core code; fake clients are used in tests. |
| `docs/RETRIEVAL.md` | Verified for implemented behavior | Tenant/role-scoped vector/text/identifier retrieval, RRF, rerank fallback, QuerySpec compilation, routing, analytics, and decision handling have source and tests. |
| `docs/SECURITY.md` | Mostly verified | Tenant/role SQL predicates, parameterized queries, Zod validation, raw preservation, rate limits, secure production cookies, security headers, upload/PDF caps, and dependency audit gate exist. Distributed rate-limit behavior and production secret/edge configuration were not verified here. |
| `docs/TESTING.md` | Partial | Unit, PostgreSQL integration, ML pytest, and mocked Playwright acceptance tests pass. The document’s broader must-have matrix includes scenarios that are not all represented as automated tests, especially worker-kill/recovery and complete dependency-outage testing. |
| `evals/README.md` | Verified | Retrieval label/evaluation rules and the reviewed dataset/report workflow are present; the committed reports are the artifacts referenced by the evaluation docs. |

## Important feature conclusions

- Phase 9 enrichment and clustering are implemented, including source-safe updates, human label carry-forward, cluster rename/merge/member move, and the saved 200-item report.
- Phase 10 decisions are implemented with tenant/role scoping, evidence and related feedback, and conservative `constraintStillRelevant` handling.
- Phase 11 hardening and measured load reporting are implemented. Deployment is the only intentionally deferred Phase 11 area.
- No project Markdown file is empty; the relevant question is implementation parity, not zero-byte-file discovery.

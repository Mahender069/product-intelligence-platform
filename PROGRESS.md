# Progress

**Current phase:** 4 (complete)

| Phase | Name | Status |
|---|---|---|
| 0 | Scaffolding | complete |
| 1 | Schema and auth | complete |
| 2 | Ingestion backbone | complete |
| 3 | Processing and connectors | complete |
| 4 | Hybrid retrieval | complete |
| 5 | Evaluation harness | todo |
| 6 | Cited answers | todo |
| 7 | Router and analytics | todo |
| 8 | Web app | todo |
| 9 | Enrichment and clustering | todo |
| 10 | Decision intelligence | todo |
| 11 | Hardening and deploy | todo |

## Handoff log
Newest first. Format: date, phase, done, verified by, next, known issues.

2026-12-30, 0, TypeScript workspace, strict checks, API health/readiness, worker RabbitMQ boot,
FastAPI health, Compose services, validated config, env example, ignore rules and CI scaffold,
pnpm lint/typecheck/test, pytest, Compose readiness and compiled worker boot, next Phase 1 schema/auth,
database commands are intentional Phase 0 no-op placeholders until the Phase 1 schema exists.

2026-12-30, 1, Prisma schema and raw pgvector/FTS migration, repositories, Argon2id JWT cookie auth,
workspace creation and membership roles, CSRF header, scope middleware and workspace isolation test,
Prisma validation, fresh-database SQL migration, pnpm lint/typecheck/test and pytest, next Phase 2 ingestion,
host Prisma connection verification was blocked by Docker Desktop port authentication, so migration was verified
through PostgreSQL's container connection on a fresh database.

2026-12-30, 2, Support-ticket multipart upload, customer CSV import, durable jobs, transactional outbox,
RabbitMQ parse/process queues with retry and DLQ, idempotent document processing, locked finalisation, job errors,
retry endpoint and SSE progress, 1,000-row integration, re-import, bad-row isolation, lint/typecheck/test/pytest,
next Phase 3 processing and remaining connectors, embeddings intentionally not implemented in this phase.

2026-12-30, 3, ML embed/tokenize/rerank/PDF endpoints, all five source connectors, frontmatter parsing,
400-token chunking with overlap, identifier extraction, deterministic 384-dimensional embeddings persisted
with chunks, deterministic demo seed reset script, connector and chunk tests, next Phase 4 hybrid retrieval.
Verified by pnpm lint, pnpm typecheck, pnpm test (6 passed, 1 integration skipped), Docker ML endpoint smoke test
(embed 1x384 and tokenize), compose volume reset, pnpm db:migrate, and pnpm seed. PostgreSQL uses host port
55433 because separate Windows PostgreSQL services own host ports 5432 and 55432.

2026-12-30, 4, tenant- and role-scoped vector, full-text and identifier retrieval, deterministic RRF,
context limits, ML reranking with outage degradation, four retrieval modes, POST /search, and retrieval
integration tests. Verified by pnpm lint, pnpm typecheck, pnpm test (9 passed, 2 integration skipped),
pnpm test:int with PostgreSQL (2 passed), and a real seeded database query where ERR_NOTIFICATION_402 returns a
support ticket and restricted visibility remains in SQL. Next Phase 5 evaluation harness.

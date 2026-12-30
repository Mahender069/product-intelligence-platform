# Progress

**Current phase:** 3 (complete)

| Phase | Name | Status |
|---|---|---|
| 0 | Scaffolding | complete |
| 1 | Schema and auth | complete |
| 2 | Ingestion backbone | complete |
| 3 | Processing and connectors | complete |
| 4 | Hybrid retrieval | todo |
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

2026-12-30, 3 follow-up, worker now calls ML `/tokenize` and `/embed`, PDF imports call `/pdf/text` and retain
form metadata, job metadata migration added, pypdf extraction added, and the generator produces 200 customers,
1,500 tickets, 500 feedback records and three long-form records. Verified by pnpm lint, pnpm typecheck,
pnpm test (7 passed, 1 integration skipped), rebuilt ML container smoke tests, pnpm db:migrate (2 migrations,
no pending migrations), pnpm seed, and database checks showing 2,003 chunks, zero documents without chunks,
zero null embeddings, and max token_count 16. PostgreSQL uses host port 55433 because separate Windows
PostgreSQL services own host ports 5432 and 55432.

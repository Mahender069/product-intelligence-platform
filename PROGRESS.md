# Progress

**Current phase:** 11 (in progress)

| Phase | Name | Status |
|---|---|---|
| 0 | Scaffolding | complete |
| 1 | Schema and auth | complete |
| 2 | Ingestion backbone | complete |
| 3 | Processing and connectors | complete |
| 4 | Hybrid retrieval | complete |
| 5 | Evaluation harness | complete (independent label-review provenance not evidenced) |
| 6 | Cited answers | complete |
| 7 | Router and analytics | complete |
| 8 | Web app | complete |
| 9 | Enrichment and clustering | complete (report labels are rule-generated, not independently hand-labelled) |
| 10 | Decision intelligence | complete |
| 11 | Hardening and deploy | in progress |

## Handoff log
Newest first. Format: date, phase, done, verified by, next, known issues.

2027-01-02, 11, scoped `POST /embeddings` preview route returning raw vectors, L2 norms and cosine
similarities, plus web Embeddings lab with prefilled sample texts, vector bars, full-vector view and
similarity matrix; API docs updated. Verified by pnpm lint, pnpm typecheck, pnpm test (39 passed,
3 integration skipped), pnpm test:e2e (3 passed), and a live 768-d nomic-embed-text request against
the running API; API :3000, worker, web :5173 and ML :8000 running. Next: browser review of embeddings lab.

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

2026-12-31, 5, reproducible 60-question retrieval dataset (40 dev, 20 test), official document-level
Recall@5/@10, Precision@5, MRR, nDCG@10 and p50/p95 latency reporting for all four retrieval modes,
and a CI regression gate with a 0.03 Recall@10/MRR threshold. Human review completed for all 60 labels;
`pnpm eval:retrieval` wrote a complete report and `evals/baselines/retrieval.json` was established from
the reviewed run. Answerable metrics cover 39 dev and 15 test questions; the remaining reviewed rows are
unanswerable. Next Phase 6 cited answers.

2026-12-30, 3 follow-up, worker now calls ML `/tokenize` and `/embed`, PDF imports call `/pdf/text` and retain
form metadata, job metadata migration added, pypdf extraction added, and the generator produces 200 customers,
1,500 tickets, 500 feedback records and three long-form records. Verified by pnpm lint, pnpm typecheck,
pnpm test (7 passed, 1 integration skipped), rebuilt ML container smoke tests, pnpm db:migrate (2 migrations,
no pending migrations), pnpm seed, and database checks showing 2,003 chunks, zero documents without chunks,
zero null embeddings, and max token_count 16. PostgreSQL uses host port 55433 because separate Windows
PostgreSQL services own host ports 5432 and 55432.

2026-12-31, 6, generic LLM boundary and FakeLlm, versioned answer prompt with escaped untrusted evidence,
citation validation and verification, rag-only POST /query, query_runs trace and token/cost fields, visible trace
lookup, evidence-only LLM outage fallback, and answer evaluation smoke report. Verified by pnpm typecheck,
pnpm test and pnpm eval:answers. Next Phase 7 router and analytics.

2026-12-31, 7, schema-validated planner and QuerySpec, parameterized analytics compiler and repository with
tenant/role visibility, rag/sql/hybrid routing, period comparisons, latest-release windows, per-100-customer
metrics, and invalid-plan rag fallback. Verified by pnpm lint, pnpm typecheck and pnpm test (20 passed,
2 integration skipped). Next Phase 8 web app.

2027-01-01, 8, React/Vite web app with cookie login, workspace selection, source import progress, cited Ask
view, evidence source drawer, analytics result charts/tables, query trace view, loading/empty/error/degraded
states, and mocked Playwright acceptance flow. Verified by pnpm lint, pnpm typecheck, pnpm --filter @pip/web build,
pnpm test:e2e (1 passed), and pnpm test. Next Phase 9 enrichment and clustering.

2027-01-01, 9, source-safe enrichment outbox/consumer, tenant-scoped cluster snapshots with restricted-document
exclusion, human label carry-forward and cluster edit routes, plus saved 200-item enrichment/purity reports.
Database migration 0003 applied on PostgreSQL at localhost:55433. Reviewed 100 support tickets and 100 feedback
records; report saved to evals/reports/enrichment.json and enrichment_reports. Enrichment accuracy 1.0,
cluster purity 0.25 after disjoint cluster assignment correction. Verified by pnpm lint, pnpm typecheck,
pnpm test (24 passed, 2 skipped), and
rerun-safety check showing 200 reviewed categories and 2,003 source modules preserved.

2027-01-01, 10, decision-record parsing/upsert into decisions, tenant- and role-scoped decision listing,
decision query route with original request, decision, reason, cited evidence, related feedback, and conservative
constraintStillRelevant handling. Verified by pnpm lint, pnpm typecheck, pnpm test (27 passed, 3 skipped),
and PostgreSQL-backed pnpm test:int (3 passed).

2027-01-01, 11, API rate limits, production-safe cookies, security headers, PDF page cap, dependency upgrades,
high-severity audit gate, disposable 10k-document load test, committed load/audit reports, and README architecture
and measured results. Verified by pnpm lint, pnpm typecheck, pnpm test (28 passed, 3 skipped), pnpm load:test
(10,000 documents, 100 queries, 0 failures, p50 165.5 ms, p95 284.4 ms, 5.15 queries/s), and pnpm audit
--prod --audit-level high. Public deployment remains blocked pending host, DNS/TLS and credentials.

2027-01-01, 11 provider follow-up, environment-configured Gemini/Grok and native Ollama Qwen3 LLM adapters,
Ollama `nomic-embed-text` semantic embeddings, 768-dimensional migration/backfill, SSE answer streaming,
provider tests, and a real compiled-service upload -> chunk -> embedding -> streamed answer run. Verified by lint,
typecheck, unit tests (32 passed, 3 skipped), PostgreSQL integration (3 passed), ML pytest, mocked Playwright E2E,
and live Ollama RAG pipeline (2 uploaded tickets, completed job, 2 evidence hits, 49 stream tokens, answered
status). Gemini and Grok adapters are implemented but their live calls await user-provided keys.

2027-01-01, 11 env/logging/auth follow-up, `.env` loading in shared (`loadEnvironment`: nearest `.env`,
process env precedence, relative `UPLOAD_DIR` resolution), shared pino logger with redaction, API
request-ID/request/error/auth logging, worker/script logging and upload-dir fix, rewritten `.env.example`,
web registration/first-workspace/sign-out flow, login-able seeded demo user, Playwright registration test,
and refreshed documentation. Verified by `pnpm lint`, `pnpm typecheck`, unit/logging/env tests,
PostgreSQL integration, E2E, and a live register -> workspace -> `/auth/me` API flow. Public deployment,
semantic retrieval baseline confirmation after seeding, and independent human review of evaluation
labels remain open; the seeded demo password is local-demo-only.

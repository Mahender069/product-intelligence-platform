# File structure

```text
product-intelligence-platform/
|-- AGENTS.md, CLAUDE.md, DOCS.md, README.md, PROGRESS.md
|-- package.json, pnpm-workspace.yaml, pnpm-lock.yaml
|-- tsconfig.base.json, tsconfig.json, eslint.config.mjs
|-- vitest.config.ts, vitest.integration.config.ts, playwright.config.ts
|-- docker-compose.yml, .env.example
|-- .github/workflows/ci.yml
|-- apps/
|   |-- api/src/
|   |   |-- app.ts, server.ts, config.ts, dependencies.ts
|   |   |-- middleware/auth.ts, rate-limit.ts, request-logger.ts
|   |   |-- routes/auth.ts, workspaces.ts, ingestion.ts, search.ts, phase9.ts, decisions.ts
|   |   `-- app.test.ts, middleware/*.test.ts, routes/search.test.ts
|   |-- worker/src/
|   |   |-- main.ts, queue.ts
|   |   |-- outbox/relay.ts
|   |   `-- consumers/ingestion.ts, consumers/phase9.ts
|   `-- web/
|       |-- index.html, vite.config.ts
|       `-- src/App.tsx, api.ts, main.tsx, styles.css
|-- packages/
|   |-- core/src/
|   |   |-- index.ts, auth.ts, ml.ts, llm.ts
|   |   |-- analytics.ts, retrieval.ts, ingestion.ts, enrichment.ts, clustering.ts
|   |   `-- *.test.ts for each module
|   |-- shared/src/
|   |   |-- index.ts, auth.ts, config.ts, ingestion.ts, query.ts
|   |   |-- env.ts, env.test.ts, logger.ts
|   |-- db/
|   |   |-- prisma/schema.prisma
|   |   |-- prisma/migrations/{0001_phase1_schema,0002_phase3_job_metadata,
|   |   |   0003_phase9_enrichment_reports,0004_semantic_embeddings}/migration.sql
|   |   `-- src/
|   |       |-- client.ts, index.ts
|   |       `-- repositories/
|   |           |-- auth-repository.ts, workspace-repository.ts, customer-repository.ts
|   |           |-- ingestion-repository.ts, retrieval-repository.ts
|   |           |-- analytics-repository.ts, query-run-repository.ts
|   |           |-- decision-repository.ts, phase9-repository.ts
|   |           `-- *.integration.test.ts
|-- services/ml/
|   |-- app/main.py, tests/test_health.py
|   `-- pyproject.toml, Dockerfile
|-- data/generator/index.mjs
|-- scripts/
|   |-- seed.mjs, reembed.mjs, load-test.mjs
|   |-- eval-retrieval.mjs, check-retrieval-baseline.mjs
|   `-- eval-answers.mjs, eval-enrichment.mjs
|-- evals/
|   |-- README.md
|   |-- datasets/retrieval.jsonl
|   |-- baselines/retrieval.json
|   |-- enrichment-labels.jsonl
|   `-- reports/*.json (gitignored when generated except committed evidence)
|-- tests/e2e/web-app.spec.ts
|-- docs/
|   |-- ARCHITECTURE.md, HLD.md, LLD.md, FLOW.md
|   |-- API.md, DATABASE.md, DATA.md
|   |-- INGESTION.md, RETRIEVAL.md, PROMPTS.md
|   |-- EVALUATION.md, TESTING.md, SECURITY.md, DEPLOYMENT.md, FILE_STRUCTURE.md
|   `-- PHASES.md, PRD.md, CONVENTIONS.md, DECISIONS.md
`-- result/
    `-- test-results.md, provider-pipeline.md, markdown-audit.md, frontend-login.png
```

Notes:

- `packages/core/src` and `packages/shared/src` are flat; there are no feature subdirectories.
- There is no `apps/web/src/pages`, `components`, `hooks`, or router; `App.tsx` contains the whole
  client flow (login, registration, workspace setup/selection, import panel, Ask, sources and trace).
- Business logic lives in `packages/core`; `apps/*` are transport/UI only. Application code accesses
  Prisma through `packages/db`; standalone scripts may instantiate `PrismaClient` directly.
  `packages/shared` holds request/response/message schemas plus env loading, config and logging.
- Generated/runtime directories not committed: `node_modules`, `dist`, `.data/uploads`, `.env`,
  generated `evals/reports/*.json`, Playwright `test-results`/`playwright-report`, coverage.

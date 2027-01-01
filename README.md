# Product Intelligence Platform

AI research assistant for product managers. It ingests support tickets, feedback, product docs,
release notes and decision records, then answers questions with cited evidence and validated
analytics. The demo company, ProjectFlow, and every record are synthetic.

## What is implemented

- Hybrid retrieval over vector, full-text and exact identifiers, fused with RRF, with an optional
  deterministic lexical reranker and a local FastAPI ML service.
- Routing between RAG, parameterized SQL analytics, both, and decision history. The LLM emits a
  Zod-validated `QuerySpec`, never SQL.
- Asynchronous, idempotent ingestion through a transactional outbox and RabbitMQ, with retries, a
  dead-letter queue, progress SSE and raw-document preservation.
- Tenant- and role-scoped SQL before ranking or aggregation, cookie sessions, Argon2id passwords,
  fixed-window rate limits, upload limits and security headers.
- React web app: login, account registration, workspace setup/selection, imports with progress,
  streaming cited answers, source drawer, result tables/charts, query trace and sign out.
- JSON structured logging with request IDs, plus evaluation and load-test scripts.

## Requirements

- Node.js 22 and pnpm 9.15.5
- Docker Desktop / Docker Compose
- Ollama for the default chat and embedding models (`qwen3:4b` and `nomic-embed-text`); the LLM and
  embeddings can also be configured for hosted or deterministic providers. The deterministic
  fallback is for offline development/tests and is not a semantic model.

## Quick start

```powershell
copy .env.example .env
docker compose up -d
pnpm install
ollama pull qwen3:4b
ollama pull nomic-embed-text
pnpm db:migrate
pnpm seed
pnpm dev
```

Open http://localhost:5173. Sign in with the seeded local demo account
`demo@projectflow.local` / `projectflow-demo`, or choose **Create an account** to register and
create a new, empty workspace. The demo password is for the synthetic local dataset only; never
run the seed in a shared or production environment.

`.env` is loaded automatically by the API, worker and maintenance scripts; existing shell
environment variables override it. Copying `.env.example` is only needed when local defaults need
changing. See `docs/DEPLOYMENT.md` for the env details and production shape.

## Commands

| Command | Does |
|---|---|
| `docker compose up -d` | Postgres/pgvector, RabbitMQ, Redis, ML service |
| `pnpm dev` | API, worker and web development servers |
| `pnpm lint` / `pnpm typecheck` | ESLint and TypeScript project build |
| `pnpm test` | Unit tests with fakes; no network or containers |
| `pnpm test:int` | PostgreSQL integration tests (loads `.env`) |
| `pnpm test:e2e` | Mocked Playwright browser tests |
| `pnpm db:migrate` / `pnpm seed` | Apply migrations and load the synthetic demo data |
| `pnpm embeddings:backfill` | Re-embed stored chunks with the configured Ollama model |
| `pnpm eval:retrieval` / `pnpm eval:retrieval:check` | Retrieval report and regression gate |
| `pnpm eval:answers` / `pnpm eval:enrichment` | Deterministic smoke eval / enrichment report |
| `pnpm load:test` | Disposable 10k-document retrieval load test |
| `cd services/ml; python -m pytest` | ML service tests |

## Measured evidence and limits

The committed synthetic retrieval baseline (`evals/baselines/retrieval.json`) scores 60 labelled
questions across all four modes; the best test-split Recall@10 is 0.633 for hybrid. The deterministic
lexical reranker reduced quality relative to hybrid on this dataset. `pnpm eval:answers` is a
two-case citation/refusal smoke test, not an LLM benchmark, and the enrichment report uses labels
generated from the same keyword rules as the classifier, so it is not an independent accuracy
study. See `docs/EVALUATION.md`.

The reproducible load command `pnpm load:test` creates a temporary workspace with 10,000 synthetic
documents, runs 100 local repository retrieval queries, writes
`evals/reports/load-10k.json` and removes the workspace. The committed run measured p50 165.5 ms,
p95 284.4 ms, 5.15 queries/s and 0 failures. This is retrieval-only, synthetic-vector throughput,
not HTTP/API or LLM load. The production dependency audit has no high-severity findings
(`evals/reports/dependency-audit.json`).

## Architecture

```mermaid
flowchart LR
  Browser --> API[Express API]
  API --> Core[packages/core]
  API --> DB[(PostgreSQL + pgvector)]
  API --> ML[FastAPI ML service]
  API --> LLM[LLM / embedding providers]
  DB -- outbox relay --> Queue[RabbitMQ]
  Queue --> Worker[Worker consumers]
  Worker --> DB
  Worker --> ML
  Worker --> LLM
```

`apps/*` hold HTTP, queue and UI transport. Domain logic lives in `packages/core`; `packages/shared`
holds Zod schemas, env loading/config and logging; only `packages/db` accesses the database in
application code. See `docs/ARCHITECTURE.md` and the rest of `DOCS.md`.

## Not implemented yet

Public production deployment (host, DNS/TLS, production secrets and proxy), a full API/LLM load
harness, distributed rate limiting, persistent audit logging/metrics/tracing, and several UI
screens (clusters, enrichment reports, customers import, decision list, metadata editing) are not
implemented. The detailed gaps are recorded in `docs/DEPLOYMENT.md`, `docs/SECURITY.md`,
`docs/TESTING.md` and `docs/EVALUATION.md`.

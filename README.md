# Product Intelligence Platform

AI research assistant for product managers. Ingests support tickets, feedback, product docs,
release notes and decision records, then answers questions with citations and real numbers.

## What makes it more than a PDF chatbot
- Hybrid retrieval: vector + full-text + exact identifier, fused with RRF, then reranked
- Routing between RAG, SQL, both, and decision history
- Asynchronous, idempotent ingestion on RabbitMQ
- Feedback clustering with human correction
- Measured quality: Recall@K, MRR, nDCG, faithfulness, latency, cost

## Quick start
    cp .env.example .env
    docker compose up -d
    pnpm install
    pnpm db:migrate
    pnpm seed
    pnpm dev

## Building it with a coding agent
Put these files in an empty git repo, then send:

> Read AGENTS.md, PROGRESS.md and Phase 0 of docs/PHASES.md. Plan Phase 0, then implement it.
> Show the output of each acceptance check. Stop when the phase is done.

For later phases, start a fresh session:

> Read AGENTS.md and PROGRESS.md. Continue with the next unfinished phase. Stop at its end.

Review the diff and run the checks yourself before moving on.

## Documentation
See `DOCS.md`.

## Data notice
All ProjectFlow data is synthetic. Report metrics as measured on synthetic data.

## Phase 11 hardening and measured load

The API applies auth, query and import rate limits, rejects JSON bodies over 1 MiB, limits uploads to
20 MiB and imports to 20,000 rows, caps PDF extraction at 200 pages, uses security response headers,
and enables secure session cookies in production. The production dependency audit has no high-severity
findings; its committed result is [dependency-audit.json](evals/reports/dependency-audit.json).

The reproducible load command is `pnpm load:test`. It creates a temporary workspace with 10,000 documents,
runs 100 local retrieval queries, writes [load-10k.json](evals/reports/load-10k.json), and removes the
workspace afterward. The committed synthetic run measured:

| Documents | Queries | p50 | p95 | Throughput | Failures | Cost/query |
|---:|---:|---:|---:|---:|---:|---:|
| 10,000 | 100 | 165.5 ms | 284.4 ms | 5.15 queries/s | 0 | $0.00 |

Cost is zero because this is a retrieval-only local test and makes no paid LLM calls. A public deployment
is not claimed here: it requires a selected host, DNS/TLS configuration and deployment credentials. The
documented production shape is one VM with Docker Compose behind a TLS reverse proxy.

## Architecture

```mermaid
flowchart LR
  Browser --> API[Express API]
  API --> Core[packages/core]
  API --> DB[(PostgreSQL + pgvector)]
  API --> Queue[RabbitMQ outbox]
  Queue --> Worker[Worker consumers]
  Worker --> DB
  Worker --> ML[FastAPI ML service]
  API --> ML
```

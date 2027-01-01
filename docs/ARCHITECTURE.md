# Architecture

## Shape

A modular monolith in TypeScript (Express API and worker share `packages/core` and `packages/db`)
plus a small Python FastAPI service for deterministic fallback embeddings, tokenization, lexical
reranking and PDF text. Models come from configurable providers (local Ollama by default).

```mermaid
flowchart LR
  UI[React web] --> API[Express API]
  API --> PG[(PostgreSQL + pgvector)]
  API --> ML[FastAPI ML service]
  API --> EMB[Embedding provider: Ollama or ML]
  API --> LLM[LLM provider: Ollama / Gemini / Grok]
  PG -- outbox relay --> MQ[[RabbitMQ]]
  MQ --> W[Worker]
  W --> PG
  W --> ML
  W --> EMB
  API -. readiness check only .-> R[(Redis)]
```

The outbox relay runs inside the worker process and polls every 500 ms. Redis is not on the request,
job-progress or rate-limit path today; it is only checked by `/ready`.

## Components

| Component | Responsibility | State |
|---|---|---|
| `apps/web` | Login/registration, workspace setup and selection, sign out, source import progress polling, streaming Ask, cited answer viewer, charts/tables, source drawer, query trace | browser memory |
| `apps/api` | Auth, workspace roles, validation, rate limits, ingestion API, search and query orchestration, decision route, Phase 9 cluster/report routes, SSE | stateless |
| `apps/worker` | Parse, process, enrich, cluster consumers and outbox relay | stateless |
| `packages/core` | Domain logic: ingestion/connectors/chunking, retrieval/RRF/context, prompts/providers, citation checks, analytics SQL compiler, clustering, enrichment classifier, auth | no state |
| `packages/db` | Prisma client, schema, migrations and repositories; all SQL lives here | database connection |
| `services/ml` | Deterministic 768-d hash embeddings, whitespace tokenizer, lexical-overlap reranker, pypdf PDF text | none (stateless) |
| PostgreSQL + pgvector | All durable data; full-text, vector and relational indexes | durable |
| RabbitMQ | Work delivery via direct exchange `pip.ingest` | durable queues |
| Redis | Present in Compose and checked by `/ready` | disposable |
| LLM/embedding providers | Ollama (default) or hosted OpenAI-compatible Gemini/Grok for chat; Ollama or deterministic fallback for embeddings | external |

## Quality goals, in priority order

1. **Trustworthy answers**: citations resolve, numbers come from parameterized SQL, weak evidence is
   admitted with `insufficient_evidence` or `evidence_only`.
2. **Isolation**: tenant scope and role visibility are applied in SQL before ranking or aggregation.
3. **Reliable ingestion**: outbox-decoupled jobs, idempotent consumers, retries with bounded attempts.
4. **Measurability**: retrieval eval and saved traces/reports; measured numbers come from committed or
   reproducible scripts.
5. **Simplicity**: one database, one queue, one codebase for domain logic.

## Failure behaviour

| Failure | Behaviour |
|---|---|
| Reranker down in `/search` with `hybrid_rerank` | Returns RRF order with no threshold filter and marks `degraded: ["rerank"]`. `/query` does not rerank. |
| Embedding provider down at query time | `/search`: vector list empty, text and identifier continue, `degraded` includes `vector`. `/query`: same for retrieval; planner and SQL paths continue. |
| Embedding provider down at ingest | Process batch is retried after 10 s and 60 s; after the third failure items are marked failed, the job is `completed_with_errors`, and the process message is dead-lettered to `ingest.process.dlq`. |
| LLM down or unconfigured | Planner failure records `planner` and uses the deterministic fallback plan. Answer failure returns ranked evidence and SQL results with status `evidence_only` and `degraded: ["llm"]` (no written blocks). |
| Redis down | `/ready` reports `not_ready`; API queries and in-memory rate limits are unaffected. |
| RabbitMQ down | Outbox rows accumulate and are published after reconnection; the worker cannot consume until RabbitMQ is back. The relay keeps polling when publishing fails. |
| ML service (tokenize/PDF/rerank) down | PDF parse jobs fail; processing retries as above; `/ready` reports `ml` down; search rerank degrades to RRF. |

No public production deployment exists yet; the intended production shape is documented in
`DEPLOYMENT.md`. The only load measurement is the local retrieval-only 10k-document script.

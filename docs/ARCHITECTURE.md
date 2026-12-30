# Architecture

## Shape
A modular monolith in TypeScript (api and worker share `packages/core`) plus one small Python
service for model work. No further microservices.

```mermaid
flowchart LR
  UI[React web] --> API[Express API]
  API --> PG[(PostgreSQL + pgvector)]
  API --> R[(Redis)]
  API --> ML[ML service: FastAPI]
  API --> LLM[LLM provider]
  PG -- outbox relay --> MQ[[RabbitMQ]]
  MQ --> W[Worker]
  W --> PG
  W --> ML
  W --> LLM
  W -- progress events --> R
  R --> API
```
The outbox relay runs inside the worker process.

## Components
| Component | Responsibility | State |
|---|---|---|
| web | Upload, ask, evidence viewer, clusters | none |
| api | Auth, validation, query orchestration, SSE | none |
| worker | Parse, process, enrich, cluster, relay | none |
| ml | Embed, rerank, cluster, PDF to text | model files |
| postgres | All durable data, full-text and vector indexes | durable |
| rabbitmq | Work delivery | durable queues |
| redis | Rate limits, progress pub/sub, cache | disposable |

## Quality goals, in priority order
1. **Trustworthy answers**: citations resolve, numbers come from SQL, weak evidence is admitted.
2. **Isolation**: no cross-workspace or restricted-document leakage.
3. **Reliable ingestion**: retries never duplicate or lose records.
4. **Measurability**: every answer can be traced and every retrieval change compared.
5. **Simplicity**: one database, one queue, one codebase for domain logic.

## Failure behaviour
| Failure | Behaviour |
|---|---|
| Reranker down | Use RRF order, mark response `degraded` |
| Embedding down at query time | Full-text and identifier search only, mark `degraded` |
| Embedding down at ingest | Retry with delay, then fail items, job retryable |
| LLM down | Return ranked evidence and numbers without a written answer |
| Redis down | Jobs still run; UI polls; rate limiter fails closed on `/query` and login |
| RabbitMQ down | Outbox rows wait and are published on recovery |

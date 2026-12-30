# Testing

| Level | Tool | Covers |
|---|---|---|
| Unit | Vitest, pytest | chunker, dedup, RRF, context, citations, compiler, connectors |
| Integration | Testcontainers | repositories, search, queues, API |
| Contract | shared schemas | api/worker to ML service |
| E2E | Playwright | login, import, ask, open citation |
| Eval | evals/ | retrieval and answer quality |

## Must-have tests
- Workspace and role isolation for documents, search, analytics, clusters, decisions and traces
- Redelivered message creates nothing twice
- Two final batches finishing together still complete the job
- Outbox publishes after a RabbitMQ outage
- Changed record replaces chunks and keeps human metadata
- Selective filter still returns vector results
- SQL injection strings in every filter
- Unknown citation removed; no evidence means no LLM call
- Degraded paths: reranker, embedder, LLM down

Write a failing test before fixing a bug. No sleeps in tests; wait on conditions.

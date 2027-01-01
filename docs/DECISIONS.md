# Architecture decision records

Add new records at the bottom. Supersede old ones; do not rewrite them.

| # | Decision | Why | Cost / revisit when |
|---|---|---|---|
| 1 | Modular monolith + Python ML service | Simple to build and debug; Python has the model tooling | Split only if scaling needs differ |
| 2 | Postgres + pgvector for everything | Filters, joins, text and vectors in one place | Revisit if measured latency fails at scale |
| 3 | RabbitMQ with a transactional outbox | No lost jobs between DB write and publish | Extra table and relay |
| 4 | Ollama nomic-embed-text embeddings (768) | Semantic, local, fast enough for the demo and reproducible by pinned model name | Requires Ollama and a model pull; re-embed all chunks when changing models |
| 5 | Local cross-encoder reranker | No per-query fee | Memory and CPU latency |
| 6 | LLM behind an OpenAI-compatible interface, with native Ollama JSON mode | Swap Gemini, Grok and Ollama by config while keeping provider quirks in adapters | Provider credentials and model availability are deployment concerns |
| 7 | LLM emits QuerySpec, not SQL | Safe, testable, scoped | Only supported metrics can be asked |
| 8 | No RAG framework | Retrieval logic is the point of the project | Write a bit more code |
| 9 | Fixed pipeline, not an agent loop | Predictable cost and easy to evaluate | Add multi-step only if evals show need |
| 10 | Document-level eval labels | Survive chunking changes | Misses wrong-chunk errors; judge covers part |

## Pinned versions
Node.js 22, pnpm 9, TypeScript 5.7, Express 5, FastAPI 0.115, PostgreSQL 16,
RabbitMQ 4, Redis 7.4, and Python 3.12 are pinned by the Phase 0 manifests and
container tags. Dependency ranges for Python remain within the stated major versions.

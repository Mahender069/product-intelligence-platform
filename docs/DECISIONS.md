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
| 11 | Supersedes #5: ship the deterministic lexical-overlap `/rerank` as the reranker | No trained cross-encoder or model-serving dependency is required; outage degradation is easy to test | It reduced every retrieval quality metric on the synthetic baseline; revisit only with a measured quality gain |
| 12 | `loadEnvironment()` loads the nearest upward `.env`, existing process env wins, relative `UPLOAD_DIR` resolves against `.env` | Local runs and scripts work without manual exports while process managers/CI can still override | Implicit lookup depends on working directory; document entry points and stop at `.git` |
| 13 | Shared pino JSON logger with redaction and request IDs | Traceable API/worker outcomes without adding a log service or logging document bodies | No persistence, metrics or audit trail; add centralized logging/alerting for production |
| 14 | Web registration creates an account and an empty workspace; seeded demo user is loginable | Completes the login/register/logout UI and makes the seeded demo reachable without manual database steps | Public local demo credentials; no email verification/reset/MFA; never seed a shared environment |
| 15 | No LLM judge; answer eval is a deterministic citation/refusal smoke test and enrichment labels share the classifier's keyword rules | Deterministic tests and no paid API calls; limits are disclosed rather than presented as model quality | Not independent quality evidence; revisit with human-reviewed labels and a budgeted judge |
| 16 | Env/logging/registration changes ship together on Phase 11 branch | `.env` loading fixes broken script setup, logging covers the new auth events and request tracing, and registration makes the app usable end to end | Keep implementation and docs in the same commit; production hardening items remain open |

## Pinned versions
Node.js 22, pnpm 9.15.5, TypeScript 5.7, Express 5.0, Zod 4.6, pino 9.6, React 19.3, Vite 8,
FastAPI 0.115, Pydantic 2.10, PostgreSQL 16/pgvector, RabbitMQ 4, Redis 7.4, and Python 3.11+ are
pinned by the manifests and container tags. Dependency ranges for Python remain within the stated
major versions. Retrieval baseline vectors use 768 dimensions; the reranker is lexical rather than
a learned cross-encoder (see ADR 11).

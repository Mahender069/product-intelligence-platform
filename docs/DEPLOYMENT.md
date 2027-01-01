# Deployment and operations

## Environment
```
NODE_ENV=development
DATABASE_URL=
RABBITMQ_URL=
REDIS_URL=
JWT_SECRET=
ML_URL=http://localhost:8000
LLM_PROVIDER=ollama # ollama | gemini | grok
LLM_BASE_URL=http://localhost:11434/v1
LLM_API_KEY=
LLM_MODEL=qwen3:4b
EMBEDDING_PROVIDER=ollama
EMBEDDING_BASE_URL=http://localhost:11434
EMBEDDING_MODEL=nomic-embed-text
LLM_PRICE_IN_PER_MTOK=
LLM_PRICE_OUT_PER_MTOK=
EMBEDDING_MODEL=BAAI/bge-small-en-v1.5
RERANK_MODEL=BAAI/bge-reranker-base
RERANK_THRESHOLD=
CONTEXT_TOKEN_BUDGET=3500
UPLOAD_DIR=./.data/uploads
SEED=42
SEED_REFERENCE_DATE=2026-11-15
```

## Local
Docker Compose runs Postgres, RabbitMQ, Redis and ml. Cache model files in a volume.

## Production
Simplest reliable option: one VM with Docker Compose and a TLS reverse proxy, only 80/443 exposed.
The reranker needs memory, so measure before choosing the size. Run migrations as a release step.
Back up Postgres daily and test one restore.

## Observability
- pino JSON logs with requestId, jobId, runId
- `query_runs` holds per-stage latency, candidates, tokens and cost
- Metrics: request latency, queue depth, DLQ size, job failures, LLM errors
- Alert on a non-empty DLQ and an outbox row older than 60 s

# Deployment

## Local development topology

`docker compose up -d` starts only supporting services:

| Service | Image/target | Host ports | Credentials/config |
|---|---|---|---|
| `postgres` | `pgvector/pgvector:pg16` | `55433 -> 5432` | user `pip`, password `pip`, database `pip`; named volume `pgdata` |
| `rabbitmq` | `rabbitmq:4-management` | `5672`, management UI `15672` | user/password `pip`/`pip` |
| `redis` | `redis:7.4-alpine` | `6379` | no auth |
| `ml` | built from `services/ml/Dockerfile` | `8000` | FastAPI/Uvicorn, no auth |

There are no API, worker or web Dockerfiles/images and no production deployment scripts. Locally run
`pnpm db:migrate`, `pnpm seed`, API, worker and web on the host. The web app is React/Vite in
development and has no production static-hosting setup. Ollama runs on the host at
`http://localhost:11434`; pull `qwen3:4b` and `nomic-embed-text` before using the default
`LLM_PROVIDER=ollama` and `EMBEDDING_PROVIDER=ollama`.

## Environment

- `loadEnvironment()` in `packages/shared/src/env.ts` looks for the nearest `.env` file walking up
  from the current working directory, stopping at the directory containing `.git`. It loads values
  with Node's `util.parseEnv` and never overrides variables already present in the process
  environment. A relative `UPLOAD_DIR` is resolved against the `.env` directory.
- The API server, worker, seed, backfill, retrieval/enrichment evaluation and load-test scripts call
  `loadEnvironment()` at startup. `pnpm test:int` passes `.env` to Node with `--env-file-if-exists=.env`; the integration
  tests use an in-memory `UPLOAD_DIR` and do not require the file. Vite uses `envDir: '../..'` so the
  web dev server reads root env files. CI exports variables directly instead of using `.env`.
- Copy `.env.example` to `.env` for local development. Shell/process-manager variables still win over
  `.env`, which makes one-off overrides and deployment secrets straightforward.
- Required keys and defaults are defined in `packages/shared/src/config.ts`; see `.env.example`.
  `DATABASE_URL`, `RABBITMQ_URL`, `REDIS_URL`, `JWT_SECRET` and `ML_URL` are required.
  `LOG_LEVEL` is read directly by the logger (default `info`, `silent` in tests); `SEED` selects the
  seed namespace (default `projectflow-demo`). `LOG_LEVEL` and `SEED` are not part of the Zod config
  object.
- `UPLOAD_DIR` must resolve to the same shared directory for API and worker (the API writes uploads;
  the worker reads them). `EMBEDDING_PROVIDER=deterministic` is useful for tests/offline development
  but requires a fresh seed/reseed; do not mix 768-d deterministic and `nomic-embed-text` vectors in
  one index without re-embedding.
- `pnpm seed` creates `demo@projectflow.local` with password `projectflow-demo` for the synthetic
  local demo workspace, along with 200 customers and 2,003 documents/chunks. Never run the seed in
  a shared or production environment.

`/ready` checks PostgreSQL (`SELECT 1`), Redis (`PING`) and the ML `/health` endpoint. Redis is not
used by current product features but is checked for compatibility with the intended rate-limit/cache
design, so a missing Redis makes the API report not-ready.

## Production shape (not yet implemented)

A production deployment still needs to be built. The minimum intended shape:

1. Run the API and worker as separate long-lived processes (more than one worker as needed), both
   with the same `UPLOAD_DIR` on shared persistent storage, and a separate build/serve step for the
   web static files. Never run `pnpm seed` in production.
2. Use managed or private PostgreSQL 16 + pgvector, RabbitMQ and Redis; apply `pnpm db:migrate`
   as a release step. Back up PostgreSQL and test restores; uploads need backup/retention policy.
   Do not publish database/broker/ML ports to the public internet. Compose publishes Postgres
   `55433`, RabbitMQ `5672/15672` and Redis `6379` on the host for local development only.
3. Put API and web behind TLS, same origin (or a proxy that preserves cookies and the
   `X-Requested-With` header). Set `NODE_ENV=production` so the session cookie is `Secure`; provide a
   strong unique `JWT_SECRET`; configure `trust proxy`-compatible forwarding headers used for
   client IP rate limiting. Configure proxy body-size limits compatible with the 20 MiB upload cap
   and timeouts for `/search` and `/query`.
4. Configure external model access (`LLM_PROVIDER=gemini|grok` with `LLM_BASE_URL`/`LLM_API_KEY`, or
   a reachable Ollama host), and an embedding provider consistent with the stored vectors.
5. Add secrets management, centralized logs, metrics/alerts, queue/outbox backlog monitoring, DB
   backup/restore and a rollback plan before exposing the service. Roll back application images
   without editing applied migrations; forward-fix schema with a new migration instead.

## Observability and operations

- API, worker and scripts write structured pino JSON logs to stdout. `LOG_LEVEL` controls verbosity;
  tests use `silent`. Cookies, passwords, tokens and authorization headers are redacted.
- API request logs include `requestId`, method, query-stripped path, status code, duration,
  `userId` and `workspaceId` when available. The response echoes `X-Request-Id` (caller value when
  valid, otherwise a UUID). Auth events and unhandled 5xx errors are logged with the same request
  context. Worker logs cover startup, outbox publish failures, parse/process/retry outcomes and
  enrichment/cluster outcomes. Request/response bodies and document text are not logged.
- There is no metrics endpoint, tracing, dashboard, alerting or persistent audit-log store. Collect
  stdout logs with the platform log driver if persistence is required.
- `/health` is liveness only; `/ready` reports dependency checks with non-200 on failure. ML has
  `/health`.
- `query_runs` is the durable per-query trace source (route, plan, evidence, answer, status,
  degraded flags, total latency, tokens/cost/model/prompt version). It does not store per-stage
  timings or job/queue failure counters; `outbox` and `job_items` are the tables to monitor for
  backlog and failures. Failed jobs expose `error_code`/`error_message`; pending outbox rows are
  `published_at IS NULL`.

## CI

`.github/workflows/ci.yml` runs pnpm install, Prisma generate, lint, typecheck, unit tests, migration
drift, `pnpm audit --prod --audit-level high`, `pnpm eval:retrieval:check` and the ML pytest checks
(see the workflow for exact ordering/conditions). There is no deployment workflow, container build
for API/worker/web, secret scan, or production environment.

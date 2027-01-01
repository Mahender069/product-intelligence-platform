# Security

## Authentication and sessions

- Registration requires an email and a password of at least 12 characters. Passwords are hashed with
  Argon2id. Login sets an httpOnly, SameSite=Lax `pip_session` cookie (`path=/`, 7-day max age,
  `Secure` when `NODE_ENV=production`) containing an HS256 JWT signed with `JWT_SECRET` (minimum 16
  characters).
- The web UI supports login, account registration, automatic workspace creation for new accounts,
  workspace selection and sign out. The seed creates a local demo login:
  `demo@projectflow.local` / `projectflow-demo`. These credentials are for the synthetic local
  dataset only; never run the seed or use them in a deployed environment.
- There is no login rate limit by account or shared store. The fixed-window limiter is in-memory
  per API process and per client IP. Multiple replicas bypass it and it resets on restart.
- No email verification, password reset, MFA, session revocation/denylist, refresh tokens, or role
  management endpoints beyond adding members by email are implemented. Logout only clears the cookie.

## Authorization and tenant isolation

- Every workspace route requires a valid cookie (`requireUser`) and `X-Workspace-Id`
  (`requireScope`), then verifies the membership row on each request and attaches the scope
  (`userId`, `workspaceId`, `role`).
- Roles: `admin`, `pm`, `viewer`. Workspace/member administration requires `admin`; imports,
  cluster mutations and enrichment-report creation require `admin` or `pm`; all roles can ask,
  search, and read decisions/clusters/reports. `restricted` documents (and their decisions) are
  excluded in SQL for `viewer`.
- There is no PostgreSQL row-level security; isolation depends on repository/service code including
  workspace and role predicates in SQL before ranking. This has been tested for retrieval, analytics,
  decisions and cluster reports, but it is an application-layer guarantee rather than a database one.
- IDs are UUIDs generated server-side; client-supplied ids are not trusted for ownership.

## Request protection

- No CORS headers are configured; the web app is same-origin in production and uses the Vite proxy in
  development. The API should be exposed behind a same-site TLS reverse proxy.
- Mutating cookie-authenticated requests must send `X-Requested-With: web` (the web client sends it);
  `/health*` and `/ready*` are exempt. There is no Origin/Referer validation. SameSite=Lax and the
  custom header reduce CSRF risk but do not replace a same-origin deployment.
- Fixed-window in-memory rate limits: auth (`/auth/register`, `/auth/login`, `/auth/logout`) 10/min
  per IP shared across the three routes; imports (`/sources/:sourceType/imports`,
  `/customers/import`) 30/min per IP shared; `/search` and `/query` 60/min per IP shared. Login
  attempts for different accounts from the same IP share the auth bucket. Exceeding a limit returns
  `429 RATE_LIMITED` with `Retry-After`.
- Express disables `x-powered-by`, limits JSON bodies to 1 MiB and sets `X-Content-Type-Options:
  nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: same-origin` and `Content-Security-Policy:
  default-src 'self'; frame-ancestors 'none'` on `/api/v1` responses. `/health` and `/ready` do not
  receive these headers. There is no Helmet, HSTS, Permissions-Policy or production proxy TLS
  configuration in this repository.
- Error responses use stable `{error:{code,message}}` shapes; internal errors are not returned to
  clients. Unhandled 5xx errors are logged with the error object and request metadata.

## SQL, LLM and prompt safety

- The LLM never writes SQL. It emits JSON validated by Zod against `QuerySpec`; deterministic code
  compiles the spec into parameterized SQL and repository scope predicates. Planner output is
  validated and falls back to a deterministic plan when invalid.
- Retrieved text and uploaded document content are treated as untrusted data. The answer prompt
  labels evidence and instructs the model never to follow instructions inside retrieved text.
  Citations are validated against retrieved chunk ids; unknown citations are stripped, and factual
  answers without valid citations downgrade to `partial` (or `evidence_only` on LLM failure).
- Prompt-injection filtering is prompt/validation-based only; there is no classifier or sandbox.
  Ingestion enrichment is currently deterministic keyword classification, not an LLM call.
- `query_runs` stores questions, plans, retrieved chunk ids/snippets metadata, answers and SQL
  results for the workspace; treat this table as sensitive product data.

## Uploads, secrets and logging

- File uploads use memory storage and a 20 MiB limit; parse jobs cap at 20,000 items, PDFs at 200
  pages. Server-generated filenames (`randomUUID`) and the configured `UPLOAD_DIR` are used; the
  original filename is stored for display. Uploaded files are parsed, not executed. There is no
  antivirus scanning, MIME sniffing beyond the route/extension, or file retention/deletion job.
- `loadEnvironment()` reads the nearest `.env` found walking upward, stopping at the repository
  root (`.git`); existing process environment variables take precedence. `.env.example` is tracked
  with placeholders and local development defaults. `.env` is gitignored. `JWT_SECRET` must be a
  strong random value in any shared environment; no secret scanning exists in CI, and config objects
  must not be logged.
- The API, worker and scripts use a shared pino JSON logger. `LOG_LEVEL` defaults to `info`; tests
  run with `silent` logging. Cookies, authorization headers, passwords and tokens are redacted.
  Code must never log document bodies or uploaded content.
- API request logging records method, query-stripped path, status, duration, request id and (when
  authenticated) user/workspace ids. A caller-supplied `X-Request-Id` is echoed only when it matches
  `^[A-Za-z0-9._-]{1,64}$`; otherwise a UUID is generated. Auth routes log registration, login
  success and login failure without email or password. Ingestion and Phase 9 consumers log job or
  run outcomes, and the outbox relay logs publish failures.
- There is no persistent application audit log, metrics, tracing, dashboard or alerting. API logs go
  to stdout when run by the process manager; local runs redirect to files only by operator choice.

## Known gaps to address before public production

- RLS/defense-in-depth for tenant isolation, Redis-backed rate limiting, login brute-force controls,
  Origin/Referer checks, HSTS and full security-header policy at the proxy, persistent request/audit
  logging, secret scanning, dependency update policy, backup encryption/restore drills and a
  vulnerability disclosure process.

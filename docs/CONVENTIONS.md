# Conventions

- TypeScript strict (`exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`), ES modules, Node.js
  with `.js` import extensions inside TypeScript sources.
- Files `kebab-case.ts`, types `PascalCase`, functions/variables `camelCase`, SQL identifiers
  `snake_case`. `packages/core` and `packages/shared` stay flat with one concern per file.
- Validate every external boundary with Zod (HTTP bodies, LLM JSON, queue payloads, env config).
  Request, response and message schemas live in `packages/shared`.
- `packages/core` contains business logic and imports neither Express nor amqplib. `apps/*` hold
  HTTP, queue and UI transport. Application code talks to Prisma only through `packages/db`;
  standalone scripts may use `PrismaClient` directly.
- Inject dependencies (repositories, `LlmClient`, `MlClient`, logger) into factories so tests use
  `FakeLlm`/`FakeMl` and captured loggers. There is no shared clock abstraction: use `new Date()`
  directly and control time in tests with explicit fixtures/injected dates where needed.
- Secrets, endpoints, ports, provider/model names and limits such as upload caps come from
  `packages/shared/src/config.ts` (Zod) or env values. Algorithm constants (RRF `k=60`, context
  budget, batch size 50, rerank cutoff 0.2, retry delays) live next to their implementation and
  must be documented and tested; do not present them as environment-configurable.
- Entry points (API server, worker, maintenance scripts) call `loadEnvironment()` before reading
  env. Process environment overrides `.env`. Never commit `.env` or print secrets; config objects
  are not logged.
- Use the shared pino logger (`createLogger`) instead of `console`. Log identifiers and outcomes,
  not document bodies, passwords, tokens or cookies. `no-console` is enforced for TypeScript.
- Comments explain why, not what. Add a short reason for any `any` or suppression. ESLint checks
  unused variables (prefix intentionally unused arguments with `_`).
- Python (ML service): Python 3.11+, type hints, Pydantic models and FastAPI. Tests use pytest with
  FastAPI's test client. No Python linter/formatter is configured in the repository; match the
  existing style.
- Tests: Vitest for TypeScript, pytest for ML. Unit tests never call paid APIs or require
  containers; integration files end in `.integration.test.ts`; Playwright specs live in
  `tests/e2e`. Add a regression test for every bug fix.
- Dependencies are pinned to exact versions in package manifests and recorded in `DECISIONS.md`.
  No LangChain/LlamaIndex or second vector database without an ADR.
- Git style: focused commits with conventional prefixes (`feat:`, `fix:`, `test:`, `docs:`,
  `chore:`). Work on the current feature branch (`feat/phase11-hardening-deploy`); never force-push
  main and never edit an applied migration.

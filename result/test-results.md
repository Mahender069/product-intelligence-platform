# Test and browser results

Run date: 2027-01-01. Deployment was intentionally excluded.

| Check | Result | Details |
|---|---|---|
| `pnpm lint` | PASS | ESLint completed with exit code 0. |
| `pnpm typecheck` | PASS | Prisma Client 6.1.0 regenerated after stopping the API to avoid a Windows Prisma DLL rename lock; `tsc -b` completed with exit code 0. |
| `pnpm test` | PASS | 12 files passed, 3 integration files skipped; 36 tests passed, 3 skipped (39 total). Includes env loading/precedence and API request logging tests. |
| `pnpm test:int` | PASS | 3 PostgreSQL-backed integration tests passed (95.55 s): tenant/role-scoped retrieval with restricted documents, seeded decision lookup, and 1,000-row ingestion/re-import/bad-row isolation (87.96 s in the ingestion case). `.env` was loaded by the test command. |
| `cd services/ml; python -m pytest` | PASS | 1 test passed (`/health`). |
| `pnpm test:e2e` | PASS | 2 mocked Playwright tests passed (15.9 s): login -> import progress -> ask -> citation -> trace, and register -> create first workspace. API calls are mocked. |
| `pnpm audit --prod --audit-level high` | PASS | Exit code 0: 1 low and 5 moderate advisories, no high-severity findings. |
| Fresh-database migration and seed | PASS | Created temporary `pip_seed_check` database, applied all 4 migrations, ran `pnpm seed` (200 customers, 2,003 documents/chunks), verified the seeded demo password with Argon2id and rejected a wrong password, then dropped the database. |
| Live auth API flow | PASS | Compiled API on `127.0.0.1:3000`: `/health` 200; `POST /auth/register` 201; `POST /workspaces` 201; `/auth/me` 200; logout 204; `/auth/me` after logout 401. Temporary user/workspace removed afterward. |
| Seeded demo login | PASS | `POST /api/v1/auth/login` for `demo@projectflow.local` / `projectflow-demo` returned 200 with membership `ProjectFlow Demo`. Local seed user hash updated without reseeding the local dataset. |
| Startup/request logs | PASS | API log contains `api listening`, per-request `request completed` lines with request IDs, and `auth registered`/`auth logged in` lines; no bodies, emails, passwords, or cookies are logged. |
| Live Ollama pipeline | PASS (earlier run) | Compiled API/worker with Ollama `qwen3:4b` and `nomic-embed-text`: two-row upload completed, two evidence items, 49 SSE token events, final status `answered`. See `provider-pipeline.md`. |
| Live API/ML probes / web preview | PASS (running) | API restarted as current process after checks; ML service and Compose services healthy. Vite dev server remains available for browser use. Screenshot `frontend-login.png` is from an earlier preview of the login screen only. |

## What was not verified here

- Public deployment from a clean browser (no host/DNS/TLS/credentials supplied).
- Real-browser E2E against the live API (Playwright mocks every API route).
- Live Gemini or Grok calls (no credentials supplied).
- Full dependency-outage and worker-kill recovery scenarios; see `docs/TESTING.md`.

## Screenshot

![ProjectFlow Intelligence login screen](frontend-login.png)

The screenshot demonstrates frontend rendering of an earlier login screen only; it is not live-auth
evidence. Current live-auth evidence is the API flow recorded above.

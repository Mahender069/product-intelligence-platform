# Test and browser results

Run date: 2027-01-01. Deployment was intentionally excluded.

| Check | Result | Details |
|---|---|---|
| `pnpm lint` | PASS | ESLint completed with exit code 0. |
| `pnpm typecheck` | PASS | Prisma client regenerated serially; TypeScript build completed with exit code 0. A concurrent first attempt hit a Windows Prisma DLL rename lock; the serial rerun passed. |
| `pnpm test` | PASS | 11 files, 32 passed, 3 skipped; 35 tests total, including provider and streaming adapter tests. |
| `DATABASE_URL=postgresql://pip:pip@localhost:55433/pip?schema=public pnpm test:int` | PASS | 3 PostgreSQL-backed integration tests passed, including retrieval scope, decision lookup, and the 1,000-row ingestion/re-import/bad-row case. |
| `cd services/ml; python -m pytest` | PASS | 1 test passed. |
| `pnpm test:e2e` | PASS | 1 Playwright test passed: login → import progress → ask → citation → query trace. API calls are mocked by the test. |
| Live Ollama pipeline | PASS | Compiled API/worker with Ollama `qwen3:4b` and `nomic-embed-text`: two-row upload completed, two evidence hits returned, 49 SSE token events, final status `answered`. See `provider-pipeline.md`. |
| Prisma migration status | PASS | Three migrations found; database schema is up to date. |
| Live frontend preview | PARTIAL | Fresh incognito browser reached `http://localhost:4173/` and rendered the login screen; screenshot saved as `frontend-login.png`. |
| Live API/ML probes | NOT RUNNING | `http://127.0.0.1:3000/health`, `/ready`, and `http://127.0.0.1:8000/health` were unreachable because the API and ML processes were not started for this audit. |

## Screenshot

![ProjectFlow Intelligence login screen](frontend-login.png)

The screenshot demonstrates frontend rendering only. It is not evidence of a successful live login because the browser check did not mock or start the API.

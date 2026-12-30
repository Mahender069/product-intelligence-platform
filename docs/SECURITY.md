# Security

| Threat | Control |
|---|---|
| Cross-workspace access | Scope from session, filtered in SQL, tested per endpoint |
| Restricted docs leaking to viewers | Filter before ranking; traces re-checked; excluded from clustering |
| Prompt injection from documents | Evidence treated as data, no tools for the model, output schema, escaping |
| SQL injection | Parameterized queries, enum-only identifiers |
| Malicious uploads | Size, row and page limits; content check; generated file names; never execute |
| CSV formula injection | Prefix cells starting with = + - @ on export |
| XSS | Render text as text; no raw HTML from documents or the LLM |
| CSRF | SameSite cookie plus required custom header |
| Password attacks | argon2id, rate limits on auth |
| Cost abuse | Per-user query limit, token budgets, daily workspace cap |
| Secrets | Environment only; secret scanning in CI |
| Data sent to providers | Document it; use synthetic data for the demo |

The ML service, database, queue and Redis are never public.

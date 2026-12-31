# Build phases

One phase at a time, one agent session per phase. A phase is done only when every check passes.
Phases 0 to 6 form the minimum product worth showing.

---
## Phase 0: Scaffolding
**Read first:** ARCHITECTURE, FILE_STRUCTURE, CONVENTIONS, DEPLOYMENT
- [ ] pnpm workspaces, strict TS, lint, format, Vitest
- [ ] docker-compose: Postgres with pgvector, RabbitMQ, Redis
- [ ] API `/health` and `/ready`; worker boots and connects
- [ ] FastAPI `/health`; pytest
- [ ] Zod-validated config, `.env.example`, `.gitignore`, CI

**Accept:** fresh clone follows README; lint, typecheck, test pass; `/ready` reports each dependency.

## Phase 1: Schema and auth
**Read first:** DATABASE, API (auth), SECURITY
- [ ] All tables and migrations, including raw SQL for vector, tsvector and indexes
- [ ] Register, login, logout, workspaces, roles
- [ ] `Scope` middleware

**Accept:** migration runs on an empty database; test proves user A cannot reach workspace B.

## Phase 2: Ingestion backbone (support tickets only)
**Read first:** INGESTION, LLD (outbox, finalisation), FLOW
- [ ] Upload endpoint, job, outbox relay, queues, retry and DLQ
- [ ] Parse and process consumers (no embeddings yet)
- [ ] Customers import; job status, errors, retry, SSE

**Accept:** 1,000 rows import; re-import creates 0 new documents; killing the worker mid-job loses
and duplicates nothing; a bad row fails alone and is listed.

## Phase 3: Processing and all connectors
**Read first:** INGESTION, LLD (chunking), API (ML)
- [ ] ML `/embed`, `/tokenize`, PDF text
- [ ] Chunker, identifier extraction, embeddings persisted
- [ ] Remaining four connectors
- [ ] Data generator and `pnpm seed` (reset the dev database first; Phase 2 rows have no chunks)

**Accept:** every sample file imports; no chunk exceeds the limit; no searchable document lacks
embeddings; same seed produces the same data.

## Phase 4: Hybrid retrieval
**Read first:** RETRIEVAL, LLD (RRF, context), DATABASE
- [ ] Vector, full-text and identifier search with scope and filters
- [ ] RRF, ML `/rerank`, context builder, `POST /search`
- [ ] Retrieval mode flag: `vector | text | hybrid | hybrid_rerank`

**Accept:** error code query returns its ticket first; a paraphrase with no shared words is found;
restricted documents never reach a viewer; reranker outage degrades cleanly.

## Phase 5: Evaluation harness
**Read first:** EVALUATION, DATA
- [ ] At least 60 questions (40 dev, 20 test), reviewed by the human
- [ ] Recall, precision, MRR, nDCG, latency; report comparing all four modes
- [ ] CI regression gate

**Accept:** `pnpm eval:retrieval` writes a reproducible report. **Human review of labels required.**

## Phase 6: Cited answers
**Read first:** PROMPTS, LLD (citations), API (query)
- [x] LLM provider and fake; answer prompt; citation verification
- [x] `POST /query` (rag only), `query_runs` trace, cost tracking
- [x] `pnpm eval:answers`

**Accept:** every returned citation resolves; unanswerable questions are refused; a ticket containing
"ignore your instructions" changes nothing; LLM outage returns evidence only.

## Phase 7: Router and analytics
**Read first:** RETRIEVAL (routing, analytics), PROMPTS
- [ ] Planner, `QuerySpec`, SQL compiler, rag/sql/hybrid routes
- [ ] Period comparison, latest-release anchor, per-100-customers metric

**Accept:** count questions equal generator ground truth; injection strings in filters are harmless;
invalid planner output falls back to rag.

## Phase 8: Web app
**Read first:** API
- [ ] Login, imports with progress, Ask with citations and source drawer, charts, trace view
- [ ] Loading, empty, error and degraded states

**Accept:** Playwright: login -> import -> ask -> open a citation.

## Phase 9: Enrichment and clustering
**Read first:** PROMPTS, LLD (clustering), INGESTION
- [ ] Enrichment consumer for missing module and category
- [ ] Clustering run, labels, rename, merge, move member
- [ ] Hand-label 200 items and report enrichment accuracy and cluster purity

**Accept:** source values are never overwritten; human labels survive a rerun; report saved.

## Phase 10: Decision intelligence
**Read first:** RETRIEVAL (decisions), PROMPTS
- [ ] Decision records parsed into `decisions`; decision route and response schema

**Accept:** bulk export question returns request, decision, reason, evidence and related feedback;
`constraintStillRelevant` is `unknown` unless later evidence says otherwise.

## Phase 11: Hardening and deploy
**Read first:** SECURITY, DEPLOYMENT, TESTING
- [ ] Rate limits, upload limits, security checks, dependency audit
- [ ] Load test with 10k documents; record p50/p95, throughput, failures, cost per query
- [ ] Deploy, demo workspace, architecture diagram and measured results in README

**Accept:** public demo works from a clean browser; README numbers come from committed reports.

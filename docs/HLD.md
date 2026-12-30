# High level design

## Modules (`packages/core/src`)
| Module | Does | Used by |
|---|---|---|
| connectors | Turn a file into `RawItem`s, map each to `NormalizedDocument` | worker |
| ingestion | Job lifecycle, dedup, chunk, embed, persist | api, worker |
| retrieval | Candidate search, RRF, rerank, context building | api, evals |
| query | Plan, route, compose answer, verify citations | api, evals |
| analytics | Validate `QuerySpec`, compile SQL, format results | query |
| clustering | Run clustering, label, apply human edits | worker, api |
| decisions | Structured decision lookup and explanation | query |
| llm | Provider interface, JSON validation, cost tracking | all |
| ml | Client for the Python service | all |

## Two write and read paths
**Write**: upload -> job -> outbox -> parse -> job items -> process -> documents + chunks -> enrich.
Documents are searchable after processing. Enrichment is separate and never blocks search.

**Read**: question -> plan -> route -> (retrieval and/or SQL and/or decisions) -> context -> LLM
-> citation check -> answer + trace.

## Routes
| Route | Example | Path |
|---|---|---|
| rag | What are customers saying about payments? | retrieval |
| sql | How many payment complaints occurred? | analytics |
| hybrid | Why are payment complaints rising? | analytics + retrieval |
| decision | Why was bulk export postponed? | decision records + retrieval |

## Multi-tenancy
Shared tables with `workspace_id`. A `Scope { workspaceId, userId, role }` is built from the session
and passed to every core function. Functions never accept a workspace id from the request body.

## Scaling notes
API and workers are stateless and scale horizontally. Start with exact or HNSW search in Postgres.
Revisit only when measurements show a problem.

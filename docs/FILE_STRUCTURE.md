# File structure

Create folders when their phase needs them. Do not add empty placeholders.

```
product-intelligence/
├── AGENTS.md  CLAUDE.md  README.md  DOCS.md  PROGRESS.md
├── docs/
├── apps/
│   ├── api/src/
│   │   ├── server.ts  app.ts  config.ts
│   │   ├── middleware/        # auth, scope, rateLimit, upload, error, requestId
│   │   └── routes/            # auth, imports, jobs, documents, search, query, clusters, decisions
│   ├── worker/src/
│   │   ├── main.ts
│   │   ├── consumers/         # parse, process, enrich, cluster
│   │   └── outbox/            # relay
│   └── web/src/
│       ├── api/  components/
│       └── pages/             # Login, Imports, Ask, Documents, Clusters, Traces
├── packages/
│   ├── core/src/
│   │   ├── connectors/        # one file per source + registry
│   │   ├── ingestion/         # jobs, dedup, chunker, persist, finalise
│   │   ├── retrieval/         # vector, fulltext, identifier, rrf, rerank, context
│   │   ├── query/             # planner, router, composer, citations
│   │   ├── analytics/         # querySpec, compiler, format
│   │   ├── clustering/  decisions/
│   │   ├── llm/               # client, fake, cost, prompts/
│   │   └── ml/                # client, fake
│   ├── db/
│   │   ├── prisma/            # schema.prisma, migrations/
│   │   └── src/               # repositories, raw vector and FTS queries
│   └── shared/src/            # zod schemas, types, errors
├── services/ml/
│   ├── app/                   # main, embed, rerank, cluster, pdf
│   ├── tests/
│   ├── pyproject.toml
│   └── Dockerfile
├── evals/
│   ├── datasets/              # dev.jsonl, test.jsonl
│   ├── src/                   # retrieval, answers, metrics, report
│   └── reports/
├── data/
│   ├── generator/             # synthetic ProjectFlow data
│   └── samples/               # one small file per source
├── tests/  integration/  e2e/
├── infra/                     # Dockerfiles, deploy config
├── .github/workflows/ci.yml
├── docker-compose.yml  .env.example
└── package.json  pnpm-workspace.yaml  tsconfig.base.json
```

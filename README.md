# Product Intelligence Platform

AI research assistant for product managers. Ingests support tickets, feedback, product docs,
release notes and decision records, then answers questions with citations and real numbers.

## What makes it more than a PDF chatbot
- Hybrid retrieval: vector + full-text + exact identifier, fused with RRF, then reranked
- Routing between RAG, SQL, both, and decision history
- Asynchronous, idempotent ingestion on RabbitMQ
- Feedback clustering with human correction
- Measured quality: Recall@K, MRR, nDCG, faithfulness, latency, cost

## Quick start
    cp .env.example .env
    docker compose up -d
    pnpm install
    pnpm db:migrate
    pnpm seed
    pnpm dev

## Building it with a coding agent
Put these files in an empty git repo, then send:

> Read AGENTS.md, PROGRESS.md and Phase 0 of docs/PHASES.md. Plan Phase 0, then implement it.
> Show the output of each acceptance check. Stop when the phase is done.

For later phases, start a fresh session:

> Read AGENTS.md and PROGRESS.md. Continue with the next unfinished phase. Stop at its end.

Review the diff and run the checks yourself before moving on.

## Documentation
See `DOCS.md`.

## Data notice
All ProjectFlow data is synthetic. Report metrics as measured on synthetic data.

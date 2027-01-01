# Real provider pipeline verification

Run date: 2027-01-01. Local Ollama was available with `qwen3:4b` and `nomic-embed-text` installed. No Gemini or Grok key was used or stored.

Environment used:

- `LLM_PROVIDER=ollama`, `LLM_MODEL=qwen3:4b`
- `EMBEDDING_PROVIDER=ollama`, `EMBEDDING_MODEL=nomic-embed-text`
- Ollama at `http://localhost:11434`
- API, worker, PostgreSQL, RabbitMQ, Redis, and ML service running locally

## Observed pipeline

1. Registered a new user and workspace through the API.
2. Uploaded a two-row support-ticket CSV through `POST /api/v1/sources/support_ticket/imports`.
3. Worker parsed and processed the job: status `completed`, two items processed, zero failures.
4. Worker chunked the two documents and called Ollama `/api/embed` with `nomic-embed-text`; vectors are 768-dimensional and stored in pgvector.
5. Posted a question with `Accept: text/event-stream`.
6. The planner and answer calls used Ollama native JSON mode with `qwen3:4b`.
7. The response streamed 49 token events, returned two evidence items, and completed with status `answered` on the `rag` route.

The existing 2,009 database chunks were also re-embedded with `pnpm embeddings:backfill`, replacing migration-padded vectors with real `nomic-embed-text` vectors.

## Provider coverage

Gemini and Grok adapters use their official OpenAI-compatible `/chat/completions` interfaces and require `LLM_API_KEY`. Their live calls were not attempted because credentials were not supplied. Ollama uses `/api/chat` for JSON generation and `/api/embed` for embeddings; both normal and streaming paths have automated tests.

Historical note: this record describes an earlier live run when the local database had 2,009 chunks. Later local ingestion/evaluation activity brought the local database to 2,015 documents/chunks. The latest checks recorded in `test-results.md` did not make a new live LLM call.

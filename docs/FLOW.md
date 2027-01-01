# Flows

## Ingestion

```mermaid
sequenceDiagram
  participant U as User
  participant A as API
  participant D as Postgres
  participant Q as RabbitMQ
  participant W as Worker
  participant M as ML / embedding provider
  U->>A: POST /sources/{type}/imports (multipart)
  A->>A: auth, workspace role, 20 MiB upload limit
  A->>D: save generated file path, tx: job + outbox(ingest.parse)
  A-->>U: 202 {jobId}
  D-->>Q: worker relay publishes ingest.parse
  Q->>W: ingest.parse {jobId}
  W->>W: read file; parse CSV/JSON/Markdown, or PDF via ML /pdf/text
  alt parse ok
    W->>D: tx: parsing + job_items + outbox(ingest.process batches of 50)
    W->>Q: ack
    D-->>Q: relay publishes process batches
    Q->>W: ingest.process {jobId, itemIds}
    W->>W: normalize, dedup, chunk
    W->>M: /tokenize (ML), embed (Ollama or ML)
    W->>D: tx: document + chunks + item status; outbox(ingest.enrich) if missing metadata
    W->>D: finalise job under row lock
    W->>Q: ack
  else parse error
    W->>D: mark job failed
    W->>Q: ack (no retry)
  end
  U->>A: GET /jobs/:id (poll) or SSE /jobs/:id/events
  A->>D: read job and item counts
  A-->>U: progress derived from item statuses
```

Progress is read from PostgreSQL; Redis is not used for ingestion events.

## Question answering

```mermaid
sequenceDiagram
  participant U as User
  participant A as API
  participant L as LLM
  participant D as Postgres
  participant M as Embedding provider
  U->>A: POST /query {question, filters?}
  A->>L: plannerPrompt (question, today)
  L-->>A: plan JSON (validated with Zod)
  alt planner failed or invalid
    A->>A: fallback keywords; degraded += planner
  end
  A->>A: merge planner filters with UI filters
  alt route decision
    A->>D: decision lookup + related non-restricted feedback
    A->>D: save query_run and return structured decision JSON
  else rag, hybrid, sql
    opt rag or hybrid
      A->>M: embed question
      A->>D: scoped vector, full-text, identifier search (30 each)
      A->>A: RRF top 30 -> build context (no rerank)
    end
    opt sql or hybrid
      A->>D: compiled parameterized SQL per QuerySpec (max 3)
    end
    alt no evidence and no SQL rows
      A->>D: save query_run (insufficient_evidence)
      A-->>U: caveat response without LLM call
    else evidence or rows exist
      opt streaming requested and supported
        A-->>U: SSE meta, then token events as answer JSON streams
      end
      A->>L: answerPrompt(question, evidence, results)
      L-->>A: answer JSON
      A->>A: validateAnswer + verifyCitations
      A->>D: save query_run (plan, evidence, answer, status, latency, usage when available)
      A-->>U: JSON response or SSE done
    end
  end
```

If the answer call or validation fails, the API returns `evidence_only` with `degraded: ["llm"]`.
The decision route uses a direct lookup and always returns JSON, even when the client sends an SSE
`Accept` header.

## Job states

```mermaid
stateDiagram-v2
  [*] --> queued
  queued --> parsing: ingest.parse consumed
  parsing --> processing: items created, process batches queued
  parsing --> completed: empty file
  parsing --> failed: parse failure
  processing --> completed: all items processed/skipped
  processing --> completed_with_errors: at least one failed item
  completed_with_errors --> processing: retry failed
  completed_with_errors --> completed_with_errors: retry with still-failing items
```

## Process retry and dead letter

```mermaid
flowchart LR
  Q[ingest.process] --> H{processItems result}
  H -- ok --> ACK[ack; item-level validation failures are already recorded]
  H -- transient error, x-attempts=0 --> R10[ingest.process.retry.10s TTL]
  R10 --> Q
  H -- transient error, x-attempts=1 --> R60[ingest.process.retry.60s TTL]
  R60 --> Q
  H -- transient error, x-attempts>=2 --> DLQ[mark batch failed + publish ingest.process.dlq + ack]
```

The 5 m retry queue is declared, but the consumer only routes attempts 0 and 1 to the 10 s and 60 s
queues; the third failure goes to the DLQ path. Enrich and cluster consumers have no retry wiring:
on error they `nack` without requeue, so the message is dropped.

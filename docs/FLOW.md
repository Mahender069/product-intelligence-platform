# Flows

## Ingestion
```mermaid
sequenceDiagram
  participant U as User
  participant A as API
  participant D as Postgres
  participant Q as RabbitMQ
  participant W as Worker
  participant M as ML
  U->>A: POST /sources/{type}/imports
  A->>A: check role, size, type
  A->>D: tx: job + outbox(parse)
  A-->>U: 202 {jobId}
  D->>Q: relay publishes
  Q->>W: ingest.parse
  W->>D: tx: job_items + outbox(process batches)
  Q->>W: ingest.process
  W->>W: normalize, dedup, chunk
  W->>M: embed
  W->>D: tx: document + chunks + item status
  W->>D: finalise job under lock
  W-->>A: progress via Redis
  A-->>U: SSE progress
```

## Question answering
```mermaid
sequenceDiagram
  participant U as User
  participant A as API
  participant L as LLM
  participant D as Postgres
  participant M as ML
  U->>A: POST /query
  A->>L: plan(question, today, allowed values)
  L-->>A: {route, filters, keywords, querySpec}
  A->>A: Zod validate, apply UI filters
  opt rag, hybrid, decision
    A->>M: embed query
    A->>D: vector, text, identifier search
    A->>A: RRF
    A->>M: rerank
  end
  opt sql, hybrid
    A->>D: compiled parameterized SQL
  end
  opt decision
    A->>D: decision records
  end
  A->>L: answer from evidence S* and results Q*
  L-->>A: blocks with citations
  A->>A: verify citations
  A->>D: save query_run
  A-->>U: answer, evidence, numbers, trace id
```

## Job states
```mermaid
stateDiagram-v2
  [*] --> queued
  queued --> parsing
  parsing --> processing
  parsing --> failed
  processing --> completed
  processing --> completed_with_errors
  completed_with_errors --> processing: retry failed
```

## Retry
```mermaid
flowchart LR
  Q[ingest.process] --> H{result}
  H -- ok --> ACK[ack]
  H -- permanent --> F[item failed, ack]
  H -- transient, attempts < 3 --> R[retry queue with TTL]
  R --> Q
  H -- attempts exhausted --> DLQ[item failed, dead letter]
```

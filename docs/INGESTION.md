# Ingestion

## Source formats
| Source | Format | Required | Optional |
|---|---|---|---|
| customers | CSV | external_id, name, segment | |
| support_ticket | CSV or JSON array | ticket_id, subject, message, created_at | customer_id, product_module, priority |
| feedback | CSV or JSON array | feedback_id, kind (feature_request, review, interview), text, created_at | title, customer_id, rating, product_module |
| product_doc | Markdown or PDF | doc_id, title, updated_at | product_module, restricted |
| release_note | Markdown | release_id, version, released_at | product_module |
| decision_record | Markdown | decision_id, title, status, decided_at | feature_key, reason, constraints, restricted |

Markdown metadata goes in YAML frontmatter. For PDF, send the metadata as form fields.
`occurred_at` comes from created_at, updated_at, released_at or decided_at.
Interview notes longer than 400 tokens are chunked like documents.

PDF metadata is stored on the ingestion job until parsing, then combined with text returned by
the ML `/pdf/text` endpoint before normalisation. Product-document PDF imports accept `doc_id`,
`title`, `updated_at`, `product_module`, and `restricted` form fields.

## Queues
| Queue | Message |
|---|---|
| ingest.parse | {jobId} |
| ingest.process | {jobId, itemIds (max 50)} |
| ingest.enrich | {documentIds} |
| cluster.run | {runId} |

Each has `.retry` (TTL, dead-letters back) and `.dlq`. Durable queues, persistent messages, manual
ack, bounded prefetch. Delays: 10 s, 60 s, 5 min.

## Rules
- Consumers process only items still `pending`, so redelivery is harmless.
- Validation errors are permanent. Network, ML and database timeouts are transient.
- A parse failure of the whole file marks the job `failed`.
- Limits: 20 MB per file, 20,000 rows per job.
- Stored file names are generated. Never use the uploaded name as a path.
- API and worker share the upload volume behind a `FileStore` interface.

## Enrichment
Only for missing `product_module` or `issue_category`. Allowed values come from config:
modules `tasks, collaboration, payments, notifications, reporting, integrations`.
Categories: `bug, delivery_failure, too_many_alerts, usability, feature_gap, performance, billing, other`.
The model may answer `null`. Never overwrite `source` or `human` values.
Entity extraction is not in v1.

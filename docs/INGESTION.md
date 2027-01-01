# Ingestion

## Source formats

| Source | Format | Required fields | Optional fields |
|---|---|---|---|
| customers | CSV (`POST /customers/import`) | `external_id`, `name`, `segment` (`enterprise`, `mid_market`, `smb`, `free`) | |
| support_ticket | CSV or JSON array | `ticket_id`, `subject`, `message`, `created_at` | `customer_id`, `product_module`, `priority` (`low`, `medium`, `high`, `urgent`) |
| feedback | CSV or JSON array | `feedback_id`, `kind` (`feature_request`, `review`, `interview`), `text`, `created_at` | `title`, `customer_id`, `rating` (1-5), `product_module` |
| product_doc | Markdown or PDF | `doc_id`, `title`, `updated_at`, body | `product_module`, `restricted` |
| release_note | Markdown (or JSON) | `release_id`, `version`, `released_at`, body | `product_module` |
| decision_record | Markdown (or JSON) | `decision_id`, `title`, `status`, `decided_at`, body | `feature_key`, `reason`, `constraints`, `restricted` |

- Markdown metadata uses flat `key: value` frontmatter lines, not full YAML. For missing Markdown
  fields, parsing supplies a hash-based id, a `doc`/`release`/`decision` title fallback, Unix epoch for
  missing dates, and `planned` for missing decision status. `constraints` must be a string array, which
  the flat Markdown frontmatter parser cannot produce; use a JSON decision record when constraints
  are needed.
- PDF imports are currently useful for `product_doc`. The API sends form fields `doc_id`, `title`,
  `updated_at`, `product_module` and `restricted`; the worker joins ML `/pdf/text` page text into the
  body and validates with the product-doc schema.
- `occurred_at` comes from `created_at`, `updated_at`, `released_at` or `decided_at`.
- Customers import runs synchronously in the API inside one transaction (invalid rows are listed and
  skipped); there is no separate row-count cap beyond the 20 MiB multipart limit.
- Decision records also upsert a `decisions` row for their document.

## Queues

Exchange `pip.ingest` (direct, durable). Durable queues with persistent messages, manual ack and
bounded prefetch (`WORKER_PREFETCH`, default 10).

| Queue | Payload |
|---|---|
| `ingest.parse` | `{ jobId }` |
| `ingest.process` | `{ jobId, itemIds }` (batches of at most 50) |
| `ingest.enrich` | `{ workspaceId, documentIds }` |
| `cluster.run` | `{ workspaceId, runId }` |
| `ingest.process.retry.10s` | same process payload, TTL 10 s, dead-letters back to `ingest.process` |
| `ingest.process.retry.60s` | same process payload, TTL 60 s, dead-letters back to `ingest.process` |
| `ingest.process.retry.5m` | declared with 5 min TTL but not selected by the consumer |
| `ingest.process.dlq` | copy of the exhausted process message |

Job enqueueing goes through the transactional `outbox` table and the worker relay. Retry and DLQ
publishes are direct channel publishes after the original message is acked.

## Rules

- Consumers process only items still `pending` and lock the item row inside the write transaction, so
  redelivery is idempotent.
- Validation errors (Zod errors or messages containing `Invalid`) mark the item `failed` with
  `INVALID_ROW` and do not throw. All other processing errors are transient and fail the batch.
- Process retry: attempt 0 -> 10 s queue, attempt 1 -> 60 s queue, attempt 2 -> mark pending items in
  the batch failed (`RETRY_EXHAUSTED`), publish to DLQ, ack.
- A parse failure of the whole file marks the job `failed` and acks the message; parse messages are
  not retried and have no DLQ.
- Parse jobs reject more than 20,000 parsed items (the job ends `failed`). API upload limit is 20 MiB.
  PDF extraction rejects documents over 200 pages.
- Stored files use generated names (`randomUUID`) under `UPLOAD_DIR`; the original name is kept on the
  job for display/format detection. There is no `FileStore` abstraction. The API and worker must see
  the same upload directory (both use `config.UPLOAD_DIR`, default `./.data/uploads`; relative paths
  in `.env` are resolved against the `.env` directory by `loadEnvironment()`).
- RabbitMQ connection appends `frameMax=131072` because RabbitMQ 4 rejects the amqplib default frame
  size.
- Enrich and cluster consumers ack on success; on failure they `nack` with `requeue=false`, so the
  message is discarded with no retry/DLQ (enrichment may remain missing; a cluster run may remain
  `queued` or `running`).

## Enrichment

Runs only for documents missing `product_module` or `issue_category`. Allowed modules:
`tasks, collaboration, payments, notifications, reporting, integrations`. Categories: `bug,
delivery_failure, too_many_alerts, usability, feature_gap, performance, billing, other`.

The current consumer uses the deterministic keyword classifier `classifyWithKeywords` in
`packages/core/src/enrichment.ts` (the `enrichPrompt` template exists but is not called). It may
return `null`; missing fields stay `null`. When it fills a field it records `module_source =
'category_source = 'llm'` (no separate deterministic source value exists in the current code). It
only writes while the field is still null and never overwrites existing values. No entity extraction
and no HTTP endpoint for editing document metadata exist in v1.

# Database

PostgreSQL with pgvector. Prisma owns ordinary tables. Vector, tsvector and special indexes are raw
SQL inside Prisma migrations (map them as `Unsupported` and query with parameterized raw SQL).
All ids are UUID unless noted. All timestamps are `timestamptz`.

## Tables
| Table | Columns |
|---|---|
| users | id, email unique, password_hash, created_at |
| workspaces | id, name, created_at |
| memberships | user_id, workspace_id, role; PK(user_id, workspace_id) |
| customers | id, workspace_id, external_id, name, segment (enterprise, mid_market, smb, free); unique(workspace_id, external_id) |
| ingestion_jobs | id, workspace_id, source_type, file_name, file_path, file_sha256, metadata jsonb, status, total_items, error, created_by, created_at, finished_at |
| job_items | id, job_id, item_index, raw jsonb, status (pending, processed, skipped, failed), attempts, error_code, error_message, document_id; unique(job_id, item_index) |
| outbox | id bigserial, routing_key, payload jsonb, created_at, published_at |
| documents | see below |
| chunks | see below |
| decisions | id, workspace_id, document_id, feature_key, title, status (approved, postponed, rejected, planned, shipped), reason, constraints text[], decided_at |
| cluster_runs | id, workspace_id, status, params jsonb, noise_count, created_at |
| clusters | id, run_id, label, label_source (llm, human), summary, size |
| cluster_members | cluster_id, document_id |
| query_runs | id, workspace_id, user_id, question, route, plan jsonb, retrieved jsonb, sql_results jsonb, answer jsonb, status, degraded, latency_ms jsonb, input_tokens, output_tokens, cost_usd, model, prompt_version, created_at |

## documents
id, workspace_id, source_type, external_id, title, body, raw jsonb, content_hash,
customer_external_id null, product_module null, module_source null, issue_category null,
category_source null, priority null, rating null, occurred_at, restricted bool default false,
created_at, updated_at.
Unique(workspace_id, source_type, external_id).

Segment is read by joining `customers` on (workspace_id, external_id = customer_external_id), so late
customer imports apply immediately. Decisions take visibility from their source document.

## chunks
```sql
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE chunks (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL,
  document_id uuid NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  ordinal int NOT NULL,
  heading_path text NOT NULL DEFAULT '',
  content text NOT NULL,
  token_count int NOT NULL,
  embedding vector(768) NOT NULL,
  embedding_model text NOT NULL,
  identifiers text[] NOT NULL DEFAULT '{}',
  tsv tsvector GENERATED ALWAYS AS
    (to_tsvector('english', heading_path || ' ' || content)) STORED,
  UNIQUE (document_id, ordinal)
);
CREATE INDEX chunks_embedding_idx ON chunks USING hnsw (embedding vector_cosine_ops);
CREATE INDEX chunks_tsv_idx ON chunks USING gin (tsv);
CREATE INDEX chunks_ident_idx ON chunks USING gin (identifiers);
CREATE INDEX chunks_ws_idx ON chunks (workspace_id);
```

## Other indexes
- documents (workspace_id, source_type, occurred_at)
- documents (workspace_id, product_module, occurred_at)
- job_items (job_id, status)
- outbox (id) WHERE published_at IS NULL

## Filtered vector search
HNSW applies filters after the index scan, so selective filters can return too few rows.
With pgvector 0.8 or later, run inside a transaction:
`SET LOCAL hnsw.iterative_scan = strict_order;`
Test it with a filter that matches under 1% of rows.

## Changing the embedding model
The current semantic model is Ollama `nomic-embed-text`, stored as 768-dimensional vectors. A new dimension means a new column and index, a backfill job, then a switch. Never mix models.

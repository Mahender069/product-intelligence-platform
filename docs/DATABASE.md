# Database

PostgreSQL 16 with pgvector (`pgvector/pgvector:pg16`). Prisma owns ordinary tables and models;
vector, generated `tsvector`, enums and special indexes are created by raw SQL in Prisma migrations.
The Prisma schema uses `Unsupported("vector(768)")` and `Unsupported("tsvector")` for those columns.
All ids are UUID except `outbox.id` (`bigint` identity); timestamps are `timestamptz`.

Four migrations exist and are applied in order:

1. `0001_phase1_schema` - extensions (`pgcrypto`, `vector`), enums, all core tables/indexes.
2. `0002_phase3_job_metadata` - adds `ingestion_jobs.metadata jsonb`.
3. `0003_phase9_enrichment_reports` - adds `enrichment_reports`.
4. `0004_semantic_embeddings` - moves `chunks.embedding` from `vector(384)` to `vector(768)` by
   padding old vectors with zeros, rebuilds the HNSW index. Stored vectors must then be regenerated
   by `pnpm embeddings:backfill` (Ollama `nomic-embed-text`) or newly ingested with the configured
   embedding provider. Never edit an applied migration.

## Tables

| Table | Columns |
|---|---|
| `users` | `id`, `email` unique, `password_hash`, `created_at` |
| `workspaces` | `id`, `name`, `created_at` |
| `memberships` | `user_id`, `workspace_id`, `role` (`membership_role`: `admin`, `pm`, `viewer`), PK `(user_id, workspace_id)` |
| `customers` | `id`, `workspace_id`, `external_id`, `name`, `segment` (`customer_segment`: `enterprise`, `mid_market`, `smb`, `free`), unique `(workspace_id, external_id)` |
| `ingestion_jobs` | `id`, `workspace_id`, `source_type`, `file_name`, `file_path`, `file_sha256`, `metadata jsonb` nullable, `status`, `total_items`, `error`, `created_by`, `created_at`, `finished_at` |
| `job_items` | `id`, `job_id`, `item_index`, `raw jsonb`, `status` (`job_item_status`: `pending`, `processed`, `skipped`, `failed`), `attempts`, `error_code`, `error_message`, `document_id` nullable; unique `(job_id, item_index)` |
| `outbox` | `id bigint identity`, `routing_key`, `payload jsonb`, `created_at`, `published_at` nullable |
| `documents` | see below |
| `chunks` | see below |
| `decisions` | `id`, `workspace_id`, `document_id`, `feature_key`, `title`, `status` (`decision_status`: `approved`, `postponed`, `rejected`, `planned`, `shipped`), `reason`, `constraints text[]`, `decided_at` nullable |
| `cluster_runs` | `id`, `workspace_id`, `status`, `params jsonb`, `noise_count`, `created_at` |
| `clusters` | `id`, `run_id`, `label`, `label_source` (`label_source`: `llm`, `human`), `summary`, `size` |
| `cluster_members` | `cluster_id`, `document_id`, PK `(cluster_id, document_id)` |
| `enrichment_reports` | `id`, `workspace_id`, `created_by`, `item_count`, `enrichment_accuracy` nullable, `cluster_purity` nullable, `labels jsonb`, `created_at` |
| `query_runs` | `id`, `workspace_id`, `user_id`, `question`, `route`, `plan jsonb`, `retrieved jsonb`, `sql_results jsonb`, `answer jsonb`, `status`, `degraded bool`, `latency_ms jsonb`, `input_tokens`, `output_tokens`, `cost_usd numeric(12,6)`, `model`, `prompt_version`, `created_at` |

### `documents`

`id`, `workspace_id`, `source_type`, `external_id`, `title`, `body`, `raw jsonb`, `content_hash`,
`customer_external_id` nullable, `product_module` nullable, `module_source` nullable,
`issue_category` nullable, `category_source` nullable, `priority` int nullable, `rating` int nullable,
`occurred_at` nullable, `restricted bool default false`, `created_at`, `updated_at`.

- Unique: `(workspace_id, source_type, external_id)`.
- Customer segment is not stored on documents. Read it by joining `customers` on
  `(workspace_id, external_id = customer_external_id)` so late customer imports apply immediately.
- Decisions take visibility from the related document (`restricted`).

### `chunks`

```sql
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE chunks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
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

`embedding_model` records the producer per chunk (`deterministic-768`, `nomic-embed-text`, or the
configured model name). Query embeddings must use the same model as the stored chunks.

## Other indexes

- `ingestion_jobs` `(workspace_id, status)`
- `job_items` `(job_id, status)`
- `outbox` partial index `outbox_unpublished_idx` on `(id) WHERE published_at IS NULL` (migration
  0001 creates a partial B-tree; `schema.prisma` annotates this named index as `Brin` and does not
  model the partial predicate)
- `documents` `(workspace_id, source_type, occurred_at)` and
  `(workspace_id, product_module, occurred_at)`
- `decisions` `(workspace_id, feature_key, status)`
- `query_runs` `(workspace_id, created_at)`
- `enrichment_reports` `(workspace_id, created_at)`

There is no row-level security policy in PostgreSQL. Tenant and role predicates are enforced in
application SQL and repository scope objects; the database user is the table owner.

## Vector search notes

- Similarity is cosine distance (`<=>`) over 768 dimensions; retrieval requests `LIMIT 30` per list.
- HNSW filters are applied after index traversal, so selective workspace/role/module filters can
  return fewer than 30 vector candidates. The repository does not set `hnsw.iterative_scan`; treat
  this as a known scaling limitation and measure before enabling iterative scanning.
- The committed `docs/EVALUATION` baseline used deterministic-768 query/chunk vectors. After a
  `nomic-embed-text` backfill, rerun `pnpm seed` before reproducing that deterministic baseline.
- Changing embedding model dimension requires a new migration/column/backfill as in `0004`; never
  mix models in one search path.

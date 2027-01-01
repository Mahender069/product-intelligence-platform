BEGIN;

DROP INDEX IF EXISTS chunks_embedding_idx;
ALTER TABLE chunks ADD COLUMN embedding_new vector(768);
UPDATE chunks
SET embedding_new = (embedding::real[] || array_fill(0::real, ARRAY[384]))::vector(768);
ALTER TABLE chunks ALTER COLUMN embedding_new SET NOT NULL;
ALTER TABLE chunks DROP COLUMN embedding;
ALTER TABLE chunks RENAME COLUMN embedding_new TO embedding;
CREATE INDEX chunks_embedding_idx ON chunks USING hnsw (embedding vector_cosine_ops);

COMMIT;

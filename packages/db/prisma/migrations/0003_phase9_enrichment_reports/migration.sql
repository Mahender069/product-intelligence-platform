CREATE TABLE enrichment_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES users(id),
  item_count int NOT NULL,
  enrichment_accuracy double precision,
  cluster_purity double precision,
  labels jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX enrichment_reports_workspace_created_idx ON enrichment_reports (workspace_id, created_at);

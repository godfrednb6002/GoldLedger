ALTER TABLE workers
  ADD COLUMN deleted_at timestamptz,
  ADD COLUMN deleted_by_user_id uuid REFERENCES users(user_id) ON DELETE SET NULL;

CREATE INDEX workers_active_by_workspace_created
  ON workers (workspace_id, created_at DESC)
  WHERE deleted_at IS NULL;

UPDATE workspace_settings
SET default_weight_unit = 'g', updated_at = now()
WHERE default_weight_unit <> 'g';

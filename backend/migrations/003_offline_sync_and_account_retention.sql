ALTER TABLE users
  ADD COLUMN deactivated_at timestamptz,
  ADD COLUMN deactivated_by_user_id uuid REFERENCES users(user_id) ON DELETE SET NULL;

ALTER TABLE workers
  ALTER COLUMN created_by_user_id DROP NOT NULL,
  DROP CONSTRAINT workers_created_by_user_id_fkey,
  ADD CONSTRAINT workers_created_by_user_id_fkey
    FOREIGN KEY (created_by_user_id) REFERENCES users(user_id) ON DELETE SET NULL;

ALTER TABLE records
  ALTER COLUMN created_by_user_id DROP NOT NULL,
  DROP CONSTRAINT records_created_by_user_id_fkey,
  ADD CONSTRAINT records_created_by_user_id_fkey
    FOREIGN KEY (created_by_user_id) REFERENCES users(user_id) ON DELETE SET NULL;

ALTER TABLE worker_status_overrides
  ALTER COLUMN updated_by_user_id DROP NOT NULL,
  DROP CONSTRAINT worker_status_overrides_updated_by_user_id_fkey,
  ADD CONSTRAINT worker_status_overrides_updated_by_user_id_fkey
    FOREIGN KEY (updated_by_user_id) REFERENCES users(user_id) ON DELETE SET NULL;

CREATE TABLE worker_opening_balances (
  worker_id uuid PRIMARY KEY REFERENCES workers(worker_id) ON DELETE CASCADE,
  weight_lbs numeric(14, 4) NOT NULL DEFAULT 0 CHECK (weight_lbs >= 0),
  chop_balance numeric(14, 2) NOT NULL DEFAULT 0 CHECK (chop_balance >= 0)
);

CREATE TABLE sync_conflicts (
  conflict_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  operation_id uuid NOT NULL UNIQUE,
  workspace_id uuid NOT NULL REFERENCES workspaces(workspace_id) ON DELETE CASCADE,
  entity_type text NOT NULL CHECK (entity_type IN ('settings', 'worker_status')),
  entity_id text NOT NULL,
  proposed_value jsonb NOT NULL,
  server_value jsonb NOT NULL,
  base_version timestamptz NOT NULL,
  server_version timestamptz NOT NULL,
  requested_by_user_id uuid REFERENCES users(user_id) ON DELETE SET NULL,
  resolution text NOT NULL DEFAULT 'pending'
    CHECK (resolution IN ('pending', 'kept_server', 'applied_proposed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolved_by_user_id uuid REFERENCES users(user_id) ON DELETE SET NULL,
  CHECK (
    (resolution = 'pending' AND resolved_at IS NULL)
    OR (resolution <> 'pending' AND resolved_at IS NOT NULL)
  )
);

CREATE INDEX sync_conflicts_workspace_pending_idx
  ON sync_conflicts (workspace_id, created_at DESC)
  WHERE resolution = 'pending';

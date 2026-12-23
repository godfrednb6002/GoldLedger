CREATE TABLE weekly_expense_weeks (
  workspace_id uuid NOT NULL REFERENCES workspaces(workspace_id) ON DELETE CASCADE,
  week_start date NOT NULL,
  capital numeric(14, 2) NOT NULL CHECK (capital >= 0),
  updated_by_user_id uuid REFERENCES users(user_id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, week_start)
);

CREATE TABLE weekly_expense_entries (
  workspace_id uuid NOT NULL REFERENCES workspaces(workspace_id) ON DELETE CASCADE,
  week_start date NOT NULL,
  day_index smallint NOT NULL CHECK (day_index BETWEEN 0 AND 6),
  weight_g numeric(14, 4) NOT NULL DEFAULT 0 CHECK (weight_g >= 0),
  chop_owed numeric(14, 2) NOT NULL DEFAULT 0 CHECK (chop_owed >= 0),
  tips numeric(14, 2) NOT NULL DEFAULT 0 CHECK (tips >= 0),
  others numeric(14, 2) NOT NULL DEFAULT 0 CHECK (others >= 0),
  updated_by_user_id uuid REFERENCES users(user_id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, week_start, day_index)
);

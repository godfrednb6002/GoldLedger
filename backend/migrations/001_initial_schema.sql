CREATE TABLE roles (
  role_code text PRIMARY KEY,
  name text NOT NULL UNIQUE
);

CREATE TABLE approval_statuses (
  status_code text PRIMARY KEY,
  name text NOT NULL UNIQUE
);

CREATE TABLE currencies (
  currency_code char(3) PRIMARY KEY,
  name text NOT NULL UNIQUE
);

CREATE TABLE weight_units (
  unit_code text PRIMARY KEY,
  name text NOT NULL UNIQUE,
  grams_per_unit numeric(12, 6) NOT NULL CHECK (grams_per_unit > 0)
);

CREATE TABLE record_categories (
  category_code text PRIMARY KEY,
  name text NOT NULL UNIQUE
);

CREATE TABLE amount_types (
  amount_type_code text PRIMARY KEY,
  name text NOT NULL UNIQUE
);

CREATE TABLE worker_statuses (
  status_code text PRIMARY KEY,
  name text NOT NULL UNIQUE
);

INSERT INTO roles (role_code, name) VALUES
  ('admin', 'Administrator'),
  ('member', 'Member');

INSERT INTO approval_statuses (status_code, name) VALUES
  ('pending', 'Pending'),
  ('approved', 'Approved'),
  ('rejected', 'Rejected');

INSERT INTO currencies (currency_code, name) VALUES
  ('GHS', 'Ghana cedi'),
  ('USD', 'US dollar');

INSERT INTO weight_units (unit_code, name, grams_per_unit) VALUES
  ('lbs', 'Pounds', 453.592370),
  ('g', 'Grams', 1);

INSERT INTO record_categories (category_code, name) VALUES
  ('chops', 'Chops given out'),
  ('payout', 'Buy Gold'),
  ('chops-paid', 'Chops paid back');

INSERT INTO amount_types (amount_type_code, name) VALUES
  ('chops_given', 'Chops given'),
  ('chops_repaid', 'Chops repaid'),
  ('amount_paid', 'Amount paid'),
  ('amount_allowed', 'Amount allowed'),
  ('chop_paid_back', 'Chop paid back');

INSERT INTO worker_statuses (status_code, name) VALUES
  ('active', 'Active'),
  ('on_leave', 'On Leave'),
  ('stopped_working', 'Stopped Working'),
  ('not_active', 'Not Active');

CREATE TABLE workspaces (
  workspace_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO workspaces (workspace_id, name) VALUES
  ('00000000-0000-4000-8000-000000000001', 'GoldLedger');

CREATE TABLE users (
  user_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  full_name text NOT NULL CHECK (length(trim(full_name)) BETWEEN 1 AND 120),
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX users_email_lower_unique ON users (lower(email));

CREATE TABLE workspace_memberships (
  workspace_id uuid NOT NULL REFERENCES workspaces(workspace_id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, user_id)
);

CREATE TABLE user_roles (
  workspace_id uuid NOT NULL,
  user_id uuid NOT NULL,
  role_code text NOT NULL REFERENCES roles(role_code),
  assigned_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, user_id, role_code),
  FOREIGN KEY (workspace_id, user_id)
    REFERENCES workspace_memberships(workspace_id, user_id) ON DELETE CASCADE
);

CREATE TABLE account_approvals (
  workspace_id uuid NOT NULL,
  user_id uuid NOT NULL,
  status_code text NOT NULL REFERENCES approval_statuses(status_code),
  requested_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by_user_id uuid REFERENCES users(user_id) ON DELETE SET NULL,
  PRIMARY KEY (workspace_id, user_id),
  FOREIGN KEY (workspace_id, user_id)
    REFERENCES workspace_memberships(workspace_id, user_id) ON DELETE CASCADE,
  CHECK (
    (status_code = 'pending' AND reviewed_at IS NULL)
    OR (status_code <> 'pending' AND reviewed_at IS NOT NULL)
  )
);

CREATE TABLE workspace_settings (
  workspace_id uuid PRIMARY KEY REFERENCES workspaces(workspace_id) ON DELETE CASCADE,
  currency_code char(3) NOT NULL REFERENCES currencies(currency_code),
  default_weight_unit text NOT NULL REFERENCES weight_units(unit_code),
  default_price_per_pound numeric(14, 2) NOT NULL CHECK (default_price_per_pound >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO workspace_settings (
  workspace_id,
  currency_code,
  default_weight_unit,
  default_price_per_pound
) VALUES (
  '00000000-0000-4000-8000-000000000001',
  'GHS',
  'lbs',
  1030
);

CREATE TABLE workers (
  worker_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(workspace_id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
  created_by_user_id uuid NOT NULL REFERENCES users(user_id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, worker_id)
);

CREATE TABLE worker_status_overrides (
  worker_id uuid PRIMARY KEY REFERENCES workers(worker_id) ON DELETE CASCADE,
  status_code text NOT NULL REFERENCES worker_statuses(status_code),
  updated_by_user_id uuid NOT NULL REFERENCES users(user_id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE records (
  record_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(workspace_id) ON DELETE CASCADE,
  worker_id uuid NOT NULL,
  category_code text NOT NULL REFERENCES record_categories(category_code),
  happened_at timestamptz NOT NULL DEFAULT now(),
  created_by_user_id uuid NOT NULL REFERENCES users(user_id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, record_id),
  FOREIGN KEY (workspace_id, worker_id)
    REFERENCES workers(workspace_id, worker_id)
);

CREATE TABLE record_weights (
  record_id uuid PRIMARY KEY REFERENCES records(record_id) ON DELETE CASCADE,
  weight_lbs numeric(14, 4) NOT NULL CHECK (weight_lbs > 0)
);

CREATE TABLE record_prices (
  record_id uuid PRIMARY KEY REFERENCES records(record_id) ON DELETE CASCADE,
  currency_code char(3) NOT NULL REFERENCES currencies(currency_code),
  price_per_pound numeric(14, 2) NOT NULL CHECK (price_per_pound >= 0)
);

CREATE TABLE record_amounts (
  record_id uuid NOT NULL REFERENCES records(record_id) ON DELETE CASCADE,
  amount_type_code text NOT NULL REFERENCES amount_types(amount_type_code),
  currency_code char(3) NOT NULL REFERENCES currencies(currency_code),
  amount numeric(14, 2) NOT NULL CHECK (amount >= 0),
  PRIMARY KEY (record_id, amount_type_code)
);

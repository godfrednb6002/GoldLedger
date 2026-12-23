ALTER TABLE workspace_settings
  ADD COLUMN capital numeric(14, 2) NOT NULL DEFAULT 0 CHECK (capital >= 0);

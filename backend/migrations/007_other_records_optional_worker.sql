ALTER TABLE records
  ALTER COLUMN worker_id DROP NOT NULL;

ALTER TABLE records
  ADD CONSTRAINT records_worker_required_unless_other
  CHECK (category_code = 'other' OR worker_id IS NOT NULL);

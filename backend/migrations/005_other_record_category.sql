ALTER TABLE records
  ADD COLUMN IF NOT EXISTS purpose text;

INSERT INTO record_categories (category_code, name)
VALUES ('other', 'Other')
ON CONFLICT (category_code) DO NOTHING;

INSERT INTO amount_types (amount_type_code, name)
VALUES ('other_amount', 'Other amount')
ON CONFLICT (amount_type_code) DO NOTHING;

ALTER TABLE users
  ALTER COLUMN password_hash DROP NOT NULL,
  ADD COLUMN auth_subject text;

CREATE UNIQUE INDEX users_auth_subject_unique
  ON users (auth_subject)
  WHERE auth_subject IS NOT NULL;

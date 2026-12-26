-- One row per reset link that was sent. Only a hash is kept, so a copy of this table opens nothing.
CREATE TABLE IF NOT EXISTS password_resets (
  "tokenHash" text PRIMARY KEY,
  "userId" uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "expiresAt" timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS password_resets_user_idx ON password_resets ("userId");

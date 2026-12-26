-- "Block and leave" in a matched call. A blocked pair is never matched again, in either direction.
CREATE TABLE IF NOT EXISTS blocks (
  blocker uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker, blocked),
  CHECK (blocker <> blocked)
);

CREATE INDEX IF NOT EXISTS blocks_blocked_idx ON blocks (blocked);

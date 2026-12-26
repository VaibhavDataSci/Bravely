-- Reports about strangers met in a matched call or a public room. "outcome" stays empty until somebody has looked at it.
CREATE TABLE IF NOT EXISTS people_reports (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reporter uuid REFERENCES users(id) ON DELETE SET NULL,
  reported uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "roomId" text NOT NULL,
  reason text NOT NULL,
  note text NOT NULL DEFAULT '',
  outcome text CHECK (outcome IN ('paused', 'dismissed')),
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  UNIQUE (reporter, reported, "roomId")
);

CREATE INDEX IF NOT EXISTS people_reports_reported_idx ON people_reports (reported) WHERE outcome IS NULL;

-- Set after a report was checked: this person can no longer meet strangers. Private rooms and solo practice still work.
ALTER TABLE users ADD COLUMN IF NOT EXISTS "strangersOff" boolean NOT NULL DEFAULT false;

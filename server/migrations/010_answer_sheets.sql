-- "Your answer" in Play: one common question at a time, answered in six short lines. Only the best line of each try and
-- its numbers are kept, not everything that was said. Place 7 means the sheet is finished: said to an interviewer, or skipped.
CREATE TABLE IF NOT EXISTS answer_lines (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  "userId" uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sheet integer NOT NULL CHECK (sheet >= 0),
  place integer NOT NULL CHECK (place BETWEEN 1 AND 7),
  met boolean NOT NULL,
  measures jsonb,
  line text,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  UNIQUE ("userId", sheet, place)
);

-- At most one a day from one friend to another. "day" is the sender's own day.
CREATE TABLE IF NOT EXISTS nudges (
  "fromUser" uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "toUser" uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day date NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("fromUser", "toUser", day),
  CHECK ("fromUser" <> "toUser")
);
CREATE INDEX IF NOT EXISTS nudges_to_created_idx ON nudges ("toUser", "createdAt");

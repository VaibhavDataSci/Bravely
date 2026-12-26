-- Sign-ins from before this moment no longer count. Set by a password change and by "sign out other devices".
ALTER TABLE users ADD COLUMN IF NOT EXISTS "signedOutAt" timestamptz;

-- How many AI requests an account made on its latest day. One row per person.
CREATE TABLE IF NOT EXISTS ai_use (
  "userId" uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  day date NOT NULL,
  requests integer NOT NULL
);

-- Deleting a session must not free its recording, or the same answer could earn XP again.
ALTER TABLE used_takes DROP CONSTRAINT IF EXISTS "used_takes_sessionId_fkey";
ALTER TABLE used_takes ADD CONSTRAINT "used_takes_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES sessions(id) ON DELETE SET NULL;

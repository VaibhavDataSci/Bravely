-- Everything a person earns, one row per award. Weekly leagues are counted from here.
CREATE TABLE IF NOT EXISTS xp_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  "userId" uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount integer NOT NULL CHECK (amount > 0),
  source text NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS xp_events_user_created_idx ON xp_events ("userId", "createdAt");

-- One recorded answer can be saved once, whatever the browser sends.
CREATE TABLE IF NOT EXISTS used_takes (
  id text PRIMARY KEY,
  "userId" uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "sessionId" uuid REFERENCES sessions(id) ON DELETE CASCADE,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS coding_rounds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "userId" uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "clientId" uuid NOT NULL,
  problems jsonb NOT NULL,
  solved integer NOT NULL,
  total integer NOT NULL,
  "durationSec" integer NOT NULL,
  xp integer NOT NULL DEFAULT 0,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  UNIQUE ("userId", "clientId")
);
CREATE INDEX IF NOT EXISTS coding_rounds_user_created_idx ON coding_rounds ("userId", "createdAt" DESC);

-- Private to its owner. Only a short summary goes to the interviewer.
CREATE TABLE IF NOT EXISTS resumes (
  "userId" uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  filename text NOT NULL,
  text text NOT NULL,
  skills jsonb NOT NULL DEFAULT '[]',
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS "friendCode" text;
CREATE UNIQUE INDEX IF NOT EXISTS users_friend_code_idx ON users ("friendCode");
ALTER TABLE users ADD COLUMN IF NOT EXISTS buddy text NOT NULL DEFAULT 'sheru';

-- The lower id always comes first, so a pair can exist only once and nobody can befriend themselves.
CREATE TABLE IF NOT EXISTS friendships (
  "userA" uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "userB" uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "requestedBy" uuid NOT NULL,
  accepted boolean NOT NULL DEFAULT false,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("userA", "userB"),
  CHECK ("userA" < "userB"),
  CHECK ("requestedBy" IN ("userA", "userB"))
);
CREATE INDEX IF NOT EXISTS friendships_b_idx ON friendships ("userB");

CREATE TABLE IF NOT EXISTS leagues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  week date NOT NULL,
  tier integer NOT NULL,
  settled boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS leagues_week_idx ON leagues (week, tier);

CREATE TABLE IF NOT EXISTS league_members (
  "leagueId" uuid NOT NULL REFERENCES leagues(id) ON DELETE CASCADE,
  "userId" uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week date NOT NULL,
  "finalRank" integer,
  -- Set when the week is closed. The newest one is this person's tier, so closing a league never locks other people's accounts.
  "nextTier" integer,
  PRIMARY KEY ("leagueId", "userId"),
  UNIQUE ("userId", week)
);

CREATE TABLE IF NOT EXISTS duels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "fromUser" uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "toUser" uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  question text NOT NULL,
  -- Four marks from 0 to 100 per person: pace, pauses, fillers, words.
  "fromParts" jsonb,
  "toParts" jsonb,
  "fromStarted" timestamptz,
  "toStarted" timestamptz,
  "expiresAt" timestamptz NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "finishedAt" timestamptz,
  CHECK ("fromUser" <> "toUser")
);
CREATE INDEX IF NOT EXISTS duels_from_idx ON duels ("fromUser", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS duels_to_idx ON duels ("toUser", "createdAt" DESC);
-- One open duel per pair, in either direction.
CREATE UNIQUE INDEX IF NOT EXISTS duels_open_pair_idx
  ON duels (least("fromUser", "toUser"), greatest("fromUser", "toUser")) WHERE "finishedAt" IS NULL;

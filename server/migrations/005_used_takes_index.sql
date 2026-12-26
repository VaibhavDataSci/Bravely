-- Deleting a session or an account removes its recordings; without these every delete reads the whole table.
CREATE INDEX IF NOT EXISTS used_takes_session_idx ON used_takes ("sessionId");
CREATE INDEX IF NOT EXISTS used_takes_user_idx ON used_takes ("userId");

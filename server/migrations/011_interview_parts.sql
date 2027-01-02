-- An interview with a set length is scored part by part: your resume, the focus, a hard case, your own questions.
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS minutes integer;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS sections jsonb;

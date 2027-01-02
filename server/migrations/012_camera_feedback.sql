-- What the camera saw during each answer, as a few numbers: where somebody looked, if they leaned, how often they smiled. Never a picture.
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS camera jsonb;

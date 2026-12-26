-- The five animals were replaced by four new characters. Everyone keeps a picture.
ALTER TABLE users ALTER COLUMN buddy SET DEFAULT 'rex';
UPDATE users SET buddy = CASE buddy WHEN 'mithu' THEN 'neel' WHEN 'gaju' THEN 'leo' WHEN 'dheeru' THEN 'vira' ELSE 'rex' END
WHERE buddy NOT IN ('rex', 'vira', 'leo', 'neel');

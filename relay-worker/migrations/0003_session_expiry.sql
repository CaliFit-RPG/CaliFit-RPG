-- Sitzungen laufen ab. Nur eine neue Spalte an sessions. Zeilenzahlen bleiben.

ALTER TABLE sessions ADD COLUMN expires_at TEXT NOT NULL DEFAULT '';

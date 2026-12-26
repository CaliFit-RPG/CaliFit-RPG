-- Familienbriefkasten. Nichts wird gelöscht oder ersetzt.
-- seq ist UNIQUE und damit indiziert. Ein zweiter Index würde beim Schreiben
-- als zusätzliche Zeile zählen (Free-Tier), deshalb gibt es keinen weiteren.

CREATE TABLE events (
  id TEXT PRIMARY KEY,
  seq INTEGER NOT NULL UNIQUE,
  person_id TEXT NOT NULL,
  device_id TEXT NOT NULL,
  type TEXT NOT NULL,
  local_date TEXT NOT NULL,
  created_at TEXT NOT NULL,
  schema_version INTEGER NOT NULL,
  body TEXT NOT NULL
);

CREATE TABLE devices (
  device_id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL,
  joined_at TEXT NOT NULL,
  revoked INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE profiles (
  person_id TEXT PRIMARY KEY,
  rev INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  device_id TEXT NOT NULL,
  data TEXT NOT NULL
);

CREATE TABLE family (
  id TEXT PRIMARY KEY,
  rev INTEGER NOT NULL,
  data TEXT NOT NULL
);

CREATE TABLE meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

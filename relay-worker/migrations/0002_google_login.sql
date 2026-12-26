-- Google-Anmeldung. Nur neue Tabellen. events, devices, profiles, family und meta bleiben.

CREATE TABLE IF NOT EXISTS identities (
  google_sub TEXT PRIMARY KEY,
  family_id TEXT NOT NULL,
  person_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  device_id TEXT NOT NULL,
  person_id TEXT NOT NULL,
  family_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  revoked INTEGER NOT NULL DEFAULT 0
);

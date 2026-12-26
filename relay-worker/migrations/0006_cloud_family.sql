-- Additive Tabellen für den reinen Cloudflare-D1-Familien-Sync (Option 2, 1-Klick-Deploy).
-- Bricht bestehende Migrationen 0001..0005 nicht und kommt ohne externe Secrets aus.

CREATE TABLE IF NOT EXISTS cloud_config (
  id TEXT PRIMARY KEY,
  passcode_hash TEXT NOT NULL,
  invite_hash TEXT NOT NULL,
  cookie_secret TEXT NOT NULL,
  token_gen INTEGER NOT NULL DEFAULT 1,
  reset_state TEXT NOT NULL,
  state_rev INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cloud_events (
  id TEXT PRIMARY KEY,
  seq INTEGER NOT NULL UNIQUE,
  person_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  body TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cloud_backups (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  reason TEXT NOT NULL,
  event_count INTEGER NOT NULL,
  byte_length INTEGER NOT NULL,
  checksum TEXT NOT NULL,
  jsonl TEXT NOT NULL
);

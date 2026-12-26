-- Beitrittsanträge. Nur diese neue Tabelle.
-- events, devices, profiles, family, meta, identities und sessions bleiben unverändert.
-- pickup_token hält die Sitzung verschlüsselt, bis das Gerät sie einmal abholt.

CREATE TABLE IF NOT EXISTS join_requests (
  id TEXT PRIMARY KEY,
  google_sub TEXT NOT NULL,
  family_id TEXT NOT NULL,
  person_id TEXT NOT NULL,
  device_id TEXT NOT NULL,
  device_key_hash TEXT NOT NULL,
  display_hint TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'declined', 'expired')),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  decided_at TEXT,
  pickup_token TEXT
);

CREATE INDEX IF NOT EXISTS join_requests_family_status ON join_requests (family_id, status);

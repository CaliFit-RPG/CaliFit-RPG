-- Additive Secret-Box für den stabilen, verschlüsselten Cloud-Einladungslink.
-- Ermöglicht wiederholtes Teilen des Einladungslinks, ohne ältere ungenutzte Links zu sperren.

CREATE TABLE IF NOT EXISTS cloud_secrets (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

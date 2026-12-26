-- Ein Google-Konto je Person innerhalb einer Familie (erzwingt Eindeutigkeit atomar in SQLite/D1).
CREATE UNIQUE INDEX IF NOT EXISTS identities_family_person ON identities (family_id, person_id);

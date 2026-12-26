import { ADMIN_DEVICE_KEY, ADMIN_PERSON_KEY, EPOCH_KEY, FAMILY_HASH_KEY, RESET_PERSON_KEY, isPerson } from "./constants";

export async function currentFamilyHashHex(db: D1Database, seed: string | undefined): Promise<string> {
  const row = await db
    .prepare("SELECT value FROM meta WHERE key = ?")
    .bind(FAMILY_HASH_KEY)
    .first<{ value: string }>();
  if (row) {
    return row.value;
  }
  const seeded = (seed ?? "").trim().toLowerCase();
  await db.prepare("INSERT OR IGNORE INTO meta(key, value) VALUES (?, ?)").bind(FAMILY_HASH_KEY, seeded).run();
  const again = await db
    .prepare("SELECT value FROM meta WHERE key = ?")
    .bind(FAMILY_HASH_KEY)
    .first<{ value: string }>();
  if (again) {
    return again.value;
  }
  return seeded;
}

export async function readEpoch(db: D1Database): Promise<number> {
  return readMetaInt(db, EPOCH_KEY);
}

export async function readAdminDevice(db: D1Database): Promise<string | null> {
  const row = await db.prepare("SELECT value FROM meta WHERE key = ?").bind(ADMIN_DEVICE_KEY).first<{ value: string }>();
  return row?.value ?? null;
}

/** Dynamische Admin-Person aus den Metadaten (Fallback auf "Held1" für neutrale Erst-Instanzen). */
export async function readAdminPerson(db: D1Database): Promise<string> {
  const row = await db.prepare("SELECT value FROM meta WHERE key = ?").bind(ADMIN_PERSON_KEY).first<{ value: string }>();
  if (row && isPerson(row.value)) {
    return row.value;
  }
  return "Held1";
}

/** Person, deren Reset die aktuelle Epoche ausgelöst hat. Sonst null (alles oder keine). */
export async function readResetPerson(db: D1Database, epoch: number): Promise<string | null> {
  const row = await db.prepare("SELECT value FROM meta WHERE key = ?").bind(RESET_PERSON_KEY).first<{ value: string }>();
  if (!row) {
    return null;
  }
  try {
    const parsed = JSON.parse(row.value) as { epoch?: unknown; personId?: unknown };
    if (parsed.epoch === epoch && typeof parsed.personId === "string" && isPerson(parsed.personId)) {
      return parsed.personId;
    }
  } catch {
    return null;
  }
  return null;
}

async function readMetaInt(db: D1Database, key: string): Promise<number> {
  const row = await db.prepare("SELECT value FROM meta WHERE key = ?").bind(key).first<{ value: string }>();
  if (!row || !/^[0-9]+$/.test(row.value)) {
    return 0;
  }
  return Number(row.value);
}

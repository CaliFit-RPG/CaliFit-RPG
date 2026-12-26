import { hashesMatch } from "./auth";
import { ADMIN_DEVICE_KEY, ADMIN_PERSON_KEY, FAMILY_ROW_ID, isPerson } from "./constants";
import { currentFamilyHashHex, readAdminDevice, readAdminPerson } from "./meta";
import type { Env } from "./types";

export type Caller = { kind: "family" } | { kind: "session"; deviceId: string; personId: string };

export async function resolveCaller(env: Env, token: string): Promise<Caller | null> {
  if (await hashesMatch(await currentFamilyHashHex(env.DB, env.FAMILY_TOKEN_HASH), token)) {
    return { kind: "family" };
  }
  return null;
}

export function personAllowed(caller: Caller, personId: string): boolean {
  return caller.kind === "family" || caller.personId === personId;
}

export async function isAdminSession(env: Env, caller: Caller | null): Promise<boolean> {
  if (caller?.kind !== "session") {
    return false;
  }
  const [adminPerson, adminDevice] = await Promise.all([readAdminPerson(env.DB), readAdminDevice(env.DB)]);
  return caller.personId === adminPerson || (adminDevice !== null && caller.deviceId === adminDevice);
}

export async function rememberPrimaryAdmin(env: Env, deviceId: string, personId: string, asAdmin: boolean): Promise<void> {
  if (!asAdmin) {
    return;
  }
  const current = await readAdminDevice(env.DB);
  if (current === null) {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO meta (key, value) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM meta WHERE key = ?)").bind(
        ADMIN_DEVICE_KEY,
        deviceId,
        ADMIN_DEVICE_KEY,
      ),
      env.DB.prepare("INSERT INTO meta (key, value) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM meta WHERE key = ?)").bind(
        ADMIN_PERSON_KEY,
        personId,
        ADMIN_PERSON_KEY,
      ),
    ]);
    return;
  }
  if (current === deviceId) {
    return;
  }
  const stored = await env.DB.prepare("SELECT revoked FROM devices WHERE device_id = ?")
    .bind(current)
    .first<{ revoked: number }>();
  if (!stored || Number(stored.revoked) !== 0) {
    await env.DB.batch([
      env.DB.prepare("UPDATE meta SET value = ? WHERE key = ?").bind(deviceId, ADMIN_DEVICE_KEY),
      env.DB.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)").bind(ADMIN_PERSON_KEY, personId),
    ]);
  }
}

export function isKnownPerson(personId: string): boolean {
  return personId.length > 0 && isPerson(personId) && FAMILY_ROW_ID.length > 0;
}

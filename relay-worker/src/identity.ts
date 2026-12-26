import { bytesToHex, hashesMatch, sha256Bytes } from "./auth";
import {
  ADMIN_DEVICE_KEY,
  ADMIN_PERSON_KEY,
  DEVICE_KEY_PREFIX,
  FAMILY_ROW_ID,
  MAX_REQUEST_BYTES,
  MIN_ROTATE_TOKEN_BYTES,
  isPerson,
  isUlid,
} from "./constants";
import { verifyGoogleIdToken } from "./google";
import { isRecord, json, readBody } from "./http";
import { currentFamilyHashHex, readAdminDevice, readAdminPerson } from "./meta";
import type { Env } from "./types";

export type Caller = { kind: "family" } | { kind: "session"; deviceId: string; personId: string };

const SESSION_BYTES = 32;
const DAY_MS = 24 * 60 * 60 * 1000;
const SESSION_TTL_MS = 30 * DAY_MS;
const SESSION_RENEW_WITHIN_MS = 7 * DAY_MS;
export const SESSION_LIMIT = 10;
const SESSION_WINDOW_MS = 60 * 60 * 1000;

export async function resolveCaller(env: Env, token: string): Promise<Caller | null> {
  if (await hashesMatch(await currentFamilyHashHex(env.DB, env.FAMILY_TOKEN_HASH), token)) {
    return { kind: "family" };
  }
  if (env.GOOGLE_LOGIN !== "on") {
    return null;
  }
  const hash = bytesToHex(await sha256Bytes(token));
  const row = await env.DB.prepare(
    "SELECT device_id, person_id, family_id, revoked, expires_at FROM sessions WHERE token_hash = ?",
  )
    .bind(hash)
    .first<{ device_id: string; person_id: string; family_id: string; revoked: number; expires_at: string }>();
  if (!row || Number(row.revoked) !== 0 || row.family_id !== FAMILY_ROW_ID || !sessionFresh(row.expires_at)) {
    return null;
  }
  const device = await env.DB.prepare("SELECT revoked FROM devices WHERE device_id = ?")
    .bind(row.device_id)
    .first<{ revoked: number }>();
  if (!device || Number(device.revoked) !== 0) {
    return null;
  }
  await renewSession(env, hash, row.expires_at);
  return { kind: "session", deviceId: row.device_id, personId: row.person_id };
}

/** Bekanntes Sitzungs-Token, das beendet oder abgelaufen ist. Ein lebendes Token zählt nicht. */
export async function sessionEnded(env: Env, token: string): Promise<boolean> {
  const hash = bytesToHex(await sha256Bytes(token));
  const row = await env.DB.prepare("SELECT family_id, revoked, expires_at FROM sessions WHERE token_hash = ?")
    .bind(hash)
    .first<{ family_id: string; revoked: number; expires_at: string }>();
  if (!row || row.family_id !== FAMILY_ROW_ID) {
    return false;
  }
  return Number(row.revoked) !== 0 || !sessionFresh(row.expires_at);
}

export function personAllowed(caller: Caller, personId: string): boolean {
  return caller.kind === "family" || caller.personId === personId;
}

export async function linkIdentity(
  request: Request,
  env: Env,
  caller: Caller | null,
  asAdmin: boolean,
): Promise<Response> {
  const body = await objectBody(request);
  if (body instanceof Response) {
    return body;
  }
  const deviceId = body.deviceId;
  const idToken = body.idToken;
  const deviceKey = offeredDeviceKey(body);
  if (deviceKey instanceof Response) {
    return deviceKey;
  }
  if (!linkShape(body) || typeof deviceId !== "string" || !isUlid(deviceId) || typeof idToken !== "string") {
    return json({ code: "invalid_event" }, 400);
  }
  if (!asAdmin && caller === null) {
    return json({ code: "unauthorized" }, 401);
  }
  const device = await env.DB.prepare("SELECT person_id, revoked FROM devices WHERE device_id = ?")
    .bind(deviceId)
    .first<{ person_id: string; revoked: number }>();
  if (!device) {
    return json({ code: "not_found" }, 404);
  }
  if (Number(device.revoked) !== 0) {
    return json({ code: "forbidden" }, 403);
  }
  if (!asAdmin && caller?.kind === "session" && (caller.deviceId !== deviceId || caller.personId !== device.person_id)) {
    return json({ code: "forbidden" }, 403);
  }
  if (!asAdmin && caller?.kind !== "session") {
    if (deviceKey === undefined || !(await deviceKeyMatches(env, deviceId, deviceKey))) {
      return json({ code: "forbidden" }, 403);
    }
    const adminPerson = await readAdminPerson(env.DB);
    if (device.person_id === adminPerson) {
      const adminDevice = await readAdminDevice(env.DB);
      if (adminDevice === null || deviceId !== adminDevice) {
        return json({ code: "forbidden" }, 403);
      }
    }
  }
  const identity = await verifyGoogleIdToken(idToken, env.GOOGLE_CLIENT_ID ?? "", nowSeconds());
  if (identity === null) {
    return json({ code: "google_rejected" }, 401);
  }
  if (await sessionLimited(env, device.person_id)) {
    return json({ code: "session_limit" }, 429);
  }
  const linked = await rememberIdentity(env, identity.sub, device.person_id);
  if (linked instanceof Response) {
    return linked;
  }
  const sessionToken = await issueSession(env, deviceId, device.person_id);
  return json({ deviceId, personId: device.person_id, sessionToken }, 200);
}

export async function signInIdentity(request: Request, env: Env): Promise<Response> {
  const body = await objectBody(request);
  if (body instanceof Response) {
    return body;
  }
  const deviceId = body.deviceId;
  const idToken = body.idToken;
  if (
    !exactKeys(body, ["idToken", "deviceId"]) ||
    typeof deviceId !== "string" ||
    !isUlid(deviceId) ||
    typeof idToken !== "string"
  ) {
    return json({ code: "invalid_event" }, 400);
  }
  const identity = await verifyGoogleIdToken(idToken, env.GOOGLE_CLIENT_ID ?? "", nowSeconds());
  if (identity === null) {
    return json({ code: "google_rejected" }, 401);
  }
  const known = await env.DB.prepare("SELECT person_id FROM identities WHERE google_sub = ? AND family_id = ?")
    .bind(identity.sub, FAMILY_ROW_ID)
    .first<{ person_id: string }>();
  if (!known || !isPerson(known.person_id)) {
    return json({ code: "not_found" }, 404);
  }
  if (await sessionLimited(env, known.person_id)) {
    return json({ code: "session_limit" }, 429);
  }
  const registered = await ensureDevice(env, deviceId, known.person_id);
  if (registered instanceof Response) {
    return registered;
  }
  await rememberPrimaryAdmin(env, deviceId, known.person_id, false);
  const sessionToken = await issueSession(env, deviceId, known.person_id);
  return json({ deviceId, personId: known.person_id, sessionToken }, 200);
}

export async function isAdminSession(env: Env, caller: Caller | null): Promise<boolean> {
  if (caller?.kind !== "session") {
    return false;
  }
  const [adminPerson, adminDevice] = await Promise.all([readAdminPerson(env.DB), readAdminDevice(env.DB)]);
  return caller.personId === adminPerson || (adminDevice !== null && caller.deviceId === adminDevice);
}

export async function signOutIdentity(env: Env, token: string): Promise<Response> {
  const hash = bytesToHex(await sha256Bytes(token));
  await env.DB.prepare("UPDATE sessions SET revoked = 1 WHERE token_hash = ? AND family_id = ?")
    .bind(hash, FAMILY_ROW_ID)
    .run();
  return json({ signedOut: true }, 200);
}

export async function unlinkIdentity(request: Request, env: Env): Promise<Response> {
  const body = await objectBody(request);
  if (body instanceof Response) {
    return body;
  }
  const personId = body.personId;
  if (!exactKeys(body, ["personId"]) || typeof personId !== "string" || !isPerson(personId)) {
    return json({ code: "invalid_event" }, 400);
  }
  const existing = await env.DB.prepare("SELECT google_sub FROM identities WHERE person_id = ? AND family_id = ?")
    .bind(personId, FAMILY_ROW_ID)
    .first();
  if (!existing) {
    return json({ code: "not_found" }, 404);
  }
  await env.DB.batch([
    env.DB.prepare("DELETE FROM identities WHERE person_id = ? AND family_id = ?").bind(personId, FAMILY_ROW_ID),
    env.DB.prepare("UPDATE sessions SET revoked = 1 WHERE person_id = ? AND family_id = ?").bind(personId, FAMILY_ROW_ID),
  ]);
  return json({ personId, unlinked: true }, 200);
}

async function ensureDevice(env: Env, deviceId: string, personId: string): Promise<true | Response> {
  const existing = await env.DB.prepare("SELECT person_id, revoked FROM devices WHERE device_id = ?")
    .bind(deviceId)
    .first<{ person_id: string; revoked: number }>();
  if (existing) {
    if (Number(existing.revoked) !== 0) {
      return json({ code: "forbidden" }, 403);
    }
    if (existing.person_id !== personId) {
      return json({ code: "person_mismatch" }, 409);
    }
    return true;
  }
  try {
    await env.DB.prepare("INSERT INTO devices (device_id, person_id, joined_at, revoked) VALUES (?, ?, ?, 0)")
      .bind(deviceId, personId, new Date().toISOString())
      .run();
  } catch {
    const raced = await env.DB.prepare("SELECT person_id, revoked FROM devices WHERE device_id = ?")
      .bind(deviceId)
      .first<{ person_id: string; revoked: number }>();
    if (!raced) {
      throw new Error("device_insert_failed");
    }
    if (Number(raced.revoked) !== 0) {
      return json({ code: "forbidden" }, 403);
    }
    if (raced.person_id !== personId) {
      return json({ code: "person_mismatch" }, 409);
    }
  }
  return true;
}

/** Höchstens SESSION_LIMIT neue Sitzungen je Person und Stunde, gezählt an sessions.created_at. */
export async function sessionLimited(env: Env, personId: string, now = new Date()): Promise<boolean> {
  const since = new Date(now.getTime() - SESSION_WINDOW_MS).toISOString();
  const row = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM sessions WHERE person_id = ? AND family_id = ? AND created_at >= ?",
  )
    .bind(personId, FAMILY_ROW_ID, since)
    .first<{ n: number }>();
  return Number(row?.n ?? 0) >= SESSION_LIMIT;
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

export function revokeDeviceSessions(env: Env, deviceId: string): D1PreparedStatement {
  return env.DB.prepare("UPDATE sessions SET revoked = 1 WHERE device_id = ?").bind(deviceId);
}

async function rememberIdentity(env: Env, googleSub: string, personId: string): Promise<true | Response> {
  await env.DB.prepare(
    "INSERT INTO identities (google_sub, family_id, person_id, created_at) SELECT ?, ?, ?, ? " +
      "WHERE NOT EXISTS (SELECT 1 FROM identities WHERE google_sub = ? OR (person_id = ? AND family_id = ?))",
  )
    .bind(googleSub, FAMILY_ROW_ID, personId, new Date().toISOString(), googleSub, personId, FAMILY_ROW_ID)
    .run();
  const row = await env.DB.prepare("SELECT person_id, family_id FROM identities WHERE google_sub = ?")
    .bind(googleSub)
    .first<{ person_id: string; family_id: string }>();
  if (!row || row.person_id !== personId || row.family_id !== FAMILY_ROW_ID) {
    return json({ code: "person_mismatch" }, 409);
  }
  return true;
}

async function issueSession(env: Env, deviceId: string, personId: string): Promise<string> {
  const bytes = new Uint8Array(SESSION_BYTES);
  crypto.getRandomValues(bytes);
  const token = base64Url(bytes);
  const hash = bytesToHex(await sha256Bytes(token));
  const createdAt = new Date();
  await env.DB.prepare(
    "INSERT INTO sessions (token_hash, device_id, person_id, family_id, created_at, revoked, expires_at) VALUES (?, ?, ?, ?, ?, 0, ?)",
  )
    .bind(
      hash,
      deviceId,
      personId,
      FAMILY_ROW_ID,
      createdAt.toISOString(),
      new Date(createdAt.getTime() + SESSION_TTL_MS).toISOString(),
    )
    .run();
  return token;
}

function sessionFresh(expiresAt: string): boolean {
  const at = Date.parse(expiresAt);
  return Number.isFinite(at) && at > Date.now();
}

async function renewSession(env: Env, hash: string, expiresAt: string): Promise<void> {
  const nowMs = Date.now();
  const at = Date.parse(expiresAt);
  const remaining = at - nowMs;
  if (!Number.isFinite(at) || remaining <= 0 || remaining >= SESSION_RENEW_WITHIN_MS) {
    return;
  }
  await env.DB.prepare("UPDATE sessions SET expires_at = ? WHERE token_hash = ? AND revoked = 0")
    .bind(new Date(nowMs + SESSION_TTL_MS).toISOString(), hash)
    .run();
}

function linkShape(body: Record<string, unknown>): boolean {
  const keys = Object.keys(body);
  const allowed = keys.every((key) => key === "idToken" || key === "deviceId" || key === "deviceKey");
  return keys.includes("idToken") && keys.includes("deviceId") && allowed;
}

function offeredDeviceKey(body: Record<string, unknown>): string | undefined | Response {
  if (!Object.prototype.hasOwnProperty.call(body, "deviceKey")) {
    return undefined;
  }
  const value = body.deviceKey;
  if (typeof value !== "string" || new TextEncoder().encode(value).byteLength < MIN_ROTATE_TOKEN_BYTES) {
    return json({ code: "invalid_event" }, 400);
  }
  return value;
}

async function deviceKeyMatches(env: Env, deviceId: string, deviceKey: string): Promise<boolean> {
  const row = await env.DB.prepare("SELECT value FROM meta WHERE key = ?")
    .bind(`${DEVICE_KEY_PREFIX}${deviceId}`)
    .first<{ value: string }>();
  if (!row) {
    return false;
  }
  return hashesMatch(row.value, deviceKey);
}

function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

function exactKeys(body: Record<string, unknown>, keys: readonly string[]): boolean {
  const got = Object.keys(body);
  return got.length === keys.length && keys.every((key) => Object.prototype.hasOwnProperty.call(body, key));
}

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

async function objectBody(request: Request): Promise<Record<string, unknown> | Response> {
  const bytes = await readBodyLimited(request);
  if (bytes instanceof Response) {
    return bytes;
  }
  try {
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
    if (!isRecord(parsed)) {
      return json({ code: "invalid_json" }, 400);
    }
    return parsed;
  } catch {
    return json({ code: "invalid_json" }, 400);
  }
}

async function readBodyLimited(request: Request): Promise<Uint8Array | Response> {
  return readBody(request, MAX_REQUEST_BYTES);
}

import { bytesToHex, hashesMatch, sha256Bytes } from "./auth";
import { DEVICE_KEY_PREFIX, FAMILY_ROW_ID, MAX_REQUEST_BYTES, isPerson, isUlid } from "./constants";
import { givenNameOf, verifyGoogleIdToken } from "./google";
import { sessionLimited } from "./identity";
import { isRecord, json, readBody } from "./http";
import { readAdminPerson } from "./meta";
import type { Env } from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;
const SESSION_TTL_MS = 30 * DAY_MS;
const PICKUP_MS = 10 * 60 * 1000;
const OPEN_CAP = 5;
const DAILY_CAP = 10;
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

type RequestRow = {
  id: string;
  google_sub: string;
  person_id: string;
  device_id: string;
  device_key_hash: string;
  display_hint: string;
  status: string;
  created_at: string;
  expires_at: string;
  decided_at: string | null;
  pickup_token: string | null;
};

export async function createJoinRequest(request: Request, env: Env): Promise<Response> {
  const body = await objectBody(request);
  if (body instanceof Response) {
    return body;
  }
  const idToken = body.idToken;
  const deviceId = body.deviceId;
  const personId = body.personId;
  const deviceKey = body.deviceKey;
  if (
    !exactKeys(body, ["idToken", "deviceId", "deviceKey", "personId"]) ||
    typeof idToken !== "string" ||
    typeof deviceId !== "string" ||
    !isUlid(deviceId) ||
    typeof personId !== "string" ||
    typeof deviceKey !== "string" ||
    new TextEncoder().encode(deviceKey).byteLength < 32
  ) {
    return json({ code: "invalid_event" }, 400);
  }
  if (!isPerson(personId)) {
    return json({ code: "invalid_event" }, 400);
  }
  const identity = await verifyGoogleIdToken(idToken, env.GOOGLE_CLIENT_ID ?? "", nowSeconds());
  if (identity === null) {
    return json({ code: "google_rejected" }, 401);
  }
  const known = await env.DB.prepare("SELECT person_id FROM identities WHERE google_sub = ? AND family_id = ?")
    .bind(identity.sub, FAMILY_ROW_ID)
    .first<{ person_id: string }>();
  if (known) {
    return json({ status: "known" }, 200);
  }
  const adminPerson = await readAdminPerson(env.DB);
  if (personId === adminPerson || (await personHasIdentity(env, personId))) {
    return json({ code: "person_taken" }, 409);
  }
  await expireDue(env);
  const since = new Date(Date.now() - DAY_MS).toISOString();
  const daily = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM join_requests WHERE google_sub = ? AND family_id = ? AND created_at >= ?",
  )
    .bind(identity.sub, FAMILY_ROW_ID, since)
    .first<{ n: number }>();
  if (Number(daily?.n ?? 0) >= DAILY_CAP) {
    return json({ code: "too_many_requests" }, 429);
  }
  const mine = await env.DB.prepare(
    "SELECT id FROM join_requests WHERE google_sub = ? AND family_id = ? AND status = 'pending'",
  )
    .bind(identity.sub, FAMILY_ROW_ID)
    .first<{ id: string }>();
  if (mine === null) {
    const open = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM join_requests WHERE family_id = ? AND status = 'pending'",
    )
      .bind(FAMILY_ROW_ID)
      .first<{ n: number }>();
    if (Number(open?.n ?? 0) >= OPEN_CAP) {
      return json({ code: "too_many_requests" }, 429);
    }
  }
  const now = new Date();
  const id = newRequestId(now.getTime());
  const hash = bytesToHex(await sha256Bytes(deviceKey));
  await env.DB.batch([
    env.DB.prepare(
      "UPDATE join_requests SET status = 'expired', decided_at = ? WHERE google_sub = ? AND family_id = ? AND status = 'pending'",
    ).bind(now.toISOString(), identity.sub, FAMILY_ROW_ID),
    env.DB.prepare(
      "INSERT INTO join_requests (id, google_sub, family_id, person_id, device_id, device_key_hash, display_hint, status, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)",
    ).bind(
      id,
      identity.sub,
      FAMILY_ROW_ID,
      personId,
      deviceId,
      hash,
      givenNameOf(identity.givenName),
      now.toISOString(),
      new Date(now.getTime() + DAY_MS).toISOString(),
    ),
  ]);
  return json({ requestId: id, status: "pending" }, 202);
}

export async function pollJoinRequest(request: Request, url: URL, env: Env, id: string): Promise<Response> {
  if (!isUlid(id)) {
    return json({ code: "invalid_event" }, 400);
  }
  const deviceId = url.searchParams.get("deviceId") ?? "";
  const deviceKey = request.headers.get("X-Device-Key") ?? "";
  if (!isUlid(deviceId) || new TextEncoder().encode(deviceKey).byteLength < 32) {
    return json({ code: "invalid_event" }, 400);
  }
  await expireDue(env);
  const row = await loadRequest(env, id);
  if (row === null) {
    return json({ code: "not_found" }, 404);
  }
  if (row.device_id !== deviceId || !(await hashesMatch(row.device_key_hash, deviceKey))) {
    return json({ code: "forbidden" }, 403);
  }
  if (row.status === "pending") {
    return json({ status: "pending" }, 200);
  }
  if (row.status === "declined") {
    return json({ status: "declined" }, 200);
  }
  if (row.status === "expired") {
    return json({ status: "expired" }, 200);
  }
  if (row.status !== "approved") {
    return json({ status: row.status }, 200);
  }
  const token = await takePickup(env, row);
  if (token === null) {
    return json({ status: "approved" }, 200);
  }
  return json({ status: "approved", personId: row.person_id, sessionToken: token }, 200);
}

export async function listJoinRequests(env: Env): Promise<Response> {
  await expireDue(env);
  const rows = await env.DB.prepare(
    "SELECT id, person_id, display_hint, created_at FROM join_requests WHERE family_id = ? AND status = 'pending' ORDER BY created_at",
  )
    .bind(FAMILY_ROW_ID)
    .all<{ id: string; person_id: string; display_hint: string; created_at: string }>();
  return json({
    requests: rows.results.map((row) => ({
      id: row.id,
      personId: row.person_id,
      displayHint: row.display_hint,
      createdAt: row.created_at,
    })),
  }, 200);
}

export async function decideJoinRequest(request: Request, env: Env): Promise<Response> {
  const body = await objectBody(request);
  if (body instanceof Response) {
    return body;
  }
  const id = body.id;
  const decision = body.decision;
  if (
    !exactKeys(body, ["id", "decision"]) ||
    typeof id !== "string" ||
    !isUlid(id) ||
    (decision !== "approve" && decision !== "decline")
  ) {
    return json({ code: "invalid_event" }, 400);
  }
  await expireDue(env);
  const row = await loadRequest(env, id);
  if (row === null || row.status !== "pending") {
    return json({ code: "not_found" }, 404);
  }
  if (decision === "decline") {
    await env.DB.prepare(
      "UPDATE join_requests SET status = 'declined', decided_at = ?, pickup_token = NULL WHERE id = ? AND status = 'pending'",
    )
      .bind(new Date().toISOString(), id)
      .run();
    return json({ id, status: "declined" }, 200);
  }
  return approveRequest(env, row);
}

async function approveRequest(env: Env, row: RequestRow): Promise<Response> {
  const adminPerson = await readAdminPerson(env.DB);
  if (row.person_id === adminPerson || (await personHasIdentity(env, row.person_id)) || (await subHasIdentity(env, row.google_sub))) {
    return json({ code: "person_taken" }, 409);
  }
  const existing = await env.DB.prepare("SELECT person_id, revoked FROM devices WHERE device_id = ?")
    .bind(row.device_id)
    .first<{ person_id: string; revoked: number }>();
  if (existing) {
    if (Number(existing.revoked) !== 0) {
      return json({ code: "forbidden" }, 403);
    }
    if (existing.person_id !== row.person_id) {
      return json({ code: "person_mismatch" }, 409);
    }
  }
  const now = new Date();
  if (await sessionLimited(env, row.person_id, now)) {
    return json({ code: "session_limit" }, 429);
  }
  const adminSecret = env.ADMIN_TOKEN ?? "";
  if (adminSecret.length === 0) {
    return json({ code: "server_error" }, 500);
  }
  const sessionToken = newSessionToken();
  const sessionHash = bytesToHex(await sha256Bytes(sessionToken));
  const sealed = await sealToken(adminSecret, sessionToken);
  const keyName = `${DEVICE_KEY_PREFIX}${row.device_id}`;
  try {
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO identities (google_sub, family_id, person_id, created_at) VALUES (?, ?, ?, ?)",
      ).bind(row.google_sub, FAMILY_ROW_ID, row.person_id, now.toISOString()),
      env.DB.prepare(
        "INSERT INTO devices (device_id, person_id, joined_at, revoked) SELECT ?, ?, ?, 0 " +
          "WHERE NOT EXISTS (SELECT 1 FROM devices WHERE device_id = ?)",
      ).bind(row.device_id, row.person_id, now.toISOString(), row.device_id),
      env.DB.prepare(
        "INSERT INTO meta (key, value) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM meta WHERE key = ?)",
      ).bind(keyName, row.device_key_hash, keyName),
      env.DB.prepare(
        "INSERT INTO sessions (token_hash, device_id, person_id, family_id, created_at, revoked, expires_at) VALUES (?, ?, ?, ?, ?, 0, ?)",
      ).bind(sessionHash, row.device_id, row.person_id, FAMILY_ROW_ID, now.toISOString(), new Date(now.getTime() + SESSION_TTL_MS).toISOString()),
      env.DB.prepare(
        "UPDATE join_requests SET status = 'approved', decided_at = ?, pickup_token = ? WHERE id = ? AND status = 'pending'",
      ).bind(now.toISOString(), sealed, row.id),
    ]);
  } catch {
    const again = await loadRequest(env, row.id);
    if (again !== null && again.status === "pending") {
      if (await personHasIdentity(env, row.person_id) || await subHasIdentity(env, row.google_sub)) {
        return json({ code: "person_taken" }, 409);
      }
      return json({ code: "conflict" }, 409);
    }
    return json({ code: "person_taken" }, 409);
  }
  const written = await env.DB.prepare("SELECT person_id FROM identities WHERE google_sub = ? AND family_id = ?")
    .bind(row.google_sub, FAMILY_ROW_ID)
    .first<{ person_id: string }>();
  if (!written || written.person_id !== row.person_id) {
    return json({ code: "person_taken" }, 409);
  }
  return json({ id: row.id, status: "approved" }, 200);
}

async function takePickup(env: Env, row: RequestRow): Promise<string | null> {
  if (row.pickup_token === null || row.pickup_token.length === 0 || row.decided_at === null) {
    return null;
  }
  const at = Date.parse(row.decided_at);
  if (!Number.isFinite(at) || Date.now() - at > PICKUP_MS) {
    await env.DB.prepare("UPDATE join_requests SET pickup_token = NULL WHERE id = ?").bind(row.id).run();
    return null;
  }
  const opened = await openToken(env.ADMIN_TOKEN ?? "", row.pickup_token);
  if (opened === null) {
    await env.DB.prepare("UPDATE join_requests SET pickup_token = NULL WHERE id = ?").bind(row.id).run();
    return null;
  }
  const cleared = await env.DB.prepare("UPDATE join_requests SET pickup_token = NULL WHERE id = ? AND pickup_token = ?")
    .bind(row.id, row.pickup_token)
    .run();
  if ((cleared.meta?.changes ?? 0) !== 1) {
    return null;
  }
  return opened;
}

async function expireDue(env: Env): Promise<void> {
  await env.DB.prepare(
    "UPDATE join_requests SET status = 'expired' WHERE family_id = ? AND status = 'pending' AND expires_at <= ?",
  )
    .bind(FAMILY_ROW_ID, new Date().toISOString())
    .run();
}

async function personHasIdentity(env: Env, personId: string): Promise<boolean> {
  const row = await env.DB.prepare("SELECT person_id FROM identities WHERE person_id = ? AND family_id = ?")
    .bind(personId, FAMILY_ROW_ID)
    .first();
  return row !== null;
}

async function subHasIdentity(env: Env, googleSub: string): Promise<boolean> {
  const row = await env.DB.prepare("SELECT person_id FROM identities WHERE google_sub = ? AND family_id = ?")
    .bind(googleSub, FAMILY_ROW_ID)
    .first();
  return row !== null;
}

async function loadRequest(env: Env, id: string): Promise<RequestRow | null> {
  const row = await env.DB.prepare(
    "SELECT id, google_sub, person_id, device_id, device_key_hash, display_hint, status, created_at, expires_at, decided_at, pickup_token FROM join_requests WHERE id = ? AND family_id = ?",
  )
    .bind(id, FAMILY_ROW_ID)
    .first<RequestRow>();
  return row ?? null;
}

function newSessionToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return base64Url(bytes);
}

async function sealToken(secret: string, token: string): Promise<string> {
  const key = await aesKey(secret);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(token)));
  const packed = new Uint8Array(iv.length + cipher.length);
  packed.set(iv, 0);
  packed.set(cipher, iv.length);
  return base64Url(packed);
}

async function openToken(secret: string, packed: string): Promise<string | null> {
  if (secret.length === 0) {
    return null;
  }
  const bytes = decodeBase64Url(packed);
  if (bytes === null || bytes.length < 13) {
    return null;
  }
  try {
    const key = await aesKey(secret);
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: bytes.slice(0, 12) },
      key,
      bytes.slice(12),
    );
    return new TextDecoder().decode(plain);
  } catch {
    return null;
  }
}

async function aesKey(secret: string): Promise<CryptoKey> {
  if (secret.length === 0) {
    throw new Error("missing_secret");
  }
  const digest = await sha256Bytes(`califit:pickup-token:v1:${secret}`);
  return crypto.subtle.importKey("raw", digest, "AES-GCM", false, ["encrypt", "decrypt"]);
}

function newRequestId(nowMs: number): string {
  const chars = new Array<string>(26);
  let time = Math.max(0, Math.trunc(nowMs));
  for (let index = 9; index >= 0; index -= 1) {
    chars[index] = ALPHABET[time % 32] ?? "0";
    time = Math.floor(time / 32);
  }
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  let acc = 0;
  let bits = 0;
  let pos = 10;
  for (const byte of bytes) {
    acc = (acc << 8) | byte;
    bits += 8;
    while (bits >= 5 && pos < 26) {
      bits -= 5;
      chars[pos] = ALPHABET[(acc >> bits) & 31] ?? "0";
      pos += 1;
    }
  }
  return chars.join("");
}

function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

function exactKeys(body: Record<string, unknown>, keys: readonly string[]): boolean {
  const got = Object.keys(body);
  return got.length === keys.length && keys.every((key) => Object.prototype.hasOwnProperty.call(body, key));
}

async function objectBody(request: Request): Promise<Record<string, unknown> | Response> {
  const bytes = await readBody(request, MAX_REQUEST_BYTES);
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

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function decodeBase64Url(input: string): Uint8Array | null {
  if (input.length === 0 || !/^[A-Za-z0-9_-]+$/.test(input)) {
    return null;
  }
  const padded = input + "=".repeat((4 - (input.length % 4)) % 4);
  const base64 = padded.replaceAll("-", "+").replaceAll("_", "/");
  try {
    const binary = atob(base64);
    const out = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      out[index] = binary.charCodeAt(index);
    }
    return out;
  } catch {
    return null;
  }
}

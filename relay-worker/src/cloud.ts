import { bytesToHex, hexToBytes, hashesMatch, sha256Bytes, timingSafeEqualBytes } from "./auth";
import {
  EMPTY_RESET_STATE,
  equalResetStates,
  formatResetHeader,
  hasResetState,
  keepEventRowForResets,
  mergeResetStates,
  normalizeResetState,
  parseResetStateJson,
  serializeResetState,
  type ResetState,
} from "./cloud-reset";
import { INSERT_ROWS, MAX_EVENT_BYTES, isPerson, isUlid } from "./constants";
import { isRecord, json, parseJson, readBody } from "./http";
import type { Env } from "./types";
import { checkEvent } from "./validate";

const CONFIG_ID = "family";
const INVITE_BOX_KEY = "invite_box";
const COOKIE_NAME = "califit_cs";
const COOKIE_MAX_AGE_S = 365 * 24 * 60 * 60;
const COOKIE_REFRESH_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
const PBKDF2_ITERATIONS = 100_000;
const MIN_PASSCODE_LEN = 6;
const MAX_PASSCODE_LEN = 128;
const MAX_SYNC_BODY_BYTES = 512 * 1024;
const MAX_SYNC_EVENTS = 500;
const MAX_PULL_PAGE = 1000;
const MAX_BACKUP_BYTES = 4 * 1024 * 1024;
const MAX_CLOUD_BACKUPS = 24;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_FAIL_LIMIT = 10;
const LOGIN_MAX_KEYS = 512;

type CloudConfigRow = {
  id: string;
  passcode_hash: string;
  invite_hash: string;
  cookie_secret: string;
  token_gen: number;
  reset_state: string;
  state_rev: number;
  created_at: string;
  updated_at: string;
};

type CloudEventRow = {
  id: string;
  seq: number;
  person_id: string;
  created_at: string;
  body: string;
};

type CloudBackupMetaRow = {
  id: string;
  created_at: string;
  created_at_ms: number;
  reason: string;
  event_count: number;
  byte_length: number;
  checksum: string;
};

const loginFailures = new Map<string, number[]>();

export function resetCloudRateLimit(): void {
  loginFailures.clear();
}

export function cloudSyncEnabled(env: Env): boolean {
  return env.CLOUD_SYNC === "on" && Boolean(env.DB);
}

function sameOriginJson(request: Request): boolean {
  if (request.method !== "POST") {
    return false;
  }
  const origin = request.headers.get("Origin");
  if (!origin) {
    return false;
  }
  const sfs = (request.headers.get("Sec-Fetch-Site") ?? "").toLowerCase();
  if (sfs.length > 0 && sfs !== "same-origin" && sfs !== "none") {
    return false;
  }
  const ct = request.headers.get("Content-Type") ?? "";
  if (!ct.toLowerCase().startsWith("application/json")) {
    return false;
  }
  try {
    return origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

function ipKey(request: Request): string {
  return request.headers.get("CF-Connecting-IP") ?? "unknown";
}

function isLoginRateLimited(key: string, nowMs = Date.now()): boolean {
  const cutoff = nowMs - LOGIN_WINDOW_MS;
  const recent = (loginFailures.get(key) ?? []).filter((ts) => ts > cutoff);
  if (recent.length === 0) {
    loginFailures.delete(key);
    return false;
  }
  loginFailures.set(key, recent);
  return recent.length >= LOGIN_FAIL_LIMIT;
}

function recordLoginFailure(key: string, nowMs = Date.now()): void {
  const cutoff = nowMs - LOGIN_WINDOW_MS;
  const recent = (loginFailures.get(key) ?? []).filter((ts) => ts > cutoff);
  recent.push(nowMs);
  if (loginFailures.size >= LOGIN_MAX_KEYS && !loginFailures.has(key)) {
    for (const [k, list] of loginFailures) {
      if (list.every((ts) => ts <= cutoff)) {
        loginFailures.delete(k);
      }
    }
    while (loginFailures.size >= LOGIN_MAX_KEYS) {
      const oldest = loginFailures.keys().next().value;
      if (oldest === undefined) {
        break;
      }
      loginFailures.delete(oldest);
    }
  }
  loginFailures.delete(key);
  loginFailures.set(key, recent);
}

function clearLoginFailures(key: string): void {
  loginFailures.delete(key);
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlDecode(value: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) {
    return null;
  }
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((value.length + 3) % 4);
  try {
    const binary = atob(padded);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

async function secretAesKey(secret: string): Promise<CryptoKey> {
  const digest = await sha256Bytes(`califit:cloud-invite:v1:${secret}`);
  return crypto.subtle.importKey("raw", digest as BufferSource, "AES-GCM", false, ["encrypt", "decrypt"]);
}

async function sealSecret(secret: string, plaintext: string): Promise<string> {
  const key = await secretAesKey(secret);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(plaintext)));
  const packed = new Uint8Array(iv.length + cipher.length);
  packed.set(iv, 0);
  packed.set(cipher, iv.length);
  return base64UrlEncode(packed);
}

async function openSecret(secret: string, sealed: string): Promise<string | null> {
  const packed = base64UrlDecode(sealed);
  if (!packed || packed.length < 28) {
    return null;
  }
  const key = await secretAesKey(secret);
  try {
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: packed.slice(0, 12) },
      key,
      packed.slice(12),
    );
    return new TextDecoder().decode(plain);
  } catch {
    return null;
  }
}

async function storeInviteBox(db: D1Database, cookieSecret: string, inviteToken: string): Promise<void> {
  const sealed = await sealSecret(cookieSecret, inviteToken);
  await db
    .prepare("INSERT INTO cloud_secrets (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .bind(INVITE_BOX_KEY, sealed)
    .run();
}

async function readInviteBox(db: D1Database, cookieSecret: string): Promise<string | null> {
  const row = await db.prepare("SELECT value FROM cloud_secrets WHERE key = ?").bind(INVITE_BOX_KEY).first<{ value: string }>();
  if (!row) {
    return null;
  }
  return openSecret(cookieSecret, row.value);
}

function randomToken(bytesLen = 32): string {
  const buf = crypto.getRandomValues(new Uint8Array(bytesLen));
  return base64UrlEncode(buf);
}

async function hashPasscode(passcode: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passcode),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: salt as BufferSource, iterations: PBKDF2_ITERATIONS, hash: "SHA-256" },
    key,
    256,
  );
  return `pbkdf2:${PBKDF2_ITERATIONS}:${bytesToHex(salt)}:${bytesToHex(new Uint8Array(bits))}`;
}

function anyHexToBytes(hex: string): Uint8Array | null {
  if (hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-f]+$/.test(hex)) {
    return null;
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

async function verifyPasscode(passcode: string, stored: string): Promise<boolean> {
  const parts = stored.split(":");
  if (parts.length !== 4 || parts[0] !== "pbkdf2") {
    return false;
  }
  const iterations = Number(parts[1]);
  const salt = anyHexToBytes(parts[2] ?? "");
  const expected = hexToBytes(parts[3] ?? "");
  if (!Number.isInteger(iterations) || iterations < 10_000 || iterations > 500_000 || !salt || !expected) {
    return false;
  }
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passcode),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: salt as BufferSource, iterations, hash: "SHA-256" },
    key,
    256,
  );
  return timingSafeEqualBytes(new Uint8Array(bits), expected);
}

async function signSessionToken(secret: string, tokenGen: number, iatMs: number): Promise<string> {
  const payload = `v1.${tokenGen}.${iatMs}`;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload)));
  return `${payload}.${bytesToHex(sig)}`;
}

async function verifySessionToken(
  token: string,
  secret: string,
  expectedGen: number,
  nowMs = Date.now(),
): Promise<{ ok: true; iatMs: number } | { ok: false }> {
  const parts = token.split(".");
  if (parts.length !== 4 || parts[0] !== "v1") {
    return { ok: false };
  }
  const gen = Number(parts[1]);
  const iatMs = Number(parts[2]);
  const sigBytes = hexToBytes(parts[3] ?? "");
  if (!Number.isInteger(gen) || gen !== expectedGen || !Number.isFinite(iatMs) || !sigBytes) {
    return { ok: false };
  }
  if (iatMs <= 0 || nowMs - iatMs > COOKIE_MAX_AGE_S * 1000) {
    return { ok: false };
  }
  const payload = `v1.${gen}.${iatMs}`;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const expectedSig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload)));
  if (!timingSafeEqualBytes(sigBytes, expectedSig)) {
    return { ok: false };
  }
  return { ok: true, iatMs };
}

function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("Cookie");
  if (!header) {
    return null;
  }
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) {
      continue;
    }
    if (part.slice(0, eq).trim() === name) {
      return part.slice(eq + 1).trim();
    }
  }
  return null;
}

function buildCookieHeader(request: Request, value: string, maxAgeS: number): string {
  const isHttps = (() => {
    try {
      return new URL(request.url).protocol === "https:";
    } catch {
      return true;
    }
  })();
  const attrs = [`${COOKIE_NAME}=${value}`, "HttpOnly", "SameSite=Strict", "Path=/v1", `Max-Age=${maxAgeS}`];
  if (isHttps) {
    attrs.push("Secure");
  }
  return attrs.join("; ");
}

async function readConfig(db: D1Database): Promise<CloudConfigRow | null> {
  return db
    .prepare(
      "SELECT id, passcode_hash, invite_hash, cookie_secret, token_gen, reset_state, state_rev, created_at, updated_at FROM cloud_config WHERE id = ?",
    )
    .bind(CONFIG_ID)
    .first<CloudConfigRow>();
}

async function requireAuth(
  request: Request,
  env: Env,
  nowMs = Date.now(),
): Promise<{ config: CloudConfigRow; refreshCookie?: string } | Response> {
  const config = await readConfig(env.DB);
  if (!config) {
    return json({ code: "setup_required" }, 409);
  }
  const cookie = readCookie(request, COOKIE_NAME);
  if (!cookie) {
    return json({ code: "unauthorized" }, 401);
  }
  const check = await verifySessionToken(cookie, config.cookie_secret, Number(config.token_gen), nowMs);
  if (!check.ok) {
    return json({ code: "unauthorized" }, 401);
  }
  if (nowMs - check.iatMs >= COOKIE_REFRESH_AFTER_MS) {
    const fresh = await signSessionToken(config.cookie_secret, Number(config.token_gen), nowMs);
    return { config, refreshCookie: buildCookieHeader(request, fresh, COOKIE_MAX_AGE_S) };
  }
  return { config };
}

function withCookie(response: Response, cookieHeader?: string): Response {
  if (!cookieHeader) {
    return response;
  }
  const next = new Response(response.body, response);
  next.headers.set("Set-Cookie", cookieHeader);
  return next;
}

export async function cloudHealthFields(
  request: Request,
  env: Env,
  nowMs = Date.now(),
): Promise<{ cloudSync: true; cloudSetupDone: boolean; cloudAuthenticated: boolean }> {
  const config = await readConfig(env.DB);
  if (!config) {
    return { cloudSync: true, cloudSetupDone: false, cloudAuthenticated: false };
  }
  const cookie = readCookie(request, COOKIE_NAME);
  if (!cookie) {
    return { cloudSync: true, cloudSetupDone: true, cloudAuthenticated: false };
  }
  const check = await verifySessionToken(cookie, config.cookie_secret, Number(config.token_gen), nowMs);
  return { cloudSync: true, cloudSetupDone: true, cloudAuthenticated: check.ok };
}

function validateCloudEventLine(rawLine: string, nowMs: number): { ok: true; id: string; personId: string; createdAt: string; body: string } | { ok: false; id: string | null } {
  if (typeof rawLine !== "string" || rawLine.length === 0) {
    return { ok: false, id: null };
  }
  if (new TextEncoder().encode(rawLine).byteLength > MAX_EVENT_BYTES) {
    return { ok: false, id: null };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawLine) as unknown;
  } catch {
    return { ok: false, id: null };
  }
  if (!isRecord(parsed)) {
    return { ok: false, id: null };
  }
  const id = typeof parsed.id === "string" && isUlid(parsed.id) ? parsed.id : null;
  const checked = checkEvent(parsed, nowMs);
  if (checked.ok) {
    return {
      ok: true,
      id: checked.event.id,
      personId: checked.event.personId,
      createdAt: checked.event.createdAt,
      body: checked.canonical,
    };
  }
  // Vorwärtskompatibilität für unbekannte zukünftige Event-Typen mit gültiger Hülle
  if (
    id &&
    typeof parsed.type === "string" &&
    /^[A-Z][A-Za-z0-9]{2,31}$/.test(parsed.type) &&
    typeof parsed.personId === "string" &&
    isPerson(parsed.personId) &&
    typeof parsed.deviceId === "string" &&
    isUlid(parsed.deviceId) &&
    typeof parsed.createdAt === "string" &&
    Number.isFinite(Date.parse(parsed.createdAt)) &&
    typeof parsed.localDate === "string" &&
    /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(parsed.localDate) &&
    typeof parsed.schemaVersion === "number" &&
    parsed.schemaVersion >= 1 &&
    isRecord(parsed.payload) &&
    checked.fail.body.code === "schema_too_new"
  ) {
    return {
      ok: true,
      id,
      personId: parsed.personId,
      createdAt: parsed.createdAt,
      body: JSON.stringify(parsed),
    };
  }
  return { ok: false, id };
}

async function currentMaxSeq(db: D1Database): Promise<number> {
  const row = await db.prepare("SELECT COALESCE(MAX(seq), 0) AS max_seq FROM cloud_events").first<{ max_seq: number }>();
  return Number(row?.max_seq ?? 0);
}

async function queryExistingIds(db: D1Database, ids: readonly string[]): Promise<Set<string>> {
  const foundIds = new Set<string>();
  for (let i = 0; i < ids.length; i += 40) {
    const slice = ids.slice(i, i + 40);
    const placeholders = slice.map(() => "?").join(",");
    const found = await db
      .prepare(`SELECT id FROM cloud_events WHERE id IN (${placeholders})`)
      .bind(...slice)
      .all<{ id: string }>();
    for (const row of found.results) {
      foundIds.add(row.id);
    }
  }
  return foundIds;
}

async function insertEventsIdempotent(
  db: D1Database,
  items: readonly { id: string; personId: string; createdAt: string; body: string }[],
): Promise<string[]> {
  if (items.length === 0) {
    return [];
  }
  const unique = new Map<string, { id: string; personId: string; createdAt: string; body: string }>();
  for (const item of items) {
    if (!unique.has(item.id)) {
      unique.set(item.id, item);
    }
  }
  let pending = [...unique.values()];
  const allIds = pending.map((item) => item.id);

  for (let attempt = 0; attempt < 8 && pending.length > 0; attempt += 1) {
    const existingIds = await queryExistingIds(db, pending.map((item) => item.id));
    const fresh = pending.filter((item) => !existingIds.has(item.id));
    if (fresh.length === 0) {
      break;
    }
    let nextSeq = (await currentMaxSeq(db)) + 1;
    const statements: D1PreparedStatement[] = [];
    for (let i = 0; i < fresh.length; i += INSERT_ROWS) {
      const chunk = fresh.slice(i, i + INSERT_ROWS);
      const valuesSql = chunk.map(() => "(?, ?, ?, ?, ?)").join(",");
      const params: unknown[] = [];
      for (const item of chunk) {
        params.push(item.id, nextSeq, item.personId, item.createdAt, item.body);
        nextSeq += 1;
      }
      statements.push(
        db.prepare(`INSERT INTO cloud_events (id, seq, person_id, created_at, body) VALUES ${valuesSql}`).bind(...params),
      );
    }
    try {
      await db.batch(statements);
      break;
    } catch (error) {
      const msg = error instanceof Error ? error.message.toLowerCase() : "";
      if (msg.includes("unique") || msg.includes("constraint")) {
        pending = fresh;
        continue;
      }
      throw error;
    }
  }
  const confirmed = await queryExistingIds(db, allIds);
  return allIds.filter((id) => confirmed.has(id));
}

async function pruneEventsByReset(db: D1Database, state: ResetState): Promise<void> {
  if (!hasResetState(state)) {
    return;
  }
  const rows = await db.prepare("SELECT id, person_id, created_at, body FROM cloud_events").all<{
    id: string;
    person_id: string;
    created_at: string;
    body: string;
  }>();
  const toDelete: string[] = [];
  for (const row of rows.results) {
    if (!keepEventRowForResets(row, state)) {
      toDelete.push(row.id);
    }
  }
  const stmts: D1PreparedStatement[] = [];
  for (let i = 0; i < toDelete.length; i += 40) {
    const slice = toDelete.slice(i, i + 40);
    const placeholders = slice.map(() => "?").join(",");
    stmts.push(db.prepare(`DELETE FROM cloud_events WHERE id IN (${placeholders})`).bind(...slice));
  }
  if (stmts.length > 0) {
    await db.batch(stmts);
  }
}

async function buildExportJsonl(db: D1Database, resetState: ResetState): Promise<{ jsonl: string; eventCount: number; byteLength: number }> {
  const rows = await db.prepare("SELECT body FROM cloud_events ORDER BY seq ASC").all<{ body: string }>();
  const lines: string[] = [];
  if (hasResetState(resetState)) {
    lines.push(formatResetHeader(resetState));
  }
  for (const row of rows.results) {
    lines.push(row.body);
  }
  const jsonl = lines.join("\n") + (lines.length > 0 ? "\n" : "");
  const byteLength = new TextEncoder().encode(jsonl).byteLength;
  return { jsonl, eventCount: rows.results.length, byteLength };
}

async function handleSetup(request: Request, env: Env, nowMs = Date.now()): Promise<Response> {
  if (!sameOriginJson(request)) {
    return json({ code: "forbidden" }, 403);
  }
  const bytes = await readBody(request, MAX_SYNC_BODY_BYTES);
  if (bytes instanceof Response) {
    return bytes;
  }
  const body = parseJson(bytes);
  if (!isRecord(body)) {
    return json({ code: "invalid_request" }, 400);
  }
  const passcode = typeof body.passcode === "string" ? body.passcode : "";
  if (passcode.trim().length < MIN_PASSCODE_LEN || passcode.length > MAX_PASSCODE_LEN) {
    return json({ code: "invalid_passcode" }, 400);
  }
  const rawEvents = Array.isArray(body.events) ? body.events : [];
  if (rawEvents.length > MAX_SYNC_EVENTS) {
    return json({ code: "too_many_events" }, 400);
  }
  const resetState = body.resetState !== undefined ? normalizeResetState(body.resetState) : EMPTY_RESET_STATE;
  const validated: { id: string; personId: string; createdAt: string; body: string }[] = [];
  const rejectedIds: string[] = [];
  for (const entry of rawEvents) {
    if (typeof entry !== "string") {
      continue;
    }
    const v = validateCloudEventLine(entry, nowMs);
    if (!v.ok) {
      if (v.id) {
        rejectedIds.push(v.id);
      }
      continue;
    }
    if (keepEventRowForResets({ person_id: v.personId, created_at: v.createdAt, body: v.body }, resetState)) {
      validated.push({ id: v.id, personId: v.personId, createdAt: v.createdAt, body: v.body });
    }
  }

  const passcodeHash = await hashPasscode(passcode);
  const inviteToken = randomToken(32);
  const inviteHash = bytesToHex(await sha256Bytes(inviteToken));
  const cookieSecret = randomToken(32);
  const nowIso = new Date(nowMs).toISOString();
  const inserted = await env.DB.prepare(
    "INSERT INTO cloud_config (id, passcode_hash, invite_hash, cookie_secret, token_gen, reset_state, state_rev, created_at, updated_at) SELECT ?, ?, ?, ?, 1, ?, 1, ?, ? WHERE NOT EXISTS (SELECT 1 FROM cloud_config WHERE id = ?)",
  )
    .bind(CONFIG_ID, passcodeHash, inviteHash, cookieSecret, serializeResetState(resetState), nowIso, nowIso, CONFIG_ID)
    .run();

  if (Number(inserted.meta?.changes ?? 0) === 0) {
    return json({ code: "already_initialized" }, 409);
  }

  await storeInviteBox(env.DB, cookieSecret, inviteToken);
  const acceptedIds = await insertEventsIdempotent(env.DB, validated);
  const maxSeq = await currentMaxSeq(env.DB);
  const cookie = buildCookieHeader(request, await signSessionToken(cookieSecret, 1, nowMs), COOKIE_MAX_AGE_S);
  return json(
    {
      ok: true,
      inviteToken,
      stateRev: 1,
      maxSeq,
      acceptedIds,
      rejectedIds,
    },
    200,
    { "Set-Cookie": cookie },
  );
}

async function handleLogin(request: Request, env: Env, nowMs = Date.now()): Promise<Response> {
  if (!sameOriginJson(request)) {
    return json({ code: "forbidden" }, 403);
  }
  const key = ipKey(request);
  if (isLoginRateLimited(key, nowMs)) {
    return json({ code: "rate_limited" }, 429, { "Retry-After": "900" });
  }
  const config = await readConfig(env.DB);
  if (!config) {
    return json({ code: "setup_required" }, 409);
  }
  const bytes = await readBody(request, 8192);
  if (bytes instanceof Response) {
    return bytes;
  }
  const body = parseJson(bytes);
  if (!isRecord(body)) {
    return json({ code: "invalid_request" }, 400);
  }
  const passcode = typeof body.passcode === "string" ? body.passcode : "";
  const inviteToken = typeof body.inviteToken === "string" ? body.inviteToken.trim() : "";
  let ok = false;
  if (inviteToken.length > 0) {
    ok = await hashesMatch(config.invite_hash, inviteToken);
  } else if (passcode.length > 0 && passcode.length <= MAX_PASSCODE_LEN) {
    ok = await verifyPasscode(passcode, config.passcode_hash);
  }
  if (!ok) {
    recordLoginFailure(key, nowMs);
    return json({ code: "invalid_credentials" }, 401);
  }
  clearLoginFailures(key);
  const maxSeq = await currentMaxSeq(env.DB);
  const cookie = buildCookieHeader(request, await signSessionToken(config.cookie_secret, Number(config.token_gen), nowMs), COOKIE_MAX_AGE_S);
  return json(
    {
      ok: true,
      stateRev: Number(config.state_rev),
      maxSeq,
    },
    200,
    { "Set-Cookie": cookie },
  );
}

function handleLogout(request: Request): Response {
  if (!sameOriginJson(request)) {
    return json({ code: "forbidden" }, 403);
  }
  return json({ ok: true }, 200, { "Set-Cookie": buildCookieHeader(request, "", 0) });
}

async function handleSync(request: Request, env: Env, nowMs = Date.now()): Promise<Response> {
  if (!sameOriginJson(request)) {
    return json({ code: "forbidden" }, 403);
  }
  const auth = await requireAuth(request, env, nowMs);
  if (auth instanceof Response) {
    return auth;
  }
  const bytes = await readBody(request, MAX_SYNC_BODY_BYTES);
  if (bytes instanceof Response) {
    return bytes;
  }
  const body = parseJson(bytes);
  if (!isRecord(body)) {
    return json({ code: "invalid_request" }, 400);
  }
  const sinceSeq = typeof body.sinceSeq === "number" && Number.isInteger(body.sinceSeq) && body.sinceSeq >= 0 ? body.sinceSeq : 0;
  const knownStateRev = typeof body.knownStateRev === "number" && Number.isInteger(body.knownStateRev) && body.knownStateRev >= 0 ? body.knownStateRev : 0;
  const rawEvents = Array.isArray(body.events) ? body.events : [];
  if (rawEvents.length > MAX_SYNC_EVENTS) {
    return json({ code: "too_many_events" }, 400);
  }

  let resetState = parseResetStateJson(auth.config.reset_state);
  let stateRev = Number(auth.config.state_rev);

  if (body.resetState !== undefined) {
    const incomingReset = normalizeResetState(body.resetState);
    const merged = mergeResetStates(resetState, incomingReset);
    if (!equalResetStates(merged, resetState)) {
      const cleanAtChanged = (merged.cleanBackupsAt ?? 0) > (resetState.cleanBackupsAt ?? 0);
      resetState = merged;
      stateRev += 1;
      await env.DB.prepare("UPDATE cloud_config SET reset_state = ?, state_rev = ?, updated_at = ? WHERE id = ?")
        .bind(serializeResetState(resetState), stateRev, new Date(nowMs).toISOString(), CONFIG_ID)
        .run();
      await pruneEventsByReset(env.DB, resetState);
      if (cleanAtChanged) {
        await env.DB.prepare("DELETE FROM cloud_backups WHERE created_at_ms <= ?").bind(merged.cleanBackupsAt ?? 0).run();
      }
    }
  }

  const toInsert: { id: string; personId: string; createdAt: string; body: string }[] = [];
  const droppedIds: string[] = [];
  const rejectedIds: string[] = [];

  for (const entry of rawEvents) {
    if (typeof entry !== "string") {
      continue;
    }
    const v = validateCloudEventLine(entry, nowMs);
    if (!v.ok) {
      if (v.id) {
        rejectedIds.push(v.id);
      }
      continue;
    }
    if (!keepEventRowForResets({ person_id: v.personId, created_at: v.createdAt, body: v.body }, resetState)) {
      droppedIds.push(v.id);
      continue;
    }
    toInsert.push({ id: v.id, personId: v.personId, createdAt: v.createdAt, body: v.body });
  }

  const insertedIds = await insertEventsIdempotent(env.DB, toInsert);
  const acceptedIds = [...new Set([...insertedIds, ...droppedIds])];

  const fullReload = knownStateRev > 0 && knownStateRev !== stateRev && sinceSeq > 0;
  const effectiveSince = fullReload ? 0 : sinceSeq;
  const rows = await env.DB.prepare("SELECT seq, body FROM cloud_events WHERE seq > ? ORDER BY seq ASC LIMIT ?")
    .bind(effectiveSince, MAX_PULL_PAGE + 1)
    .all<Pick<CloudEventRow, "seq" | "body">>();

  const hasMore = rows.results.length > MAX_PULL_PAGE;
  const slice = hasMore ? rows.results.slice(0, MAX_PULL_PAGE) : rows.results;
  const nextSeq = slice.length > 0 ? Number(slice[slice.length - 1]!.seq) : effectiveSince;

  return withCookie(
    json(
      {
        acceptedIds,
        rejectedIds,
        resetState,
        stateRev,
        fullReload,
        events: slice.map((r) => r.body),
        nextSeq,
        hasMore,
      },
      200,
    ),
    auth.refreshCookie,
  );
}

async function handleReset(request: Request, env: Env, nowMs = Date.now()): Promise<Response> {
  if (!sameOriginJson(request)) {
    return json({ code: "forbidden" }, 403);
  }
  const auth = await requireAuth(request, env, nowMs);
  if (auth instanceof Response) {
    return auth;
  }
  const bytes = await readBody(request, 65_536);
  if (bytes instanceof Response) {
    return bytes;
  }
  const body = parseJson(bytes);
  if (!isRecord(body)) {
    return json({ code: "invalid_request" }, 400);
  }
  const current = parseResetStateJson(auth.config.reset_state);
  const replaceAll = body.replaceAll === true;
  const cleanBackups = body.cleanBackups === true;
  const nextState = replaceAll
    ? normalizeResetState(body.resetState)
    : mergeResetStates(current, normalizeResetState(body.resetState));
  const stateRev = Number(auth.config.state_rev) + 1;

  await env.DB.prepare("UPDATE cloud_config SET reset_state = ?, state_rev = ?, updated_at = ? WHERE id = ?")
    .bind(serializeResetState(nextState), stateRev, new Date(nowMs).toISOString(), CONFIG_ID)
    .run();

  if (replaceAll) {
    await env.DB.prepare("DELETE FROM cloud_events").run();
  } else {
    await pruneEventsByReset(env.DB, nextState);
  }
  if (cleanBackups) {
    await env.DB.prepare("DELETE FROM cloud_backups").run();
  }

  return withCookie(json({ ok: true, resetState: nextState, stateRev }, 200), auth.refreshCookie);
}

async function handleListBackups(request: Request, env: Env, nowMs = Date.now()): Promise<Response> {
  const auth = await requireAuth(request, env, nowMs);
  if (auth instanceof Response) {
    return auth;
  }
  const rows = await env.DB.prepare(
    "SELECT id, created_at, created_at_ms, reason, event_count, byte_length, checksum FROM cloud_backups ORDER BY created_at_ms DESC LIMIT ?",
  )
    .bind(MAX_CLOUD_BACKUPS)
    .all<CloudBackupMetaRow>();

  return withCookie(
    json(
      {
        backups: rows.results.map((r) => ({
          id: r.id,
          createdAt: r.created_at,
          createdAtMs: Number(r.created_at_ms),
          reason: r.reason,
          eventCount: Number(r.event_count),
          byteLength: Number(r.byte_length),
          checksum: r.checksum,
        })),
      },
      200,
    ),
    auth.refreshCookie,
  );
}

async function handleCreateBackup(request: Request, env: Env, nowMs = Date.now()): Promise<Response> {
  if (!sameOriginJson(request)) {
    return json({ code: "forbidden" }, 403);
  }
  const auth = await requireAuth(request, env, nowMs);
  if (auth instanceof Response) {
    return auth;
  }
  const bytes = await readBody(request, 8192);
  if (bytes instanceof Response) {
    return bytes;
  }
  const body = bytes.byteLength > 0 ? parseJson(bytes) : {};
  const reason = isRecord(body) && typeof body.reason === "string" ? body.reason.slice(0, 24) : "manual";
  const force = isRecord(body) && body.force === true;

  const resetState = parseResetStateJson(auth.config.reset_state);
  const exported = await buildExportJsonl(env.DB, resetState);
  if (exported.byteLength > MAX_BACKUP_BYTES) {
    return withCookie(json({ code: "backup_too_large" }, 413), auth.refreshCookie);
  }
  const checksum = bytesToHex(await sha256Bytes(exported.jsonl));
  if (!force) {
    const latest = await env.DB.prepare("SELECT id, checksum, created_at_ms FROM cloud_backups ORDER BY created_at_ms DESC LIMIT 1").first<{
      id: string;
      checksum: string;
      created_at_ms: number;
    }>();
    if (latest && latest.checksum === checksum) {
      return withCookie(json({ ok: true, skipped: true, id: latest.id, checksum }, 200), auth.refreshCookie);
    }
  }
  const id = `bk_${nowMs}_${randomToken(6).replace(/[^A-Za-z0-9]/g, "")}`;
  const createdAt = new Date(nowMs).toISOString();
  await env.DB.prepare(
    "INSERT INTO cloud_backups (id, created_at, created_at_ms, reason, event_count, byte_length, checksum, jsonl) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
  )
    .bind(id, createdAt, nowMs, reason, exported.eventCount, exported.byteLength, checksum, exported.jsonl)
    .run();

  const old = await env.DB.prepare("SELECT id FROM cloud_backups ORDER BY created_at_ms DESC LIMIT 100 OFFSET ?")
    .bind(MAX_CLOUD_BACKUPS)
    .all<{ id: string }>();
  if (old.results.length > 0) {
    const placeholders = old.results.map(() => "?").join(",");
    await env.DB.prepare(`DELETE FROM cloud_backups WHERE id IN (${placeholders})`)
      .bind(...old.results.map((r) => r.id))
      .run();
  }
  return withCookie(
    json(
      {
        ok: true,
        backup: { id, createdAt, createdAtMs: nowMs, reason, eventCount: exported.eventCount, byteLength: exported.byteLength, checksum },
      },
      200,
    ),
    auth.refreshCookie,
  );
}

async function handleGetBackup(request: Request, env: Env, id: string, nowMs = Date.now()): Promise<Response> {
  const auth = await requireAuth(request, env, nowMs);
  if (auth instanceof Response) {
    return auth;
  }
  const row = await env.DB.prepare("SELECT jsonl FROM cloud_backups WHERE id = ?").bind(id).first<{ jsonl: string }>();
  if (!row) {
    return withCookie(json({ code: "not_found" }, 404), auth.refreshCookie);
  }
  const headers = new Headers({
    "content-type": "application/x-ndjson; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
    "referrer-policy": "no-referrer",
    "x-frame-options": "DENY",
    "strict-transport-security": "max-age=31536000; includeSubDomains",
  });
  if (auth.refreshCookie) {
    headers.set("Set-Cookie", auth.refreshCookie);
  }
  return new Response(row.jsonl, { status: 200, headers });
}

async function handleExport(request: Request, env: Env, nowMs = Date.now()): Promise<Response> {
  const auth = await requireAuth(request, env, nowMs);
  if (auth instanceof Response) {
    return auth;
  }
  const resetState = parseResetStateJson(auth.config.reset_state);
  const exported = await buildExportJsonl(env.DB, resetState);
  const headers = new Headers({
    "content-type": "application/x-ndjson; charset=utf-8",
    "content-disposition": 'attachment; filename="califit-gruppe.jsonl"',
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
    "referrer-policy": "no-referrer",
    "x-frame-options": "DENY",
    "strict-transport-security": "max-age=31536000; includeSubDomains",
  });
  if (auth.refreshCookie) {
    headers.set("Set-Cookie", auth.refreshCookie);
  }
  return new Response(exported.jsonl, { status: 200, headers });
}

async function handleGetInvite(request: Request, env: Env, nowMs = Date.now()): Promise<Response> {
  const auth = await requireAuth(request, env, nowMs);
  if (auth instanceof Response) {
    return auth;
  }
  const existing = await readInviteBox(env.DB, auth.config.cookie_secret);
  if (existing && (await hashesMatch(auth.config.invite_hash, existing))) {
    return withCookie(json({ ok: true, inviteToken: existing }, 200), auth.refreshCookie);
  }
  // Migration für Instanzen vor 0007_cloud_secrets.sql: einmalig stabilen Token erzeugen und sichern.
  const inviteToken = randomToken(32);
  const inviteHash = bytesToHex(await sha256Bytes(inviteToken));
  await env.DB.prepare("UPDATE cloud_config SET invite_hash = ?, updated_at = ? WHERE id = ?")
    .bind(inviteHash, new Date(nowMs).toISOString(), CONFIG_ID)
    .run();
  await storeInviteBox(env.DB, auth.config.cookie_secret, inviteToken);
  return withCookie(json({ ok: true, inviteToken }, 200), auth.refreshCookie);
}

async function handleRotateInvite(request: Request, env: Env, nowMs = Date.now()): Promise<Response> {
  if (!sameOriginJson(request)) {
    return json({ code: "forbidden" }, 403);
  }
  const auth = await requireAuth(request, env, nowMs);
  if (auth instanceof Response) {
    return auth;
  }
  const inviteToken = randomToken(32);
  const inviteHash = bytesToHex(await sha256Bytes(inviteToken));
  await env.DB.prepare("UPDATE cloud_config SET invite_hash = ?, updated_at = ? WHERE id = ?")
    .bind(inviteHash, new Date(nowMs).toISOString(), CONFIG_ID)
    .run();
  await storeInviteBox(env.DB, auth.config.cookie_secret, inviteToken);
  return withCookie(json({ ok: true, inviteToken }, 200), auth.refreshCookie);
}

async function handlePasscodeChange(request: Request, env: Env, nowMs = Date.now()): Promise<Response> {
  if (!sameOriginJson(request)) {
    return json({ code: "forbidden" }, 403);
  }
  const auth = await requireAuth(request, env, nowMs);
  if (auth instanceof Response) {
    return auth;
  }
  const key = `pw:${ipKey(request)}`;
  if (isLoginRateLimited(key, nowMs)) {
    return withCookie(json({ code: "rate_limited" }, 429, { "Retry-After": "900" }), auth.refreshCookie);
  }
  const bytes = await readBody(request, 8192);
  if (bytes instanceof Response) {
    return bytes;
  }
  const body = parseJson(bytes);
  if (!isRecord(body)) {
    return json({ code: "invalid_request" }, 400);
  }
  const currentPasscode = typeof body.currentPasscode === "string" ? body.currentPasscode : "";
  const nextPasscode = typeof body.newPasscode === "string" ? body.newPasscode : "";
  if (nextPasscode.trim().length < MIN_PASSCODE_LEN || nextPasscode.length > MAX_PASSCODE_LEN) {
    return json({ code: "invalid_passcode" }, 400);
  }
  const validCurrent = await verifyPasscode(currentPasscode, auth.config.passcode_hash);
  if (!validCurrent) {
    recordLoginFailure(key, nowMs);
    return withCookie(json({ code: "invalid_credentials" }, 403), auth.refreshCookie);
  }
  clearLoginFailures(key);
  const nextHash = await hashPasscode(nextPasscode);
  const nextGen = Number(auth.config.token_gen) + 1;
  await env.DB.prepare("UPDATE cloud_config SET passcode_hash = ?, token_gen = ?, updated_at = ? WHERE id = ?")
    .bind(nextHash, nextGen, new Date(nowMs).toISOString(), CONFIG_ID)
    .run();
  const freshCookie = buildCookieHeader(request, await signSessionToken(auth.config.cookie_secret, nextGen, nowMs), COOKIE_MAX_AGE_S);
  return json({ ok: true }, 200, { "Set-Cookie": freshCookie });
}

export async function handleCloudRequest(request: Request, env: Env, url: URL): Promise<Response> {
  if (!cloudSyncEnabled(env)) {
    return json({ code: "not_found" }, 404);
  }
  const path = url.pathname;
  if (request.method === "POST" && path === "/v1/cloud/setup") {
    return handleSetup(request, env);
  }
  if (request.method === "POST" && path === "/v1/cloud/login") {
    return handleLogin(request, env);
  }
  if (request.method === "POST" && path === "/v1/cloud/logout") {
    return handleLogout(request);
  }
  if (request.method === "POST" && path === "/v1/cloud/sync") {
    return handleSync(request, env);
  }
  if (request.method === "POST" && path === "/v1/cloud/reset") {
    return handleReset(request, env);
  }
  if (request.method === "GET" && path === "/v1/cloud/backups") {
    return handleListBackups(request, env);
  }
  if (request.method === "POST" && path === "/v1/cloud/backups") {
    return handleCreateBackup(request, env);
  }
  if (request.method === "GET" && path.startsWith("/v1/cloud/backups/")) {
    const id = path.slice("/v1/cloud/backups/".length);
    if (!/^[A-Za-z0-9_-]{3,80}$/.test(id)) {
      return json({ code: "not_found" }, 404);
    }
    return handleGetBackup(request, env, id);
  }
  if (request.method === "GET" && path === "/v1/cloud/export") {
    return handleExport(request, env);
  }
  if (request.method === "GET" && path === "/v1/cloud/invite") {
    return handleGetInvite(request, env);
  }
  if (request.method === "POST" && path === "/v1/cloud/invite/rotate") {
    return handleRotateInvite(request, env);
  }
  if (request.method === "POST" && path === "/v1/cloud/passcode") {
    return handlePasscodeChange(request, env);
  }
  return json({ code: "not_found" }, 404);
}

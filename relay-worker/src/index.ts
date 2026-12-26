import { bytesToHex, hashesMatch, secretMatches, sha256Bytes } from "./auth";
import { EventIdConflictError, insertEventBatch, lastBatchTrace, resetBatchTrace } from "./batch";
import { canonicalJson } from "./canonical";
import {
  DEVICE_KEY_PREFIX,
  EPOCH_HEADER,
  EPOCH_KEY,
  FAMILY_HASH_KEY,
  FAMILY_ROW_ID,
  KNOWN_SCHEMA,
  MAX_EVENTS,
  MAX_PAGE,
  MAX_REQUEST_BYTES,
  MIN_APP_VERSION,
  MIN_ROTATE_TOKEN_BYTES,
  RESET_PERSON_KEY,
  SEQ_FLOOR_KEY,
  isPerson,
  isUlid,
} from "./constants";
import { bearerToken, isDailyLimit, isOverloaded, isRecord, json, parseJson, readBody, tokenInQuery } from "./http";
import {
  isAdminSession,
  linkIdentity,
  personAllowed,
  rememberPrimaryAdmin,
  resolveCaller,
  revokeDeviceSessions,
  sessionEnded,
  signInIdentity,
  signOutIdentity,
  unlinkIdentity,
  type Caller,
} from "./identity";
import { createJoinRequest, decideJoinRequest, listJoinRequests, pollJoinRequest } from "./join-request";
import { cloudHealthFields, cloudSyncEnabled, handleCloudRequest } from "./cloud";
import { currentFamilyHashHex, readAdminDevice, readAdminPerson, readEpoch, readResetPerson } from "./meta";
import { driveSyncConfigured, exchangeDriveCode, logoutDriveToken, refreshDriveToken } from "./oauth";
import type { Env, FamilyEvent, InsertRow } from "./types";
import { checkEvent } from "./validate";
import { updateRequired } from "./version";

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      return await handleRequest(request, env);
    } catch (error) {
      if (isDailyLimit(error)) {
        return json({ code: "daily_limit" }, 429);
      }
      if (isOverloaded(error)) {
        return json({ code: "overloaded" }, 503);
      }
      // Privacy-Vertrag (contract.spec.ts): Keine Stdout-Logs im Worker-Quelltext (null Token-/PII-Leck-Risiko; Telemetrie läuft über [observability]).
      return json({ code: "server_error" }, 500);
    }
  },
};

export function healthPayload(env: Env): {
  schemaVersion: number;
  minAppVersion: string;
  familyJoin: boolean;
  googleClientId?: string;
  driveSync?: boolean;
  googlePickerApiKey?: string;
} {
  const body: {
    schemaVersion: number;
    minAppVersion: string;
    familyJoin: boolean;
    googleClientId?: string;
    driveSync?: boolean;
    googlePickerApiKey?: string;
  } = {
    schemaVersion: KNOWN_SCHEMA,
    minAppVersion: MIN_APP_VERSION,
    familyJoin: env.FAMILY_JOIN !== "off",
  };
  if ((env.GOOGLE_LOGIN === "on" || driveSyncConfigured(env)) && typeof env.GOOGLE_CLIENT_ID === "string" && env.GOOGLE_CLIENT_ID.length > 0) {
    body.googleClientId = env.GOOGLE_CLIENT_ID;
  }
  if (driveSyncConfigured(env)) {
    body.driveSync = true;
  }
  if (driveSyncConfigured(env) && typeof env.GOOGLE_PICKER_API_KEY === "string" && env.GOOGLE_PICKER_API_KEY.length > 0) {
    body.googlePickerApiKey = env.GOOGLE_PICKER_API_KEY;
  }
  return body;
}

export async function handleRequest(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  if (tokenInQuery(url)) {
    return json({ code: "token_in_query" }, 400);
  }
  if (request.method === "GET" && url.pathname === "/v1/health") {
    const base = healthPayload(env);
    if (cloudSyncEnabled(env)) {
      const cloud = await cloudHealthFields(request, env);
      return json({ ...base, ...cloud }, 200);
    }
    return json(base, 200);
  }
  if (url.pathname.startsWith("/v1/cloud/")) {
    return handleCloudRequest(request, env, url);
  }
  if (request.method === "POST" && url.pathname === "/v1/oauth/exchange") {
    return exchangeDriveCode(request, env);
  }
  if (request.method === "POST" && url.pathname === "/v1/oauth/refresh") {
    return refreshDriveToken(request, env);
  }
  if (request.method === "POST" && url.pathname === "/v1/oauth/logout") {
    return logoutDriveToken(request, env);
  }
  if (!env.DB) {
    return json({ code: "not_found" }, 404);
  }
  if (googleRoute(url.pathname) && env.GOOGLE_LOGIN !== "on") {
    return json({ code: "not_found" }, 404);
  }
  if (env.GOOGLE_LOGIN === "on" && request.method === "POST" && url.pathname === "/v1/identity/signin") {
    return withEpoch(env, await signInIdentity(request, env));
  }
  if (env.GOOGLE_LOGIN === "on" && request.method === "POST" && url.pathname === "/v1/identity/request") {
    return withEpoch(env, await createJoinRequest(request, env));
  }
  if (env.GOOGLE_LOGIN === "on" && request.method === "GET" && url.pathname.startsWith("/v1/identity/request/")) {
    const id = url.pathname.slice("/v1/identity/request/".length);
    if (id.length === 0 || id.includes("/")) {
      return json({ code: "not_found" }, 404);
    }
    return withEpoch(env, await pollJoinRequest(request, url, env, id));
  }
  const token = bearerToken(request);
  if (!token) {
    return json({ code: "unauthorized" }, 401);
  }
  const adminOk = await secretMatches(env.ADMIN_TOKEN ?? "", token);
  if (url.pathname.startsWith("/v1/admin/")) {
    const primaryAdmin = adminOk || (await isAdminSession(env, await resolveCaller(env, token)));
    if (request.method === "POST" && url.pathname === "/v1/admin/identity/unlink") {
      return primaryAdmin ? unlinkIdentity(request, env) : json({ code: "unauthorized" }, 401);
    }
    if (request.method === "GET" && url.pathname === "/v1/admin/requests") {
      return primaryAdmin ? listJoinRequests(env) : json({ code: "unauthorized" }, 401);
    }
    if (request.method === "POST" && url.pathname === "/v1/admin/requests/decide") {
      return primaryAdmin ? decideJoinRequest(request, env) : json({ code: "unauthorized" }, 401);
    }
    if (request.method === "POST" && (url.pathname === "/v1/admin/reset" || url.pathname === "/v1/admin/sessions/revoke")) {
      return primaryAdmin ? admin(request, env, url.pathname) : json({ code: "unauthorized" }, 401);
    }
    if (!adminOk) {
      return json({ code: "unauthorized" }, 401);
    }
    return admin(request, env, url.pathname);
  }
  const caller = await resolveCaller(env, token);
  if (env.GOOGLE_LOGIN === "on" && request.method === "POST" && url.pathname === "/v1/identity/signout") {
    if (caller?.kind !== "session") {
      return json({ code: "unauthorized" }, 401);
    }
    return withEpoch(env, await signOutIdentity(env, token));
  }
  if (request.method === "POST" && url.pathname === "/v1/identity/link" && (caller !== null || adminOk)) {
    return withEpoch(env, await linkIdentity(request, env, caller, adminOk));
  }
  if (request.method === "POST" && url.pathname === "/v1/join" && (caller !== null || adminOk)) {
    if (caller?.kind === "family" && env.FAMILY_JOIN === "off" && !adminOk) {
      return json({ code: "not_found" }, 404);
    }
    return withEpoch(env, await join(request, env, caller ?? { kind: "family" }, adminOk));
  }
  if (!caller) {
    if (await sessionEnded(env, token)) {
      return withEpoch(env, json({ code: "session_ended" }, 401));
    }
    return json({ code: "unauthorized" }, 401);
  }
  if (request.method === "POST" && url.pathname === "/v1/events") {
    return withEpoch(env, await postEvents(request, env, caller));
  }
  if (request.method === "GET" && url.pathname === "/v1/events") {
    return withEpoch(env, await getEvents(env, url));
  }
  if (request.method === "PUT" && url.pathname === "/v1/profile") {
    return withEpoch(env, await putProfile(request, env, caller));
  }
  return withEpoch(env, json({ code: "not_found" }, 404));
}

function googleRoute(pathname: string): boolean {
  return (
    pathname === "/v1/identity/link" ||
    pathname === "/v1/identity/signin" ||
    pathname === "/v1/identity/signout" ||
    pathname === "/v1/identity/request" ||
    pathname.startsWith("/v1/identity/request/") ||
    pathname === "/v1/admin/identity/unlink" ||
    pathname === "/v1/admin/requests" ||
    pathname === "/v1/admin/requests/decide"
  );
}

async function admin(request: Request, env: Env, path: string): Promise<Response> {
  if (request.method !== "POST") {
    return json({ code: "method_not_allowed" }, 405);
  }
  if (path === "/v1/admin/family") {
    return putFamily(request, env);
  }
  if (path === "/v1/admin/device/revoke") {
    return revokeDevice(request, env);
  }
  if (path === "/v1/admin/device/bind-key") {
    return bindDeviceKeyAdmin(request, env);
  }
  if (path === "/v1/admin/rotate") {
    return rotate(request, env);
  }
  if (path === "/v1/admin/reset") {
    return resetData(request, env);
  }
  if (path === "/v1/admin/sessions/revoke") {
    return revokeSessions(request, env);
  }
  return json({ code: "not_found" }, 404);
}

async function join(request: Request, env: Env, caller: Caller, asAdmin: boolean): Promise<Response> {
  const body = await objectBody(request);
  if (body instanceof Response) {
    return body;
  }
  const deviceId = body.deviceId;
  const personId = body.personId;
  const offered = offeredDeviceKey(body);
  if (offered instanceof Response) {
    return offered;
  }
  if (typeof deviceId !== "string" || !isUlid(deviceId) || typeof personId !== "string" || !isPerson(personId)) {
    return json({ code: "invalid_event" }, 400);
  }
  if (caller.kind === "session" && caller.personId !== personId) {
    return json({ code: "forbidden" }, 403);
  }
  if (caller.kind === "family" && !asAdmin && env.GOOGLE_LOGIN === "on") {
    const adminPerson = await readAdminPerson(env.DB);
    if (personId === adminPerson) {
      return json({ code: "forbidden" }, 403);
    }
  }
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
    if (offered !== undefined && !(await deviceKeyMatches(env, deviceId, offered))) {
      const stored = await env.DB.prepare("SELECT value FROM meta WHERE key = ?")
        .bind(deviceKeyName(deviceId))
        .first();
      return json({ code: stored ? "forbidden" : "key_unbound" }, 403);
    }
    await rememberPrimaryAdmin(env, deviceId, personId, asAdmin);
    return json({ deviceId, personId }, 200);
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
  await rememberPrimaryAdmin(env, deviceId, personId, asAdmin);
  if (offered !== undefined) {
    await bindDeviceKey(env, deviceId, offered);
  }
  return json({ deviceId, personId }, 200);
}

async function postEvents(request: Request, env: Env, caller: Caller): Promise<Response> {
  resetBatchTrace();
  const appVersion = request.headers.get("CaliFit-App") ?? "";
  if (updateRequired(appVersion, MIN_APP_VERSION)) {
    return trace(env, json({ code: "update_required" }, 426));
  }
  const current = await readEpoch(env.DB);
  if (epochHeaderRejected(request.headers.get(EPOCH_HEADER), current)) {
    return trace(env, json({ error: "epoch_changed", epoch: current }, 409));
  }
  const bytes = await readBody(request, MAX_REQUEST_BYTES);
  if (bytes instanceof Response) {
    return trace(env, bytes);
  }
  const parsed = parseJson(bytes);
  if (!isRecord(parsed) || !Array.isArray(parsed.events)) {
    return trace(env, json({ code: "invalid_json" }, 400));
  }
  if (parsed.events.length === 0 || parsed.events.length > MAX_EVENTS) {
    const code = parsed.events.length > MAX_EVENTS ? "too_many_events" : "invalid_event";
    return trace(env, json({ code }, 400));
  }
  const events: FamilyEvent[] = [];
  const canonicalById = new Map<string, string>();
  for (const raw of parsed.events) {
    const checked = checkEvent(raw);
    if (!checked.ok) {
      return trace(env, json(checked.fail.body, checked.fail.status));
    }
    const prior = canonicalById.get(checked.event.id);
    if (prior !== undefined && prior !== checked.canonical) {
      return trace(env, json({ code: "conflict", conflictId: checked.event.id }, 409));
    }
    canonicalById.set(checked.event.id, checked.canonical);
    events.push(checked.event);
  }
  const known = await loadDevices(env.DB, [...new Set(events.map((event) => event.deviceId))]);
  const hasRosterEvents = events.some((ev) => ev.type === "MemberAdded" || ev.type === "MemberUpdated");
  const adminCaller = hasRosterEvents ? await isAdminSession(env, caller) : false;
  const adminPerson = hasRosterEvents && caller.kind === "family" ? await readAdminPerson(env.DB) : null;
  const adminDevice = hasRosterEvents && caller.kind === "family" ? await readAdminDevice(env.DB) : null;
  for (const event of events) {
    const device = known.get(event.deviceId);
    if (!personAllowed(caller, event.personId) || !device || device.revoked !== 0 || device.personId !== event.personId) {
      return trace(env, json({ code: "forbidden" }, 403));
    }
    if (event.type === "MemberAdded" || event.type === "MemberUpdated") {
      if (caller.kind === "session" && !adminCaller) {
        return trace(env, json({ code: "forbidden" }, 403));
      }
      if (caller.kind === "family" && (event.personId !== adminPerson || adminDevice === null || event.deviceId !== adminDevice)) {
        return trace(env, json({ code: "forbidden" }, 403));
      }
    }
  }
  const stored = await loadBodies(env.DB, [...canonicalById.keys()]);
  const toInsert: InsertRow[] = [];
  let ignored = 0;
  const queued = new Set<string>();
  for (const event of events) {
    const canonical = canonicalById.get(event.id) ?? "";
    const existing = stored.get(event.id);
    if (existing !== undefined && existing !== canonical) {
      return trace(env, json({ code: "conflict", conflictId: event.id }, 409));
    }
    if (existing !== undefined || queued.has(event.id)) {
      ignored += 1;
      continue;
    }
    queued.add(event.id);
    toInsert.push({
      id: event.id,
      personId: event.personId,
      deviceId: event.deviceId,
      type: event.type,
      localDate: event.localDate,
      createdAt: event.createdAt,
      schemaVersion: event.schemaVersion,
      body: canonical,
    });
  }
  let inserted = 0;
  let pending = toInsert;
  for (let attempt = 0; attempt < 4 && pending.length > 0; attempt += 1) {
    try {
      await insertEventBatch(env.DB, pending, env.TRACE_BATCH === "1");
      inserted += pending.length;
      pending = [];
      break;
    } catch (error) {
      if (!(error instanceof EventIdConflictError)) {
        throw error;
      }
      const raced = await loadBodies(env.DB, pending.map((row) => row.id));
      const remaining: InsertRow[] = [];
      for (const row of pending) {
        const existing = raced.get(row.id);
        if (existing !== undefined && existing !== row.body) {
          return trace(env, json({ code: "conflict", conflictId: row.id }, 409));
        }
        if (existing !== undefined) {
          ignored += 1;
        } else {
          remaining.push(row);
        }
      }
      pending = remaining;
      if (pending.length > 0 && attempt === 3) {
        return trace(env, json({ code: "conflict", conflictId: pending[0]?.id ?? "" }, 409));
      }
    }
  }
  const last = await env.DB.prepare("SELECT COALESCE(MAX(seq), 0) AS seq FROM events").first<{ seq: number }>();
  return trace(
    env,
    json(
      {
        inserted,
        ignored,
        lastSeq: Number(last?.seq ?? 0),
        confirmed: events.map((event) => event.id),
      },
      200,
    ),
  );
}

async function getEvents(env: Env, url: URL): Promise<Response> {
  const sinceRaw = url.searchParams.get("since");
  const limitRaw = url.searchParams.get("limit") ?? String(MAX_PAGE);
  if (sinceRaw === null || !/^[0-9]+$/.test(sinceRaw) || !/^[0-9]+$/.test(limitRaw)) {
    return json({ code: "invalid_event" }, 400);
  }
  const since = Number(sinceRaw);
  const limit = Number(limitRaw);
  if (!Number.isSafeInteger(since) || since < 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > MAX_PAGE) {
    return json({ code: "invalid_event" }, 400);
  }
  const rows = await env.DB.prepare("SELECT seq, body FROM events WHERE seq > ? ORDER BY seq LIMIT ?")
    .bind(since, limit)
    .all<{ seq: number; body: string }>();
  const events = rows.results.map((row) => {
    const parsed = JSON.parse(row.body) as FamilyEvent;
    return {
      seq: Number(row.seq),
      id: parsed.id,
      type: parsed.type,
      personId: parsed.personId,
      deviceId: parsed.deviceId,
      createdAt: parsed.createdAt,
      localDate: parsed.localDate,
      schemaVersion: parsed.schemaVersion,
      payload: parsed.payload,
    };
  });
  const epoch = await readEpoch(env.DB);
  const resetPerson = await readResetPerson(env.DB, epoch);
  return json({ events, epoch, resetPerson }, 200);
}

async function putProfile(request: Request, env: Env, caller: Caller): Promise<Response> {
  const body = await objectBody(request);
  if (body instanceof Response) {
    return body;
  }
  const personId = body.personId;
  const baseRev = body.baseRev;
  const data = body.data;
  const keys = Object.keys(body);
  const shape =
    keys.length === 3 && keys.includes("personId") && keys.includes("baseRev") && keys.includes("data");
  if (
    !shape ||
    typeof personId !== "string" ||
    !isPerson(personId) ||
    typeof baseRev !== "number" ||
    !Number.isInteger(baseRev) ||
    baseRev < 0 ||
    !isRecord(data)
  ) {
    return json({ code: "invalid_event" }, 400);
  }
  if (!personAllowed(caller, personId)) {
    return json({ code: "forbidden" }, 403);
  }
  const current = await env.DB.prepare("SELECT rev, data FROM profiles WHERE person_id = ?")
    .bind(personId)
    .first<{ rev: number; data: string }>();
  const rev = current ? Number(current.rev) : 0;
  if (baseRev !== rev) {
    return json({ code: "rev_conflict", personId, rev, data: current ? JSON.parse(current.data) : null }, 409);
  }
  const next = rev + 1;
  const stored = canonicalJson(data);
  const now = new Date().toISOString();
  if (!current) {
    try {
      await env.DB.prepare("INSERT INTO profiles (person_id, rev, updated_at, device_id, data) VALUES (?, ?, ?, ?, ?)")
        .bind(personId, next, now, "", stored)
        .run();
    } catch {
      const again = await env.DB.prepare("SELECT rev, data FROM profiles WHERE person_id = ?")
        .bind(personId)
        .first<{ rev: number; data: string }>();
      if (again) {
        return json({ code: "rev_conflict", personId, rev: Number(again.rev), data: JSON.parse(again.data) }, 409);
      }
      throw new Error("profile_insert");
    }
  } else {
    const updated = await env.DB.prepare(
      "UPDATE profiles SET rev = ?, updated_at = ?, data = ? WHERE person_id = ? AND rev = ?",
    )
      .bind(next, now, stored, personId, rev)
      .run();
    if ((updated.meta?.changes ?? 0) === 0) {
      const again = await env.DB.prepare("SELECT rev, data FROM profiles WHERE person_id = ?")
        .bind(personId)
        .first<{ rev: number; data: string }>();
      return json(
        {
          code: "rev_conflict",
          personId,
          rev: again ? Number(again.rev) : 0,
          data: again ? JSON.parse(again.data) : null,
        },
        409,
      );
    }
  }
  return json({ personId, rev: next }, 200);
}

async function putFamily(request: Request, env: Env): Promise<Response> {
  const body = await objectBody(request);
  if (body instanceof Response) {
    return body;
  }
  if (!isRecord(body.data) || Object.keys(body).length !== 1) {
    return json({ code: "invalid_event" }, 400);
  }
  const stored = canonicalJson(body.data);
  const current = await env.DB.prepare("SELECT rev FROM family WHERE id = ?").bind(FAMILY_ROW_ID).first<{ rev: number }>();
  const next = current ? Number(current.rev) + 1 : 1;
  if (!current) {
    try {
      await env.DB.prepare("INSERT INTO family (id, rev, data) VALUES (?, ?, ?)").bind(FAMILY_ROW_ID, next, stored).run();
    } catch {
      return json({ code: "rev_conflict" }, 409);
    }
  } else {
    const updated = await env.DB.prepare("UPDATE family SET rev = ?, data = ? WHERE id = ? AND rev = ?")
      .bind(next, stored, FAMILY_ROW_ID, Number(current.rev))
      .run();
    if ((updated.meta?.changes ?? 0) === 0) {
      return json({ code: "rev_conflict" }, 409);
    }
  }
  return json({ id: FAMILY_ROW_ID, rev: next }, 200);
}

async function bindDeviceKeyAdmin(request: Request, env: Env): Promise<Response> {
  const body = await objectBody(request);
  if (body instanceof Response) {
    return body;
  }
  const deviceId = body.deviceId;
  const offered = offeredDeviceKey(body);
  if (offered instanceof Response) {
    return offered;
  }
  const keys = Object.keys(body);
  const shape = keys.length === 2 && keys.includes("deviceId") && keys.includes("deviceKey");
  if (typeof deviceId !== "string" || !isUlid(deviceId) || offered === undefined || !shape) {
    return json({ code: "invalid_event" }, 400);
  }
  const existing = await env.DB.prepare("SELECT revoked FROM devices WHERE device_id = ?")
    .bind(deviceId)
    .first<{ revoked: number }>();
  if (!existing) {
    return json({ code: "not_found" }, 404);
  }
  if (Number(existing.revoked) !== 0) {
    return json({ code: "forbidden" }, 403);
  }
  const inserted = await env.DB.prepare(
    "INSERT INTO meta (key, value) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM meta WHERE key = ?)",
  )
    .bind(deviceKeyName(deviceId), bytesToHex(await sha256Bytes(offered)), deviceKeyName(deviceId))
    .run();
  if ((inserted.meta?.changes ?? 0) === 0) {
    return json({ code: "key_exists" }, 409);
  }
  return json({ deviceId, bound: true }, 200);
}

async function revokeDevice(request: Request, env: Env): Promise<Response> {
  const body = await objectBody(request);
  if (body instanceof Response) {
    return body;
  }
  const deviceId = body.deviceId;
  if (typeof deviceId !== "string" || !isUlid(deviceId) || Object.keys(body).length !== 1) {
    return json({ code: "invalid_event" }, 400);
  }
  const existing = await env.DB.prepare("SELECT device_id FROM devices WHERE device_id = ?").bind(deviceId).first();
  if (!existing) {
    return json({ code: "not_found" }, 404);
  }
  await env.DB.batch([
    env.DB.prepare("UPDATE devices SET revoked = 1 WHERE device_id = ?").bind(deviceId),
    revokeDeviceSessions(env, deviceId),
  ]);
  return json({ deviceId, revoked: true }, 200);
}

async function rotate(request: Request, env: Env): Promise<Response> {
  const body = await objectBody(request);
  if (body instanceof Response) {
    return body;
  }
  const newToken = body.newToken;
  const keepDeviceId = body.keepDeviceId;
  if (typeof newToken !== "string" || typeof keepDeviceId !== "string" || Object.keys(body).length !== 2) {
    return json({ code: "invalid_event" }, 400);
  }
  if (new TextEncoder().encode(newToken).byteLength < MIN_ROTATE_TOKEN_BYTES || !isUlid(keepDeviceId)) {
    return json({ code: "invalid_event" }, 400);
  }
  const nextHex = bytesToHex(await sha256Bytes(newToken));
  const current = await currentFamilyHashHex(env.DB, env.FAMILY_TOKEN_HASH);
  if (await hashesMatch(current, newToken)) {
    return json({ changed: false }, 200);
  }
  await env.DB.prepare(
    "INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
  )
    .bind(FAMILY_HASH_KEY, nextHex)
    .run();
  return json({ changed: true }, 200);
}

async function revokeSessions(request: Request, env: Env): Promise<Response> {
  const body = await objectBody(request);
  if (body instanceof Response) {
    return body;
  }
  const personId = body.personId;
  if (typeof personId !== "string" || !isPerson(personId) || Object.keys(body).length !== 1) {
    return json({ code: "invalid_event" }, 400);
  }
  await env.DB.prepare("UPDATE sessions SET revoked = 1 WHERE person_id = ? AND family_id = ?")
    .bind(personId, FAMILY_ROW_ID)
    .run();
  return json({ personId, revoked: true }, 200);
}

async function resetData(request: Request, env: Env): Promise<Response> {
  const body = await objectBody(request);
  if (body instanceof Response) {
    return body;
  }
  const scope = body.scope;
  const personId = body.personId;
  const keys = Object.keys(body);
  const all = scope === "all" && keys.length === 1;
  const person =
    scope === "person" && keys.length === 2 && typeof personId === "string" && isPerson(personId);
  if (!all && !person) {
    return json({ code: "invalid_event" }, 400);
  }
  const nextRow = await env.DB.prepare(
    "INSERT INTO meta (key, value) VALUES (?, '1') ON CONFLICT(key) DO UPDATE SET value = CAST(CAST(meta.value AS INTEGER) + 1 AS TEXT) RETURNING CAST(value AS INTEGER) AS next",
  )
    .bind(EPOCH_KEY)
    .first<{ next: number }>();
  const next = Number(nextRow?.next ?? (await readEpoch(env.DB)));
  const upsert = (key: string, value: string) =>
    env.DB.prepare(
      "INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    ).bind(key, value);
  const statements: D1PreparedStatement[] = [
    env.DB.prepare(
      "INSERT INTO meta (key, value) SELECT ?, CAST(max(" +
        "COALESCE((SELECT CAST(value AS INTEGER) FROM meta WHERE key = ?), 0), " +
        "COALESCE((SELECT MAX(seq) FROM events), 0)) AS TEXT) " +
        "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    ).bind(SEQ_FLOOR_KEY, SEQ_FLOOR_KEY),
  ];
  if (all) {
    statements.push(env.DB.prepare("DELETE FROM events"));
    statements.push(env.DB.prepare("DELETE FROM profiles"));
    statements.push(env.DB.prepare("DELETE FROM meta WHERE key = ?").bind(RESET_PERSON_KEY));
  } else {
    statements.push(env.DB.prepare("DELETE FROM events WHERE person_id = ?").bind(personId));
    statements.push(env.DB.prepare("DELETE FROM profiles WHERE person_id = ?").bind(personId));
    statements.push(upsert(RESET_PERSON_KEY, JSON.stringify({ epoch: next, personId })));
  }
  await env.DB.batch(statements);
  if (person) {
    return json({ epoch: next, scope: "person", personId }, 200);
  }
  return json({ epoch: next, scope: "all" }, 200);
}

function epochHeaderRejected(claimed: string | null, current: number): boolean {
  const matches = claimed !== null && /^[0-9]+$/.test(claimed) && Number(claimed) === current;
  if (current > 0) {
    return !matches;
  }
  return claimed !== null && !matches;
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

function deviceKeyName(deviceId: string): string {
  return `${DEVICE_KEY_PREFIX}${deviceId}`;
}

async function bindDeviceKey(env: Env, deviceId: string, deviceKey: string): Promise<void> {
  const hash = bytesToHex(await sha256Bytes(deviceKey));
  const key = deviceKeyName(deviceId);
  await env.DB.prepare(
    "INSERT INTO meta (key, value) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM meta WHERE key = ?)",
  )
    .bind(key, hash, key)
    .run();
}

async function deviceKeyMatches(env: Env, deviceId: string, deviceKey: string): Promise<boolean> {
  const row = await env.DB.prepare("SELECT value FROM meta WHERE key = ?")
    .bind(deviceKeyName(deviceId))
    .first<{ value: string }>();
  if (!row) {
    return false;
  }
  return hashesMatch(row.value, deviceKey);
}

async function withEpoch(env: Env, response: Response): Promise<Response> {
  const headers = new Headers(response.headers);
  headers.set(EPOCH_HEADER, String(await readEpoch(env.DB)));
  return new Response(response.body, { status: response.status, headers });
}

async function objectBody(request: Request): Promise<Record<string, unknown> | Response> {
  const bytes = await readBody(request, MAX_REQUEST_BYTES);
  if (bytes instanceof Response) {
    return bytes;
  }
  const parsed = parseJson(bytes);
  if (!isRecord(parsed)) {
    return json({ code: "invalid_json" }, 400);
  }
  return parsed;
}

async function loadDevices(
  db: D1Database,
  deviceIds: string[],
): Promise<Map<string, { personId: string; revoked: number }>> {
  const map = new Map<string, { personId: string; revoked: number }>();
  if (deviceIds.length === 0) {
    return map;
  }
  const rows = await db
    .prepare("SELECT device_id, person_id, revoked FROM devices WHERE device_id IN (SELECT value FROM json_each(?))")
    .bind(JSON.stringify(deviceIds))
    .all<{ device_id: string; person_id: string; revoked: number }>();
  for (const row of rows.results) {
    map.set(row.device_id, { personId: row.person_id, revoked: Number(row.revoked) });
  }
  return map;
}

async function loadBodies(db: D1Database, ids: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (ids.length === 0) {
    return map;
  }
  const rows = await db
    .prepare("SELECT id, body FROM events WHERE id IN (SELECT value FROM json_each(?))")
    .bind(JSON.stringify(ids))
    .all<{ id: string; body: string }>();
  for (const row of rows.results) {
    map.set(row.id, row.body);
  }
  return map;
}

function trace(env: Env, response: Response): Response {
  if (env.TRACE_BATCH !== "1") {
    return response;
  }
  const headers = new Headers(response.headers);
  headers.set("x-batch-calls", String(lastBatchTrace.calls));
  headers.set("x-batch-rows", lastBatchTrace.rowsPerStatement.join(","));
  headers.set("x-batch-params", lastBatchTrace.paramsPerStatement.join(","));
  headers.set("x-batch-sql-bytes", lastBatchTrace.sqlBytes.join(","));
  return new Response(response.body, { status: response.status, headers });
}

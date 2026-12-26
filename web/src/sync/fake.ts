import { createHash } from "node:crypto";
import { jsonResponse, type ApiResponse, type FamilySyncApi } from "./api";
import { canonicalJson, exactKeys, intField, isObject, parseJson, textField, type JsonObject, type JsonValue } from "./json";
import {
  ATTRIBUTES,
  createdAtOk,
  EVENT_KEYS,
  EVENT_TYPES,
  EXERCISES,
  FAMILY_HASH_KEY,
  INSERT_ROWS,
  isPerson,
  isUlid,
  KNOWN_SCHEMA,
  localDateOk,
  MAX_EVENT_BYTES,
  MAX_EVENTS,
  MAX_PAGE,
  MAX_PARAMS,
  MAX_REQUEST_BYTES,
  MAX_SQL_BYTES,
  MIN_APP_VERSION,
  MIN_ROTATE_TOKEN_BYTES,
  utf8Size,
} from "./protocol";
import { updateRequired } from "./version";
import { gamePayloadAccepted } from "../engine/json";

type Device = { personId: string; revoked: boolean };
type Stored = { seq: number; canonical: string; event: JsonObject };
type Profile = { rev: number; data: string };
type Planned = { rows: number; params: number; sqlBytes: number };
type Checked = { event: JsonObject | null; canonical: string | null; error: ApiResponse | null };

/** Abbildung des Workers für die Vertragsfälle. Kein Netz, kein Token im Log. */
export class FakeRelay {
  private readonly devices = new Map<string, Device>();
  private readonly events: Stored[] = [];
  private readonly profiles = new Map<string, Profile>();
  private familyRev = 0;
  private familyData: string | null = null;
  private readonly meta = new Map<string, string>();
  private batchCalls = 0;
  private batchRows: number[] = [];
  private batchParams: number[] = [];
  private batchSql: number[] = [];
  private familyAuthed = false;
  private requestHeaders: Record<string, string> = {};
  private readonly sessions = new Set<string>();
  private readonly endedSessions = new Set<string>();

  constructor(
    private readonly adminToken: string,
    private readonly startHashHex: string,
  ) {}

  reset(): void {
    this.devices.clear();
    this.events.length = 0;
    this.profiles.clear();
    this.familyRev = 0;
    this.familyData = null;
    this.meta.clear();
    this.sessions.clear();
    this.endedSessions.clear();
    this.clearTrace();
  }

  /** Sitzungs-Token, das einen Reset übersteht und die Epoche sieht. */
  grantSession(token: string): void {
    this.sessions.add(token);
    this.endedSessions.delete(token);
  }

  /** Bekanntes Sitzungs-Token, das beendet ist. Die Antwort trägt die Epoche. */
  endSession(token: string): void {
    this.sessions.delete(token);
    this.endedSessions.add(token);
  }

  handle(method: string, path: string, token: string | null, rawBody: string | null, headers?: Record<string, string> | null): ApiResponse {
    this.clearTrace();
    this.familyAuthed = false;
    this.requestHeaders = headers ?? {};
    const url = new URL(path, "https://relay.test");
    if (tokenInQuery(url)) {
      return this.reply(400, { code: "token_in_query" });
    }
    const route = url.pathname;
    if (method === "GET" && route === "/v1/health") {
      return this.reply(200, { schemaVersion: KNOWN_SCHEMA, minAppVersion: MIN_APP_VERSION, familyJoin: true });
    }
    if (token === null) {
      return this.unauthorized();
    }
    const asAdmin = secretMatches(this.adminToken, token);
    if (route.startsWith("/v1/admin/")) {
      if (!asAdmin) {
        return this.unauthorized();
      }
      return this.admin(method, route, rawBody);
    }
    if (this.endedSessions.has(token)) {
      this.familyAuthed = true;
      return this.reply(401, { code: "session_ended" });
    }
    const asFamily = hashesMatch(this.familyHash(), token) || this.sessions.has(token);
    if (method === "POST" && route === "/v1/join" && (asFamily || asAdmin)) {
      this.familyAuthed = asFamily;
      return this.join(rawBody, asAdmin);
    }
    if (!asFamily) {
      return this.unauthorized();
    }
    this.familyAuthed = true;
    if (method === "POST" && route === "/v1/events") {
      return this.postEvents(rawBody);
    }
    if (method === "GET" && route === "/v1/events") {
      return this.getEvents(url);
    }
    if (method === "PUT" && route === "/v1/profile") {
      return this.putProfile(rawBody);
    }
    return this.reply(404, { code: "not_found" });
  }

  asApi(familyToken: string, appVersion = MIN_APP_VERSION): FamilySyncApi {
    const admin = this.adminToken;
    return {
      join: (deviceId, personId, deviceKey, bearer = "family") =>
        Promise.resolve(
          this.handle(
            "POST",
            "/v1/join",
            bearer === "admin" ? admin : familyToken,
            JSON.stringify(deviceKey === undefined ? { deviceId, personId } : { deviceId, personId, deviceKey }),
          ),
        ),
      postEvents: (events, epoch) => {
        const headers: Record<string, string> = { "CaliFit-App": appVersion };
        if (typeof epoch === "number") {
          headers["CaliFit-Epoch"] = String(epoch);
        }
        return Promise.resolve(this.handle("POST", "/v1/events", familyToken, JSON.stringify({ events }), headers));
      },
      reset: (body) => Promise.resolve(this.handle("POST", "/v1/admin/reset", admin, JSON.stringify(body))),
      getEventsSince: (since, limit) => Promise.resolve(this.handle("GET", `/v1/events?since=${since}&limit=${limit}`, familyToken, null)),
      health: () => Promise.resolve(this.handle("GET", "/v1/health", null, null)),
      putProfile: (personId, baseRev, data) =>
        Promise.resolve(this.handle("PUT", "/v1/profile", familyToken, JSON.stringify({ personId, baseRev, data }))),
      putFamily: (data) => Promise.resolve(this.handle("POST", "/v1/admin/family", admin, JSON.stringify({ data }))),
      revokeDevice: (deviceId) => Promise.resolve(this.handle("POST", "/v1/admin/device/revoke", admin, JSON.stringify({ deviceId }))),
      bindKey: (deviceId, deviceKey) =>
        Promise.resolve(this.handle("POST", "/v1/admin/device/bind-key", admin, JSON.stringify({ deviceId, deviceKey }))),
      rotate: (newToken, keepDeviceId) =>
        Promise.resolve(this.handle("POST", "/v1/admin/rotate", admin, JSON.stringify({ newToken, keepDeviceId }))),
    };
  }

  arrange(hash: string | null, rows: readonly (readonly [number, JsonObject])[]): void {
    if (hash !== null) {
      this.meta.set(FAMILY_HASH_KEY, hash);
    }
    for (const [seq, event] of rows) {
      const normalized = checkEvent(event);
      this.events.push({
        seq,
        canonical: normalized.canonical ?? canonicalJson(event),
        event: normalized.event ?? event,
      });
    }
  }

  private admin(method: string, route: string, rawBody: string | null): ApiResponse {
    if (method !== "POST") {
      return this.reply(405, { code: "method_not_allowed" });
    }
    if (route === "/v1/admin/family") {
      return this.putFamily(rawBody);
    }
    if (route === "/v1/admin/device/revoke") {
      return this.revoke(rawBody);
    }
    if (route === "/v1/admin/device/bind-key") {
      return this.bindKey(rawBody);
    }
    if (route === "/v1/admin/rotate") {
      return this.rotate(rawBody);
    }
    if (route === "/v1/admin/reset") {
      return this.resetData(rawBody);
    }
    return this.reply(404, { code: "not_found" });
  }

  private join(rawBody: string | null, asAdmin: boolean): ApiResponse {
    const body = this.objectBody(rawBody);
    if (body === null) {
      return this.reply(400, { code: "invalid_json" });
    }
    if (body.error) {
      return body.error;
    }
    const record = body.record;
    const deviceId = record ? textField(record, "deviceId") : null;
    const personId = record ? textField(record, "personId") : null;
    const offered = record === null ? { key: null, bad: false } : offeredDeviceKey(record);
    if (offered.bad || record === null || deviceId === null || !isUlid(deviceId) || personId === null || !isPerson(personId)) {
      return this.reply(400, { code: "invalid_event" });
    }
    const existing = this.devices.get(deviceId);
    if (existing) {
      if (existing.revoked) {
        return this.reply(403, { code: "forbidden" });
      }
      if (existing.personId !== personId) {
        return this.reply(409, { code: "person_mismatch" });
      }
      if (offered.key !== null && !this.deviceKeyMatches(deviceId, offered.key)) {
        const stored = this.meta.has(deviceKeyName(deviceId));
        return this.reply(403, { code: stored ? "forbidden" : "key_unbound" });
      }
      this.rememberAdmin(deviceId, personId, asAdmin);
      return this.reply(200, { deviceId, personId });
    }
    this.devices.set(deviceId, { personId, revoked: false });
    this.rememberAdmin(deviceId, personId, asAdmin);
    if (offered.key !== null) {
      this.meta.set(deviceKeyName(deviceId), sha256Hex(offered.key));
    }
    return this.reply(200, { deviceId, personId });
  }

  private postEvents(rawBody: string | null): ApiResponse {
    const appVersion = headerValue(this.requestHeaders, "CaliFit-App") ?? "";
    if (updateRequired(appVersion, MIN_APP_VERSION)) {
      return this.reply(426, { code: "update_required" });
    }
    const claimed = headerValue(this.requestHeaders, "CaliFit-Epoch");
    const current = this.currentEpoch();
    if (epochHeaderRejected(claimed, current)) {
      return this.reply(409, { error: "epoch_changed", epoch: current });
    }
    if (rawBody !== null && utf8Size(rawBody) > MAX_REQUEST_BYTES) {
      return this.reply(413, { code: "payload_too_large" });
    }
    const parsed = rawBody === null ? null : parseJson(rawBody);
    const list = isObject(parsed) ? parsed.events : null;
    if (!isObject(parsed) || !Array.isArray(list)) {
      return this.reply(400, { code: "invalid_json" });
    }
    if (list.length === 0 || list.length > MAX_EVENTS) {
      return this.reply(400, { code: list.length > MAX_EVENTS ? "too_many_events" : "invalid_event" });
    }
    const checked: { event: JsonObject; canonical: string }[] = [];
    const canonicalById = new Map<string, string>();
    for (const raw of list) {
      if (!isObject(raw)) {
        return this.reply(400, { code: "invalid_event" });
      }
      const result = checkEvent(raw);
      if (result.error) {
        return result.error;
      }
      if (result.event === null || result.canonical === null) {
        return this.reply(400, { code: "invalid_event" });
      }
      const id = textField(result.event, "id");
      if (id === null) {
        return this.reply(400, { code: "invalid_event" });
      }
      const prior = canonicalById.get(id);
      if (prior !== undefined && prior !== result.canonical) {
        return this.reply(409, { code: "conflict", conflictId: id });
      }
      canonicalById.set(id, result.canonical);
      checked.push({ event: result.event, canonical: result.canonical });
    }
    for (const row of checked) {
      const deviceId = textField(row.event, "deviceId");
      const device = deviceId === null ? undefined : this.devices.get(deviceId);
      if (!device || device.revoked || device.personId !== textField(row.event, "personId")) {
        return this.reply(403, { code: "forbidden" });
      }
    }
    const stored = new Map<string, string>();
    for (const row of this.events) {
      const id = textField(row.event, "id");
      if (id !== null) {
        stored.set(id, row.canonical);
      }
    }
    const toInsert: { event: JsonObject; canonical: string }[] = [];
    let ignored = 0;
    const queued = new Set<string>();
    for (const row of checked) {
      const id = textField(row.event, "id");
      if (id === null) {
        return this.reply(400, { code: "invalid_event" });
      }
      const existing = stored.get(id);
      if (existing !== undefined && existing !== row.canonical) {
        return this.reply(409, { code: "conflict", conflictId: id });
      }
      if (existing !== undefined || queued.has(id)) {
        ignored += 1;
        continue;
      }
      queued.add(id);
      toInsert.push(row);
    }
    if (toInsert.length > 0) {
      this.insertBatch(toInsert);
    }
    const lastSeq = this.events.reduce((max, row) => Math.max(max, row.seq), 0);
    return this.reply(200, {
      inserted: toInsert.length,
      ignored,
      lastSeq,
      confirmed: checked.map((row) => textField(row.event, "id")),
    });
  }

  private insertBatch(rows: { event: JsonObject; canonical: string }[]): void {
    const planned = planInserts(rows.length);
    this.batchCalls = 1;
    this.batchRows = planned.map((plan) => plan.rows);
    this.batchParams = planned.map((plan) => plan.params);
    this.batchSql = planned.map((plan) => plan.sqlBytes);
    let seq = Math.max(
      this.events.reduce((max, row) => Math.max(max, row.seq), 0),
      this.seqFloor(),
    );
    for (const row of rows) {
      seq += 1;
      this.events.push({ seq, canonical: row.canonical, event: row.event });
    }
  }

  private getEvents(url: URL): ApiResponse {
    const sinceRaw = url.searchParams.get("since");
    const limitRaw = url.searchParams.get("limit") ?? String(MAX_PAGE);
    if (sinceRaw === null || !/^[0-9]+$/.test(sinceRaw) || !/^[0-9]+$/.test(limitRaw)) {
      return this.reply(400, { code: "invalid_event" });
    }
    const since = Number(sinceRaw);
    const limit = Number(limitRaw);
    if (limit < 1 || limit > MAX_PAGE) {
      return this.reply(400, { code: "invalid_event" });
    }
    const page = this.events
      .filter((row) => row.seq > since)
      .sort((left, right) => left.seq - right.seq)
      .slice(0, limit);
    const events = page.map((row) => ({
      seq: row.seq,
      id: textField(row.event, "id"),
      type: textField(row.event, "type"),
      personId: textField(row.event, "personId"),
      deviceId: textField(row.event, "deviceId"),
      createdAt: textField(row.event, "createdAt"),
      localDate: textField(row.event, "localDate"),
      schemaVersion: intField(row.event, "schemaVersion") ?? KNOWN_SCHEMA,
      payload: isObject(row.event.payload ?? null) ? row.event.payload : {},
    }));
    return this.reply(200, { events, epoch: this.currentEpoch(), resetPerson: this.resetPerson() });
  }

  private putProfile(rawBody: string | null): ApiResponse {
    const body = this.objectBody(rawBody);
    if (body === null) {
      return this.reply(400, { code: "invalid_json" });
    }
    if (body.error) {
      return body.error;
    }
    const record = body.record;
    if (record === null || !exactKeys(record, ["personId", "baseRev", "data"])) {
      return this.reply(400, { code: "invalid_event" });
    }
    const personId = textField(record, "personId");
    const baseRev = intField(record, "baseRev");
    const data = record.data;
    if (personId === null || !isPerson(personId) || baseRev === null || baseRev < 0 || !isObject(data ?? null)) {
      return this.reply(400, { code: "invalid_event" });
    }
    const current = this.profiles.get(personId);
    const rev = current?.rev ?? 0;
    if (baseRev !== rev) {
      return this.revConflict(personId, rev, current?.data ?? null);
    }
    const next = rev + 1;
    this.profiles.set(personId, { rev: next, data: canonicalJson(data) });
    return this.reply(200, { personId, rev: next });
  }

  private putFamily(rawBody: string | null): ApiResponse {
    const body = this.objectBody(rawBody);
    if (body === null) {
      return this.reply(400, { code: "invalid_json" });
    }
    if (body.error) {
      return body.error;
    }
    const record = body.record;
    if (record === null || !exactKeys(record, ["data"]) || !isObject(record.data ?? null)) {
      return this.reply(400, { code: "invalid_event" });
    }
    const next = this.familyData === null ? 1 : this.familyRev + 1;
    this.familyRev = next;
    this.familyData = canonicalJson(record.data ?? null);
    return this.reply(200, { id: "family", rev: next });
  }

  private revoke(rawBody: string | null): ApiResponse {
    const body = this.objectBody(rawBody);
    if (body === null) {
      return this.reply(400, { code: "invalid_json" });
    }
    if (body.error) {
      return body.error;
    }
    const record = body.record;
    const deviceId = record ? textField(record, "deviceId") : null;
    if (record === null || !exactKeys(record, ["deviceId"]) || deviceId === null || !isUlid(deviceId)) {
      return this.reply(400, { code: "invalid_event" });
    }
    const existing = this.devices.get(deviceId);
    if (!existing) {
      return this.reply(404, { code: "not_found" });
    }
    this.devices.set(deviceId, { ...existing, revoked: true });
    return this.reply(200, { deviceId, revoked: true });
  }

  private rotate(rawBody: string | null): ApiResponse {
    const body = this.objectBody(rawBody);
    if (body === null) {
      return this.reply(400, { code: "invalid_json" });
    }
    if (body.error) {
      return body.error;
    }
    const record = body.record;
    const newToken = record ? textField(record, "newToken") : null;
    const keepDeviceId = record ? textField(record, "keepDeviceId") : null;
    if (record === null || !exactKeys(record, ["newToken", "keepDeviceId"]) || newToken === null || keepDeviceId === null) {
      return this.reply(400, { code: "invalid_event" });
    }
    if (utf8Size(newToken) < MIN_ROTATE_TOKEN_BYTES || !isUlid(keepDeviceId)) {
      return this.reply(400, { code: "invalid_event" });
    }
    if (hashesMatch(this.familyHash(), newToken)) {
      return this.reply(200, { changed: false });
    }
    this.meta.set(FAMILY_HASH_KEY, sha256Hex(newToken));
    return this.reply(200, { changed: true });
  }

  private resetData(rawBody: string | null): ApiResponse {
    const body = this.objectBody(rawBody);
    if (body === null) {
      return this.reply(400, { code: "invalid_json" });
    }
    if (body.error) {
      return body.error;
    }
    const record = body.record;
    const scope = record ? textField(record, "scope") : null;
    const personId = record ? textField(record, "personId") : null;
    const all = record !== null && scope === "all" && exactKeys(record, ["scope"]);
    const person = record !== null && scope === "person" && exactKeys(record, ["scope", "personId"]) && personId !== null && isPerson(personId);
    if (!all && !person) {
      return this.reply(400, { code: "invalid_event" });
    }
    const floor = Math.max(
      this.seqFloor(),
      this.events.reduce((max, row) => Math.max(max, row.seq), 0),
    );
    const next = this.currentEpoch() + 1;
    if (all) {
      this.events.length = 0;
      this.profiles.clear();
      this.meta.delete("reset_person");
    } else if (personId !== null) {
      for (let index = this.events.length - 1; index >= 0; index -= 1) {
        if (textField(this.events[index]?.event ?? {}, "personId") === personId) {
          this.events.splice(index, 1);
        }
      }
      this.profiles.delete(personId);
      this.meta.set("reset_person", JSON.stringify({ epoch: next, personId }));
    }
    this.meta.set("epoch", String(next));
    this.meta.set("seq_floor", String(floor));
    if (person && personId !== null) {
      return this.reply(200, { epoch: next, scope: "person", personId });
    }
    return this.reply(200, { epoch: next, scope: "all" });
  }

  adminDeviceId(): string | null {
    return this.meta.get("admin_device") ?? null;
  }

  private deviceKeyMatches(deviceId: string, deviceKey: string): boolean {
    const stored = this.meta.get(deviceKeyName(deviceId));
    return stored !== undefined && hashesMatch(stored, deviceKey);
  }

  private rememberAdmin(deviceId: string, personId: string, asAdmin: boolean): void {
    if (personId !== "Held1") {
      return;
    }
    const current = this.meta.get("admin_device");
    if (current === undefined) {
      if (!asAdmin) {
        return;
      }
      this.meta.set("admin_device", deviceId);
      return;
    }
    if (current === deviceId || !asAdmin) {
      return;
    }
    const stored = this.devices.get(current);
    if (stored === undefined || stored.revoked) {
      this.meta.set("admin_device", deviceId);
    }
  }

  private bindKey(rawBody: string | null): ApiResponse {
    const body = this.objectBody(rawBody);
    if (body === null) {
      return this.reply(400, { code: "invalid_json" });
    }
    if (body.error) {
      return body.error;
    }
    const record = body.record;
    const deviceId = record ? textField(record, "deviceId") : null;
    const offered = record === null ? { key: null, bad: false } : offeredDeviceKey(record);
    const shape = record !== null && exactKeys(record, ["deviceId", "deviceKey"]);
    if (!shape || offered.bad || offered.key === null || deviceId === null || !isUlid(deviceId)) {
      return this.reply(400, { code: "invalid_event" });
    }
    const existing = this.devices.get(deviceId);
    if (!existing) {
      return this.reply(404, { code: "not_found" });
    }
    if (existing.revoked) {
      return this.reply(403, { code: "forbidden" });
    }
    const name = deviceKeyName(deviceId);
    if (this.meta.has(name)) {
      return this.reply(409, { code: "key_exists" });
    }
    this.meta.set(name, sha256Hex(offered.key));
    return this.reply(200, { deviceId, bound: true });
  }

  private currentEpoch(): number {
    const raw = this.meta.get("epoch");
    return raw !== undefined && /^[0-9]+$/.test(raw) ? Number(raw) : 0;
  }

  private seqFloor(): number {
    const raw = this.meta.get("seq_floor");
    return raw !== undefined && /^[0-9]+$/.test(raw) ? Number(raw) : 0;
  }

  private resetPerson(): string | null {
    const raw = this.meta.get("reset_person");
    if (raw === undefined) {
      return null;
    }
    const parsed = parseJson(raw);
    if (!isObject(parsed) || parsed.epoch !== this.currentEpoch() || typeof parsed.personId !== "string" || !isPerson(parsed.personId)) {
      return null;
    }
    return parsed.personId;
  }

  private familyHash(): string {
    const present = this.meta.get(FAMILY_HASH_KEY);
    if (present !== undefined) {
      return present;
    }
    const seeded = this.startHashHex.trim().toLowerCase();
    this.meta.set(FAMILY_HASH_KEY, seeded);
    return seeded;
  }

  private clearTrace(): void {
    this.batchCalls = 0;
    this.batchRows = [];
    this.batchParams = [];
    this.batchSql = [];
  }

  private unauthorized(): ApiResponse {
    return this.reply(401, { code: "unauthorized" });
  }

  private reply(status: number, body: JsonObject): ApiResponse {
    const response = jsonResponse(status, body, this.batchCalls, this.batchRows, this.batchParams, this.batchSql);
    if (this.familyAuthed) {
      response.epoch = this.currentEpoch();
    }
    return response;
  }

  private revConflict(personId: string, rev: number, data: string | null): ApiResponse {
    return this.reply(409, {
      code: "rev_conflict",
      personId,
      rev,
      data: data === null ? null : parseJson(data),
    });
  }

  private objectBody(rawBody: string | null): { record: JsonObject | null; error: ApiResponse | null } | null {
    if (rawBody !== null && utf8Size(rawBody) > MAX_REQUEST_BYTES) {
      return { record: null, error: this.reply(413, { code: "payload_too_large" }) };
    }
    const parsed = rawBody === null ? null : parseJson(rawBody);
    if (!isObject(parsed)) {
      return null;
    }
    return { record: parsed, error: null };
  }
}

function checkEvent(raw: JsonValue): Checked {
  if (!isObject(raw)) {
    return fail(400, "invalid_event");
  }
  if ("seq" in raw) {
    return fail(400, "seq_not_allowed");
  }
  if (utf8Size(canonicalJson(raw)) > MAX_EVENT_BYTES) {
    return fail(400, "event_too_large");
  }
  const schema = intField(raw, "schemaVersion");
  if (schema !== null && schema > KNOWN_SCHEMA) {
    return fail(409, "schema_too_new");
  }
  if (!exactKeys(raw, EVENT_KEYS)) {
    return fail(400, "invalid_event");
  }
  const id = textField(raw, "id");
  const type = textField(raw, "type");
  const personId = textField(raw, "personId");
  const deviceId = textField(raw, "deviceId");
  const createdAt = textField(raw, "createdAt");
  const localDate = textField(raw, "localDate");
  const payload = raw.payload ?? null;
  if (
    id === null ||
    !isUlid(id) ||
    type === null ||
    !EVENT_TYPES.has(type) ||
    personId === null ||
    !isPerson(personId) ||
    deviceId === null ||
    !isUlid(deviceId) ||
    createdAt === null ||
    !createdAtOk(createdAt) ||
    localDate === null ||
    !localDateOk(localDate) ||
    schema !== KNOWN_SCHEMA ||
    !isObject(payload) ||
    !payloadOk(type, payload, personId)
  ) {
    return fail(400, "invalid_event");
  }
  const event: JsonObject = {
    id,
    type,
    personId,
    deviceId,
    createdAt,
    localDate,
    schemaVersion: KNOWN_SCHEMA,
    payload,
  };
  return { event, canonical: canonicalJson(event), error: null };
}

function payloadOk(type: string, payload: JsonObject, personId: string): boolean {
  if (type === "ExerciseLogged") {
    if (exactKeys(payload, ["exercise", "amount"])) {
      return EXERCISES.has(textField(payload, "exercise") ?? "") && intField(payload, "amount") !== null;
    }
    if (exactKeys(payload, ["exercise", "amount", "unit"])) {
      const amount = intField(payload, "amount");
      return (
        textField(payload, "exercise") === "JOG" &&
        textField(payload, "unit") === "s" &&
        amount !== null &&
        amount > 0 &&
        amount <= 18_000
      );
    }
    return false;
  }
  if (type === "EntryVoided") {
    const target = textField(payload, "targetId");
    return exactKeys(payload, ["targetId"]) && target !== null && isUlid(target);
  }
  if (type === "EntryCorrected") {
    const target = textField(payload, "targetId");
    if (exactKeys(payload, ["targetId", "amount"])) {
      return target !== null && isUlid(target) && intField(payload, "amount") !== null;
    }
    if (exactKeys(payload, ["targetId", "amount", "unit"])) {
      const amount = intField(payload, "amount");
      return target !== null && isUlid(target) && textField(payload, "unit") === "s" && amount !== null && amount > 0 && amount <= 18_000;
    }
    return false;
  }
  if (type === "LookChosen") {
    return (
      exactKeys(payload, ["sex", "hair", "hairColor", "eyeColor", "top", "pants", "shoes"]) &&
      (textField(payload, "sex") === "m" || textField(payload, "sex") === "w") &&
      lookIndex(payload, "hair", 4) &&
      lookIndex(payload, "hairColor", 5) &&
      lookIndex(payload, "eyeColor", 4) &&
      lookIndex(payload, "top", 7) &&
      lookIndex(payload, "pants", 7) &&
      lookIndex(payload, "shoes", 7)
    );
  }
  if (
    type === "MissionCompleted" ||
    type === "IdleCollected" ||
    type === "IdleAreaChosen" ||
    type === "ItemEquipped" ||
    type === "ItemUnequipped" ||
    type === "ItemSold" ||
    type === "ItemUpgraded" ||
    type === "ChestBought" ||
    type === "MarketListed" ||
    type === "MarketUnlisted" ||
    type === "MarketBought" ||
    type === "MarketSettled" ||
    type === "SkillUnlocked" ||
    type === "SkillUpgraded" ||
    type === "SkillLoadoutChosen" ||
    type === "PassiveLoadoutChosen" ||
    type === "CompanionChosen" ||
    type === "CompanionSkillUpgraded" ||
    type === "CompanionSkillSelected" ||
    type === "CharmAwarded" ||
    type === "CharmEquipped" ||
    type === "PointsReset" ||
    type === "MemberAdded" ||
    type === "MemberUpdated" ||
    type === "GoalClaimed" ||
    type === "BossAttacked"
  ) {
    if (type === "MarketBought" && textField(payload, "sellerId") === personId) {
      return false;
    }
    if (type === "MarketSettled" && textField(payload, "buyerId") === personId) {
      return false;
    }
    return gamePayloadAccepted(type, payload);
  }
  return exactKeys(payload, ["attribute"]) && ATTRIBUTES.has(textField(payload, "attribute") ?? "");
}

function lookIndex(payload: JsonObject, key: string, max: number): boolean {
  const value = intField(payload, key);
  return value !== null && value >= 0 && value <= max;
}

function fail(status: number, code: string): Checked {
  const body = { code };
  return { event: null, canonical: null, error: jsonResponse(status, body) };
}

function planInserts(count: number): Planned[] {
  const planned: Planned[] = [];
  let start = 0;
  while (start < count) {
    const size = Math.min(INSERT_ROWS, count - start);
    const values = Array.from({ length: size }, (_, index) => {
      const offset = index + 1;
      return `(?, MAX((SELECT COALESCE(MAX(seq), 0) FROM events), COALESCE((SELECT CAST(value AS INTEGER) FROM meta WHERE key = 'seq_floor'), 0)) + ${offset}, ?, ?, ?, ?, ?, ?, ?)`;
    }).join(", ");
    const sql = `INSERT INTO events (id, seq, person_id, device_id, type, local_date, created_at, schema_version, body) VALUES ${values}`;
    const params = size * 8;
    const sqlBytes = utf8Size(sql);
    if (size > INSERT_ROWS || params > MAX_PARAMS || sqlBytes > MAX_SQL_BYTES) {
      throw new Error("Stapel zu groß");
    }
    planned.push({ rows: size, params, sqlBytes });
    start += INSERT_ROWS;
  }
  return planned;
}

function headerValue(headers: Record<string, string>, name: string): string | null {
  const wanted = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === wanted) {
      return value;
    }
  }
  return null;
}

function tokenInQuery(url: URL): boolean {
  for (const name of url.searchParams.keys()) {
    const lower = name.toLowerCase();
    if (lower === "token" || lower === "authorization" || lower === "access_token") {
      return true;
    }
  }
  return false;
}

function deviceKeyName(deviceId: string): string {
  return `device_key:${deviceId}`;
}

function offeredDeviceKey(record: JsonObject): { key: string | null; bad: boolean } {
  if (!Object.prototype.hasOwnProperty.call(record, "deviceKey")) {
    return { key: null, bad: false };
  }
  const value = textField(record, "deviceKey");
  if (value === null || utf8Size(value) < MIN_ROTATE_TOKEN_BYTES) {
    return { key: null, bad: true };
  }
  return { key: value, bad: false };
}

function epochHeaderRejected(claimed: string | null, current: number): boolean {
  const matches = claimed !== null && /^[0-9]+$/.test(claimed) && Number(claimed) === current;
  if (current > 0) {
    return !matches;
  }
  return claimed !== null && !matches;
}

export function sha256Hex(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

function sha256Bytes(text: string): Buffer {
  return createHash("sha256").update(text).digest();
}

function hashesMatch(storedHex: string, token: string): boolean {
  if (!/^[0-9a-f]{64}$/.test(storedHex)) {
    return false;
  }
  const expected = Buffer.from(storedHex, "hex");
  return timingSafeEqual(expected, sha256Bytes(token));
}

function secretMatches(secret: string, token: string): boolean {
  if (secret.length === 0) {
    return false;
  }
  return timingSafeEqual(sha256Bytes(secret), sha256Bytes(token));
}

function timingSafeEqual(left: Buffer, right: Buffer): boolean {
  if (left.length !== 32 || right.length !== 32) {
    return false;
  }
  let diff = 0;
  for (let index = 0; index < left.length; index += 1) {
    diff |= (left[index] ?? 0) ^ (right[index] ?? 0);
  }
  return diff === 0;
}

export function emptyApi(): FamilySyncApi {
  const fail = () => Promise.reject(new Error("nein"));
  return {
    join: fail,
    postEvents: fail,
    getEventsSince: fail,
    putProfile: fail,
    putFamily: fail,
    revokeDevice: fail,
    bindKey: fail,
    rotate: fail,
    health: () => Promise.resolve(jsonResponse(200, { schemaVersion: KNOWN_SCHEMA, minAppVersion: "0.0.0" })),
    reset: fail,
  };
}

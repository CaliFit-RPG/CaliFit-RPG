import { canonicalEventJson, newUlid, type GameEvent, type PersonId } from "../engine";
import { META_ADMIN_HEAL, META_EPOCH, TOKEN_ADMIN, TOKEN_DEVICE_KEY, TOKEN_FAMILY, TOKEN_PENDING, type FamilyStore } from "../store";
import { APP_VERSION } from "../version";
import { originSyncApi, type ApiResponse, type ResetBody } from "./api";
import type { JsonObject } from "./json";
import { MemoryTokenStore, type TokenStore } from "./memory";
import { FamilyCodeRotation } from "./rotation";

export type JoinResult = "ok" | "mismatch" | "rejected" | "unbound";

export const KEY_UNBOUND_HINT = "Der Admin bestätigt den Schlüssel, danach neu anmelden.";
export const ADMIN_STALE_HINT = "Das Admin-Recht gilt hier nicht mehr. Der Admin richtet es neu ein.";

export const DEFAULT_ADMIN_ID: PersonId = "Held1";

export type AdminSetupResult = { readonly ok: true } | { readonly ok: false; readonly message: string };

export function askPersist(): void {
  const storage = navigator.storage;
  if (typeof storage?.persist === "function") {
    void storage.persist();
  }
}

export async function ensureDeviceKey(store: FamilyStore, fresh: boolean): Promise<string> {
  if (fresh) {
    await store.deleteToken(TOKEN_DEVICE_KEY);
  }
  const current = await store.getToken(TOKEN_DEVICE_KEY);
  if (new TextEncoder().encode(current).byteLength >= 32) {
    return current;
  }
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let hex = "";
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, "0");
  }
  await store.putToken(TOKEN_DEVICE_KEY, hex);
  return hex;
}

function codeOf(response: ApiResponse): string {
  const body = response.json;
  if (typeof body === "object" && body !== null && "code" in body && typeof body.code === "string") {
    return body.code;
  }
  return "";
}

function setupFailureMessage(step: string, response: ApiResponse): string {
  if (response.status === 0) {
    return "Einrichtung fehlgeschlagen: Keine Verbindung.";
  }
  const code = codeOf(response);
  if (response.status >= 500) {
    return "Einrichtung fehlgeschlagen: Der Server antwortet nicht.";
  }
  if (code.length > 0) {
    return `Einrichtung fehlgeschlagen (${step}, ${code}).`;
  }
  return "Einrichtung fehlgeschlagen. Bitte später nochmal versuchen.";
}

/**
 * Admin-Gerät anlegen. Tokens landen erst im Store, wenn Familie und Join erfolgreich waren.
 * Vorher liegen sie nur im Arbeitsspeicher (Aufrufer hält family/admin für Wiederholungen).
 */
export async function completeAdminSetup(
  store: FamilyStore,
  familyToken: string,
  adminToken: string,
): Promise<AdminSetupResult> {
  const snap = await store.load();
  const api = originSyncApi(() => ({ family: familyToken, admin: adminToken }), APP_VERSION);
  const created = await api.putFamily({});
  if (created.status !== 200) {
    return { ok: false, message: setupFailureMessage("Familie", created) };
  }
  const deviceKey = await ensureDeviceKey(store, false);
  const joined = await api.join(snap.deviceId, DEFAULT_ADMIN_ID, deviceKey, "admin");
  if (joined.status !== 200) {
    return { ok: false, message: setupFailureMessage("Anmeldung", joined) };
  }
  await store.putToken(TOKEN_FAMILY, familyToken);
  await store.putToken(TOKEN_ADMIN, adminToken);
  await store.choosePerson(DEFAULT_ADMIN_ID);
  askPersist();
  return { ok: true };
}

/**
 * Beitritt. Dieselbe deviceId und Person bleibt. Ein neuer Code bekommt eine neue deviceId.
 * Person und Token werden erst bei 200 geschrieben.
 */
export async function enrollJoin(store: FamilyStore, personId: PersonId, familyToken: string): Promise<JoinResult> {
  const detail = await joinDevice(store, personId, familyToken);
  if (detail === "ok" || detail === "mismatch" || detail === "unbound") {
    return detail;
  }
  return "rejected";
}

type JoinDetail = JoinResult | "unauthorized" | "retry";

async function joinDevice(store: FamilyStore, personId: PersonId, familyToken: string): Promise<JoinDetail> {
  const tokens = await store.readTokens();
  const snap = await store.load();
  const tokenChanged = tokens.family.length > 0 && tokens.family !== familyToken;
  let deviceId = snap.deviceId;
  if (tokenChanged) {
    deviceId = newUlid();
    await store.setDeviceId(deviceId);
  }
  const deviceKey = await ensureDeviceKey(store, tokenChanged);
  const api = originSyncApi(() => ({ family: familyToken, admin: tokens.admin }), APP_VERSION);
  const bearer = personId === DEFAULT_ADMIN_ID && tokens.admin.length > 0 ? "admin" : "family";
  let response = await api.join(deviceId, personId, deviceKey, bearer);
  if (response.status === 403 && codeOf(response) === "key_unbound" && tokens.admin.length > 0) {
    const bound = await api.bindKey(deviceId, deviceKey);
    if (bound.status === 200 || (bound.status === 409 && codeOf(bound) === "key_exists")) {
      response = await api.join(deviceId, personId, deviceKey, bearer);
    } else {
      response = bound;
    }
  }
  if (response.status === 200) {
    await store.putToken(TOKEN_FAMILY, familyToken);
    await store.choosePerson(personId);
    askPersist();
    return "ok";
  }
  if (response.status === 401) {
    return "unauthorized";
  }
  if (response.status === 0 || response.status === 429 || response.status >= 500) {
    return "retry";
  }
  if (response.status === 409) {
    const code = codeOf(response);
    if (code === "person_mismatch") {
      return "mismatch";
    }
  }
  if (response.status === 403 && codeOf(response) === "key_unbound") {
    return "unbound";
  }
  return "rejected";
}

export type HealResult = "ok" | "stale" | "retry" | "skipped";

/**
 * Einmal je Start. Gemacht wird nur der volle Erfolg und ein endgültiger 401.
 * Netz, 429, 5xx und ein fehlender Re-Join bleiben offen für den nächsten Start.
 */
export async function healAdminKey(store: FamilyStore): Promise<HealResult> {
  const prior = await store.readMetaText(META_ADMIN_HEAL);
  if (prior === "ok") {
    return "skipped";
  }
  if (prior === "stale") {
    return "stale";
  }
  const tokens = await store.readTokens();
  const snap = await store.load();
  if (snap.personId !== DEFAULT_ADMIN_ID || tokens.admin.length === 0 || tokens.family.length === 0) {
    return "skipped";
  }
  try {
    const result = await joinDevice(store, DEFAULT_ADMIN_ID, tokens.family);
    if (result === "ok") {
      await store.writeMeta([[META_ADMIN_HEAL, "ok"]]);
      return "ok";
    }
    if (result === "unauthorized") {
      await store.writeMeta([[META_ADMIN_HEAL, "stale"]]);
      return "stale";
    }
    return "retry";
  } catch {
    return "retry";
  }
}

export async function persistRotation(store: FamilyStore, memory: TokenStore): Promise<void> {
  if (store.replaceTokens) {
    const put: [string, string][] = [];
    const del: string[] = [];
    if (memory.familyToken.length > 0) {
      put.push([TOKEN_FAMILY, memory.familyToken]);
    }
    if (memory.adminToken.length > 0) {
      put.push([TOKEN_ADMIN, memory.adminToken]);
    }
    if (memory.pendingFamilyToken.length > 0) {
      put.push([TOKEN_PENDING, memory.pendingFamilyToken]);
    } else {
      del.push(TOKEN_PENDING);
    }
    await store.replaceTokens({ put, del });
    return;
  }
  if (memory.familyToken.length > 0) {
    await store.putToken(TOKEN_FAMILY, memory.familyToken);
  }
  if (memory.adminToken.length > 0) {
    await store.putToken(TOKEN_ADMIN, memory.adminToken);
  }
  if (memory.pendingFamilyToken.length > 0) {
    await store.putToken(TOKEN_PENDING, memory.pendingFamilyToken);
  } else {
    await store.deleteToken(TOKEN_PENDING);
  }
}

export async function resetFamilyData(
  store: FamilyStore,
  scope: string,
  options?: {
    readonly settleBeforeReset?: (
      events: readonly GameEvent[],
      scope: string,
      deviceId: string,
    ) => readonly GameEvent[];
  },
): Promise<boolean> {
  try {
    const tokens = await store.readTokens();
    const api = originSyncApi(() => ({ family: tokens.family, admin: tokens.admin || tokens.family }), APP_VERSION);
    if (scope !== "all" && options?.settleBeforeReset) {
      const snap = await store.load();
      const settlements = options.settleBeforeReset(snap.events, scope, snap.deviceId);
      const ownSettlements = settlements.filter((ev) => ev.personId === snap.personId);
      if (ownSettlements.length > 0 && tokens.family.length > 0) {
        for (const ev of ownSettlements) {
          await store.append(ev);
        }
        const epochRaw = await store.readMetaText(META_EPOCH);
        const epoch = epochRaw !== null && /^[0-9]+$/.test(epochRaw) ? Number(epochRaw) : undefined;
        const payloadEvents = ownSettlements.map((ev) => JSON.parse(canonicalEventJson(ev)) as JsonObject);
        await api.postEvents(payloadEvents, epoch).catch(() => null);
      }
    }
    const body: ResetBody = scope === "all" ? { scope: "all" } : { scope: "person", personId: scope };
    const response = await api.reset(body);
    return response.status === 200;
  } catch {
    return false;
  }
}


/** Vorhandene Rotation. Der Knopf bleibt zu, solange ein Pending-Token liegt. */
export async function renewFamilyCode(store: FamilyStore): Promise<MemoryTokenStore> {
  const tokens = await store.readTokens();
  const snap = await store.load();
  const memory = new MemoryTokenStore(tokens.family, tokens.pending, tokens.admin, snap.deviceId, snap.personId ?? "");
  const rotation = new FamilyCodeRotation(
    memory,
    originSyncApi(() => ({ family: memory.familyToken, admin: memory.adminToken }), APP_VERSION),
  );
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  await rotation.renew(bytes);
  await persistRotation(store, memory);
  return memory;
}
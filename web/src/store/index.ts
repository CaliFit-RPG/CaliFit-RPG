import {
  ATTRIBUTE_ORDER,
  EXERCISE_ORDER,
  canonicalEventJson,
  classifyStrictEventJson,
  instantString,
  isFamilyId,
  newUlid,
  parseEventJson,
  parseStrictEventJson,
  type Attribute,
  type Exercise,
  type GameEvent,
  type Payload,
  type PersonId,
} from "../engine";
import { SYNC_LOCK, WRITE_LOCK, browserMutex, type LockFn } from "./lock";
import {
  EMPTY_RESET_STATE,
  advancedPersons,
  applyRestoreToState,
  classifyDriveLine,
  cutoffForPerson,
  hasResetState,
  keepEventForResets,
  keepLineForResets,
  legacyScopeOf,
  maxAffectedEventMs,
  mergeResetStates,
  parseResetStateJson,
  resetStateFromLegacy,
  serializeResetState,
  type ResetState,
} from "../sync/reset-state";

export const SCHEMA_VERSION = 4;
export const DB_NAME = "califit";
export const MAX_BACKUPS = 24;
export const BACKUP_INTERVAL_MS = 60 * 60 * 1000;
export const TOKEN_FAMILY = "family_token";
export const TOKEN_PENDING = "pending_family_token";
export const TOKEN_ADMIN = "admin_token";
export const TOKEN_DEVICE_KEY = "device_key";
export const TOKEN_DRIVE_ACCESS = "drive_access_token";
export const TOKEN_DRIVE_REFRESH = "drive_refresh_token";
export const TOKEN_DRIVE_EXPIRES = "drive_expires_at";
export const META_CURSOR = "cursor";
export const META_HEALTH_DAY = "health_day";
export const META_HEALTH_MIN = "min_app_version";
export const META_DAILY_LIMIT = "daily_limit_until_ms";
export const META_RETRY_AFTER = "retry_after_until_ms";
export const META_SYNC_AT = "last_sync_at_ms";
export const META_SYNC_RESULT = "last_sync_result";
export const META_EPOCH = "epoch";
export const META_RESET_NOTICE = "reset_notice";
export const META_ADMIN_HEAL = "admin_selfheal";
export const META_PIN_HASH = "parent_pin_hash";
export const META_PIN_LOCKOUT = "parent_pin_lockout";
export const META_SYNC_MODE = "sync_mode";
export const META_DRIVE_FOLDER_ID = "drive_folder_id";
export const META_DRIVE_FOLDER_NAME = "drive_folder_name";
export const META_DRIVE_FILE_ID = "drive_file_id";
export const META_DRIVE_FILE_NAME = "drive_file_name";
export const META_DRIVE_MD5 = "drive_file_md5";
export const META_DRIVE_RESET_SCOPE = "drive_reset_scope";
export const META_DRIVE_RESETS = "drive_resets";
export const META_DRIVE_CHECKSUMS = "drive_checksums";
export const META_LAST_BACKUP_MS = "last_backup_at_ms";
export const META_DRIVE_LAST_BACKUP_MS = "drive_last_backup_at_ms";
export const META_DRIVE_LAST_BACKUP_MD5 = "drive_last_backup_md5";
export const META_CLOUD_SEQ = "cloud_seq";
export const META_CLOUD_REV = "cloud_state_rev";
export const META_CLOUD_LAST_BACKUP_MS = "cloud_last_backup_at_ms";
export const META_CLOUD_LAST_BACKUP_HASH = "cloud_last_backup_hash";
const META_BACKUP_INDEX = "backup_ring_index";
const META_BACKUP_SLOT_PREFIX = "backup_slot_";

const CHANNEL = "califit-store";

export class StaleResetWriteError extends Error {
  constructor() {
    super("stale_reset_write");
    this.name = "StaleResetWriteError";
  }
}

export type BackupReason = "hourly" | "manual" | "pre-reset" | "pre-restore";

export type BackupSummary = {
  readonly id: string;
  readonly createdAt: string;
  readonly createdAtMs: number;
  readonly reason: BackupReason;
  readonly eventCount: number;
  readonly byteLength: number;
  readonly source: "local" | "drive" | "cloud";
};

type StoredBackupSummary = Omit<BackupSummary, "source"> & { readonly fingerprint: string };

export type AppendOptions = {
  readonly expectedResets?: ResetState;
};

export type BootStep = "open-db" | "read-db" | "parse" | "ready";

export type BootBundle = {
  readonly snapshot: Snapshot;
  readonly tokens: TokenRecord;
  readonly pinHash: string | null;
  readonly pinLockout: string | null;
  readonly resetNotice: string | null;
  readonly syncAtMs: number | null;
  readonly syncResult: string | null;
  readonly driveMeta: Record<string, unknown>;
  readonly driveTokens: Record<string, string>;
};

export type Snapshot = {
  readonly personId: PersonId | null;
  readonly deviceId: string;
  readonly events: readonly GameEvent[];
};

export type StoreOptions = {
  readonly name?: string;
  readonly readDelayMs?: number;
  readonly failReads?: number;
  readonly lock?: LockFn;
  readonly hiddenReleaseDelayMs?: number;
};

type ChangedMessage = { readonly type: "changed"; readonly tabId: string; readonly db: string };
type StoredEvent = { readonly id: string; readonly body: string };

function readUnknown(store: IDBObjectStore, key: IDBValidKey): Promise<unknown> {
  return requestToPromise<unknown>(store.get(key));
}

const IDB_TIMEOUT_MS = 8_000;
const OPEN_DB_TIMEOUT_MS = 5_000;

export function requestToPromise<T>(req: IDBRequest<T>): Promise<T> {
  if (req.readyState === "done") {
    if (req.error) {
      return Promise.reject(req.error instanceof Error ? req.error : new Error(String(req.error)));
    }
    return Promise.resolve(req.result);
  }
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) {
        return;
      }
      settled = true;
      reject(new Error("idb_req_timeout"));
    }, IDB_TIMEOUT_MS);
    req.onsuccess = () => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      resolve(req.result);
    };
    req.onerror = () => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      reject(req.error ?? new Error("idb"));
    };
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) {
        return;
      }
      settled = true;
      try {
        tx.abort();
      } catch {
        // ignore if already finished
      }
      reject(new Error("idb_tx_timeout"));
    }, IDB_TIMEOUT_MS);
    const fail = () => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      reject(tx.error ?? new Error("aborted"));
    };
    tx.oncomplete = () => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      resolve();
    };
    tx.onabort = fail;
    tx.onerror = fail;
  });
}

export function openTx(
  db: IDBDatabase,
  storeNames: string | readonly string[],
  mode: IDBTransactionMode,
): { readonly tx: IDBTransaction; readonly done: Promise<void> } {
  const tx = db.transaction(storeNames as string | string[], mode);
  const done = transactionDone(tx);
  done.catch(() => undefined);
  return { tx, done };
}

/**
 * Führt eine Readonly-Transaktion aus und löst direkt auf, sobald die Request-Ergebnisse
 * vorliegen – ohne auf das auf Android/Chromium gelegentlich verzögerte `tx.oncomplete` zu warten.
 */
export async function runReadonlyTx<T>(
  db: IDBDatabase,
  storeNames: string | readonly string[],
  task: (tx: IDBTransaction) => Promise<T>,
  timeoutMs = IDB_TIMEOUT_MS,
): Promise<T> {
  const tx = db.transaction(storeNames as string | string[], "readonly");
  let timer: ReturnType<typeof setTimeout> | null = null;
  const txGuard = new Promise<never>((_, reject) => {
    let settled = false;
    if (timeoutMs > 0 && Number.isFinite(timeoutMs)) {
      timer = setTimeout(() => {
        if (settled) {
          return;
        }
        settled = true;
        try {
          if (typeof tx.abort === "function") {
            tx.abort();
          }
        } catch {
          // ignore already finished
        }
        reject(new Error("idb_tx_timeout"));
      }, timeoutMs);
    }
    const fail = () => {
      if (settled) {
        return;
      }
      settled = true;
      if (timer !== null) {
        clearTimeout(timer);
      }
      reject(tx.error ?? new Error("aborted"));
    };
    tx.onabort = fail;
    tx.onerror = fail;
  });
  txGuard.catch(() => undefined);
  try {
    return await Promise.race([task(tx), txGuard]);
  } finally {
    if (timer !== null) {
      clearTimeout(timer);
    }
    tx.onabort = null;
    tx.onerror = null;
  }
}

function clearRingChargesMeta(metaStore: IDBObjectStore, persons: "all" | readonly string[]): Promise<void> {
  if (persons === "all") {
    return requestToPromise(metaStore.getAllKeys()).then((keys) => {
      for (const k of keys) {
        if (typeof k === "string" && k.startsWith("seelenfinderCharges:")) {
          metaStore.delete(k);
        }
      }
    });
  }
  for (const person of persons) {
    metaStore.delete(`seelenfinderCharges:${person}`);
  }
  return Promise.resolve();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function asPerson(value: unknown): PersonId | null {
  return typeof value === "string" && isFamilyId(value) ? value : null;
}

function asExercise(value: unknown): Exercise | null {
  if (typeof value !== "string") {
    return null;
  }
  for (const exercise of EXERCISE_ORDER) {
    if (exercise === value) {
      return exercise;
    }
  }
  return null;
}

function asAttribute(value: unknown): Attribute | null {
  if (typeof value !== "string") {
    return null;
  }
  for (const attribute of ATTRIBUTE_ORDER) {
    if (attribute === value) {
      return attribute;
    }
  }
  return null;
}

function asPayload(value: unknown): Payload | null {
  if (!isRecord(value) || typeof value.type !== "string" || typeof value.amount === "string") {
    return null;
  }
  if (value.type === "ExerciseLogged") {
    const exercise = asExercise(value.exercise);
    if (!exercise || typeof value.amount !== "number" || !Number.isInteger(value.amount)) {
      return null;
    }
    if (value.unit === "s") {
      if (exercise !== "JOG") {
        return null;
      }
      return { type: "ExerciseLogged", exercise, amount: value.amount, unit: "s" };
    }
    return { type: "ExerciseLogged", exercise, amount: value.amount };
  }
  if (value.type === "EntryVoided") {
    const targetId = text(value.targetId);
    return targetId ? { type: "EntryVoided", targetId } : null;
  }
  if (value.type === "EntryCorrected") {
    const targetId = text(value.targetId);
    if (!targetId || typeof value.amount !== "number" || !Number.isInteger(value.amount)) {
      return null;
    }
    if (value.unit === "s") {
      return { type: "EntryCorrected", targetId, amount: value.amount, unit: "s" };
    }
    return { type: "EntryCorrected", targetId, amount: value.amount };
  }
  if (value.type === "PointAllocated") {
    const attribute = asAttribute(value.attribute);
    return attribute ? { type: "PointAllocated", attribute } : null;
  }
  return null;
}

/** Altbestand speichert `payload.kind`. Die Engine kennt nur `payload.type`. */
export function withPayloadType(value: unknown): unknown {
  if (!isRecord(value) || !isRecord(value.payload) || !("kind" in value.payload)) {
    return value;
  }
  const payload = value.payload;
  const next: Record<string, unknown> = {};
  for (const key of Object.keys(payload)) {
    if (key !== "kind") {
      next[key] = payload[key];
    }
  }
  if (typeof next.type !== "string" && typeof payload.kind === "string") {
    next.type = payload.kind;
  }
  return { ...value, payload: next };
}

function asLegacyEvent(value: unknown): GameEvent | null {
  if (!isRecord(value)) {
    return null;
  }
  const id = text(value.id);
  const personId = text(value.personId);
  const deviceId = text(value.deviceId);
  const createdAt = text(value.createdAt);
  const localDate = text(value.localDate);
  const schemaVersion = typeof value.schemaVersion === "number" && Number.isInteger(value.schemaVersion) ? value.schemaVersion : null;
  const payload = asPayload(value.payload);
  if (!id || !personId || !deviceId || !createdAt || !localDate || schemaVersion === null || !payload) {
    return null;
  }
  return { id, personId, deviceId, createdAt, localDate, schemaVersion, payload };
}

function legacyToRow(value: unknown): StoredEvent | null {
  if (isRecord(value) && typeof value.body === "string" && typeof value.id === "string") {
    return null;
  }
  const event = asLegacyEvent(withPayloadType(value));
  if (!event) {
    return null;
  }
  return { id: event.id, body: canonicalEventJson(event) };
}

function rewriteEvents(tx: IDBTransaction): void {
  const request = tx.objectStore("events").openCursor();
  request.onsuccess = () => {
    const cursor = request.result;
    if (!cursor) {
      return;
    }
    const next = legacyToRow(cursor.value);
    if (next) {
      cursor.update(next);
    }
    cursor.continue();
  };
}

/** v1: Ereignisse und Ausgang. v2: Meta und Tokens. v3: payload.type. v4: unbekannte Übungen. */
export function migrate(db: IDBDatabase, oldVersion: number, tx: IDBTransaction): void {
  if (oldVersion < 1) {
    db.createObjectStore("events", { keyPath: "id" });
    db.createObjectStore("outbound", { keyPath: "id" });
  }
  if (oldVersion < 2) {
    db.createObjectStore("meta");
    db.createObjectStore("tokens");
  }
  if (oldVersion > 0 && oldVersion < 3) {
    rewriteEvents(tx);
  }
  if (oldVersion < 4) {
    db.createObjectStore("pending_unknown", { keyPath: "id" });
  }
}

export function openDatabase(name: string, timeoutMs = OPEN_DB_TIMEOUT_MS): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) {
        return;
      }
      settled = true;
      reject(new Error("open-timeout"));
    }, timeoutMs);
    const finish = (fn: () => void) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      fn();
    };
    const req = indexedDB.open(name, SCHEMA_VERSION);
    req.onupgradeneeded = (event) => {
      const tx = req.transaction;
      if (!tx) {
        finish(() => reject(new Error("upgrade")));
        return;
      }
      migrate(req.result, event.oldVersion, tx);
    };
    req.onblocked = () => {
      finish(() => reject(new Error("blocked")));
    };
    req.onsuccess = () => {
      const db = req.result;
      if (settled) {
        try {
          db.close();
        } catch {
          // ignore
        }
        return;
      }
      db.onversionchange = () => {
        db.close();
      };
      finish(() => resolve(db));
    };
    req.onerror = () => finish(() => reject(req.error ?? new Error("open")));
  });
}

export function deleteLocalDatabase(
  name = DB_NAME,
  timeoutMs = 4_000,
): Promise<"deleted" | "blocked" | "timeout" | "error"> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) {
        return;
      }
      settled = true;
      resolve("timeout");
    }, timeoutMs);
    const done = (outcome: "deleted" | "blocked" | "timeout" | "error") => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      resolve(outcome);
    };
    try {
      const req = indexedDB.deleteDatabase(name);
      req.onsuccess = () => done("deleted");
      req.onblocked = () => done("blocked");
      req.onerror = () => done("error");
    } catch {
      done("error");
    }
  });
}

/** Ereignis und Ausgangszeile in einer Transaktion. Der Text ist canonicalEventJson. */
export function writeEventAndOutbound(tx: IDBTransaction, event: GameEvent): void {
  const row: StoredEvent = { id: event.id, body: canonicalEventJson(event) };
  tx.objectStore("events").put(row);
  tx.objectStore("outbound").put({ id: event.id, enqueuedAt: event.createdAt });
}

function clearSeenLocalStorage(personId: string | null): void {
  try {
    if (typeof localStorage === "undefined") {
      return;
    }
    if (personId !== null) {
      localStorage.removeItem(`califit-gear-seen-${personId}`);
      localStorage.removeItem(`califit-skill-seen-${personId}`);
      localStorage.removeItem(`califit-market-sales-seen-${personId}`);
      localStorage.removeItem(`califit-market-listings-seen-${personId}`);
      localStorage.removeItem(`califit:pending-win:${personId}`);
      return;
    }
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (
        key !== null &&
        (key.startsWith("califit-gear-seen-") ||
          key.startsWith("califit-skill-seen-") ||
          key.startsWith("califit-market-sales-seen-") ||
          key.startsWith("califit-market-listings-seen-") ||
          key.startsWith("califit:pending-win:") ||
          key === "califit:auto-fight")
      ) {
        keys.push(key);
      }
    }
    for (const key of keys) {
      localStorage.removeItem(key);
    }
  } catch {
    // ignore storage errors in private/non-browser environments
  }
}

function storedBody(value: unknown): string | null {
  if (typeof value !== "object" || value === null || !("body" in value)) {
    return null;
  }
  const body = value.body;
  return typeof body === "string" ? body : null;
}

function canonicalOrTrimmed(body: string): string {
  const parsed = parseEventJson(body);
  return parsed ? canonicalEventJson(parsed) : body.trim();
}

function personOfStored(body: string): string | null {
  const parsed = parseEventJson(body);
  if (parsed) {
    return parsed.personId;
  }
  try {
    const raw = JSON.parse(body) as unknown;
    return isRecord(raw) && typeof raw.personId === "string" ? raw.personId : null;
  } catch {
    return null;
  }
}

function createdAtMsOfStored(body: string): number {
  const parsed = parseEventJson(body);
  if (parsed) {
    return Date.parse(parsed.createdAt);
  }
  try {
    const raw = JSON.parse(body) as unknown;
    return isRecord(raw) && typeof raw.createdAt === "string" ? Date.parse(raw.createdAt) : Number.NaN;
  } catch {
    return Number.NaN;
  }
}

function isMemberEventBody(body: string): boolean {
  const parsed = parseEventJson(body);
  if (parsed) {
    return parsed.payload.type === "MemberAdded" || parsed.payload.type === "MemberUpdated";
  }
  try {
    const raw = JSON.parse(body) as unknown;
    if (!isRecord(raw)) {
      return false;
    }
    const type = typeof raw.type === "string" ? raw.type : isRecord(raw.payload) && typeof raw.payload.type === "string" ? raw.payload.type : "";
    return type === "MemberAdded" || type === "MemberUpdated";
  } catch {
    return false;
  }
}

function bodiesFromRows(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const bodies: string[] = [];
  for (const item of value) {
    if (isRecord(item) && typeof item.body === "string") {
      bodies.push(item.body);
    }
  }
  return bodies;
}

function fastFingerprint(textValue: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < textValue.length; i += 1) {
    const ch = textValue.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ ((ch << 5) | (ch >>> 3)), 0x85ebca6b) >>> 0;
  }
  return `${textValue.length}:${h1.toString(16)}:${h2.toString(16)}`;
}

function formatBackupResetHeader(state: ResetState): string | null {
  if (!hasResetState(state)) {
    return null;
  }
  const legacy = legacyScopeOf(state);
  const rec: Record<string, unknown> = {
    _califit: "epoch",
    epoch: legacy.epoch,
    scope: legacy.scope,
    all: state.all,
    persons: state.persons,
  };
  if ((state.gen ?? 0) > 0) {
    rec.gen = state.gen;
    if ((state.restoreAt ?? 0) > 0) {
      rec.restoreAt = state.restoreAt;
    }
    if (state.voidWindows && state.voidWindows.length > 0) {
      rec.voidWindows = state.voidWindows;
    }
  }
  if ((state.cleanBackupsAt ?? 0) > 0) {
    rec.cleanBackupsAt = state.cleanBackupsAt;
  }
  return JSON.stringify(rec);
}

function parseBackupResetHeader(line: string): ResetState | null {
  if (!line.includes('"_califit"')) {
    return null;
  }
  try {
    const parsed = JSON.parse(line) as unknown;
    if (!isRecord(parsed) || parsed._califit !== "epoch") {
      return null;
    }
    const hasStructured =
      typeof parsed.all === "number" ||
      typeof parsed.gen === "number" ||
      typeof parsed.cleanBackupsAt === "number" ||
      (typeof parsed.persons === "object" && parsed.persons !== null);
    if (hasStructured) {
      return parseResetStateJson(line);
    }
    const legacyEpoch = typeof parsed.epoch === "number" && Number.isFinite(parsed.epoch) && parsed.epoch > 0 ? Math.trunc(parsed.epoch) : 0;
    const legacyScope = typeof parsed.scope === "string" && parsed.scope.length > 0 ? parsed.scope : "all";
    return resetStateFromLegacy(legacyEpoch, legacyScope);
  } catch {
    return null;
  }
}

function parseBackupIndex(raw: unknown): StoredBackupSummary[] {
  if (typeof raw !== "string" || raw.trim().length === 0) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    const valid: StoredBackupSummary[] = [];
    for (const entry of parsed) {
      if (!isRecord(entry)) {
        continue;
      }
      const id = text(entry.id);
      const createdAt = text(entry.createdAt);
      const createdAtMs = typeof entry.createdAtMs === "number" && Number.isFinite(entry.createdAtMs) ? Math.trunc(entry.createdAtMs) : 0;
      const reason = entry.reason;
      const eventCount = typeof entry.eventCount === "number" && Number.isFinite(entry.eventCount) ? Math.max(0, Math.trunc(entry.eventCount)) : 0;
      const byteLength = typeof entry.byteLength === "number" && Number.isFinite(entry.byteLength) ? Math.max(0, Math.trunc(entry.byteLength)) : 0;
      const fingerprint = typeof entry.fingerprint === "string" ? entry.fingerprint : "";
      if (
        id &&
        createdAt &&
        createdAtMs > 0 &&
        (reason === "hourly" || reason === "manual" || reason === "pre-reset" || reason === "pre-restore")
      ) {
        valid.push({ id, createdAt, createdAtMs, reason, eventCount, byteLength, fingerprint });
      }
    }
    return valid;
  } catch {
    return [];
  }
}

async function readResetsFromMetaStore(metaStore: IDBObjectStore): Promise<ResetState> {
  const [rawResets, rawEpoch, rawScope] = await Promise.all([
    readUnknown(metaStore, META_DRIVE_RESETS),
    readUnknown(metaStore, META_EPOCH),
    readUnknown(metaStore, META_DRIVE_RESET_SCOPE),
  ]);
  const structured = typeof rawResets === "string" ? parseResetStateJson(rawResets) : EMPTY_RESET_STATE;
  const legacyEpoch = typeof rawEpoch === "number" && Number.isFinite(rawEpoch) ? rawEpoch : 0;
  const legacyScope = typeof rawScope === "string" && rawScope.length > 0 ? rawScope : "all";
  return mergeResetStates(structured, resetStateFromLegacy(legacyEpoch, legacyScope));
}

function isAffectedByResetAdvance(personId: string, expected: ResetState, current: ResetState): boolean {
  const adv = advancedPersons(expected, current);
  if (adv === "all") {
    return true;
  }
  return adv.includes(personId);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export type TokenRecord = {
  family: string;
  pending: string;
  admin: string;
};

export type FamilyStore = {
  load(): Promise<Snapshot>;
  loadBoot?(onStep?: (step: BootStep) => void): Promise<BootBundle>;
  choosePerson(personId: PersonId): Promise<void>;
  setDeviceId(deviceId: string): Promise<void>;
  append(event: GameEvent, options?: AppendOptions): Promise<void>;
  appendBatch?(events: readonly GameEvent[], options?: AppendOptions): Promise<void>;
  putToken(key: string, value: string): Promise<void>;
  deleteToken(key: string): Promise<void>;
  replaceTokens?(updates: { put?: readonly (readonly [string, string])[]; del?: readonly string[] }): Promise<void>;
  readTokens(): Promise<TokenRecord>;
  getToken(key: string): Promise<string>;
  activatePendingToken(): Promise<void>;
  outboundCount(): Promise<number>;
  outboundBodies(): Promise<string[]>;
  allEventBodies?(): Promise<string[]>;
  allSyncBodies?(): Promise<string[]>;
  confirmOutbound(ids: readonly string[]): Promise<void>;
  markConflict(id: string): Promise<void>;
  readCursor(): Promise<number>;
  writeCursor(seq: number): Promise<void>;
  forgetEvents(personId: string | null): Promise<boolean>;
  forgetProgress?(personId: string | null): Promise<boolean>;
  applyDriveReset?(input: {
    wipeScope: "all" | readonly string[];
    resets: ResetState;
    wipeBackups?: boolean;
    clearPerson?: boolean;
    extraMeta?: readonly (readonly [string, string | number])[];
  }): Promise<{ removed: number; affectedPersons: string[] }>;
  clearLocalBackups?(): Promise<void>;
  createBackup?(reason: BackupReason, nowMs?: number): Promise<BackupSummary | null>;
  listBackups?(): Promise<BackupSummary[]>;
  readBackupJsonl?(id: string): Promise<string | null>;
  restoreLocalBackup?(
    jsonl: string,
    options?: { nowMs?: number; skipPreBackup?: boolean; targetResets?: ResetState; skipOutbound?: boolean },
  ): Promise<{ restoredEvents: number; resets: ResetState }>;
  wipeDevice(): Promise<void>;
  touch(): void;
  putPending?(body: string): Promise<"added" | "same" | "conflict">;
  putRemote(body: string): Promise<"added" | "same" | "conflict">;
  putRemoteBodies?(bodies: readonly string[]): Promise<number>;
  putRemoteBatch?(items: readonly { seq: number; body: string }[]): Promise<{ conflict: boolean; lastSeq: number }>;
  readMetaNumber(key: string): Promise<number | null>;
  readMetaText(key: string): Promise<string | null>;
  readMetaAndTokens?(
    metaKeys: readonly string[],
    tokenKeys: readonly string[],
  ): Promise<{ meta: Record<string, unknown>; tokens: Record<string, string> }>;
  writeMeta(entries: readonly (readonly [string, string | number])[]): Promise<void>;
  exportJson(): Promise<string>;
  runSync<T>(task: (signal?: AbortSignal) => Promise<T>): Promise<T>;
  subscribe(listener: () => void): () => void;
  releaseDb?(): void;
  close(): void;
};

type CachedRow = {
  readonly body: string;
  readonly event: GameEvent | null;
  readonly conflict: boolean;
};

export function openFamilyStore(options: StoreOptions = {}): FamilyStore {
  const name = options.name ?? DB_NAME;
  const lock = options.lock ?? browserMutex();
  const tabId = newUlid();
  let failsLeft = options.failReads ?? 0;
  let delaysLeft = (options.readDelayMs ?? 0) > 0 ? 1 : 0;
  const listeners = new Set<() => void>();
  const channel = new BroadcastChannel(CHANNEL);

  // Kohärenter In-Memory-Cache für Langzeit-Skalierung (50.000+ Events nach 2–5 Jahren in < 0,05 ms)
  let hydrated = false;
  let snapshotDirty = true;
  const cachedRows = new Map<string, CachedRow>();
  const cachedOutboundIds = new Set<string>();
  let cachedPersonId: PersonId | null = null;
  let cachedDeviceId: string | null = null;
  let frozenEvents: readonly GameEvent[] = Object.freeze([]);
  let frozenBodies: readonly string[] = Object.freeze([]);

  const invalidateCache = () => {
    hydrated = false;
    snapshotDirty = true;
    cachedRows.clear();
    cachedOutboundIds.clear();
    cachedPersonId = null;
    cachedDeviceId = null;
  };

  const rebuildFrozenCache = () => {
    if (!snapshotDirty) {
      return;
    }
    const sortedIds = [...cachedRows.keys()].sort();
    const evs: GameEvent[] = [];
    const bodies: string[] = [];
    for (const id of sortedIds) {
      const entry = cachedRows.get(id);
      if (!entry) {
        continue;
      }
      bodies.push(entry.body);
      if (entry.event !== null) {
        evs.push(entry.event);
      }
    }
    frozenEvents = Object.freeze(evs);
    frozenBodies = Object.freeze(bodies);
    snapshotDirty = false;
  };

  channel.onmessage = (message: MessageEvent<ChangedMessage>) => {
    const data = message.data;
    if (data.type === "changed" && data.db === name && data.tabId !== tabId) {
      invalidateCache();
      for (const listener of listeners) {
        listener();
      }
    }
  };

  const notify = () => {
    for (const listener of listeners) {
      listener();
    }
    if (!closed) {
      channel.postMessage({ type: "changed", tabId, db: name } satisfies ChangedMessage);
    }
  };

  let cachedDb: IDBDatabase | null = null;
  let openingDb: Promise<IDBDatabase> | null = null;
  let dbGeneration = 0;
  let closed = false;
  let activeDbOps = 0;
  let releaseWhenIdle = false;
  let hiddenTimer: ReturnType<typeof setTimeout> | null = null;
  let wasFrozen = false;
  const hiddenReleaseDelayMs = options.hiddenReleaseDelayMs ?? 1_500;

  const clearHiddenTimer = () => {
    if (hiddenTimer !== null) {
      clearTimeout(hiddenTimer);
      hiddenTimer = null;
    }
  };

  /** Schließt nur die IDB-Verbindung (ohne In-Memory-Cache zu verwerfen), um Android-Freeze-Locks zu verhindern. */
  const releaseIdleDb = () => {
    dbGeneration += 1;
    openingDb = null;
    if (cachedDb !== null) {
      const db = cachedDb;
      cachedDb = null;
      db.onversionchange = null;
      db.onclose = null;
      try {
        db.close();
      } catch {
        // ignore already closed
      }
    }
  };

  const onPageHide = () => {
    if (closed) {
      return;
    }
    clearHiddenTimer();
    releaseWhenIdle = false;
    releaseIdleDb();
  };
  const onFreeze = () => {
    if (closed) {
      return;
    }
    clearHiddenTimer();
    releaseWhenIdle = false;
    wasFrozen = true;
    releaseIdleDb();
  };
  const onResume = () => {
    if (closed) {
      return;
    }
    if (wasFrozen) {
      wasFrozen = false;
      invalidateCache();
    }
  };
  const onVisibilityChange = () => {
    if (closed || typeof document === "undefined") {
      return;
    }
    if (document.visibilityState === "hidden") {
      clearHiddenTimer();
      hiddenTimer = setTimeout(() => {
        hiddenTimer = null;
        if (closed || document.visibilityState !== "hidden") {
          return;
        }
        if (activeDbOps === 0) {
          releaseIdleDb();
        } else {
          releaseWhenIdle = true;
        }
      }, Math.max(0, hiddenReleaseDelayMs));
    } else {
      clearHiddenTimer();
      releaseWhenIdle = false;
    }
  };

  const hasWindow = typeof window !== "undefined" && typeof window.addEventListener === "function";
  const hasDocument = typeof document !== "undefined" && typeof document.addEventListener === "function";
  if (hasWindow) {
    window.addEventListener("pagehide", onPageHide);
  }
  if (hasDocument) {
    document.addEventListener("freeze", onFreeze);
    document.addEventListener("resume", onResume);
    document.addEventListener("visibilitychange", onVisibilityChange);
  }

  async function database(): Promise<IDBDatabase> {
    if (cachedDb !== null) {
      return cachedDb;
    }
    if (openingDb === null) {
      const gen = dbGeneration;
      const attempt = openDatabase(name)
        .then((db) => {
          db.onversionchange = () => {
            if (cachedDb === db) {
              cachedDb = null;
            }
            invalidateCache();
            db.close();
          };
          db.onclose = () => {
            if (cachedDb === db) {
              cachedDb = null;
            }
            invalidateCache();
          };
          if (closed || gen !== dbGeneration) {
            try {
              db.close();
            } catch {
              // ignore
            }
            throw new Error(closed ? "store_closed" : "db_released");
          }
          cachedDb = db;
          return db;
        })
        .finally(() => {
          if (openingDb === attempt) {
            openingDb = null;
          }
        });
      openingDb = attempt;
    }
    return openingDb;
  }

  function throwIfAborted(signal?: AbortSignal): void {
    if (signal?.aborted) {
      throw signal.reason instanceof Error ? signal.reason : new Error("lock_aborted");
    }
  }

  async function withDb<T>(task: (db: IDBDatabase) => Promise<T>, signal?: AbortSignal): Promise<T> {
    throwIfAborted(signal);
    activeDbOps += 1;
    try {
      let db: IDBDatabase;
      try {
        db = await database();
      } catch (openErr) {
        const openMsg = openErr instanceof Error ? openErr.message : "";
        if (openMsg === "db_released" && !closed) {
          throwIfAborted(signal);
          db = await database();
        } else {
          throw openErr;
        }
      }
      throwIfAborted(signal);
      try {
        return await task(db);
      } catch (error) {
        const errName = error instanceof DOMException ? error.name : error instanceof Error ? error.name : "";
        const errMsg = error instanceof Error ? error.message : "";
        if (
          !signal?.aborted &&
          (errName === "InvalidStateError" ||
            errMsg === "idb_tx_timeout" ||
            errMsg === "idb_req_timeout" ||
            errMsg === "db_released")
        ) {
          invalidateCache();
          if (cachedDb === db) {
            cachedDb = null;
          }
          try {
            db.close();
          } catch {
            // ignore already closed
          }
          const fresh = await database();
          throwIfAborted(signal);
          return await task(fresh);
        }
        invalidateCache();
        throw error;
      }
    } finally {
      activeDbOps = Math.max(0, activeDbOps - 1);
      if (activeDbOps === 0 && releaseWhenIdle && !closed) {
        releaseWhenIdle = false;
        if (typeof document !== "undefined" && document.visibilityState === "hidden") {
          releaseIdleDb();
        }
      }
    }
  }

  async function promotePending(): Promise<boolean> {
    const hasPromotable = await withDb((checkDb) =>
      runReadonlyTx(checkDb, "pending_unknown", async (ro) => {
        const rawPending = await requestToPromise(ro.objectStore("pending_unknown").getAll());
        if (!Array.isArray(rawPending) || rawPending.length === 0) {
          return false;
        }
        const nowMs = Date.now();
        return rawPending.some(
          (item) => isRecord(item) && typeof item.body === "string" && parseStrictEventJson(item.body, nowMs) !== null,
        );
      }),
    );
    if (!hasPromotable) {
      return false;
    }
    let promoted = false;
    const promoteNowMs = Date.now();
    await lock(WRITE_LOCK, () =>
      withDb(async (db) => {
        const { tx, done } = openTx(db, ["events", "pending_unknown"], "readwrite");
        const pending = await requestToPromise(tx.objectStore("pending_unknown").getAll());
        if (Array.isArray(pending)) {
          for (const item of pending) {
            if (!isRecord(item) || typeof item.body !== "string" || typeof item.id !== "string") {
              continue;
            }
            const parsed = parseStrictEventJson(item.body, promoteNowMs);
            if (!parsed) {
              continue;
            }
            const existing = storedBody(await readUnknown(tx.objectStore("events"), parsed.id));
            const canonical = canonicalEventJson(parsed);
            if (existing !== null && canonicalOrTrimmed(existing) !== canonical) {
              continue;
            }
            if (existing === null) {
              tx.objectStore("events").put({ id: parsed.id, body: canonical, state: "confirmed" });
              promoted = true;
            }
            tx.objectStore("pending_unknown").delete(item.id);
          }
        }
        await done;
      }),
    );
    if (promoted) {
      invalidateCache();
    }
    return promoted;
  }

  async function storePending(id: string, rawBody: string): Promise<"added" | "same" | "conflict"> {
    const body = rawBody.trim();
    return lock(WRITE_LOCK, () =>
      withDb(async (db) => {
        const { tx, done } = openTx(db, "pending_unknown", "readwrite");
        const row = await readUnknown(tx.objectStore("pending_unknown"), id);
        const previous = storedBody(row);
        if (previous !== null && previous.trim() !== body) {
          await done;
          return "conflict" as const;
        }
        if (previous === null) {
          tx.objectStore("pending_unknown").put({ id, body });
        }
        await done;
        return previous === null ? ("added" as const) : ("same" as const);
      }),
    );
  }

  function populateCacheFromRows(
    rawRows: unknown,
    rawOutKeys: unknown,
    personId: PersonId | null,
    deviceId: string,
  ): void {
    cachedRows.clear();
    cachedOutboundIds.clear();
    if (Array.isArray(rawOutKeys)) {
      for (const k of rawOutKeys) {
        if (typeof k === "string") {
          cachedOutboundIds.add(k);
        }
      }
    }
    let dropped = 0;
    if (Array.isArray(rawRows)) {
      for (const item of rawRows) {
        if (!isRecord(item) || typeof item.body !== "string") {
          dropped += 1;
          continue;
        }
        const event = parseEventJson(item.body);
        const id = event?.id ?? (typeof item.id === "string" ? item.id : "");
        if (!event) {
          dropped += 1;
          if (id.length > 0) {
            cachedRows.set(id, { body: item.body, event: null, conflict: item.state === "conflict" });
          }
          continue;
        }
        cachedRows.set(event.id, { body: item.body, event, conflict: item.state === "conflict" });
      }
    }
    if (dropped > 0) {
      console.warn(`[califit/store] ${dropped} unlesbare Ereignisse beim Laden übersprungen.`);
    }
    cachedPersonId = personId;
    cachedDeviceId = deviceId;
    hydrated = true;
    snapshotDirty = true;
    rebuildFrozenCache();
  }

  async function ensureHydrated(): Promise<void> {
    if (hydrated && cachedDeviceId !== null) {
      rebuildFrozenCache();
      return;
    }
    try {
      await promotePending();
    } catch (err) {
      console.warn("[califit/store] pending_unknown Promotion übersprungen:", err);
    }
    if (hydrated && cachedDeviceId !== null) {
      rebuildFrozenCache();
      return;
    }
    const loaded = await withDb((db) =>
      runReadonlyTx(db, ["events", "outbound", "meta"], async (tx) => {
        const metaStore = tx.objectStore("meta");
        const [rawRows, rawOutKeys, rawPerson, rawDevice] = await Promise.all([
          requestToPromise(tx.objectStore("events").getAll()),
          requestToPromise(tx.objectStore("outbound").getAllKeys()),
          readUnknown(metaStore, "personId"),
          readUnknown(metaStore, "deviceId"),
        ]);
        return { rawRows, rawOutKeys, personId: asPerson(rawPerson), storedDevice: text(rawDevice) };
      }),
    );
    let deviceId = loaded.storedDevice;
    if (deviceId === null) {
      deviceId = await lock(WRITE_LOCK, () =>
        withDb(async (writeDb) => {
          const { tx: write, done } = openTx(writeDb, "meta", "readwrite");
          const existing = text(await readUnknown(write.objectStore("meta"), "deviceId"));
          if (existing !== null) {
            await done;
            return existing;
          }
          const created = newUlid();
          write.objectStore("meta").put(created, "deviceId");
          await done;
          return created;
        }),
      );
    }
    populateCacheFromRows(loaded.rawRows, loaded.rawOutKeys, loaded.personId, deviceId);
  }

  async function consumeBootFaults(): Promise<void> {
    if (delaysLeft > 0) {
      delaysLeft -= 1;
      await sleep(options.readDelayMs ?? 0);
    }
    if (failsLeft > 0) {
      failsLeft -= 1;
      throw new Error("load");
    }
  }

  async function readSnapshot(): Promise<Snapshot> {
    await consumeBootFaults();
    await ensureHydrated();
    return {
      personId: cachedPersonId,
      deviceId: cachedDeviceId ?? "",
      events: frozenEvents,
    };
  }

  async function readBootBundle(onStep?: (step: BootStep) => void): Promise<BootBundle> {
    await consumeBootFaults();
    onStep?.("open-db");
    const raw = await withDb((db) => {
      onStep?.("read-db");
      return runReadonlyTx(
        db,
        ["events", "outbound", "pending_unknown", "meta", "tokens"],
        async (tx) => {
          const metaStore = tx.objectStore("meta");
          const tokenStore = tx.objectStore("tokens");
          const [
            rawRows,
            rawOutKeys,
            rawPending,
            rawPerson,
            rawDevice,
            rawPinHash,
            rawPinLockout,
            rawResetNotice,
            rawSyncAt,
            rawSyncResult,
            rawSyncMode,
            rawDriveFolderId,
            rawDriveFolderName,
            rawDriveFileId,
            rawDriveFileName,
            rawTokenFamily,
            rawTokenPending,
            rawTokenAdmin,
            rawTokenDriveRefresh,
            rawTokenDriveAccess,
            rawTokenDriveExpires,
          ] = await Promise.all([
            requestToPromise(tx.objectStore("events").getAll()),
            requestToPromise(tx.objectStore("outbound").getAllKeys()),
            requestToPromise(tx.objectStore("pending_unknown").getAll()),
            readUnknown(metaStore, "personId"),
            readUnknown(metaStore, "deviceId"),
            readUnknown(metaStore, META_PIN_HASH),
            readUnknown(metaStore, META_PIN_LOCKOUT),
            readUnknown(metaStore, META_RESET_NOTICE),
            readUnknown(metaStore, META_SYNC_AT),
            readUnknown(metaStore, META_SYNC_RESULT),
            readUnknown(metaStore, META_SYNC_MODE),
            readUnknown(metaStore, META_DRIVE_FOLDER_ID),
            readUnknown(metaStore, META_DRIVE_FOLDER_NAME),
            readUnknown(metaStore, META_DRIVE_FILE_ID),
            readUnknown(metaStore, META_DRIVE_FILE_NAME),
            readUnknown(tokenStore, TOKEN_FAMILY),
            readUnknown(tokenStore, TOKEN_PENDING),
            readUnknown(tokenStore, TOKEN_ADMIN),
            readUnknown(tokenStore, TOKEN_DRIVE_REFRESH),
            readUnknown(tokenStore, TOKEN_DRIVE_ACCESS),
            readUnknown(tokenStore, TOKEN_DRIVE_EXPIRES),
          ]);
          return {
            rawRows,
            rawOutKeys,
            rawPending,
            rawPerson,
            rawDevice,
            rawPinHash,
            rawPinLockout,
            rawResetNotice,
            rawSyncAt,
            rawSyncResult,
            rawSyncMode,
            rawDriveFolderId,
            rawDriveFolderName,
            rawDriveFileId,
            rawDriveFileName,
            rawTokenFamily,
            rawTokenPending,
            rawTokenAdmin,
            rawTokenDriveRefresh,
            rawTokenDriveAccess,
            rawTokenDriveExpires,
          };
        },
      );
    });
    onStep?.("parse");
    const storedDevice = text(raw.rawDevice);
    const deviceId = storedDevice ?? newUlid();
    populateCacheFromRows(raw.rawRows, raw.rawOutKeys, asPerson(raw.rawPerson), deviceId);

    let hasPromotablePending = false;
    if (Array.isArray(raw.rawPending) && raw.rawPending.length > 0) {
      const bootNowMs = Date.now();
      for (const item of raw.rawPending) {
        if (!isRecord(item) || typeof item.body !== "string") {
          continue;
        }
        const parsed = parseStrictEventJson(item.body, bootNowMs);
        if (parsed !== null) {
          hasPromotablePending = true;
          if (!cachedRows.has(parsed.id)) {
            cachedRows.set(parsed.id, { body: item.body, event: parsed, conflict: false });
            snapshotDirty = true;
          }
        }
      }
      if (snapshotDirty) {
        rebuildFrozenCache();
      }
    }
    const bootBgTasks: Promise<void>[] = [];
    if (storedDevice === null) {
      bootBgTasks.push(
        lock(WRITE_LOCK, () =>
          withDb(async (writeDb) => {
            if (closed) {
              return;
            }
            const { tx: write, done } = openTx(writeDb, "meta", "readwrite");
            const existing = text(await readUnknown(write.objectStore("meta"), "deviceId"));
            if (existing !== null) {
              await done;
              if (hydrated && cachedDeviceId !== existing) {
                cachedDeviceId = existing;
                notify();
              }
              return;
            }
            write.objectStore("meta").put(deviceId, "deviceId");
            await done;
          }),
        ).catch((err) => {
          console.warn("[califit/store] deviceId-Persistenz beim Boot fehlgeschlagen:", err);
        }),
      );
    }
    if (hasPromotablePending) {
      bootBgTasks.push(
        promotePending()
          .then((promoted) => {
            if (promoted && !closed) {
              notify();
            }
          })
          .catch((err) => {
            console.warn("[califit/store] pending_unknown Promotion beim Boot fehlgeschlagen:", err);
          }),
      );
    }
    if (bootBgTasks.length > 0) {
      // Auf normale Schreibvorgänge kurz warten, aber bei blockiertem WRITE_LOCK Boot niemals anhalten.
      await Promise.race([
        Promise.all(bootBgTasks).then(() => undefined),
        new Promise<void>((resolve) => setTimeout(resolve, 25)),
      ]);
    }

    onStep?.("ready");
    return {
      snapshot: {
        personId: cachedPersonId,
        deviceId: cachedDeviceId ?? deviceId,
        events: frozenEvents,
      },
      tokens: {
        family: text(raw.rawTokenFamily) ?? "",
        pending: text(raw.rawTokenPending) ?? "",
        admin: text(raw.rawTokenAdmin) ?? "",
      },
      pinHash: typeof raw.rawPinHash === "string" ? raw.rawPinHash : null,
      pinLockout: typeof raw.rawPinLockout === "string" ? raw.rawPinLockout : null,
      resetNotice: typeof raw.rawResetNotice === "string" ? raw.rawResetNotice : null,
      syncAtMs: typeof raw.rawSyncAt === "number" && Number.isFinite(raw.rawSyncAt) ? raw.rawSyncAt : null,
      syncResult: typeof raw.rawSyncResult === "string" ? raw.rawSyncResult : null,
      driveMeta: {
        [META_SYNC_MODE]: raw.rawSyncMode,
        [META_DRIVE_FOLDER_ID]: raw.rawDriveFolderId,
        [META_DRIVE_FOLDER_NAME]: raw.rawDriveFolderName,
        [META_DRIVE_FILE_ID]: raw.rawDriveFileId,
        [META_DRIVE_FILE_NAME]: raw.rawDriveFileName,
      },
      driveTokens: {
        [TOKEN_DRIVE_REFRESH]: text(raw.rawTokenDriveRefresh) ?? "",
        [TOKEN_DRIVE_ACCESS]: text(raw.rawTokenDriveAccess) ?? "",
        [TOKEN_DRIVE_EXPIRES]: text(raw.rawTokenDriveExpires) ?? "",
      },
    };
  }

  async function createBackupInternal(reason: BackupReason, nowMs = Date.now()): Promise<BackupSummary | null> {
    if (reason === "hourly") {
      const due = await withDb((db) =>
        runReadonlyTx(db, "meta", async (ro) => {
          const rawLast = await readUnknown(ro.objectStore("meta"), META_LAST_BACKUP_MS);
          const lastMs = typeof rawLast === "number" && Number.isFinite(rawLast) ? rawLast : 0;
          return !(lastMs > 0 && nowMs - lastMs < BACKUP_INTERVAL_MS);
        }),
      ).catch(() => true);
      if (!due) {
        return null;
      }
    }
    return lock(WRITE_LOCK, () =>
      withDb(async (db) => {
        const { tx, done } = openTx(db, ["events", "pending_unknown", "meta"], "readwrite");
        const eventsStore = tx.objectStore("events");
        const pendingStore = tx.objectStore("pending_unknown");
        const metaStore = tx.objectStore("meta");

        const existingIndex = parseBackupIndex(await readUnknown(metaStore, META_BACKUP_INDEX));
        if (reason === "hourly") {
          const rawLast = await readUnknown(metaStore, META_LAST_BACKUP_MS);
          const lastMs = typeof rawLast === "number" && Number.isFinite(rawLast) ? rawLast : 0;
          if (lastMs > 0 && nowMs - lastMs < BACKUP_INTERVAL_MS) {
            await done;
            return null;
          }
        }

        const allById = new Map<string, string>();
        if (hydrated) {
          for (const [id, row] of cachedRows) {
            if (row.event !== null) {
              allById.set(id, row.body);
            }
          }
        } else {
          const eventBodies = bodiesFromRows(await requestToPromise(eventsStore.getAll()));
          for (const body of eventBodies) {
            const info = classifyDriveLine(body);
            if (info.kind === "known" && !allById.has(info.id)) {
              allById.set(info.id, canonicalEventJson(info.event));
            }
          }
        }
        const pendingBodies = bodiesFromRows(await requestToPromise(pendingStore.getAll()));
        for (const body of pendingBodies) {
          const info = classifyDriveLine(body);
          if (info.kind === "invalid" || info.kind === "future") {
            continue;
          }
          const canonical = info.kind === "known" ? canonicalEventJson(info.event) : body.trim();
          if (!allById.has(info.id)) {
            allById.set(info.id, canonical);
          }
        }

        if (allById.size === 0 && (reason === "hourly" || reason === "pre-reset" || reason === "pre-restore")) {
          await done;
          return null;
        }

        const resets = await readResetsFromMetaStore(metaStore);
        const sortedEventLines = [...allById.keys()].sort().map((id) => allById.get(id) ?? "");
        const header = formatBackupResetHeader(resets);
        const lines = header ? [header, ...sortedEventLines] : sortedEventLines;
        const jsonl = lines.length > 0 ? `${lines.join("\n")}\n` : "";
        const fingerprint = fastFingerprint(jsonl);

        // Stündliches Backup überschreibt ältere Stände nicht mit identischen Leerlauf-Kopien
        const newest = existingIndex.reduce<StoredBackupSummary | null>(
          (best, cur) => (best === null || cur.createdAtMs > best.createdAtMs ? cur : best),
          null,
        );
        if (reason === "hourly" && newest !== null && newest.fingerprint === fingerprint) {
          metaStore.put(nowMs, META_LAST_BACKUP_MS);
          await done;
          return null;
        }

        const id = newUlid(Math.max(1, nowMs));
        const createdAt = instantString(Math.max(1, nowMs));
        const byteLength = new TextEncoder().encode(jsonl).byteLength;
        const nextEntry: StoredBackupSummary = {
          id,
          createdAt,
          createdAtMs: Math.max(1, Math.trunc(nowMs)),
          reason,
          eventCount: sortedEventLines.length,
          byteLength,
          fingerprint,
        };

        const merged = [...existingIndex, nextEntry].sort(
          (a, b) => a.createdAtMs - b.createdAtMs || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
        );
        while (merged.length > MAX_BACKUPS) {
          const evicted = merged.shift();
          if (evicted) {
            metaStore.delete(`${META_BACKUP_SLOT_PREFIX}${evicted.id}`);
          }
        }

        metaStore.put(jsonl, `${META_BACKUP_SLOT_PREFIX}${id}`);
        metaStore.put(JSON.stringify(merged), META_BACKUP_INDEX);
        metaStore.put(nowMs, META_LAST_BACKUP_MS);
        await done;

        return {
          id,
          createdAt,
          createdAtMs: nextEntry.createdAtMs,
          reason,
          eventCount: sortedEventLines.length,
          byteLength,
          source: "local",
        };
      }),
    );
  }

  return {
    load: readSnapshot,
    loadBoot: readBootBundle,
    async choosePerson(personId) {
      await lock(WRITE_LOCK, () =>
        withDb(async (db) => {
          const { tx, done } = openTx(db, "meta", "readwrite");
          tx.objectStore("meta").put(personId, "personId");
          await done;
          if (hydrated) {
            cachedPersonId = personId;
          }
        }),
      );
      notify();
    },
    async setDeviceId(deviceId) {
      await lock(WRITE_LOCK, () =>
        withDb(async (db) => {
          const { tx, done } = openTx(db, "meta", "readwrite");
          tx.objectStore("meta").put(deviceId, "deviceId");
          await done;
          if (hydrated) {
            cachedDeviceId = deviceId;
          }
        }),
      );
      notify();
    },
    async append(event, appendOpts) {
      const body = canonicalEventJson(event);
      let wrote = false;
      await lock(WRITE_LOCK, (signal) =>
        withDb(async (db) => {
          const storeNames = appendOpts?.expectedResets ? ["events", "outbound", "meta"] : ["events", "outbound"];
          const { tx, done } = openTx(db, storeNames, "readwrite");
          if (appendOpts?.expectedResets) {
            const currentResets = await readResetsFromMetaStore(tx.objectStore("meta"));
            const isMember = event.payload.type === "MemberAdded" || event.payload.type === "MemberUpdated";
            if (
              !isMember &&
              (isAffectedByResetAdvance(event.personId, appendOpts.expectedResets, currentResets) ||
                !keepEventForResets(event, currentResets))
            ) {
              tx.abort();
              throw new StaleResetWriteError();
            }
          }
          const previous = storedBody(await readUnknown(tx.objectStore("events"), event.id));
          if (previous !== null && canonicalOrTrimmed(previous) !== body) {
            tx.abort();
            throw new Error(`Kennung ${event.id} widerspricht dem Bestand.`);
          }
          if (previous === null) {
            writeEventAndOutbound(tx, event);
            wrote = true;
          }
          await done;
          if (wrote && hydrated) {
            cachedRows.set(event.id, { body, event, conflict: false });
            cachedOutboundIds.add(event.id);
            snapshotDirty = true;
          }
        }, signal),
      );
      notify();
    },
    async appendBatch(batch, appendOpts) {
      if (batch.length === 0) {
        return;
      }
      const prepared = batch.map((event) => ({ event, body: canonicalEventJson(event) }));
      let wrote = false;
      await lock(WRITE_LOCK, () =>
        withDb(async (db) => {
          const storeNames = appendOpts?.expectedResets ? ["events", "outbound", "meta"] : ["events", "outbound"];
          const { tx, done } = openTx(db, storeNames, "readwrite");
          if (appendOpts?.expectedResets) {
            const currentResets = await readResetsFromMetaStore(tx.objectStore("meta"));
            for (const entry of prepared) {
              const isMember = entry.event.payload.type === "MemberAdded" || entry.event.payload.type === "MemberUpdated";
              if (
                !isMember &&
                (isAffectedByResetAdvance(entry.event.personId, appendOpts.expectedResets, currentResets) ||
                  !keepEventForResets(entry.event, currentResets))
              ) {
                tx.abort();
                throw new StaleResetWriteError();
              }
            }
          }
          const eventsStore = tx.objectStore("events");
          const toWrite: { event: GameEvent; body: string }[] = [];
          const batchById = new Map<string, string>();
          for (const entry of prepared) {
            const intra = batchById.get(entry.event.id);
            if (intra !== undefined && intra !== entry.body) {
              tx.abort();
              throw new Error(`Kennung ${entry.event.id} widerspricht dem Bestand.`);
            }
            if (intra !== undefined) {
              continue;
            }
            batchById.set(entry.event.id, entry.body);
            const previous = storedBody(await readUnknown(eventsStore, entry.event.id));
            if (previous !== null && canonicalOrTrimmed(previous) !== entry.body) {
              tx.abort();
              throw new Error(`Kennung ${entry.event.id} widerspricht dem Bestand.`);
            }
            if (previous === null) {
              toWrite.push(entry);
            }
          }
          for (const entry of toWrite) {
            writeEventAndOutbound(tx, entry.event);
            wrote = true;
          }
          await done;
          if (wrote && hydrated) {
            for (const entry of toWrite) {
              cachedRows.set(entry.event.id, { body: entry.body, event: entry.event, conflict: false });
              cachedOutboundIds.add(entry.event.id);
            }
            snapshotDirty = true;
          }
        }),
      );
      if (wrote) {
        notify();
      }
    },
    async putToken(key, value) {
      await lock(WRITE_LOCK, () =>
        withDb(async (db) => {
          const { tx, done } = openTx(db, "tokens", "readwrite");
          tx.objectStore("tokens").put(value, key);
          await done;
        }),
      );
    },
    async deleteToken(key) {
      await lock(WRITE_LOCK, () =>
        withDb(async (db) => {
          const { tx, done } = openTx(db, "tokens", "readwrite");
          tx.objectStore("tokens").delete(key);
          await done;
        }),
      );
    },
    async replaceTokens(updates) {
      await lock(WRITE_LOCK, () =>
        withDb(async (db) => {
          const { tx, done } = openTx(db, "tokens", "readwrite");
          const store = tx.objectStore("tokens");
          for (const [key, value] of updates.put ?? []) {
            store.put(value, key);
          }
          for (const key of updates.del ?? []) {
            store.delete(key);
          }
          await done;
        }),
      );
    },
    async readTokens() {
      return withDb((db) =>
        runReadonlyTx(db, "tokens", async (tx) => {
          const tokenStore = tx.objectStore("tokens");
          const [rawFamily, rawPending, rawAdmin] = await Promise.all([
            readUnknown(tokenStore, TOKEN_FAMILY),
            readUnknown(tokenStore, TOKEN_PENDING),
            readUnknown(tokenStore, TOKEN_ADMIN),
          ]);
          return { family: text(rawFamily) ?? "", pending: text(rawPending) ?? "", admin: text(rawAdmin) ?? "" };
        }),
      );
    },
    async getToken(key) {
      return withDb((db) =>
        runReadonlyTx(db, "tokens", async (tx) => text(await readUnknown(tx.objectStore("tokens"), key)) ?? ""),
      );
    },
    async activatePendingToken() {
      await lock(WRITE_LOCK, () =>
        withDb(async (db) => {
          const { tx, done } = openTx(db, "tokens", "readwrite");
          const tokens = tx.objectStore("tokens");
          const pending = text(await readUnknown(tokens, TOKEN_PENDING));
          if (pending === null) {
            throw new Error("kein pending");
          }
          tokens.put(pending, TOKEN_FAMILY);
          tokens.delete(TOKEN_PENDING);
          await done;
        }),
      );
    },
    async outboundCount() {
      return withDb((db) =>
        runReadonlyTx(db, "outbound", (tx) => requestToPromise(tx.objectStore("outbound").count())),
      );
    },
    async outboundBodies() {
      return withDb((db) =>
        runReadonlyTx(db, ["outbound", "events"], async (tx) => {
          const rows = await requestToPromise(tx.objectStore("outbound").getAll());
          const ids = Array.isArray(rows) ? rows.flatMap((row) => (isRecord(row) && typeof row.id === "string" ? [row.id] : [])) : [];
          if (ids.length === 0) {
            return [];
          }
          const bodies: string[] = [];
          if (hydrated) {
            const missingIds: string[] = [];
            for (const id of ids) {
              const mem = cachedRows.get(id);
              if (mem !== undefined) {
                if (!mem.conflict) {
                  bodies.push(mem.body);
                }
              } else {
                missingIds.push(id);
              }
            }
            for (const id of missingIds) {
              const row = await readUnknown(tx.objectStore("events"), id);
              if (isRecord(row) && row.state !== "conflict") {
                const body = storedBody(row);
                if (body !== null) {
                  bodies.push(body);
                }
              }
            }
            return bodies;
          }
          if (ids.length > 16) {
            const allEvents = await requestToPromise(tx.objectStore("events").getAll());
            const byId = new Map<string, { body: string; conflict: boolean }>();
            if (Array.isArray(allEvents)) {
              for (const r of allEvents) {
                if (isRecord(r) && typeof r.id === "string" && typeof r.body === "string") {
                  byId.set(r.id, { body: r.body, conflict: r.state === "conflict" });
                }
              }
            }
            for (const id of ids) {
              const found = byId.get(id);
              if (found && !found.conflict) {
                bodies.push(found.body);
              }
            }
            return bodies;
          }
          for (const id of ids) {
            const row = await readUnknown(tx.objectStore("events"), id);
            if (isRecord(row) && row.state === "conflict") {
              continue;
            }
            const body = storedBody(row);
            if (body !== null) {
              bodies.push(body);
            }
          }
          return bodies;
        }),
      );
    },
    async allEventBodies() {
      if (hydrated) {
        rebuildFrozenCache();
        return [...frozenBodies];
      }
      return withDb((db) =>
        runReadonlyTx(db, "events", async (tx) => {
          const rows = await requestToPromise(tx.objectStore("events").getAll());
          return bodiesFromRows(rows);
        }),
      );
    },
    async allSyncBodies() {
      return withDb((db) =>
        runReadonlyTx(db, ["events", "pending_unknown"], async (tx) => {
          const [eventRows, pendingRows] = await Promise.all([
            requestToPromise(tx.objectStore("events").getAll()),
            requestToPromise(tx.objectStore("pending_unknown").getAll()),
          ]);
          return [...bodiesFromRows(eventRows), ...bodiesFromRows(pendingRows)];
        }),
      );
    },
    async confirmOutbound(ids) {
      if (ids.length === 0) {
        return;
      }
      await lock(WRITE_LOCK, (signal) =>
        withDb(async (db) => {
          const { tx, done } = openTx(db, ["events", "outbound"], "readwrite");
          let bulkConflicts: Set<string> | null = null;
          if (!hydrated && ids.length > 16) {
            bulkConflicts = new Set<string>();
            const allRows = await requestToPromise(tx.objectStore("events").getAll());
            if (Array.isArray(allRows)) {
              for (const r of allRows) {
                if (isRecord(r) && typeof r.id === "string" && r.state === "conflict") {
                  bulkConflicts.add(r.id);
                }
              }
            }
          }
          const deletedOutbound: string[] = [];
          for (const id of ids) {
            if (hydrated) {
              const mem = cachedRows.get(id);
              if (mem?.conflict) {
                continue;
              }
              if (mem !== undefined) {
                tx.objectStore("outbound").delete(id);
                deletedOutbound.push(id);
                continue;
              }
            }
            if (bulkConflicts !== null) {
              if (bulkConflicts.has(id)) {
                continue;
              }
              tx.objectStore("outbound").delete(id);
              deletedOutbound.push(id);
              continue;
            }
            const row = await readUnknown(tx.objectStore("events"), id);
            if (isRecord(row) && row.state === "conflict") {
              continue;
            }
            tx.objectStore("outbound").delete(id);
            deletedOutbound.push(id);
          }
          await done;
          for (const id of deletedOutbound) {
            cachedOutboundIds.delete(id);
          }
        }, signal),
      );
    },
    async markConflict(id) {
      await lock(WRITE_LOCK, (signal) =>
        withDb(async (db) => {
          const { tx, done } = openTx(db, ["events", "outbound"], "readwrite");
          const row = await readUnknown(tx.objectStore("events"), id);
          const conflictBody = isRecord(row) && typeof row.body === "string" ? row.body : null;
          if (isRecord(row)) {
            tx.objectStore("events").put({ ...row, state: "conflict" });
          }
          tx.objectStore("outbound").delete(id);
          await done;
          if (hydrated && conflictBody !== null) {
            const prev = cachedRows.get(id);
            cachedRows.set(id, { body: conflictBody, event: prev ? prev.event : parseEventJson(conflictBody), conflict: true });
          }
          cachedOutboundIds.delete(id);
        }, signal),
      );
    },
    async readCursor() {
      const value = await this.readMetaNumber(META_CURSOR);
      return value ?? 0;
    },
    async writeCursor(seq) {
      const current = await this.readCursor();
      if (seq > current) {
        await this.writeMeta([[META_CURSOR, seq]]);
      }
    },
    async forgetEvents(personId) {
      const discarded = await lock(WRITE_LOCK, () =>
        withDb(async (db) => {
          const { tx, done } = openTx(db, ["events", "outbound", "pending_unknown", "meta"], "readwrite");
          const rows = await requestToPromise(tx.objectStore("events").getAll());
          const list = Array.isArray(rows) ? rows : [];
          let removed = false;
          for (const row of list) {
            if (!isRecord(row) || typeof row.id !== "string" || typeof row.body !== "string") {
              continue;
            }
            const person = personOfStored(row.body);
            if (personId !== null && person !== personId) {
              continue;
            }
            tx.objectStore("events").delete(row.id);
            tx.objectStore("outbound").delete(row.id);
            removed = true;
          }
          const pending = await requestToPromise(tx.objectStore("pending_unknown").getAll());
          if (Array.isArray(pending)) {
            for (const row of pending) {
              if (!isRecord(row) || typeof row.id !== "string" || typeof row.body !== "string") {
                continue;
              }
              const person = personOfStored(row.body);
              if (personId !== null && person !== personId) {
                continue;
              }
              tx.objectStore("pending_unknown").delete(row.id);
              tx.objectStore("outbound").delete(row.id);
              removed = true;
            }
          }
          const cursor = await readUnknown(tx.objectStore("meta"), META_CURSOR);
          if (typeof cursor === "number" && cursor > 0) {
            removed = true;
          }
          tx.objectStore("meta").put(0, META_CURSOR);
          await clearRingChargesMeta(tx.objectStore("meta"), personId === null ? "all" : [personId]);
          await done;
          invalidateCache();
          return removed;
        }),
      );
      clearSeenLocalStorage(personId);
      if (discarded) {
        notify();
      }
      return discarded;
    },
    async forgetProgress(personId) {
      const discarded = await lock(WRITE_LOCK, () =>
        withDb(async (db) => {
          const { tx, done } = openTx(db, ["events", "outbound", "pending_unknown", "meta"], "readwrite");
          const rows = await requestToPromise(tx.objectStore("events").getAll());
          const list = Array.isArray(rows) ? rows : [];
          let removed = false;
          for (const row of list) {
            if (!isRecord(row) || typeof row.id !== "string" || typeof row.body !== "string") {
              continue;
            }
            const parsed = parseEventJson(row.body);
            if (parsed && (parsed.payload.type === "MemberAdded" || parsed.payload.type === "MemberUpdated")) {
              continue;
            }
            const person = parsed ? parsed.personId : personOfStored(row.body);
            if (personId !== null && person !== personId) {
              continue;
            }
            tx.objectStore("events").delete(row.id);
            tx.objectStore("outbound").delete(row.id);
            removed = true;
          }
          const pending = await requestToPromise(tx.objectStore("pending_unknown").getAll());
          if (Array.isArray(pending)) {
            for (const row of pending) {
              if (!isRecord(row) || typeof row.id !== "string" || typeof row.body !== "string") {
                continue;
              }
              const person = personOfStored(row.body);
              if (personId !== null && person !== personId) {
                continue;
              }
              tx.objectStore("pending_unknown").delete(row.id);
              tx.objectStore("outbound").delete(row.id);
              removed = true;
            }
          }
          tx.objectStore("meta").put(0, META_CURSOR);
          await clearRingChargesMeta(tx.objectStore("meta"), personId === null ? "all" : [personId]);
          await done;
          invalidateCache();
          return removed;
        }),
      );
      clearSeenLocalStorage(personId);
      if (discarded) {
        notify();
      }
      return discarded;
    },
    async applyDriveReset({ wipeScope, resets, wipeBackups, clearPerson, extraMeta }) {
      const wipeSet = wipeScope === "all" ? null : new Set(wipeScope);
      const outcome = await lock(WRITE_LOCK, (signal) =>
        withDb(async (db) => {
          const { tx, done } = openTx(db, ["events", "outbound", "pending_unknown", "meta"], "readwrite");
          const eventsStore = tx.objectStore("events");
          const outboundStore = tx.objectStore("outbound");
          const pendingStore = tx.objectStore("pending_unknown");
          const metaStore = tx.objectStore("meta");
          const prevResets = await readResetsFromMetaStore(metaStore);
          const cleanSlateTriggered = Boolean(wipeBackups) || (resets.cleanBackupsAt ?? 0) > (prevResets.cleanBackupsAt ?? 0);
          const shouldClearPerson = Boolean(clearPerson) || (wipeScope === "all" && cleanSlateTriggered);
          let removed = 0;
          let stateChanged = false;
          const affected = new Set<string>();

          const shouldDrop = (body: string): { drop: boolean; person: string | null } => {
            if (isMemberEventBody(body)) {
              return { drop: false, person: null };
            }
            const parsed = parseEventJson(body);
            const person = parsed ? parsed.personId : personOfStored(body);
            if (wipeScope === "all") {
              return { drop: true, person };
            }
            if (person !== null && wipeSet !== null && wipeSet.has(person)) {
              return { drop: true, person };
            }
            if (parsed) {
              return { drop: !keepEventForResets(parsed, resets), person };
            }
            if (!keepLineForResets(body, resets)) {
              const cut = person !== null ? cutoffForPerson(resets, person) : resets.all;
              const ts = createdAtMsOfStored(body);
              if (cut > 0 || (resets.voidWindows?.length ?? 0) > 0 || !Number.isFinite(ts)) {
                return { drop: true, person };
              }
            }
            return { drop: false, person };
          };

          const rows = await requestToPromise(eventsStore.getAll());
          if (Array.isArray(rows)) {
            for (const row of rows) {
              if (!isRecord(row) || typeof row.id !== "string" || typeof row.body !== "string") {
                continue;
              }
              const verdict = shouldDrop(row.body);
              if (!verdict.drop) {
                continue;
              }
              eventsStore.delete(row.id);
              outboundStore.delete(row.id);
              removed += 1;
              if (verdict.person !== null) {
                affected.add(verdict.person);
              }
            }
          }

          const pending = await requestToPromise(pendingStore.getAll());
          if (Array.isArray(pending)) {
            for (const row of pending) {
              if (!isRecord(row) || typeof row.id !== "string" || typeof row.body !== "string") {
                continue;
              }
              const verdict = shouldDrop(row.body);
              if (!verdict.drop) {
                continue;
              }
              pendingStore.delete(row.id);
              outboundStore.delete(row.id);
              removed += 1;
              if (verdict.person !== null) {
                affected.add(verdict.person);
              }
            }
          }

          if (cleanSlateTriggered) {
            const cutMs = wipeBackups ? Number.POSITIVE_INFINITY : (resets.cleanBackupsAt ?? 0);
            const existingBackups = parseBackupIndex(await readUnknown(metaStore, META_BACKUP_INDEX));
            const keptBackups: StoredBackupSummary[] = [];
            for (const entry of existingBackups) {
              if (entry.createdAtMs <= cutMs) {
                metaStore.delete(`${META_BACKUP_SLOT_PREFIX}${entry.id}`);
              } else {
                keptBackups.push(entry);
              }
            }
            if (keptBackups.length === 0) {
              metaStore.delete(META_BACKUP_INDEX);
              metaStore.put(0, META_LAST_BACKUP_MS);
              metaStore.put(0, META_DRIVE_LAST_BACKUP_MS);
              metaStore.put("", META_DRIVE_LAST_BACKUP_MD5);
            } else {
              metaStore.put(JSON.stringify(keptBackups), META_BACKUP_INDEX);
            }
            stateChanged = true;
          }
          if (shouldClearPerson) {
            metaStore.delete("personId");
            stateChanged = true;
          }

          const legacy = legacyScopeOf(resets);
          metaStore.put(serializeResetState(resets), META_DRIVE_RESETS);
          if (legacy.epoch > 0) {
            metaStore.put(legacy.epoch, META_EPOCH);
            metaStore.put(legacy.scope, META_DRIVE_RESET_SCOPE);
          } else {
            metaStore.put(0, META_EPOCH);
            metaStore.put("", META_DRIVE_RESET_SCOPE);
          }
          if (removed > 0 || cleanSlateTriggered) {
            metaStore.put(0, META_CURSOR);
          }
          if (wipeScope === "all") {
            await clearRingChargesMeta(metaStore, "all");
          } else {
            const chargeTargets = new Set<string>([...wipeScope, ...affected]);
            if (chargeTargets.size > 0) {
              await clearRingChargesMeta(metaStore, [...chargeTargets]);
            }
          }
          if (extraMeta) {
            for (const [key, value] of extraMeta) {
              metaStore.put(value, key);
            }
          }

          await done;
          invalidateCache();
          return { removed, affectedPersons: [...affected], stateChanged };
        }, signal),
      );
      if (wipeScope === "all") {
        clearSeenLocalStorage(null);
      } else {
        const toClear = new Set([...wipeScope, ...outcome.affectedPersons]);
        for (const person of toClear) {
          clearSeenLocalStorage(person);
        }
      }
      if (outcome.removed > 0 || outcome.stateChanged) {
        notify();
      }
      return { removed: outcome.removed, affectedPersons: outcome.affectedPersons };
    },
    async clearLocalBackups() {
      await lock(WRITE_LOCK, () =>
        withDb(async (db) => {
          const { tx, done } = openTx(db, "meta", "readwrite");
          const metaStore = tx.objectStore("meta");
          const existingBackups = parseBackupIndex(await readUnknown(metaStore, META_BACKUP_INDEX));
          for (const entry of existingBackups) {
            metaStore.delete(`${META_BACKUP_SLOT_PREFIX}${entry.id}`);
          }
          metaStore.delete(META_BACKUP_INDEX);
          metaStore.put(0, META_LAST_BACKUP_MS);
          await done;
        }),
      );
    },
    async createBackup(reason, nowMs = Date.now()) {
      return createBackupInternal(reason, nowMs);
    },
    async listBackups() {
      return withDb((db) =>
        runReadonlyTx(db, "meta", async (tx) => {
          const index = parseBackupIndex(await readUnknown(tx.objectStore("meta"), META_BACKUP_INDEX));
          return index
            .slice()
            .sort((a, b) => b.createdAtMs - a.createdAtMs || (a.id > b.id ? -1 : a.id < b.id ? 1 : 0))
            .map(({ id, createdAt, createdAtMs, reason, eventCount, byteLength }) => ({
              id,
              createdAt,
              createdAtMs,
              reason,
              eventCount,
              byteLength,
              source: "local" as const,
            }));
        }),
      );
    },
    async readBackupJsonl(id) {
      if (!id || id.trim().length === 0) {
        return null;
      }
      return withDb((db) =>
        runReadonlyTx(db, "meta", async (tx) => {
          const value = await readUnknown(tx.objectStore("meta"), `${META_BACKUP_SLOT_PREFIX}${id}`);
          return typeof value === "string" ? value : null;
        }),
      );
    },
    async restoreLocalBackup(jsonl, restoreOpts = {}) {
      const nowMs = restoreOpts.nowMs ?? Date.now();
      let backupResets: ResetState = EMPTY_RESET_STATE;
      const rawLines: string[] = [];
      for (const raw of jsonl.split(/\r?\n/)) {
        const line = raw.trim();
        if (line.length === 0) {
          continue;
        }
        const header = parseBackupResetHeader(line);
        if (header !== null) {
          backupResets = mergeResetStates(backupResets, header);
          continue;
        }
        if (classifyDriveLine(line).kind === "future") {
          throw new Error("future_schema_in_backup");
        }
        rawLines.push(line);
      }
      if (!restoreOpts.skipPreBackup) {
        await createBackupInternal("pre-restore", Math.max(1, nowMs - 1)).catch(() => null);
      }

      const maxBackupMs = maxAffectedEventMs(rawLines, "all");
      const result = await lock(WRITE_LOCK, (signal) =>
        withDb(async (db) => {
          const { tx, done } = openTx(db, ["events", "outbound", "pending_unknown", "meta"], "readwrite");
          const eventsStore = tx.objectStore("events");
          const outboundStore = tx.objectStore("outbound");
          const pendingStore = tx.objectStore("pending_unknown");
          const metaStore = tx.objectStore("meta");

          const currentResets = await readResetsFromMetaStore(metaStore);
          const nextResets =
            restoreOpts.targetResets ?? applyRestoreToState(currentResets, backupResets, maxBackupMs, nowMs);

          eventsStore.clear();
          outboundStore.clear();
          pendingStore.clear();

          let restoredEvents = 0;
          const seenIds = new Set<string>();
          for (const line of rawLines) {
            const info = classifyDriveLine(line, nowMs);
            if (info.kind === "future") {
              tx.abort();
              throw new Error("future_schema_in_backup");
            }
            if (info.kind === "invalid" || !keepLineForResets(line, nextResets, nowMs) || seenIds.has(info.id)) {
              continue;
            }
            seenIds.add(info.id);
            if (info.kind === "known") {
              const canonical = canonicalEventJson(info.event);
              eventsStore.put({ id: info.id, body: canonical, state: "confirmed" });
              if (!restoreOpts.skipOutbound) {
                outboundStore.put({ id: info.id, enqueuedAt: info.event.createdAt });
              }
              restoredEvents += 1;
            } else {
              pendingStore.put({ id: info.id, body: line });
              restoredEvents += 1;
            }
          }

          const legacy = legacyScopeOf(nextResets);
          metaStore.put(serializeResetState(nextResets), META_DRIVE_RESETS);
          metaStore.put(legacy.epoch, META_EPOCH);
          metaStore.put(legacy.scope, META_DRIVE_RESET_SCOPE);
          metaStore.put("", META_DRIVE_MD5);
          metaStore.put(0, META_CURSOR);

          await clearRingChargesMeta(metaStore, "all");
          await done;
          invalidateCache();
          return { restoredEvents, resets: nextResets };
        }, signal),
      );
      clearSeenLocalStorage(null);
      notify();
      return result;
    },
    async wipeDevice() {
      await lock(WRITE_LOCK, () =>
        withDb(async (db) => {
          const { tx, done } = openTx(db, ["events", "outbound", "pending_unknown", "tokens", "meta"], "readwrite");
          tx.objectStore("events").clear();
          tx.objectStore("outbound").clear();
          tx.objectStore("pending_unknown").clear();
          tx.objectStore("tokens").clear();
          tx.objectStore("meta").clear();
          tx.objectStore("meta").put(newUlid(), "deviceId");
          await done;
          invalidateCache();
        }),
      );
      clearSeenLocalStorage(null);
      notify();
    },
    touch() {
      notify();
    },
    async putPending(body) {
      const classified = classifyStrictEventJson(body, Date.now());
      if (classified.kind === "reject") {
        return "conflict";
      }
      if (classified.kind === "pending") {
        return storePending(classified.id, body);
      }
      const parsed = classified.event;
      const canonical = canonicalEventJson(parsed);
      const result = await lock(WRITE_LOCK, () =>
        withDb(async (db) => {
          const { tx, done } = openTx(db, ["events", "outbound"], "readwrite");
          const row = await readUnknown(tx.objectStore("events"), parsed.id);
          const previous = storedBody(row);
          if (previous !== null && canonicalOrTrimmed(previous) !== canonical) {
            await done;
            return "conflict" as const;
          }
          if (previous === null) {
            tx.objectStore("events").put({ id: parsed.id, body: canonical, state: "pending" });
            tx.objectStore("outbound").put({ id: parsed.id, enqueuedAt: parsed.createdAt });
          }
          await done;
          if (previous === null && hydrated) {
            cachedRows.set(parsed.id, { body: canonical, event: parsed, conflict: false });
            cachedOutboundIds.add(parsed.id);
            snapshotDirty = true;
          }
          return previous === null ? ("added" as const) : ("same" as const);
        }),
      );
      if (result === "added") {
        notify();
      }
      return result;
    },
    async putRemote(body) {
      const classified = classifyStrictEventJson(body, Date.now());
      if (classified.kind === "reject") {
        return "conflict";
      }
      if (classified.kind === "pending") {
        return storePending(classified.id, body);
      }
      const parsed = classified.event;
      const canonical = canonicalEventJson(parsed);
      const result = await lock(WRITE_LOCK, () =>
        withDb(async (db) => {
          const { tx, done } = openTx(db, ["events", "outbound"], "readwrite");
          const row = await readUnknown(tx.objectStore("events"), parsed.id);
          const previous = storedBody(row);
          if (previous !== null && canonicalOrTrimmed(previous) !== canonical) {
            await done;
            return "conflict" as const;
          }
          const keepConflict = isRecord(row) && row.state === "conflict";
          tx.objectStore("events").put({ id: parsed.id, body: canonical, state: keepConflict ? "conflict" : "confirmed" });
          if (!keepConflict) {
            tx.objectStore("outbound").delete(parsed.id);
          }
          await done;
          if (hydrated) {
            cachedRows.set(parsed.id, { body: canonical, event: parsed, conflict: keepConflict });
            if (!keepConflict) {
              cachedOutboundIds.delete(parsed.id);
            }
            snapshotDirty = true;
          }
          return previous === null ? ("added" as const) : ("same" as const);
        }),
      );
      if (result === "added") {
        notify();
      }
      return result;
    },
    async putRemoteBodies(bodies) {
      if (bodies.length === 0) {
        return 0;
      }
      // Vorab-Klassifizierung außerhalb des IDB-Locks hält die Transaktionszeit minimal (wichtig bei 50.000+ Zeilen!)
      const items: (
        | { readonly kind: "known"; readonly event: GameEvent; readonly canonical: string }
        | { readonly kind: "pending"; readonly id: string; readonly body: string }
      )[] = [];
      const ingestNowMs = Date.now();
      for (const rawBody of bodies) {
        if (hydrated) {
          // Schneller Vorab-Check für bereits exakt bekannte kanonische Zeilen im RAM
          const trimmed = rawBody.trim();
          const quickMatch = trimmed.startsWith('{"createdAt":') ? /"id":"([^"]+)"/.exec(trimmed) : null;
          const quickId = quickMatch?.[1];
          if (quickId && !cachedOutboundIds.has(quickId)) {
            const mem = cachedRows.get(quickId);
            if (mem && !mem.conflict && mem.body === trimmed) {
              continue;
            }
          }
        }
        const classified = classifyStrictEventJson(rawBody, ingestNowMs);
        if (classified.kind === "reject") {
          continue;
        }
        if (classified.kind === "pending") {
          items.push({ kind: "pending", id: classified.id, body: rawBody.trim() });
        } else {
          items.push({ kind: "known", event: classified.event, canonical: canonicalEventJson(classified.event) });
        }
      }
      if (items.length === 0) {
        return 0;
      }

      const added = await lock(WRITE_LOCK, () =>
        withDb(async (db) => {
          const { tx, done } = openTx(db, ["events", "outbound", "pending_unknown"], "readwrite");
          const eventsStore = tx.objectStore("events");
          const outboundStore = tx.objectStore("outbound");
          const pendingStore = tx.objectStore("pending_unknown");

          // Ab > 16 Zeilen einmaliger Bulk-Read statt N sequentieller Einzel-Requests
          let existingEvents: Map<string, { body: string; conflict: boolean }> | null = null;
          let existingPending: Map<string, string> | null = null;
          if (items.length > 16) {
            const [allRows, allPending] = await Promise.all([
              requestToPromise(eventsStore.getAll()),
              requestToPromise(pendingStore.getAll()),
            ]);
            existingEvents = new Map();
            if (Array.isArray(allRows)) {
              for (const r of allRows) {
                if (isRecord(r) && typeof r.id === "string" && typeof r.body === "string") {
                  existingEvents.set(r.id, { body: r.body, conflict: r.state === "conflict" });
                }
              }
            }
            existingPending = new Map();
            if (Array.isArray(allPending)) {
              for (const r of allPending) {
                if (isRecord(r) && typeof r.id === "string" && typeof r.body === "string") {
                  existingPending.set(r.id, r.body);
                }
              }
            }
          }

          let count = 0;
          const writtenKnown: { event: GameEvent; canonical: string; conflict: boolean }[] = [];
          for (const item of items) {
            if (item.kind === "pending") {
              const previous =
                existingPending !== null ? (existingPending.get(item.id) ?? null) : storedBody(await readUnknown(pendingStore, item.id));
              if (previous === null) {
                pendingStore.put({ id: item.id, body: item.body });
                existingPending?.set(item.id, item.body);
              }
              continue;
            }
            const parsed = item.event;
            let previous: string | null;
            let keepConflict: boolean;
            if (existingEvents !== null) {
              const found = existingEvents.get(parsed.id);
              previous = found ? found.body : null;
              keepConflict = Boolean(found?.conflict);
            } else {
              const row = await readUnknown(eventsStore, parsed.id);
              previous = storedBody(row);
              keepConflict = isRecord(row) && row.state === "conflict";
            }
            if (previous !== null && canonicalOrTrimmed(previous) !== item.canonical) {
              continue;
            }
            eventsStore.put({ id: parsed.id, body: item.canonical, state: keepConflict ? "conflict" : "confirmed" });
            existingEvents?.set(parsed.id, { body: item.canonical, conflict: keepConflict });
            if (!keepConflict) {
              outboundStore.delete(parsed.id);
            }
            writtenKnown.push({ event: parsed, canonical: item.canonical, conflict: keepConflict });
            if (previous === null) {
              count += 1;
            }
          }
          await done;
          if (hydrated && writtenKnown.length > 0) {
            for (const w of writtenKnown) {
              cachedRows.set(w.event.id, { body: w.canonical, event: w.event, conflict: w.conflict });
              if (!w.conflict) {
                cachedOutboundIds.delete(w.event.id);
              }
            }
            snapshotDirty = true;
          }
          return count;
        }),
      );
      if (added > 0) {
        notify();
      }
      return added;
    },
    async putRemoteBatch(items) {
      if (items.length === 0) {
        return { conflict: false, lastSeq: await this.readCursor() };
      }
      const outcome = await lock(WRITE_LOCK, () =>
        withDb(async (db) => {
          const { tx, done } = openTx(db, ["events", "outbound", "pending_unknown", "meta"], "readwrite");
          const eventsStore = tx.objectStore("events");
          const outboundStore = tx.objectStore("outbound");
          const pendingStore = tx.objectStore("pending_unknown");
          const metaStore = tx.objectStore("meta");
          const rawCursor = await readUnknown(metaStore, META_CURSOR);
          let lastSeq = typeof rawCursor === "number" && Number.isFinite(rawCursor) ? rawCursor : 0;
          let addedAny = false;
          let conflict = false;
          const ingestNowMs = Date.now();
          for (const item of items) {
            const classified = classifyStrictEventJson(item.body, ingestNowMs);
            if (classified.kind === "reject") {
              conflict = true;
              break;
            }
            if (classified.kind === "pending") {
              const trimmed = item.body.trim();
              const row = await readUnknown(pendingStore, classified.id);
              const previous = storedBody(row);
              if (previous !== null && previous.trim() !== trimmed) {
                conflict = true;
                break;
              }
              if (previous === null) {
                pendingStore.put({ id: classified.id, body: trimmed });
              }
            } else {
              const parsed = classified.event;
              const canonical = canonicalEventJson(parsed);
              const row = await readUnknown(eventsStore, parsed.id);
              const previous = storedBody(row);
              if (previous !== null && canonicalOrTrimmed(previous) !== canonical) {
                conflict = true;
                break;
              }
              const keepConflict = isRecord(row) && row.state === "conflict";
              eventsStore.put({ id: parsed.id, body: canonical, state: keepConflict ? "conflict" : "confirmed" });
              if (!keepConflict) {
                outboundStore.delete(parsed.id);
              }
              if (previous === null) {
                addedAny = true;
              }
            }
            if (item.seq > lastSeq) {
              lastSeq = item.seq;
            }
          }
          metaStore.put(lastSeq, META_CURSOR);
          await done;
          invalidateCache();
          return { conflict, lastSeq, addedAny };
        }),
      );
      if (outcome.addedAny) {
        notify();
      }
      return { conflict: outcome.conflict, lastSeq: outcome.lastSeq };
    },
    async readMetaNumber(key) {
      return withDb((db) =>
        runReadonlyTx(db, "meta", async (tx) => {
          const value = await readUnknown(tx.objectStore("meta"), key);
          return typeof value === "number" && Number.isFinite(value) ? value : null;
        }),
      );
    },
    async readMetaText(key) {
      return withDb((db) =>
        runReadonlyTx(db, "meta", async (tx) => {
          const value = await readUnknown(tx.objectStore("meta"), key);
          return typeof value === "string" ? value : null;
        }),
      );
    },
    async readMetaAndTokens(metaKeys, tokenKeys) {
      return withDb((db) =>
        runReadonlyTx(db, ["meta", "tokens"], async (tx) => {
          const metaStore = tx.objectStore("meta");
          const tokenStore = tx.objectStore("tokens");
          const [metaVals, tokenVals] = await Promise.all([
            Promise.all(metaKeys.map((key) => readUnknown(metaStore, key))),
            Promise.all(tokenKeys.map((key) => readUnknown(tokenStore, key))),
          ]);
          const meta: Record<string, unknown> = {};
          for (let i = 0; i < metaKeys.length; i += 1) {
            const k = metaKeys[i];
            if (k !== undefined) {
              meta[k] = metaVals[i];
            }
          }
          const tokens: Record<string, string> = {};
          for (let i = 0; i < tokenKeys.length; i += 1) {
            const k = tokenKeys[i];
            if (k !== undefined) {
              tokens[k] = text(tokenVals[i]) ?? "";
            }
          }
          return { meta, tokens };
        }),
      );
    },
    async writeMeta(entries) {
      await lock(WRITE_LOCK, () =>
        withDb(async (db) => {
          const { tx, done } = openTx(db, "meta", "readwrite");
          for (const [key, value] of entries) {
            tx.objectStore("meta").put(value, key);
          }
          await done;
        }),
      );
    },
    async exportJson() {
      await ensureHydrated();
      rebuildFrozenCache();
      const validBodies = frozenBodies.filter((body) => parseEventJson(body)?.schemaVersion === 1);
      return `[${validBodies.join(",")}]`;
    },
    runSync(task) {
      return lock(SYNC_LOCK, task);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    releaseDb() {
      clearHiddenTimer();
      releaseWhenIdle = false;
      invalidateCache();
      releaseIdleDb();
    },
    close() {
      closed = true;
      clearHiddenTimer();
      releaseWhenIdle = false;
      if (hasWindow && typeof window.removeEventListener === "function") {
        window.removeEventListener("pagehide", onPageHide);
      }
      if (hasDocument && typeof document.removeEventListener === "function") {
        document.removeEventListener("freeze", onFreeze);
        document.removeEventListener("resume", onResume);
        document.removeEventListener("visibilitychange", onVisibilityChange);
      }
      invalidateCache();
      if (cachedDb !== null) {
        cachedDb.close();
        cachedDb = null;
      }
      channel.close();
      listeners.clear();
    },
  };
}

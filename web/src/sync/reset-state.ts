import { CHARM_IDS, KNOWN_PASSIVE_SKILL_IDS, KNOWN_SKILL_IDS, classifyStrictEventJson, isFamilyId, isUlid, parseStrictEventJson, type GameEvent } from "../engine";
import { decodeUlidTime } from "../engine/ulid";
import { EVENT_TYPES } from "./protocol";

export { decodeUlidTime };

/**
 * Monotoner Reset- & Wiederherstellungs-Zustand (CRDT Join-Semilattice) für Google-Drive-Sync.
 *
 * Warum kein einzelnes `(epoch, scope)`-Paar?
 * Ein einzelnes Paar verliert frühere Resets, sobald später eine andere Person zurückgesetzt wird:
 * z. B. Reset(Alle, T1) gefolgt von Reset(Held2, T2) überschrieb den Schutz für Held3:
 * ein Offline-Gerät konnte danach Held3s alte Vor-T1-Events als Zombies zurück in Drive schreiben!
 *
 * Mit `ResetState` gilt innerhalb einer Generation `gen` für jedes Mitglied dauerhaft:
 *   cutoff(person) = max(all, persons[person] ?? 0)
 * Bei einer expliziten Backup-Wiederherstellung erhöht sich `gen` monoton (`gen + 1`) und sperrt das
 * Fehlerfenster `[backupMaxMs + 1, restoreAt)`, sodass weder ein versehentlicher Reset aus der alten
 * Generation noch fehlerhafte Zwischen-Events den wiederhergestellten Backup-Stand überschreiben.
 */
export type VoidWindow = {
  readonly fromMs: number;
  readonly toMs: number;
};

export type ResetState = {
  /** Globaler Reset-Cut (alle Personen) in Epochen-Millisekunden. 0 = kein globaler Reset. */
  readonly all: number;
  /** Pro-Person Reset-Cuts in Epochen-Millisekunden (immer strikt > `all`). */
  readonly persons: Readonly<Record<string, number>>;
  /** Monotone Backup-Wiederherstellungs-Generation (nur gesetzt wenn > 0). */
  readonly gen?: number;
  /** Zeitstempel der Backup-Wiederherstellung als deterministischer Tie-Breaker (nur gesetzt wenn > 0). */
  readonly restoreAt?: number;
  /** Gesperrte Zeitfenster `[fromMs, toMs)` zwischen Backup-Stand und Wiederherstellung. */
  readonly voidWindows?: readonly VoidWindow[];
  /** Zeitstempel des letzten Komplett-Neustarts inkl. restloser Bereinigung aller lokalen & Cloud-Sicherungen. */
  readonly cleanBackupsAt?: number;
};

export const EMPTY_RESET_STATE: ResetState = { all: 0, persons: {} };

const FORBIDDEN_KEYS = new Set(["all", "__proto__", "constructor", "prototype"]);
const ISO_TS_RE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]{1,3})?Z$/;
const FUTURE_TYPE_RE = /^[A-Z][A-Za-z0-9]{2,31}$/;
const ENVELOPE_KEYS = ["createdAt", "deviceId", "id", "localDate", "payload", "personId", "schemaVersion", "type"];

function hasOwn(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function nonNegativeInt(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return 0;
  }
  const truncated = Math.trunc(value);
  return truncated > Number.MAX_SAFE_INTEGER ? Number.MAX_SAFE_INTEGER : truncated;
}

function normalizeVoidWindows(raw: unknown): VoidWindow[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const valid: VoidWindow[] = [];
  for (const entry of raw) {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
      continue;
    }
    const rec = entry as Record<string, unknown>;
    const fromMs = nonNegativeInt(rec.fromMs);
    const toMs = nonNegativeInt(rec.toMs);
    if (fromMs > 0 && toMs > fromMs) {
      valid.push({ fromMs, toMs });
    }
  }
  if (valid.length <= 1) {
    return valid;
  }
  valid.sort((a, b) => a.fromMs - b.fromMs || a.toMs - b.toMs);
  const merged: VoidWindow[] = [];
  for (const win of valid) {
    const prev = merged[merged.length - 1];
    if (prev && win.fromMs <= prev.toMs) {
      merged[merged.length - 1] = { fromMs: prev.fromMs, toMs: Math.max(prev.toMs, win.toMs) };
    } else {
      merged.push(win);
    }
  }
  return merged;
}

/** Normalisiert ein beliebiges Objekt zu einem kanonischen `ResetState` (sortierte Schlüssel, Prototyp-sicher). */
export function normalizeResetState(raw: unknown): ResetState {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return EMPTY_RESET_STATE;
  }
  const rec = raw as Record<string, unknown>;
  const all = nonNegativeInt(hasOwn(rec, "all") ? rec.all : 0);
  const gen = nonNegativeInt(hasOwn(rec, "gen") ? rec.gen : 0);
  const restoreAt = gen > 0 ? nonNegativeInt(hasOwn(rec, "restoreAt") ? rec.restoreAt : 0) : 0;
  const voidWindows = gen > 0 ? normalizeVoidWindows(hasOwn(rec, "voidWindows") ? rec.voidWindows : undefined) : [];
  const cleanBackupsAt = nonNegativeInt(hasOwn(rec, "cleanBackupsAt") ? rec.cleanBackupsAt : 0);
  const persons: Record<string, number> = Object.create(null) as Record<string, number>;
  const outPersons: Record<string, number> = {};
  if (hasOwn(rec, "persons") && typeof rec.persons === "object" && rec.persons !== null && !Array.isArray(rec.persons)) {
    const pRec = rec.persons as Record<string, unknown>;
    const keys = Object.keys(pRec).sort();
    for (const key of keys) {
      if (key.length === 0 || FORBIDDEN_KEYS.has(key) || !isFamilyId(key)) {
        continue;
      }
      const cut = nonNegativeInt(pRec[key]);
      if (cut > all) {
        persons[key] = cut;
      }
    }
    for (const key of Object.keys(persons)) {
      outPersons[key] = persons[key] ?? 0;
    }
  }
  if (gen > 0) {
    return {
      all,
      persons: outPersons,
      gen,
      ...(restoreAt > 0 ? { restoreAt } : {}),
      ...(voidWindows.length > 0 ? { voidWindows } : {}),
      ...(cleanBackupsAt > 0 ? { cleanBackupsAt } : {}),
    };
  }
  return {
    all,
    persons: outPersons,
    ...(cleanBackupsAt > 0 ? { cleanBackupsAt } : {}),
  };
}

/** Konvertiert ein altes `(epoch, scope)`-Paar verlustfrei in einen `ResetState`. */
export function resetStateFromLegacy(epoch: number, scope: string): ResetState {
  const cut = nonNegativeInt(epoch);
  if (cut <= 0) {
    return EMPTY_RESET_STATE;
  }
  if (!scope || scope === "all" || FORBIDDEN_KEYS.has(scope) || !isFamilyId(scope)) {
    return { all: cut, persons: {} };
  }
  return { all: 0, persons: { [scope]: cut } };
}

function compareGlobalEpoch(left: ResetState, right: ResetState): number {
  const lt = Math.max(left.all, left.restoreAt ?? 0);
  const rt = Math.max(right.all, right.restoreAt ?? 0);
  if (lt !== rt) {
    return lt > rt ? 1 : -1;
  }
  const lg = left.gen ?? 0;
  const rg = right.gen ?? 0;
  if (lg !== rg) {
    return lg > rg ? 1 : -1;
  }
  const lr = left.restoreAt ?? 0;
  const rr = right.restoreAt ?? 0;
  if (lr !== rr) {
    return lr > rr ? 1 : -1;
  }
  if (left.all !== right.all) {
    return left.all > right.all ? 1 : -1;
  }
  return 0;
}

/**
 * Zeitstempel- + generationsgeordnetes Join-Semilattice zweier `ResetState`s (kommutativ, assoziativ, idempotent):
 * - Ein zeitlich neuerer globaler Eingriff (`max(all, restoreAt)`) gewinnt IMMER gegen ältere Stände — auch wenn ein
 *   anderes Gerät noch eine alte Backup-Generation (`gen > 0`) im Cache hatte!
 * - Bei identischem globalem Zeitstempel entscheidet `(gen, restoreAt, all)`.
 * - `cleanBackupsAt` wächst monoton über alle Geräte (`max`), sodass ein Komplett-Reset alte Sicherungen überall aufräumt.
 */
export function mergeResetStates(leftRaw: ResetState, rightRaw: ResetState): ResetState {
  const left = normalizeResetState(leftRaw);
  const right = normalizeResetState(rightRaw);
  const cleanBackupsAt = Math.max(left.cleanBackupsAt ?? 0, right.cleanBackupsAt ?? 0);
  const cmp = compareGlobalEpoch(left, right);
  if (cmp !== 0) {
    const winner = cmp > 0 ? left : right;
    const loser = cmp > 0 ? right : left;
    const winTs = Math.max(winner.all, winner.restoreAt ?? 0);
    const mergedPersons: Record<string, number> = { ...winner.persons };
    for (const key of Object.keys(loser.persons)) {
      const lv = loser.persons[key] ?? 0;
      if (lv > winTs && lv > (mergedPersons[key] ?? 0)) {
        mergedPersons[key] = lv;
      }
    }
    return normalizeResetState({
      ...winner,
      persons: mergedPersons,
      ...(cleanBackupsAt > 0 ? { cleanBackupsAt } : {}),
    });
  }
  const lg = left.gen ?? 0;
  const lr = left.restoreAt ?? 0;
  const all = Math.max(left.all, right.all);
  const keys = [...new Set([...Object.keys(left.persons), ...Object.keys(right.persons)])].sort();
  const persons: Record<string, number> = {};
  for (const key of keys) {
    if (key.length === 0 || FORBIDDEN_KEYS.has(key) || !isFamilyId(key)) {
      continue;
    }
    const lv = hasOwn(left.persons, key) ? (left.persons[key] ?? 0) : 0;
    const rv = hasOwn(right.persons, key) ? (right.persons[key] ?? 0) : 0;
    const cut = Math.max(nonNegativeInt(lv), nonNegativeInt(rv));
    if (cut > all) {
      persons[key] = cut;
    }
  }
  if (lg > 0) {
    const voidWindows = normalizeVoidWindows([...(left.voidWindows ?? []), ...(right.voidWindows ?? [])]);
    return {
      all,
      persons,
      gen: lg,
      ...(lr > 0 ? { restoreAt: lr } : {}),
      ...(voidWindows.length > 0 ? { voidWindows } : {}),
      ...(cleanBackupsAt > 0 ? { cleanBackupsAt } : {}),
    };
  }
  return {
    all,
    persons,
    ...(cleanBackupsAt > 0 ? { cleanBackupsAt } : {}),
  };
}

/** Effektiver Reset-Cut für eine konkrete Person (Prototyp-sicher). */
export function cutoffForPerson(state: ResetState, personId: string): number {
  const all = nonNegativeInt(state.all);
  if (typeof personId !== "string" || FORBIDDEN_KEYS.has(personId) || !hasOwn(state.persons, personId)) {
    return all;
  }
  return Math.max(all, nonNegativeInt(state.persons[personId]));
}

/** Höchster aktiver Zeitstempel im Reset-Zustand (inkl. `restoreAt` und `voidWindows`). */
export function maxResetEpoch(state: ResetState): number {
  let max = nonNegativeInt(state.all);
  for (const key of Object.keys(state.persons)) {
    if (!FORBIDDEN_KEYS.has(key)) {
      const val = nonNegativeInt(state.persons[key]);
      if (val > max) {
        max = val;
      }
    }
  }
  if ((state.restoreAt ?? 0) > max) {
    max = nonNegativeInt(state.restoreAt);
  }
  if ((state.cleanBackupsAt ?? 0) > max) {
    max = nonNegativeInt(state.cleanBackupsAt);
  }
  for (const win of state.voidWindows ?? []) {
    if (win.toMs > max) {
      max = win.toMs;
    }
  }
  return max;
}

export function hasResetState(state: ResetState): boolean {
  return (state.gen ?? 0) > 0 || maxResetEpoch(state) > 0;
}

/**
 * Abwärtskompatibles `(epoch, scope)`-Paar für ältere Clients (`< 0.29.0`) und Legacy-Metafelder.
 * Sobald mehr als ein Reset aktiv ist (z. B. `All` + Einzelperson oder 2 Einzelpersonen) oder eine
 * Wiederherstellungs-Generation vorliegt, fällt `scope` konservativ auf `"all"` zurück, damit ein
 * Legacy-Client niemals frühere Personen-Cuts aus dem Header verliert.
 */
export function legacyScopeOf(state: ResetState): { readonly epoch: number; readonly scope: string } {
  const max = maxResetEpoch(state);
  if (max <= 0) {
    return { epoch: 0, scope: "all" };
  }
  const personKeys = Object.keys(state.persons).filter((k) => !FORBIDDEN_KEYS.has(k));
  if ((state.gen ?? 0) > 0 || state.all >= max || (state.all > 0 && personKeys.length > 0) || personKeys.length > 1) {
    return { epoch: max, scope: "all" };
  }
  const onlyPerson = personKeys[0];
  if (onlyPerson !== undefined) {
    return { epoch: nonNegativeInt(state.persons[onlyPerson]), scope: onlyPerson };
  }
  return { epoch: max, scope: "all" };
}

export function equalResetStates(leftRaw: ResetState, rightRaw: ResetState): boolean {
  const left = normalizeResetState(leftRaw);
  const right = normalizeResetState(rightRaw);
  if (
    left.all !== right.all ||
    (left.gen ?? 0) !== (right.gen ?? 0) ||
    (left.restoreAt ?? 0) !== (right.restoreAt ?? 0) ||
    (left.cleanBackupsAt ?? 0) !== (right.cleanBackupsAt ?? 0)
  ) {
    return false;
  }
  const lw = left.voidWindows ?? [];
  const rw = right.voidWindows ?? [];
  if (lw.length !== rw.length) {
    return false;
  }
  for (let i = 0; i < lw.length; i += 1) {
    if (lw[i]?.fromMs !== rw[i]?.fromMs || lw[i]?.toMs !== rw[i]?.toMs) {
      return false;
    }
  }
  const leftKeys = Object.keys(left.persons);
  const rightKeys = Object.keys(right.persons);
  if (leftKeys.length !== rightKeys.length) {
    return false;
  }
  for (const key of leftKeys) {
    if (left.persons[key] !== right.persons[key]) {
      return false;
    }
  }
  return true;
}

/**
 * Bestimmt, für welche Personen `next` einen neueren Reset (oder eine neuere Backup-Generation) als `local` enthält.
 * Für diese Personen MÜSSEN alle bisherigen lokalen Fortschritts-Events unabhängig vom lokalen Zeitstempel verworfen werden.
 */
export function advancedPersons(localRaw: ResetState, nextRaw: ResetState): "all" | string[] {
  const local = normalizeResetState(localRaw);
  const next = normalizeResetState(nextRaw);
  const lg = local.gen ?? 0;
  const rg = next.gen ?? 0;
  const localGlobalTs = Math.max(local.all, local.restoreAt ?? 0);
  const nextGlobalTs = Math.max(next.all, next.restoreAt ?? 0);
  if ((next.cleanBackupsAt ?? 0) > (local.cleanBackupsAt ?? 0) && (next.cleanBackupsAt ?? 0) > localGlobalTs) {
    return "all";
  }
  if (nextGlobalTs > localGlobalTs) {
    return "all";
  }
  if (nextGlobalTs < localGlobalTs) {
    return [];
  }
  if (rg > lg) {
    return "all";
  }
  if (rg < lg) {
    return [];
  }
  const advanced: string[] = [];
  for (const person of Object.keys(next.persons)) {
    if (cutoffForPerson(next, person) > cutoffForPerson(local, person)) {
      advanced.push(person);
    }
  }
  return advanced;
}

/** Wendet einen neuen Admin-Reset (`"all"` oder `personId`) monoton an (optional mit `cleanBackups` für Komplett-Neustart). */
export function applyResetToState(
  currentRaw: ResetState,
  scope: string,
  cutoffMs: number,
  options?: { readonly cleanBackups?: boolean },
): ResetState {
  const current = normalizeResetState(currentRaw);
  const cut = nonNegativeInt(cutoffMs);
  if (cut <= 0) {
    return current;
  }
  const nextCleanBackupsAt = options?.cleanBackups ? Math.max(cut, current.cleanBackupsAt ?? 0) : (current.cleanBackupsAt ?? 0);
  if (!scope || scope === "all" || FORBIDDEN_KEYS.has(scope) || !isFamilyId(scope)) {
    const nextGen = (current.gen ?? 0) > 0 ? (current.gen ?? 0) + 1 : 0;
    return mergeResetStates(current, {
      all: cut,
      persons: {},
      ...(nextGen > 0 ? { gen: nextGen } : {}),
      ...(nextCleanBackupsAt > 0 ? { cleanBackupsAt: nextCleanBackupsAt } : {}),
    });
  }
  const genMeta =
    (current.gen ?? 0) > 0
      ? {
          gen: current.gen,
          ...(current.restoreAt ? { restoreAt: current.restoreAt } : {}),
          ...(current.voidWindows ? { voidWindows: current.voidWindows } : {}),
        }
      : {};
  return mergeResetStates(current, {
    all: 0,
    persons: { [scope]: cut },
    ...genMeta,
    ...(nextCleanBackupsAt > 0 ? { cleanBackupsAt: nextCleanBackupsAt } : {}),
  });
}

/**
 * Erzeugt einen neuen `ResetState` für eine explizite Backup-Wiederherstellung:
 * Erhöht `gen` strikt über `current` und `backupState` und sperrt das Zwischenfenster `(backupMaxMs, restoreAtMs)`.
 */
export function applyRestoreToState(
  currentRaw: ResetState,
  backupRaw: ResetState,
  backupMaxMs: number,
  restoreAtMs: number,
): ResetState {
  const current = normalizeResetState(currentRaw);
  const backup = normalizeResetState(backupRaw);
  const nextGen = Math.max(current.gen ?? 0, backup.gen ?? 0) + 1;
  const safeBackupMax = nonNegativeInt(backupMaxMs);
  const safeRestoreAt = Math.max(nonNegativeInt(restoreAtMs), safeBackupMax + 1, maxResetEpoch(current) + 1);
  const windows: VoidWindow[] = [...(backup.voidWindows ?? [])];
  const voidFrom = safeBackupMax + 1;
  if (safeRestoreAt > voidFrom) {
    windows.push({ fromMs: voidFrom, toMs: safeRestoreAt });
  }
  const cleanBackupsAt = Math.max(current.cleanBackupsAt ?? 0, backup.cleanBackupsAt ?? 0);
  return normalizeResetState({
    all: backup.all,
    persons: backup.persons,
    gen: nextGen,
    restoreAt: safeRestoreAt,
    voidWindows: windows,
    ...(cleanBackupsAt > 0 ? { cleanBackupsAt } : {}),
  });
}

export function serializeResetState(state: ResetState): string {
  const normalized = normalizeResetState(state);
  const payload: Record<string, unknown> = {
    all: normalized.all,
    persons: normalized.persons,
  };
  if ((normalized.gen ?? 0) > 0) {
    payload.gen = normalized.gen;
    if ((normalized.restoreAt ?? 0) > 0) {
      payload.restoreAt = normalized.restoreAt;
    }
    if (normalized.voidWindows && normalized.voidWindows.length > 0) {
      payload.voidWindows = normalized.voidWindows;
    }
  }
  if ((normalized.cleanBackupsAt ?? 0) > 0) {
    payload.cleanBackupsAt = normalized.cleanBackupsAt;
  }
  return JSON.stringify(payload);
}

export function parseResetStateJson(raw: string | null): ResetState {
  if (!raw || raw.trim().length === 0) {
    return EMPTY_RESET_STATE;
  }
  try {
    return normalizeResetState(JSON.parse(raw) as unknown);
  } catch {
    return EMPTY_RESET_STATE;
  }
}

function keepTimestampForResets(personId: string, isMemberEvent: boolean, createdMs: number, state: ResetState): boolean {
  if (isMemberEvent) {
    return true;
  }
  if (!Number.isFinite(createdMs)) {
    return !hasResetState(state);
  }
  for (const win of state.voidWindows ?? []) {
    if (createdMs >= win.fromMs && createdMs < win.toMs) {
      return false;
    }
  }
  const cut = cutoffForPerson(state, personId);
  if (cut <= 0) {
    return true;
  }
  return createdMs >= cut;
}

/** Prüft, ob ein Event nach den aktiven Reset-Grenzen behalten werden darf (Gruppe überlebt immer). */
export function keepEventForResets(event: GameEvent, state: ResetState): boolean {
  const isMember = event.payload.type === "MemberAdded" || event.payload.type === "MemberUpdated";
  if (isMember) {
    return true;
  }
  if (!hasResetState(state)) {
    return true;
  }
  return keepTimestampForResets(event.personId, false, Date.parse(event.createdAt), state);
}

export type DriveLineClassification =
  | {
      readonly kind: "known";
      readonly event: GameEvent;
      readonly id: string;
      readonly personId: string;
      readonly createdMs: number;
      readonly isMember: boolean;
    }
  | {
      readonly kind: "pending";
      readonly id: string;
      readonly personId: string;
      readonly createdMs: number;
      readonly isMember: boolean;
      readonly raw: string;
    }
  | {
      readonly kind: "future";
      readonly id: string;
      readonly personId: string;
      readonly createdMs: number;
      readonly isMember: boolean;
      readonly schemaVersion: number;
      readonly type: string;
      readonly raw: string;
    }
  | { readonly kind: "invalid" };

function hasExactEnvelopeKeys(rec: Record<string, unknown>): boolean {
  const keys = Object.keys(rec);
  if (keys.length !== ENVELOPE_KEYS.length) {
    return false;
  }
  return ENVELOPE_KEYS.every((k) => hasOwn(rec, k));
}

const FORWARD_SLUG_RE = /^[a-z][a-zA-Z0-9_-]{1,31}$/;
const FORWARD_CHARM_SOURCE_RE = /^[a-z][a-z0-9-]{1,31}$/;
const KNOWN_CHARM_ID_SET = new Set<string>(CHARM_IDS);
const FORWARD_WEEK_RE = /^\d{4}-W(?:0[1-9]|[1-4]\d|5[0-3])$/;

function hasExactKeys(obj: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Object.keys(obj);
  return actual.length === keys.length && keys.every((k) => hasOwn(obj, k));
}

function isForwardInt(val: unknown, min: number, max: number): boolean {
  return typeof val === "number" && Number.isInteger(val) && val >= min && val <= max;
}

function hasUniqueNonNullSlots(slots: readonly unknown[]): boolean {
  const seen = new Set<string>();
  for (const s of slots) {
    if (s === null) continue;
    if (typeof s !== "string" || !FORWARD_SLUG_RE.test(s) || seen.has(s)) {
      return false;
    }
    seen.add(s);
  }
  return true;
}

function validCalendarDate(ymd: string): boolean {
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(ymd)) {
    return false;
  }
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

const MAX_FUTURE_EVENT_BYTES = 4096;
const utf8Len = typeof TextEncoder !== "undefined" ? (s: string) => new TextEncoder().encode(s).length : (s: string) => s.length;

/** Erkennt strukturell gültige V1-Ereignisse mit neuer Enum-ID (z. B. neuer Wochenboss/Begleiter/Skill eines neueren Clients). */
function isForwardEnumV1(type: string, rawPayload: unknown): boolean {
  if (typeof rawPayload !== "object" || rawPayload === null || Array.isArray(rawPayload)) {
    return false;
  }
  const p = rawPayload as Record<string, unknown>;
  switch (type) {
    case "BossAttacked":
      return (
        hasExactKeys(p, ["bossId", "weekKey", "damage", "durationS", "goldDelta"]) &&
        typeof p.bossId === "string" &&
        FORWARD_SLUG_RE.test(p.bossId) &&
        typeof p.weekKey === "string" &&
        FORWARD_WEEK_RE.test(p.weekKey) &&
        isForwardInt(p.damage, 1, 10_000_000) &&
        isForwardInt(p.durationS, 1, 60) &&
        isForwardInt(p.goldDelta, 0, 40_821)
      );
    case "CompanionChosen":
      return (
        hasExactKeys(p, ["companionId"]) &&
        typeof p.companionId === "string" &&
        FORWARD_SLUG_RE.test(p.companionId)
      );
    case "CompanionSkillUpgraded":
      return (
        hasExactKeys(p, ["companionId", "skillId", "toLevel", "goldSpent"]) &&
        typeof p.companionId === "string" &&
        FORWARD_SLUG_RE.test(p.companionId) &&
        typeof p.skillId === "string" &&
        FORWARD_SLUG_RE.test(p.skillId) &&
        isForwardInt(p.toLevel, 1, 50) &&
        isForwardInt(p.goldSpent, 0, 1_000_000)
      );
    case "CompanionSkillSelected":
      return (
        hasExactKeys(p, ["companionId", "row", "skillId"]) &&
        typeof p.companionId === "string" &&
        FORWARD_SLUG_RE.test(p.companionId) &&
        (p.skillId === null || (typeof p.skillId === "string" && FORWARD_SLUG_RE.test(p.skillId))) &&
        isForwardInt(p.row, 1, 10)
      );
    case "SkillUnlocked":
      return (
        hasExactKeys(p, ["skillId", "goldSpent"]) &&
        typeof p.skillId === "string" &&
        FORWARD_SLUG_RE.test(p.skillId) &&
        !KNOWN_SKILL_IDS.has(p.skillId) &&
        isForwardInt(p.goldSpent, 0, 1_000_000)
      );
    case "SkillUpgraded":
      return (
        hasExactKeys(p, ["skillId", "toLevel", "goldSpent"]) &&
        typeof p.skillId === "string" &&
        FORWARD_SLUG_RE.test(p.skillId) &&
        !KNOWN_SKILL_IDS.has(p.skillId) &&
        isForwardInt(p.toLevel, 2, 100) &&
        isForwardInt(p.goldSpent, 0, 1_000_000)
      );
    case "SkillLoadoutChosen":
    case "SkillLoadoutSet":
      return (
        hasExactKeys(p, ["slots"]) &&
        Array.isArray(p.slots) &&
        p.slots.length === 4 &&
        hasUniqueNonNullSlots(p.slots) &&
        p.slots.some((s) => typeof s === "string" && !KNOWN_SKILL_IDS.has(s))
      );
    case "PassiveLoadoutChosen":
      return (
        hasExactKeys(p, ["slots"]) &&
        Array.isArray(p.slots) &&
        p.slots.length === 2 &&
        hasUniqueNonNullSlots(p.slots) &&
        !p.slots.some((s) => typeof s === "string" && KNOWN_SKILL_IDS.has(s) && !KNOWN_PASSIVE_SKILL_IDS.has(s)) &&
        p.slots.some((s) => typeof s === "string" && !KNOWN_SKILL_IDS.has(s))
      );
    case "CharmAwarded":
      return (
        hasExactKeys(p, ["charmId", "source", "year"]) &&
        typeof p.charmId === "string" &&
        FORWARD_SLUG_RE.test(p.charmId) &&
        !KNOWN_CHARM_ID_SET.has(p.charmId) &&
        typeof p.source === "string" &&
        FORWARD_CHARM_SOURCE_RE.test(p.source) &&
        isForwardInt(p.year, 2026, 2200)
      );
    case "CharmEquipped":
      return (
        hasExactKeys(p, ["charmId"]) &&
        typeof p.charmId === "string" &&
        FORWARD_SLUG_RE.test(p.charmId) &&
        !KNOWN_CHARM_ID_SET.has(p.charmId)
      );
    default:
      return false;
  }
}

/**
 * Klassifiziert eine JSONL-Zeile abwärts- UND aufwärtskompatibel:
 * - `known`: Gültiges bekanntes `GameEvent`.
 * - `pending`: Unbekannte Sportübung (`pending_unknown`), die von älteren Clients bewahrt werden MUSS.
 * - `future`: Gültige Event-Hülle aus einer neueren App-Version (`schemaVersion > 1` oder neuer Event-Typ) — niemals löschen!
 * - `invalid`: Korrupte / unlesbare Zeile.
 */
export function classifyDriveLine(rawLine: string, nowMs?: number): DriveLineClassification {
  const line = rawLine.trim();
  if (line.length === 0) {
    return { kind: "invalid" };
  }
  const ev = parseStrictEventJson(line, nowMs);
  if (ev) {
    if (ev.schemaVersion === 1) {
      return {
        kind: "known",
        event: ev,
        id: ev.id,
        personId: ev.personId,
        createdMs: Date.parse(ev.createdAt),
        isMember: ev.payload.type === "MemberAdded" || ev.payload.type === "MemberUpdated",
      };
    }
    if (ev.schemaVersion < 1) {
      return { kind: "invalid" };
    }
    // schemaVersion > 1 fällt durch in die Future-Envelope-Prüfung weiter unten
  }
  const classified = classifyStrictEventJson(line, nowMs);
  if (classified.kind === "pending") {
    try {
      const parsed = JSON.parse(line) as Record<string, unknown>;
      const personId = typeof parsed.personId === "string" ? parsed.personId : "";
      const createdAt = typeof parsed.createdAt === "string" ? parsed.createdAt : "";
      return {
        kind: "pending",
        id: classified.id,
        personId,
        createdMs: Date.parse(createdAt),
        isMember: false,
        raw: line,
      };
    } catch {
      return { kind: "invalid" };
    }
  }
  try {
    const parsed = JSON.parse(line) as unknown;
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return { kind: "invalid" };
    }
    const rec = parsed as Record<string, unknown>;
    if (!hasExactEnvelopeKeys(rec)) {
      return { kind: "invalid" };
    }
    const id = typeof rec.id === "string" ? rec.id : "";
    const personId = typeof rec.personId === "string" ? rec.personId : "";
    const deviceId = typeof rec.deviceId === "string" ? rec.deviceId : "";
    const createdAt = typeof rec.createdAt === "string" ? rec.createdAt : "";
    const localDate = typeof rec.localDate === "string" ? rec.localDate : "";
    const schemaVersion = typeof rec.schemaVersion === "number" && Number.isInteger(rec.schemaVersion) ? rec.schemaVersion : 0;
    const type = typeof rec.type === "string" ? rec.type : "";
    if (
      !isUlid(id) ||
      !isFamilyId(personId) ||
      deviceId.trim().length === 0 ||
      deviceId.length > 64 ||
      !ISO_TS_RE.test(createdAt) ||
      !validCalendarDate(localDate) ||
      utf8Len(line) > MAX_FUTURE_EVENT_BYTES ||
      schemaVersion < 1 ||
      !FUTURE_TYPE_RE.test(type) ||
      typeof rec.payload !== "object" ||
      rec.payload === null ||
      Array.isArray(rec.payload)
    ) {
      return { kind: "invalid" };
    }
    if (schemaVersion > 1 || !EVENT_TYPES.has(type) || isForwardEnumV1(type, rec.payload)) {
      return {
        kind: "future",
        id,
        personId,
        createdMs: Date.parse(createdAt),
        isMember: type === "MemberAdded" || type === "MemberUpdated",
        schemaVersion,
        type,
        raw: line,
      };
    }
  } catch {
    // invalid JSON
  }
  return { kind: "invalid" };
}

/** Prüft eine rohe JSONL-Zeile gegen alle aktiven Reset-Grenzen (bewahrt `pending`- und `future`-Events!). */
export function keepLineForResets(line: string, state: ResetState, nowMs?: number): boolean {
  const info = classifyDriveLine(line, nowMs);
  if (info.kind === "invalid") {
    return false;
  }
  if (!hasResetState(state)) {
    return true;
  }
  if (info.kind === "known") {
    return keepEventForResets(info.event, state);
  }
  return keepTimestampForResets(info.personId, info.isMember, info.createdMs, state);
}

/**
 * Ermittelt den höchsten Event-Zeitstempel (max aus `createdAt` und gültiger ULID-Zeit) aller vom Reset betroffenen Events.
 * Stellt sicher, dass selbst Events von Geräten mit vorgehender Uhr beim Reset restlos unterhalb von `nextCut` liegen.
 */
export function maxAffectedEventMs(lines: readonly string[], scope: string): number {
  let maxMs = 0;
  for (const raw of lines) {
    const info = classifyDriveLine(raw);
    if (info.kind === "invalid" || info.isMember) {
      continue;
    }
    if (scope !== "all" && info.personId !== scope) {
      continue;
    }
    if (Number.isFinite(info.createdMs) && info.createdMs > maxMs) {
      maxMs = info.createdMs;
    }
    const ulidMs = decodeUlidTime(info.id);
    if (Number.isFinite(ulidMs) && ulidMs > maxMs) {
      maxMs = ulidMs;
    }
  }
  return maxMs;
}

/** Höchster `createdAt`-Zeitstempel bereits vorhandener Events einer Person (für strikt monotone Nach-Reset-Folge-Events). */
export function maxPersonCreatedMs(events: readonly GameEvent[], personId: string): number {
  let maxMs = 0;
  for (const ev of events) {
    if (ev.personId !== personId) {
      continue;
    }
    const ms = Date.parse(ev.createdAt);
    if (Number.isFinite(ms) && ms > maxMs) {
      maxMs = ms;
    }
  }
  return maxMs;
}

/**
 * Stellt sicher, dass neu erzeugte Events nach einem Reset (oder bei nachgehender Uhr) niemals
 * vor dem aktiven Reset-Cut liegen UND gegenüber bestehenden Events der Person strikt monoton steigen
 * (keine `cut + 1`-Sortierkollisionen bei Mehrfachklicks / `onUnlock` + `onLoadout`).
 */
export function safeEventNowMs(nowMs: number, state: ResetState, personId: string, minAfterMs = 0): number {
  const cut = cutoffForPerson(state, personId);
  const restoreAt = nonNegativeInt(state.restoreAt);
  let maxVoidEnd = 0;
  for (const win of state.voidWindows ?? []) {
    if (win.toMs > maxVoidEnd) {
      maxVoidEnd = win.toMs;
    }
  }
  const resetFloor = Math.max(cut > 0 ? cut + 1 : 0, restoreAt > 0 ? restoreAt + 1 : 0, maxVoidEnd);
  const seqFloor = minAfterMs > 0 && nowMs <= minAfterMs ? minAfterMs + 1 : 0;
  return Math.max(nowMs, resetFloor, seqFloor);
}

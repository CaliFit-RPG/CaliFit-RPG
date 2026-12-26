import { isPerson } from "./constants";
import { isRecord } from "./http";

type VoidWindow = {
  readonly fromMs: number;
  readonly toMs: number;
};

export type ResetState = {
  readonly all: number;
  readonly persons: Readonly<Record<string, number>>;
  readonly gen?: number;
  readonly restoreAt?: number;
  readonly voidWindows?: readonly VoidWindow[];
  readonly cleanBackupsAt?: number;
};

export const EMPTY_RESET_STATE: ResetState = { all: 0, persons: {} };

const FORBIDDEN_KEYS = new Set(["all", "__proto__", "constructor", "prototype"]);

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
    if (!isRecord(entry)) {
      continue;
    }
    const fromMs = nonNegativeInt(entry.fromMs);
    const toMs = nonNegativeInt(entry.toMs);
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

export function normalizeResetState(raw: unknown): ResetState {
  if (!isRecord(raw)) {
    return EMPTY_RESET_STATE;
  }
  const all = nonNegativeInt(hasOwn(raw, "all") ? raw.all : 0);
  const gen = nonNegativeInt(hasOwn(raw, "gen") ? raw.gen : 0);
  const restoreAt = gen > 0 ? nonNegativeInt(hasOwn(raw, "restoreAt") ? raw.restoreAt : 0) : 0;
  const voidWindows = gen > 0 ? normalizeVoidWindows(hasOwn(raw, "voidWindows") ? raw.voidWindows : undefined) : [];
  const cleanBackupsAt = nonNegativeInt(hasOwn(raw, "cleanBackupsAt") ? raw.cleanBackupsAt : 0);
  const outPersons: Record<string, number> = {};
  if (hasOwn(raw, "persons") && isRecord(raw.persons)) {
    const keys = Object.keys(raw.persons).sort();
    for (const key of keys) {
      if (key.length === 0 || FORBIDDEN_KEYS.has(key) || !isPerson(key)) {
        continue;
      }
      const cut = nonNegativeInt(raw.persons[key]);
      if (cut > all) {
        outPersons[key] = cut;
      }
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
    if (key.length === 0 || FORBIDDEN_KEYS.has(key) || !isPerson(key)) {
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

function cutoffForPerson(state: ResetState, personId: string): number {
  const all = nonNegativeInt(state.all);
  if (typeof personId !== "string" || FORBIDDEN_KEYS.has(personId) || !hasOwn(state.persons, personId)) {
    return all;
  }
  return Math.max(all, nonNegativeInt(state.persons[personId]));
}

function maxResetEpoch(state: ResetState): number {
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

function legacyScopeOf(state: ResetState): { readonly epoch: number; readonly scope: string } {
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

export function formatResetHeader(state: ResetState): string {
  const normalized = normalizeResetState(state);
  const legacy = legacyScopeOf(normalized);
  const rec: Record<string, unknown> = {
    _califit: "epoch",
    epoch: legacy.epoch,
    scope: legacy.scope,
    all: normalized.all,
    persons: normalized.persons,
  };
  if ((normalized.gen ?? 0) > 0) {
    rec.gen = normalized.gen;
    if ((normalized.restoreAt ?? 0) > 0) {
      rec.restoreAt = normalized.restoreAt;
    }
    if (normalized.voidWindows && normalized.voidWindows.length > 0) {
      rec.voidWindows = normalized.voidWindows;
    }
  }
  if ((normalized.cleanBackupsAt ?? 0) > 0) {
    rec.cleanBackupsAt = normalized.cleanBackupsAt;
  }
  return JSON.stringify(rec);
}

export function keepEventRowForResets(
  row: { readonly person_id: string; readonly created_at: string; readonly body: string },
  state: ResetState,
): boolean {
  if (!hasResetState(state)) {
    return true;
  }
  if (row.body.includes('"MemberAdded"') || row.body.includes('"MemberUpdated"')) {
    return true;
  }
  const createdMs = Date.parse(row.created_at);
  if (!Number.isFinite(createdMs)) {
    return false;
  }
  for (const win of state.voidWindows ?? []) {
    if (createdMs >= win.fromMs && createdMs < win.toMs) {
      return false;
    }
  }
  const cut = cutoffForPerson(state, row.person_id);
  if (cut <= 0) {
    return true;
  }
  return createdMs >= cut;
}

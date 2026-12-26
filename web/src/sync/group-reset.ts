import type { GameEvent } from "../engine";
import { META_DRIVE_RESET_SCOPE, META_DRIVE_RESETS, META_EPOCH, type FamilyStore } from "../store";
import {
  hasResetState,
  legacyScopeOf,
  normalizeResetState,
  parseResetStateJson,
  resetStateFromLegacy,
  type ResetState,
} from "./reset-state";

export const GROUP_FILE_NAME = "califit-gruppe.jsonl";

export type SettleBeforeResetFn = (
  events: readonly GameEvent[],
  scope: string,
  deviceId: string,
) => readonly GameEvent[];

export async function readLocalResetState(store: FamilyStore): Promise<ResetState> {
  if (store.readMetaAndTokens) {
    const { meta } = await store.readMetaAndTokens([META_DRIVE_RESETS, META_EPOCH, META_DRIVE_RESET_SCOPE], []);
    const rawResets = typeof meta[META_DRIVE_RESETS] === "string" ? meta[META_DRIVE_RESETS] : null;
    if (rawResets !== null && rawResets.trim().length > 0) {
      return parseResetStateJson(rawResets);
    }
    const rawEpoch = meta[META_EPOCH];
    const legacyEpoch = typeof rawEpoch === "number" && Number.isFinite(rawEpoch) ? rawEpoch : 0;
    const rawScope = meta[META_DRIVE_RESET_SCOPE];
    const legacyScope = typeof rawScope === "string" && rawScope.length > 0 ? rawScope : "all";
    return resetStateFromLegacy(legacyEpoch, legacyScope);
  }
  const rawResets = await store.readMetaText(META_DRIVE_RESETS);
  if (rawResets !== null && rawResets.trim().length > 0) {
    return parseResetStateJson(rawResets);
  }
  const legacyEpoch = (await store.readMetaNumber(META_EPOCH)) ?? 0;
  const legacyScope = (await store.readMetaText(META_DRIVE_RESET_SCOPE)) ?? "all";
  return resetStateFromLegacy(legacyEpoch, legacyScope);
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

export function parseResetHeader(line: string): { readonly state: ResetState; readonly structured: boolean } | null {
  if (!line.includes('"_califit"')) {
    return null;
  }
  try {
    const parsed = JSON.parse(line) as unknown;
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return null;
    }
    const rec = parsed as Record<string, unknown>;
    if (rec._califit !== "epoch") {
      return null;
    }
    const hasStructured =
      typeof rec.all === "number" ||
      typeof rec.gen === "number" ||
      typeof rec.cleanBackupsAt === "number" ||
      (typeof rec.persons === "object" && rec.persons !== null);
    if (hasStructured) {
      const structuredState = normalizeResetState(rec);
      return hasResetState(structuredState) ? { state: structuredState, structured: true } : null;
    }
    const legacyEpoch =
      typeof rec.epoch === "number" && Number.isFinite(rec.epoch) && rec.epoch > 0 ? Math.trunc(rec.epoch) : 0;
    const legacyScope = typeof rec.scope === "string" && rec.scope.length > 0 ? rec.scope : "all";
    const legacyState = resetStateFromLegacy(legacyEpoch, legacyScope);
    if (!hasResetState(legacyState)) {
      return null;
    }
    return { state: legacyState, structured: false };
  } catch {
    return null;
  }
}

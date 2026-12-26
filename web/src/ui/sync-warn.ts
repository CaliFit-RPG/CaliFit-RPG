import { STATUS_APP_UPDATE, STATUS_FEHLER, STATUS_NEW_CODE, STATUS_SIGN_IN } from "../sync/status";

/** Länger als eine Stunde ungesendet. */
export const UNSENT_WARN_MS = 60 * 60 * 1000;

const FAILED = new Set<string>([STATUS_FEHLER, STATUS_NEW_CODE, STATUS_SIGN_IN, STATUS_APP_UPDATE]);

export type QueueAge = { readonly count: number; readonly oldestMs: number | null };

export function syncNeedsAttention(label: string, oldestUnsentMs: number | null, nowMs: number): boolean {
  if (FAILED.has(label)) {
    return true;
  }
  return oldestUnsentMs !== null && nowMs - oldestUnsentMs > UNSENT_WARN_MS;
}

export function queueSnapshot(bodies: readonly string[]): QueueAge {
  let oldestMs: number | null = null;
  let count = 0;
  for (const body of bodies) {
    count += 1;
    const ms = createdAtMs(body);
    if (ms === null) {
      continue;
    }
    if (oldestMs === null || ms < oldestMs) {
      oldestMs = ms;
    }
  }
  return { count, oldestMs };
}

export function unsentPhrase(count: number): string {
  if (count <= 0) {
    return "Keine ungesendeten Einträge";
  }
  if (count === 1) {
    return "1 ungesendeter Eintrag";
  }
  return `${count} ungesendete Einträge`;
}

export const AUTO_RELOAD_MARK = "califit-auto-reload";

export type UpdateAction = "idle" | "hint" | "reload";

/** Ein automatisches Neuladen je Version, nie während Erfassen oder der Rückfrage. */
export function updateAction(input: {
  readonly ready: boolean;
  readonly blocked: boolean;
  readonly revision: string;
  readonly seenRevision: string | null;
}): UpdateAction {
  if (!input.ready || input.revision.length === 0) {
    return "idle";
  }
  if (input.blocked || input.seenRevision === input.revision) {
    return "hint";
  }
  return "reload";
}

/**
 * Während einer laufenden Buchung kein Neuladen. Dieselbe Version bleibt danach
 * bei der goldenen Pill, auch wenn die Buchung vorbei ist.
 */
export function decideReload(input: {
  readonly ready: boolean;
  readonly blocked: boolean;
  readonly busy: boolean;
  readonly suppressed: boolean;
  readonly revision: string;
  readonly seenRevision: string | null;
}): UpdateAction {
  if (input.busy || input.suppressed) {
    if (!input.ready || input.revision.length === 0) {
      return "idle";
    }
    return "hint";
  }
  return updateAction({
    ready: input.ready,
    blocked: input.blocked,
    revision: input.revision,
    seenRevision: input.seenRevision,
  });
}

/** true nur, wenn der Merker wirklich steht. Sonst kein Neuladen. */
export function writeReloadMark(
  revision: string,
  readStorage: () => Pick<Storage, "getItem" | "setItem">,
): boolean {
  try {
    const storage = readStorage();
    storage.setItem(AUTO_RELOAD_MARK, revision);
    return storage.getItem(AUTO_RELOAD_MARK) === revision;
  } catch {
    return false;
  }
}

/** Die goldene Pill bleibt der Rückfallweg, auch während Erfassen offen ist. */
export function reloadHintVisible(updateHint: boolean): boolean {
  return updateHint;
}

function createdAtMs(body: string): number | null {
  try {
    const value = JSON.parse(body) as unknown;
    if (typeof value !== "object" || value === null || !("createdAt" in value)) {
      return null;
    }
    const text = value.createdAt;
    if (typeof text !== "string") {
      return null;
    }
    const ms = Date.parse(text);
    return Number.isFinite(ms) ? ms : null;
  } catch {
    return null;
  }
}

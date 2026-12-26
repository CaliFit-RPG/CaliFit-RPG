import { STATUS_APP_UPDATE, STATUS_FEHLER, STATUS_NEW_CODE, STATUS_SIGN_IN, STATUS_SYNCHRON } from "./status";

export const KEY_LAST_SYNC_AT = "last_sync_at_ms";
export const KEY_LAST_SYNC_RESULT = "last_sync_result";

export type SyncMemo = {
  atMs: number;
  result: string;
};

export function syncResultToKeep(label: string): boolean {
  return (
    label === STATUS_SYNCHRON ||
    label === STATUS_FEHLER ||
    label === STATUS_NEW_CODE ||
    label === STATUS_SIGN_IN ||
    label === STATUS_APP_UPDATE
  );
}

export function keepable(result: string): boolean {
  if (result.length === 0 || result.length > 40) {
    return false;
  }
  if (result.includes("://") || result.includes("#") || result.includes("=")) {
    return false;
  }
  if (result.toLowerCase().includes("bearer")) {
    return false;
  }
  return true;
}

export function lastSyncSentence(memo: SyncMemo, zone = "Europe/Berlin"): string {
  const parts = new Intl.DateTimeFormat("de-DE", {
    timeZone: zone,
    day: "numeric",
    month: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(memo.atMs));
  const pick = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  const day = String(Number(pick("day")));
  const month = String(Number(pick("month")));
  const hour = pick("hour").padStart(2, "0");
  const minute = pick("minute").padStart(2, "0");
  return `Zuletzt abgeglichen ${day}.${month}. ${hour}:${minute}, ${memo.result}`;
}

export class MemorySyncMemo {
  private atMs: number | null = null;
  private result = "";

  read(): SyncMemo | null {
    if (this.atMs === null || !keepable(this.result)) {
      return null;
    }
    return { atMs: this.atMs, result: this.result };
  }

  write(memo: SyncMemo): void {
    if (!keepable(memo.result)) {
      throw new Error("Merktext unbrauchbar");
    }
    this.atMs = memo.atMs;
    this.result = memo.result;
  }

  keys(): string[] {
    return this.atMs === null ? [] : [KEY_LAST_SYNC_AT, KEY_LAST_SYNC_RESULT];
  }

  values(): string[] {
    return this.atMs === null ? [] : [String(this.atMs), this.result];
  }
}

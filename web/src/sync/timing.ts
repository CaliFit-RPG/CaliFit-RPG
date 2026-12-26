import { isObject, longField, type JsonValue } from "./json";

export const SYNC_BACKOFF_START_MS = 10_000;
export const SYNC_BACKOFF_CAP_MS = 600_000;
export const SYNC_PERIOD_MS = 1_800_000;
export const DRIVE_SYNC_PERIOD_MS = 15_000;
export const CLOUD_SYNC_PERIOD_MS = 30_000;
export const UTC_DAY_MS = 86_400_000;

export function nextSyncDelayMs(attempt: number): number {
  if (attempt <= 0) {
    return SYNC_BACKOFF_START_MS;
  }
  let delay = SYNC_BACKOFF_START_MS;
  let step = 0;
  while (step < attempt && delay < SYNC_BACKOFF_CAP_MS) {
    const doubled = delay * 2;
    delay = doubled > SYNC_BACKOFF_CAP_MS ? SYNC_BACKOFF_CAP_MS : doubled;
    step += 1;
  }
  return delay;
}

/** Nächster Versuch nach einem Tageslimit erst nach 0 Uhr UTC. */
export function delayUntilNextUtcMidnight(nowMs: number): number {
  const next = (Math.floor(nowMs / UTC_DAY_MS) + 1) * UTC_DAY_MS;
  return next - nowMs;
}

export function blockedDailyLimitDelay(nowMs: number, untilMs: number): number | null {
  return nowMs < untilMs ? untilMs - nowMs : null;
}

export type RetryHint = {
  status: number;
  json: JsonValue | null;
};

/**
 * Bei 429 gilt die vom Server genannte Wartezeit.
 * Fehlt sie oder ist sie nicht positiv, bleibt die bisherige Regel.
 */
export function serverRetryAfterMs(response: RetryHint): number | null {
  if (response.status !== 429 || !isObject(response.json)) {
    return null;
  }
  const hinted = longField(response.json, "retryAfterMs");
  if (hinted === null || hinted <= 0) {
    return null;
  }
  return hinted;
}

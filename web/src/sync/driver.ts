import { originSyncApi } from "./api";
import {
  DriveAppUpdateRequiredError,
  DriveAuthError,
  DriveSharedFileLostError,
  syncDriveCloudBackup,
  syncGoogleDrive,
} from "./google-drive";
import { idbDailyLimit, idbEpoch, idbEventStore, idbHealth, idbNotice, idbRetryHold, readSyncMemo, writeSyncMemo } from "./idb";
import { lastSyncSentence, syncResultToKeep } from "./memo";
import { FamilySyncSession, type SyncTick } from "./session";
import { CloudAuthError, CloudSetupRequiredError, syncCloudBackup, syncCloudFamily } from "./cloud-sync";
import { STATUS_APP_UPDATE, STATUS_FEHLER, STATUS_SIGN_IN, STATUS_SYNCHRON, bannerLabel, statusOffline } from "./status";
import { CLOUD_SYNC_PERIOD_MS, DRIVE_SYNC_PERIOD_MS, nextSyncDelayMs, SYNC_PERIOD_MS } from "./timing";
import { BACKUP_INTERVAL_MS, META_SYNC_MODE, type FamilyStore } from "../store";

export type SyncStatusView = {
  label: string;
  sentence: string;
  delayMs: number | null;
};

export type FamilySyncHandle = {
  requestSync: (delayMs?: number) => void;
  stop: () => void;
};

export function installFamilySync(
  store: FamilyStore,
  options: {
    appVersion: string;
    onStatus: (view: SyncStatusView) => void;
    online?: () => boolean;
  },
): FamilySyncHandle {
  const online = options.online ?? (() => navigator.onLine);
  let attempt = 0;
  let running = false;
  let again = false;
  let stopped = false;
  let holdUntilMs = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let timerDueMs = 0;
  const events = idbEventStore(store);
  const health = idbHealth(store);
  const dailyLimit = idbDailyLimit(store);
  const retryHold = idbRetryHold(store);
  const api = originSyncApi(() => tokens, options.appVersion);

  let tokens = { family: "", pending: "", admin: "" };

  const publish = (stored: string, unsent: number, sentence: string, delayMs: number | null) => {
    options.onStatus({ label: bannerLabel(stored, unsent), sentence, delayMs });
  };

  const schedule = (delayMs: number) => {
    if (stopped) {
      return;
    }
    if (timer !== null) {
      clearTimeout(timer);
    }
    timerDueMs = Date.now() + delayMs;
    timer = setTimeout(() => {
      timer = null;
      timerDueMs = 0;
      start();
    }, delayMs);
  };

  const once = async () => {
    const syncMode = await store.readMetaText(META_SYNC_MODE);
    const memo = await readSyncMemo(store);
    const unsent = await store.outboundCount();
    const stored = memo?.result ?? "";
    const sentence = memo ? lastSyncSentence(memo) : "";
    if (syncMode === "cloud") {
      if (document.visibilityState === "hidden" && unsent === 0) {
        return;
      }
      if (!online()) {
        const label = unsent > 0 ? statusOffline(unsent) : stored;
        publish(label, unsent, sentence, nextSyncDelayMs(attempt));
        schedule(nextSyncDelayMs(attempt));
        attempt += 1;
        return;
      }
      try {
        await syncCloudFamily(store);
        const atMs = Date.now();
        await store.createBackup?.("hourly", atMs).catch(() => null);
        await syncCloudBackup(store, { nowMs: atMs }).catch(() => null);
        await writeSyncMemo(store, { atMs, result: STATUS_SYNCHRON });
        const unsentAfter = await store.outboundCount();
        attempt = 0;
        publish(STATUS_SYNCHRON, unsentAfter, lastSyncSentence({ atMs, result: STATUS_SYNCHRON }), null);
        if (!stopped) {
          schedule(CLOUD_SYNC_PERIOD_MS);
        }
      } catch (error) {
        const unsentNow = await store.outboundCount();
        if (error instanceof CloudAuthError || error instanceof CloudSetupRequiredError) {
          attempt = 0;
          publish(STATUS_SIGN_IN, unsentNow, sentence, null);
          return;
        }
        const delayMs = nextSyncDelayMs(attempt);
        attempt += 1;
        schedule(delayMs);
        const label = !online() || error instanceof TypeError ? statusOffline(unsentNow) : STATUS_FEHLER;
        publish(label, unsentNow, sentence, delayMs);
      }
      return;
    }
    if (syncMode === "drive") {
      if (document.visibilityState === "hidden" && unsent === 0) {
        return;
      }
      if (!online()) {
        const label = unsent > 0 ? statusOffline(unsent) : stored;
        publish(label, unsent, sentence, nextSyncDelayMs(attempt));
        schedule(nextSyncDelayMs(attempt));
        attempt += 1;
        return;
      }
      try {
        await syncGoogleDrive(store);
        const atMs = Date.now();
        await store.createBackup?.("hourly", atMs).catch(() => null);
        await syncDriveCloudBackup(store, { nowMs: atMs }).catch(() => null);
        await writeSyncMemo(store, { atMs, result: STATUS_SYNCHRON });
        const unsentAfter = await store.outboundCount();
        attempt = 0;
        publish(STATUS_SYNCHRON, unsentAfter, lastSyncSentence({ atMs, result: STATUS_SYNCHRON }), null);
        if (!stopped) {
          schedule(DRIVE_SYNC_PERIOD_MS);
        }
      } catch (error) {
        const unsentNow = await store.outboundCount();
        if (error instanceof DriveAuthError) {
          attempt = 0;
          publish(STATUS_SIGN_IN, unsentNow, sentence, null);
          return;
        }
        if (error instanceof DriveAppUpdateRequiredError) {
          attempt = 0;
          await writeSyncMemo(store, { atMs: Date.now(), result: STATUS_APP_UPDATE });
          publish(STATUS_APP_UPDATE, unsentNow, sentence, null);
          return;
        }
        if (error instanceof DriveSharedFileLostError) {
          const delayMs = nextSyncDelayMs(attempt);
          attempt += 1;
          schedule(delayMs);
          publish(STATUS_FEHLER, unsentNow, "Gruppendatei nicht mehr freigegeben", delayMs);
          return;
        }
        const delayMs = nextSyncDelayMs(attempt);
        attempt += 1;
        schedule(delayMs);
        const label = !online() || error instanceof TypeError ? statusOffline(unsentNow) : STATUS_FEHLER;
        publish(label, unsentNow, sentence, delayMs);
      }
      return;
    }
    await store.createBackup?.("hourly", Date.now()).catch(() => null);
    tokens = await store.readTokens();
    const now = Date.now();
    const heldUntil = await retryHold.heldUntilMs();
    if (now < heldUntil) {
      holdUntilMs = heldUntil;
      publish(stored, unsent, sentence, heldUntil - now);
      schedule(heldUntil - now);
      return;
    }
    if (!online() || tokens.family.length === 0) {
      publish(stored, unsent, sentence, null);
      if (!online() && tokens.family.length > 0) {
        schedule(nextSyncDelayMs(attempt));
        attempt += 1;
      }
      return;
    }
    const session = new FamilySyncSession(api, events, dailyLimit, options.appVersion, health, retryHold, idbEpoch(store), idbNotice(store));
    let tick: SyncTick;
    try {
      tick = await session.sync(Date.now(), attempt, true);
    } catch (error) {
      const unsentNow = await store.outboundCount();
      const unreachable = !online() || error instanceof TypeError;
      tick =
        unreachable && unsentNow > 0
          ? { kind: "retry", delayMs: nextSyncDelayMs(attempt), label: statusOffline(unsentNow) }
          : { kind: "retry", delayMs: nextSyncDelayMs(attempt), label: STATUS_FEHLER };
    }
    const atMs = Date.now();
    let nextSentence = sentence;
    if (syncResultToKeep(tick.label)) {
      await writeSyncMemo(store, { atMs, result: tick.label });
      nextSentence = lastSyncSentence({ atMs, result: tick.label });
    }
    const unsentAfter = await store.outboundCount();
    const delayMs = tick.kind === "retry" ? tick.delayMs : null;
    if (tick.kind === "retry") {
      const blockedUntil = await retryHold.heldUntilMs();
      if (Date.now() < blockedUntil) {
        holdUntilMs = blockedUntil;
      }
      attempt += 1;
      schedule(tick.delayMs);
    } else {
      attempt = 0;
    }
    publish(tick.label, unsentAfter, nextSentence, delayMs);
  };

  const start = () => {
    if (stopped) {
      return;
    }
    if (running) {
      again = true;
      return;
    }
    running = true;
    void (async () => {
      try {
        do {
          again = false;
          try {
            await store.runSync(() => once());
          } catch {
            if (!stopped) {
              const delayMs = nextSyncDelayMs(attempt);
              attempt += 1;
              schedule(delayMs);
              const unsentNow = await store.outboundCount().catch(() => 0);
              publish(STATUS_FEHLER, unsentNow, "", delayMs);
            }
          }
        } while (again && !stopped);
      } finally {
        running = false;
      }
    })();
  };

  /** Frist aus retryAfterMs. online, Sichtbarkeit, Intervall und Eintrag lassen den Timer stehen. */
  const requestSync = (delayMs?: number) => {
    if (stopped || Date.now() < holdUntilMs) {
      return;
    }
    if (typeof delayMs === "number" && Number.isFinite(delayMs) && delayMs > 0) {
      const nextDue = Date.now() + delayMs;
      if (timer !== null && timerDueMs > 0 && timerDueMs <= nextDue) {
        return;
      }
      schedule(delayMs);
      return;
    }
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
      timerDueMs = 0;
    }
    start();
  };

  const onOnline = () => requestSync();
  const onFocus = () => requestSync();
  const onVisible = () => {
    if (document.visibilityState === "visible") {
      requestSync();
    }
  };
  window.addEventListener("online", onOnline);
  window.addEventListener("focus", onFocus);
  window.addEventListener("pageshow", onFocus);
  document.addEventListener("visibilitychange", onVisible);
  const period = setInterval(() => requestSync(), SYNC_PERIOD_MS);
  const backupPeriod = setInterval(() => {
    void store.createBackup?.("hourly", Date.now()).catch(() => null);
  }, BACKUP_INTERVAL_MS);
  void store.createBackup?.("hourly", Date.now()).catch(() => null);
  requestSync();

  return {
    requestSync,
    stop() {
      stopped = true;
      if (timer !== null) {
        clearTimeout(timer);
      }
      clearInterval(period);
      clearInterval(backupPeriod);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("pageshow", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    },
  };
}

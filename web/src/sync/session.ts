import type { ApiResponse, FamilySyncApi } from "./api";
import { intField, isObject, textField, type JsonObject, type JsonValue } from "./json";
import { type DailyLimitStore, type EpochStore, type HealthMemo, type LocalEventStore, type NoticeStore, type RetryHoldStore, MemoryDailyLimit, MemoryEpoch, MemoryHealthMemo, MemoryNotice, MemoryRetryHold } from "./memory";
import { EVENT_TYPES, KNOWN_SCHEMA, MAX_EVENTS, PAGE_LIMIT, isPerson } from "./protocol";
import { STATUS_APP_UPDATE, STATUS_FEHLER, STATUS_NEW_CODE, STATUS_SIGN_IN, STATUS_SYNCHRON, statusOffline } from "./status";
import { blockedDailyLimitDelay, delayUntilNextUtcMidnight, nextSyncDelayMs, serverRetryAfterMs, UTC_DAY_MS } from "./timing";
import { appVersionOlder } from "./version";

export type FlushResult = {
  status: number;
  conflictIds: string[];
  confirmedIds: string[];
  posts: string[][];
  retryAfterMs: number | null;
  code?: string;
};

export type SyncTick =
  | { kind: "done"; label: string }
  | { kind: "retry"; delayMs: number; label: string }
  | { kind: "hold"; label: string };

/**
 * Erst die eigene Warteschlange, dann Seiten ab dem Cursor.
 * 409 nimmt nur conflictId aus der Warteschlange. Das Ereignis bleibt im Speicher.
 * Der Rest geht sofort erneut raus. Ein POST nimmt höchstens 500 Ereignisse.
 * Fehler, HTML und leeres JSON rücken den Cursor nicht vor.
 */
export class FamilySyncSession {
  constructor(
    private readonly api: FamilySyncApi,
    private readonly store: LocalEventStore,
    private readonly dailyLimit: DailyLimitStore = new MemoryDailyLimit(),
    private readonly appVersion = "99.0.0",
    private readonly health: HealthMemo = new MemoryHealthMemo(),
    private readonly retryHold: RetryHoldStore = new MemoryRetryHold(),
    private readonly epochs: EpochStore = new MemoryEpoch(),
    private readonly notices: NoticeStore = new MemoryNotice(),
    private readonly knownTypes: ReadonlySet<string> = EVENT_TYPES,
  ) {}

  async flush(): Promise<FlushResult> {
    const conflicts: string[] = [];
    const posts: string[][] = [];
    let confirmed: string[] = [];
    let queue = await this.store.outbound();
    let guard = queue.length + 1;
    while (queue.length > 0 && guard > 0) {
      guard -= 1;
      const batch = queue.slice(0, MAX_EVENTS);
      posts.push(batch.map((event) => textField(event, "id") ?? ""));
      const epoch = (await this.epochs.current()) ?? 0;
      const response = await this.api.postEvents(batch, epoch);
      const observed = await this.observe(response);
      if (observed === "reset") {
        queue = await this.store.outbound();
        continue;
      }
      if (observed === "adopted" && response.status === 409 && isObject(response.json) && response.json.error === "epoch_changed") {
        continue;
      }
      if (response.status === 409) {
        const conflictId = isObject(response.json) ? textField(response.json, "conflictId") : null;
        if (conflictId !== null) {
          await this.store.markConflict(conflictId);
          conflicts.push(conflictId);
          queue = queue.filter((event) => textField(event, "id") !== conflictId);
          continue;
        }
      }
      if (response.status === 200) {
        const ids = confirmedIds(response.json);
        await this.store.confirm(ids);
        confirmed = confirmed.concat(ids);
        queue = await this.store.outbound();
        continue;
      }
      return {
        status: response.status,
        conflictIds: conflicts,
        confirmedIds: confirmed,
        posts,
        retryAfterMs: serverRetryAfterMs(response),
        code: isObject(response.json) ? (textField(response.json, "code") ?? "") : "",
      };
    }
    return { status: 200, conflictIds: conflicts, confirmedIds: confirmed, posts, retryAfterMs: null };
  }

  async sync(nowMs: number, attempt: number, online: boolean): Promise<SyncTick> {
    if (!online) {
      const queue = await this.store.outbound();
      return { kind: "retry", delayMs: nextSyncDelayMs(attempt), label: statusOffline(queue.length) };
    }
    const blocked = blockedDailyLimitDelay(nowMs, await this.dailyLimit.blockedUntilMs());
    if (blocked !== null) {
      return { kind: "retry", delayMs: blocked, label: STATUS_FEHLER };
    }
    const hinted = blockedDailyLimitDelay(nowMs, await this.retryHold.heldUntilMs());
    if (hinted !== null) {
      return { kind: "retry", delayMs: hinted, label: STATUS_FEHLER };
    }
    const held = await this.minAppGate(nowMs);
    if (held !== null) {
      return held;
    }
    const flushed = await this.flush();
    if (flushed.status === 401) {
      return { kind: "hold", label: flushed.code === "session_ended" ? STATUS_SIGN_IN : STATUS_NEW_CODE };
    }
    if (flushed.status === 426) {
      return { kind: "hold", label: STATUS_APP_UPDATE };
    }
    if (flushed.status === 429) {
      return this.rateRetry(nowMs, flushed.retryAfterMs);
    }
    if (flushed.status !== 200) {
      return { kind: "retry", delayMs: nextSyncDelayMs(attempt), label: STATUS_FEHLER };
    }
    return this.pull(nowMs, attempt);
  }

  private async pull(nowMs: number, attempt: number): Promise<SyncTick> {
    let since = await this.store.cursor();
    let resets = 0;
    for (;;) {
      const response = await this.api.getEventsSince(since, PAGE_LIMIT);
      if ((await this.observe(response)) === "reset") {
        resets += 1;
        if (resets > 4) {
          return { kind: "retry", delayMs: nextSyncDelayMs(attempt), label: STATUS_FEHLER };
        }
        since = await this.store.cursor();
        continue;
      }
      if (response.status === 401) {
        const code = isObject(response.json) ? textField(response.json, "code") : null;
        return { kind: "hold", label: code === "session_ended" ? STATUS_SIGN_IN : STATUS_NEW_CODE };
      }
      if (response.status === 429) {
        return this.rateRetry(nowMs, serverRetryAfterMs(response));
      }
      const page = isObject(response.json) ? response.json.events : null;
      if (response.status !== 200 || !Array.isArray(page)) {
        return { kind: "retry", delayMs: nextSyncDelayMs(attempt), label: STATUS_FEHLER };
      }
      const validated: Array<{ seq: number; event: JsonObject }> = [];
      let stopHold: SyncTick | null = null;
      for (const item of page) {
        if (!isObject(item)) {
          return { kind: "retry", delayMs: nextSyncDelayMs(attempt), label: STATUS_FEHLER };
        }
        const schema = intField(item, "schemaVersion");
        const type = textField(item, "type");
        if (pullHolds(schema, type, this.knownTypes)) {
          stopHold = { kind: "hold", label: STATUS_APP_UPDATE };
          break;
        }
        const seq = intField(item, "seq");
        if (seq === null) {
          return { kind: "retry", delayMs: nextSyncDelayMs(attempt), label: STATUS_FEHLER };
        }
        const withoutSeq: JsonObject = {};
        for (const key of Object.keys(item)) {
          if (key !== "seq") {
            withoutSeq[key] = item[key] ?? null;
          }
        }
        validated.push({ seq, event: withoutSeq });
      }
      if (this.store.appendRemoteBatch && validated.length > 0) {
        const batch = await this.store.appendRemoteBatch(validated);
        since = Math.max(since, batch.lastSeq);
        if (batch.conflict) {
          return { kind: "hold", label: STATUS_FEHLER };
        }
      } else {
        for (const entry of validated) {
          if ((await this.store.appendRemote(entry.seq, entry.event)) === "conflict") {
            return { kind: "hold", label: STATUS_FEHLER };
          }
          since = Math.max(since, entry.seq);
          await this.store.setCursor(since);
        }
      }
      if (stopHold !== null) {
        return stopHold;
      }
      if (page.length < PAGE_LIMIT) {
        return { kind: "done", label: STATUS_SYNCHRON };
      }
    }
  }

  /**
   * Nur eine höhere Epoche als die gespeicherte ist ein Admin-Reset.
   * Fehlt die lokale Epoche, wird die gesehene übernommen: nichts verwerfen, kein Hinweis.
   * session_ended nennt keine Person. Eine höhere Epoche löscht dann nichts und wird
   * nicht festgeschrieben. Nach der Anmeldung steht der Zuschnitt in Epoche und resetPerson.
   * 401 und 426 verwerfen nichts, solange die Epoche nicht neu ist.
   */
  private async observe(response: ApiResponse): Promise<"reset" | "adopted" | "none"> {
    const seen = epochOf(response);
    if (seen === null) {
      return "none";
    }
    const local = await this.epochs.current();
    if (local === null) {
      await this.epochs.remember(seen);
      return "adopted";
    }
    if (seen <= local || sessionEnded(response)) {
      return "none";
    }
    // Bei mehr als einem verpassten Reset (seen > local + 1) beschreibt `resetPerson` nur den letzten Reset:
    // Vollständiges lokales Leeren + sauberer Neu-Pull ab Cursor 0 verhindert Zombie-Einträge früherer Resets.
    const person = seen > local + 1 ? null : await this.personScope(response, seen);
    await this.store.forget(person);
    await this.epochs.remember(seen);
    const text = person === null ? "Der Admin hat die Daten zurückgesetzt" : `Der Admin hat die Daten von ${person} zurückgesetzt`;
    await this.notices.set(text);
    return "reset";
  }

  private async personScope(response: ApiResponse, seen: number): Promise<string | null> {
    const direct = resetPersonOf(response.json);
    if (direct !== undefined) {
      return direct;
    }
    if (response.status === 409 && isObject(response.json) && response.json.error === "epoch_changed") {
      const probe = await this.api.getEventsSince(0, 1);
      const probeEpoch = epochOf(probe);
      if (probeEpoch !== null && probeEpoch !== seen) {
        return null;
      }
      return resetPersonOf(probe.json) ?? null;
    }
    return null;
  }

  private async minAppGate(nowMs: number): Promise<SyncTick | null> {
    const today = Math.floor(nowMs / UTC_DAY_MS);
    const cached = await this.health.minimum();
    let minimum: string;
    if ((await this.health.day()) === today && cached !== null) {
      minimum = cached;
    } else {
      const response = await this.api.health();
      const parsed = isObject(response.json) ? textField(response.json, "minAppVersion") : null;
      if (response.status !== 200 || parsed === null || parsed.trim().length === 0) {
        return { kind: "retry", delayMs: nextSyncDelayMs(0), label: STATUS_FEHLER };
      }
      await this.health.remember(today, parsed);
      minimum = parsed;
    }
    if (appVersionOlder(this.appVersion, minimum)) {
      return { kind: "hold", label: STATUS_APP_UPDATE };
    }
    return null;
  }

  private async rateRetry(nowMs: number, hinted: number | null): Promise<SyncTick> {
    if (hinted !== null) {
      await this.retryHold.holdUntil(nowMs + hinted);
      return { kind: "retry", delayMs: hinted, label: STATUS_FEHLER };
    }
    return this.dailyRetry(nowMs);
  }

  private async dailyRetry(nowMs: number): Promise<SyncTick> {
    const until = nowMs + delayUntilNextUtcMidnight(nowMs);
    await this.dailyLimit.blockUntil(until);
    return { kind: "retry", delayMs: until - nowMs, label: STATUS_FEHLER };
  }
}

function sessionEnded(response: ApiResponse): boolean {
  return response.status === 401 && isObject(response.json) && textField(response.json, "code") === "session_ended";
}

function epochOf(response: ApiResponse): number | null {
  if (typeof response.epoch === "number" && Number.isInteger(response.epoch) && response.epoch >= 0) {
    return response.epoch;
  }
  if (isObject(response.json)) {
    const body = intField(response.json, "epoch");
    if (body !== null && body >= 0) {
      return body;
    }
  }
  return null;
}

function resetPersonOf(json: JsonValue | null): string | null | undefined {
  if (!isObject(json) || !Object.prototype.hasOwnProperty.call(json, "resetPerson")) {
    return undefined;
  }
  const value = json.resetPerson;
  if (value === null) {
    return null;
  }
  return typeof value === "string" && isPerson(value) ? value : null;
}

function confirmedIds(json: JsonValue | null): string[] {
  if (!isObject(json) || !Array.isArray(json.confirmed)) {
    return [];
  }
  return json.confirmed.filter((item): item is string => typeof item === "string");
}

/** Unbekannter Typ oder zu neues Schema: Cursor bleibt, nichts wird verworfen. */
export function pullHolds(schema: number | null, type: string | null, known: ReadonlySet<string>): boolean {
  return schema === null || schema > KNOWN_SCHEMA || type === null || !known.has(type);
}

import { parseStrictEventJson } from "../engine";
import { parseJson, textField, canonicalJson, isObject, type JsonObject } from "./json";
import type { FamilyStore } from "../store";
import { META_DAILY_LIMIT, META_EPOCH, META_HEALTH_DAY, META_HEALTH_MIN, META_RESET_NOTICE, META_RETRY_AFTER, META_SYNC_AT, META_SYNC_RESULT } from "../store";
import type { AppendResult, DailyLimitStore, EpochStore, HealthMemo, LocalEventStore, NoticeStore, RetryHoldStore, StoredEvent } from "./memory";
import { keepable, type SyncMemo } from "./memo";

export function idbEventStore(store: FamilyStore): LocalEventStore {
  return {
    async upsertPending(event) {
      const id = textField(event, "id");
      if (id === null) {
        return "conflict";
      }
      const body = canonicalJson(event);
      const existing = await store.outboundBodies();
      if (existing.includes(body)) {
        return "same";
      }
      if (store.putPending) {
        return store.putPending(body);
      }
      const parsed = parseStrictEventJson(body, Date.now());
      if (!parsed) {
        return "conflict";
      }
      try {
        await store.append(parsed);
        return "added";
      } catch {
        return "conflict";
      }
    },
    markConflict(id) {
      return store.markConflict(id).then(() => undefined);
    },
    confirm(ids) {
      return store.confirmOutbound(ids).then(() => undefined);
    },
    async outbound() {
      const bodies = await store.outboundBodies();
      const events: JsonObject[] = [];
      for (const body of bodies) {
        const parsed = parseJson(body);
        if (isObject(parsed)) {
          events.push(parsed);
        }
      }
      return events;
    },
    async appendRemote(_seq, event) {
      const result = await store.putRemote(canonicalJson(event));
      if (result === "conflict") {
        return "conflict";
      }
      return result;
    },
    appendRemoteBatch: store.putRemoteBatch
      ? (items) => store.putRemoteBatch!(items.map((item) => ({ seq: item.seq, body: canonicalJson(item.event) })))
      : undefined,
    cursor() {
      return store.readCursor();
    },
    setCursor(seq) {
      return store.writeCursor(seq);
    },
    forget(personId) {
      return store.forgetEvents(personId);
    },
    async snapshot(): Promise<StoredEvent[]> {
      const bodies = await store.outboundBodies();
      return bodies.flatMap((body) => {
        const parsed = parseJson(body);
        if (!isObject(parsed)) {
          return [];
        }
        const id = textField(parsed, "id");
        if (id === null) {
          return [];
        }
        return [{ id, canonical: body, json: parsed, seq: null, state: "pending" as const }];
      });
    },
  };
}

export function idbHealth(store: FamilyStore): HealthMemo {
  return {
    day: () => store.readMetaNumber(META_HEALTH_DAY),
    minimum: () => store.readMetaText(META_HEALTH_MIN),
    remember: (day, minimum) => store.writeMeta([
      [META_HEALTH_DAY, day],
      [META_HEALTH_MIN, minimum],
    ]),
  };
}

export function idbDailyLimit(store: FamilyStore): DailyLimitStore {
  return {
    async blockedUntilMs() {
      return (await store.readMetaNumber(META_DAILY_LIMIT)) ?? 0;
    },
    blockUntil: (epochMs) => store.writeMeta([[META_DAILY_LIMIT, epochMs]]),
  };
}

export function idbRetryHold(store: FamilyStore): RetryHoldStore {
  return {
    async heldUntilMs() {
      return (await store.readMetaNumber(META_RETRY_AFTER)) ?? 0;
    },
    holdUntil: (epochMs) => store.writeMeta([[META_RETRY_AFTER, epochMs]]),
  };
}

export function idbEpoch(store: FamilyStore): EpochStore {
  return {
    current: () => store.readMetaNumber(META_EPOCH),
    remember: (epoch) => store.writeMeta([[META_EPOCH, epoch]]),
  };
}

export function idbNotice(store: FamilyStore): NoticeStore {
  return {
    async set(text) {
      await store.writeMeta([[META_RESET_NOTICE, text]]);
      store.touch();
    },
  };
}

export async function readSyncMemo(store: FamilyStore): Promise<SyncMemo | null> {
  const atMs = await store.readMetaNumber(META_SYNC_AT);
  const result = await store.readMetaText(META_SYNC_RESULT);
  if (atMs === null || result === null || !keepable(result)) {
    return null;
  }
  return { atMs, result };
}

export function writeSyncMemo(store: FamilyStore, memo: SyncMemo): Promise<void> {
  if (!keepable(memo.result)) {
    throw new Error("Merktext unbrauchbar");
  }
  return store.writeMeta([
    [META_SYNC_AT, memo.atMs],
    [META_SYNC_RESULT, memo.result],
  ]);
}

export type { AppendResult };

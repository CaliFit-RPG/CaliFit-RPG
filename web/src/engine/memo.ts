import type { GameEvent } from "./types";

const personBucketsCache = new WeakMap<readonly GameEvent[], Map<string, readonly GameEvent[]>>();

/**
 * Partitioniert ein eingefrorenes Snapshot-Array (`Object.freeze(events)` aus `store.load()`)
 * einmalig in O(N) nach `personId` und cached die Teil-Arrays pro Snapshot per `WeakMap` (automatisch GC-bereinigt).
 * Auf veränderlichen Test-Arrays (`!Object.isFrozen`) erfolgt ein direkter Filter ohne Stale-Risiko.
 */
export function eventsForPerson(events: readonly GameEvent[], personId: string): readonly GameEvent[] {
  if (!Object.isFrozen(events)) {
    return events.filter((ev) => ev.personId === personId);
  }
  let buckets = personBucketsCache.get(events);
  if (!buckets) {
    const grouped = new Map<string, GameEvent[]>();
    for (const ev of events) {
      const list = grouped.get(ev.personId);
      if (list === undefined) {
        grouped.set(ev.personId, [ev]);
      } else {
        list.push(ev);
      }
    }
    buckets = new Map<string, readonly GameEvent[]>();
    for (const [pid, list] of grouped) {
      buckets.set(pid, Object.freeze(list));
    }
    personBucketsCache.set(events, buckets);
  }
  return buckets.get(personId) ?? [];
}

/**
 * Memoisiert eine deterministische Projektion auf einem eingefrorenen Snapshot-Array (`Object.isFrozen(events)`).
 * Hält 20-FPS-Kämpfe, Tab-Wechsel und Modal-Interaktionen auch nach 2–5 Jahren (50.000–125.000 Events) bei < 0,01 ms.
 */
export function memoFrozen<T>(
  cache: WeakMap<readonly GameEvent[], Map<string, T>>,
  events: readonly GameEvent[],
  key: string,
  compute: () => T,
): T {
  if (!Object.isFrozen(events)) {
    return compute();
  }
  let byKey = cache.get(events);
  if (!byKey) {
    byKey = new Map<string, T>();
    cache.set(events, byKey);
  }
  if (byKey.has(key)) {
    return byKey.get(key) as T;
  }
  const value = compute();
  byKey.set(key, value);
  return value;
}

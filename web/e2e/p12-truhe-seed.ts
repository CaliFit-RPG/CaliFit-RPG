import type { Page } from "@playwright/test";
import { canonicalEventJson, parseEventJson, type GameEvent } from "../src/engine";
import { chestPlan } from "../src/game/drops";
import { mulberry32 } from "../src/game/fight";
import { exerciseEvent, missionEvent } from "../src/ui/journal";
import { passHero } from "./pass-hero";
import { expect } from "./pixel8-fixture";

export const PORTRAIT = [
  { width: 412, height: 915 },
  { width: 412, height: 892 },
  { width: 360, height: 640 },
] as const;

const DEVICE = "01ADMNADMNADMNADMNADMNADMN";

const KNOWN_SEEDS: Record<number, number> = {
  9: 1_185_684,
  10: 29_950_707,
  11: 1_512_494_293,
};

export function seedFor(count: number, boss = false): number {
  const known = KNOWN_SEEDS[count];
  if (known !== undefined) {
    return known;
  }
  for (let seed = 1; seed < 2_000_000; seed += 1) {
    if (chestPlan(mulberry32(seed), boss).length === count) {
      return seed;
    }
  }
  throw new Error(`kein Seed für ${count}`);
}

export async function freshHeld1(page: Page): Promise<void> {
  await page.goto("/");
  await page.evaluate(async () => {
    await new Promise<void>((done) => {
      const request = indexedDB.deleteDatabase("califit");
      request.onsuccess = () => done();
      request.onerror = () => done();
      request.onblocked = () => done();
    });
    localStorage.clear();
  });
  await page.reload();
  await expect(page.getByRole("heading", { name: "Wer bist du?" })).toBeVisible();
  await page.getByTestId("person-Held1").click();
  await passHero(page);
}

const DAY_PLAN = [
  ["PUSHUP", 40],
  ["SQUAT", 40],
  ["SITUP", 40],
  ["PLANK", 60],
  ["JOG", 600],
] as const;

export async function seedDays(page: Page, days: number): Promise<void> {
  const rows = Array.from({ length: days }, (_, index) => {
    const day = `2026-11-${String(index + 1).padStart(2, "0")}`;
    return DAY_PLAN.map(([exercise, amount]) => {
      const event = exerciseEvent({
        personId: "Held1",
        deviceId: DEVICE,
        exercise,
        amount,
        localDate: day,
        nowMs: Date.parse(`${day}T08:00:00Z`) + amount,
      });
      return { id: event.id, body: canonicalEventJson(event) };
    });
  }).flat();
  await writeEvents(page, rows);
}

/** Viel Training, damit ein Gebietsboss fällt. Der Schlüsselstand bleibt bei 7. */
export async function seedBossReady(page: Page): Promise<void> {
  const rows = Array.from({ length: 24 }, (_, day) => {
    const nowMs = Date.UTC(2026, 9, 1 + day, 8, 0, 0);
    const localDate = new Date(nowMs).toISOString().slice(0, 10);
    return [
      exerciseEvent({ personId: "Held1", deviceId: DEVICE, exercise: "PUSHUP", amount: 1500, localDate, nowMs }),
      exerciseEvent({ personId: "Held1", deviceId: DEVICE, exercise: "SITUP", amount: 3000, localDate, nowMs: nowMs + 1 }),
      exerciseEvent({ personId: "Held1", deviceId: DEVICE, exercise: "PLANK", amount: 9000, localDate, nowMs: nowMs + 2 }),
    ];
  }).flat();
  await writeEvents(page, rows.map((event) => ({ id: event.id, body: canonicalEventJson(event) })));
}

/** Drei Trainingstage und drei verbrauchte Schlüssel: der Held ist stark, der Schlüsselstand ist 0. */
export async function seedStrongWithoutKeys(page: Page): Promise<void> {
  const trained = ["2026-11-20", "2026-11-21", "2026-11-22"].flatMap((day) =>
    DAY_PLAN.map(([exercise, amount]) => {
      const event = exerciseEvent({
        personId: "Held1",
        deviceId: DEVICE,
        exercise,
        amount,
        localDate: day,
        nowMs: Date.parse(`${day}T08:00:00Z`) + amount,
      });
      return { id: event.id, body: canonicalEventJson(event) };
    }),
  );
  const spent = [1, 2, 3].map((stage) => {
    const event = missionEvent({
      personId: "Held1",
      deviceId: DEVICE,
      nowMs: Date.parse("2026-12-01T08:00:00Z") + stage * 1000,
      stage,
      won: true,
      durationS: 10,
      goldDelta: 10,
      keyUsed: true,
      loot: [],
    });
    return { id: event.id, body: canonicalEventJson(event) };
  });
  await writeEvents(page, [...trained, ...spent]);
}

export async function readEvents(page: Page): Promise<GameEvent[]> {
  const bodies = await page.evaluate(
    () =>
      new Promise<string[]>((ok, reject) => {
        const request = indexedDB.open("califit", 4);
        request.onerror = () => reject(request.error ?? new Error("open"));
        request.onsuccess = () => {
          const db = request.result;
          const all = db.transaction("events").objectStore("events").getAll();
          all.onsuccess = () => {
            db.close();
            ok((all.result as { body: string }[]).map((row) => row.body));
          };
          all.onerror = () => reject(all.error ?? new Error("read"));
        };
      }),
  );
  return bodies.flatMap((body) => {
    const event = parseEventJson(body);
    return event === null ? [] : [event];
  });
}

export async function fight(page: Page, seed: number, stage: number): Promise<void> {
  await page.evaluate(
    ({ nextSeed, nextStage }) => {
      const host = window as unknown as Record<string, number>;
      host.__califitFightSeed = nextSeed;
      host.__califitFightScale = 40;
      host.__califitStage = nextStage;
    },
    { nextSeed: seed, nextStage: stage },
  );
  await page.getByTestId("mission-go").click();
}

async function writeEvents(page: Page, rows: { id: string; body: string }[]): Promise<void> {
  await page.evaluate((stored) => {
    return new Promise<void>((ok, reject) => {
      const request = indexedDB.open("califit", 4);
      request.onerror = () => reject(request.error ?? new Error("open"));
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction(["events", "meta"], "readwrite");
        tx.objectStore("meta").put("Held1", "personId");
        for (const row of stored) {
          tx.objectStore("events").put(row);
        }
        tx.oncomplete = () => {
          db.close();
          ok();
        };
        tx.onerror = () => reject(tx.error ?? new Error("seed"));
      };
    });
  }, rows);
  await page.reload();
  await passHero(page);
}

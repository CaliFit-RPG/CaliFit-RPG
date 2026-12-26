import { describe, expect, it } from "vitest";
import { newUlid, type GameEvent } from "../src/engine";
import type { LootItem } from "../src/engine/types";
import { goldOf, projectGame, skillNudge } from "../src/game/project-game";
import { exerciseEvent, itemEvent, itemSoldEvent, missionEvent } from "../src/ui/journal";

const DEVICE = "01ADMNADMNADMNADMNADMNADMN";
const DAY = "2026-12-03";

function manyEvents(count: number): GameEvent[] {
  const events: GameEvent[] = [];
  for (let index = 0; index < count; index += 1) {
    const personId = (["Held1", "Held2", "Held3", "Held4"] as const)[index % 4];
    const exercise = (["PUSHUP", "SQUAT", "SITUP", "PLANK", "JOG"] as const)[index % 5];
    events.push(exerciseEvent({ personId, deviceId: DEVICE, exercise, amount: (index % 20) + 1, localDate: DAY, nowMs: Date.parse(`${DAY}T08:00:00.000Z`) + index }));
  }
  return events;
}

function median(run: () => unknown, rounds = 7): number {
  run();
  const times: number[] = [];
  for (let round = 0; round < rounds; round += 1) {
    const start = performance.now();
    run();
    times.push(performance.now() - start);
  }
  times.sort((left, right) => left - right);
  return times[Math.floor(rounds / 2)];
}

describe("Leistung bei 4000 Ereignissen", () => {
  it("goldOf, projectGame und skillNudge bleiben im Bereich von main", () => {
    const events = manyEvents(4000);
    const gold = median(() => goldOf(events, "Held1"));
    const game = median(() => projectGame(events, "Held1"));
    const nudge = median(() => skillNudge(events, "Held1"));
    console.log(`p10d perf events=4000 goldOfMs=${gold.toFixed(2)} projectGameMs=${game.toFixed(2)} skillNudgeMs=${nudge.toFixed(2)}`);
    expect(gold).toBeLessThan(20);
    expect(nudge).toBeLessThan(50);
  });

  it("auch mit 1100 Teilen, 500 Verkäufen und 50 Anlegen", () => {
    const events = manyEvents(4000);
    const base = Date.parse(`${DAY}T09:00:00.000Z`);
    const items: LootItem[] = [];
    for (let mission = 0; mission < 100; mission += 1) {
      const loot: LootItem[] = Array.from({ length: 11 }, (_, index) => ({
        itemId: newUlid(base + mission * 100 + index),
        slot: "ring",
        ilvl: 1,
        quality: (index % 4) as 0 | 1 | 2 | 3,
        bonus: { life: 1 },
      }));
      items.push(...loot);
      events.push(
        missionEvent({
          personId: "Held1",
          deviceId: DEVICE,
          nowMs: base + mission * 100 + 50,
          stage: mission + 1,
          won: true,
          durationS: 10,
          goldDelta: 10,
          keyUsed: true,
          loot,
        }),
      );
    }
    for (let index = 0; index < 500; index += 1) {
      const item = items[index * 2];
      events.push(
        itemSoldEvent({
          personId: "Held1",
          deviceId: DEVICE,
          nowMs: base + 20_000 + index,
          itemId: item.itemId,
          tier: (item.quality + 1) as 1 | 2 | 3 | 4,
          stage: 50,
        }),
      );
    }
    for (let index = 0; index < 50; index += 1) {
      events.push(itemEvent({ personId: "Held1", deviceId: DEVICE, nowMs: base + 30_000 + index, itemId: items[index * 2 + 1].itemId, slot: "ring1" }));
    }
    const gold = median(() => goldOf(events, "Held1"));
    const nudge = median(() => skillNudge(events, "Held1"));
    console.log(`p10d perf events=${events.length} goldOfMs=${gold.toFixed(2)} skillNudgeMs=${nudge.toFixed(2)}`);
    expect(gold).toBeLessThan(20);
    expect(nudge).toBeLessThan(50);
  });
});

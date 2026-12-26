import { describe, expect, it } from "vitest";
import { canonicalEventJson, displayXp, parseEventJson, plusDays, project, today, type GameEvent } from "../src/engine";
import { dayStamp, entryLines, recentEntries } from "../src/ui/capture";
import { changeEffect, changeQuestion, removeEffect, removeQuestion } from "../src/ui/correct-model";
import { correctEvent, exerciseEvent, pointEvent, voidEvent } from "../src/ui/journal";
import { FakeRelay, sha256Hex } from "../src/sync/fake";
import { MemoryEventStore } from "../src/sync/memory";
import type { JsonObject } from "../src/sync/json";
import { FamilySyncSession } from "../src/sync/session";

const DEVICE = "01ADMNADMNADMNADMNADMNADMN";
const DEVICE_2 = "01ADMNADMNADMNADMNADMNPAPB";
const FAMILY = "family-fixture";
const NOW = Date.parse("2026-11-28T10:00:00.000Z");

function logged(amount: number, nowMs = NOW, localDate = today({ now: () => nowMs })): GameEvent {
  return exerciseEvent({
    personId: "Held1",
    deviceId: DEVICE,
    exercise: "PUSHUP",
    amount,
    localDate,
    nowMs,
  });
}

describe("correct an entry", () => {
  it("writes EntryCorrected with the relay keys and keeps the original", () => {
    const origin = logged(20);
    const corrected = correctEvent({
      personId: "Held1",
      deviceId: DEVICE,
      targetId: origin.id,
      amount: 15,
      nowMs: NOW + 1,
    });
    const body = JSON.parse(canonicalEventJson(corrected)) as { type: string; payload: Record<string, unknown> };
    expect(body.type).toBe("EntryCorrected");
    expect(Object.keys(body.payload).sort()).toEqual(["amount", "targetId"]);
    expect(body.payload).toEqual({ amount: 15, targetId: origin.id });
    expect(parseEventJson(canonicalEventJson(origin))?.payload).toEqual({ type: "ExerciseLogged", exercise: "PUSHUP", amount: 20 });
    expect(parseEventJson(canonicalEventJson(corrected))?.id).toBe(corrected.id);
  });

  it("shows the corrected amount and drops a voided line", () => {
    const day = today({ now: () => NOW });
    const origin = logged(20);
    const corrected = correctEvent({ personId: "Held1", deviceId: DEVICE, targetId: origin.id, amount: 15, nowMs: NOW + 1 });
    expect(entryLines([origin, corrected], "Held1", day).map((line) => line.label)).toEqual(["15 Liegestütze"]);
    const removed = voidEvent({ personId: "Held1", deviceId: DEVICE, targetId: origin.id, nowMs: NOW + 2 });
    expect(entryLines([origin, corrected, removed], "Held1", day)).toEqual([]);
    expect([origin, corrected, removed]).toHaveLength(3);
  });

  it("lists seven days, newest first, and skips other people", () => {
    const day = today({ now: () => NOW });
    const older = logged(8, Date.parse("2026-11-21T10:00:00.000Z"), plusDays(day, -7));
    const tooOld = logged(4, Date.parse("2026-11-20T10:00:00.000Z"), plusDays(day, -8));
    const todayEntry = logged(20);
    const held2 = exerciseEvent({
      personId: "Held2",
      deviceId: DEVICE,
      exercise: "SQUAT",
      amount: 10,
      localDate: day,
      nowMs: NOW + 3,
    });
    const lines = recentEntries([tooOld, older, held2, todayEntry], "Held1", day);
    expect(lines.map((line) => line.id)).toEqual([todayEntry.id, older.id]);
    expect(recentEntries([], "Held1", day)).toEqual([]);
    expect(dayStamp(day)).toBe("28.11.");
  });

  it("matches the projection delta and warns when the level falls", () => {
    const day = today({ now: () => NOW });
    const origin = logged(20);
    const entry = { id: origin.id, exercise: "PUSHUP" as const, amount: 20, localDate: day };
    const effect = changeEffect([origin], "Held1", day, entry, 18, NOW + 1);
    const before = project([origin], day).Held1.view;
    const after = project(
      [origin, correctEvent({ personId: "Held1", deviceId: DEVICE, targetId: origin.id, amount: 18, nowMs: NOW + 4 })],
      day,
    ).Held1.view;
    expect(effect.xpDelta).toBe(displayXp(after.lifetimeTenths) - displayXp(before.lifetimeTenths));
    expect(effect.xpDelta).toBeLessThan(0);
    expect(changeQuestion(entry, 18, effect)).toBe(
      `20 Liegestütze vom ${dayStamp(day)} auf 18 ändern? XP ändert sich um −${Math.abs(effect.xpDelta)}.`,
    );

    const strong = logged(15);
    const point = pointEvent({ personId: "Held1", deviceId: DEVICE, attribute: "STR", nowMs: NOW + 5 });
    const open = { id: strong.id, exercise: "PUSHUP" as const, amount: 15, localDate: day };
    const drop = removeEffect([strong, point], "Held1", day, open, NOW + 6);
    expect(drop.levelBefore).toBeGreaterThan(drop.levelAfter);
    expect(removeQuestion(open, drop)).toContain(`Stufe sinkt auf ${drop.levelAfter}`);
    expect(removeQuestion(open, drop)).toContain(`${signedProbe(drop.xpDelta)} XP`);
  });
});

describe("fake relay carries a correction to the second device", () => {
  it("projects the corrected and the voided set the same way", async () => {
    const relay = new FakeRelay("admin-fixture", sha256Hex(FAMILY));
    relay.handle("POST", "/v1/join", FAMILY, JSON.stringify({ deviceId: DEVICE, personId: "Held1" }));
    relay.handle("POST", "/v1/join", FAMILY, JSON.stringify({ deviceId: DEVICE_2, personId: "Held1" }));
    const day = today({ now: () => NOW });
    const origin = logged(20);
    const corrected = correctEvent({ personId: "Held1", deviceId: DEVICE, targetId: origin.id, amount: 12, nowMs: NOW + 1 });
    const removed = logged(10, NOW + 2);
    const voided = voidEvent({ personId: "Held1", deviceId: DEVICE, targetId: removed.id, nowMs: NOW + 3 });
    const wire = [origin, corrected, removed, voided].map((event) => JSON.parse(canonicalEventJson(event)) as JsonObject);
    const posted = await relay.asApi(FAMILY).postEvents(wire);
    expect(posted.status).toBe(200);

    const second = new MemoryEventStore();
    const tick = await new FamilySyncSession(relay.asApi(FAMILY), second).sync(0, 0, true);
    expect(tick.kind).toBe("done");
    const arrived = (await second.snapshot())
      .map((row) => parseEventJson(row.canonical))
      .filter((event): event is GameEvent => event !== null);
    expect(arrived).toHaveLength(4);
    expect(project(arrived, day).Held1.view).toEqual(project([origin, corrected, removed, voided], day).Held1.view);
    expect(entryLines(arrived, "Held1", day).map((line) => line.label)).toEqual(["12 Liegestütze"]);
  });
});

function signedProbe(value: number): string {
  return value < 0 ? `−${Math.abs(value)}` : String(value);
}

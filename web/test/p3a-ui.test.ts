import { describe, expect, it } from "vitest";
import { exerciseEvent, voidEvent } from "../src/ui/journal";
import { exerciseImage, ICON_EXERCISES } from "../src/ui/exercise-icon";
import { attributeBreakdown, levelXpBar, levelXpPercent, levelXpText, recordDayText, trainingDayCount, trainingExercises, weekBarHeight, werteLineLabel, xpWhole } from "../src/ui/sheet-model";
import { decideReload, queueSnapshot, reloadHintVisible, syncNeedsAttention, UNSENT_WARN_MS, unsentPhrase, updateAction, writeReloadMark } from "../src/ui/sync-warn";
import { STATUS_APP_UPDATE, STATUS_FEHLER, STATUS_NEW_CODE, STATUS_NOT_SYNCED, STATUS_SYNCHRON } from "../src/sync/status";

describe("xp display", () => {
  it("rounds tenths commercially and keeps the level bar in whole xp", () => {
    expect(xpWhole(0)).toBe(0);
    expect(xpWhole(4)).toBe(0);
    expect(xpWhole(5)).toBe(1);
    expect(xpWhole(14)).toBe(1);
    expect(xpWhole(15)).toBe(2);
    expect(xpWhole(200)).toBe(20);
    expect(xpWhole(205)).toBe(21);
    expect(levelXpBar(1, 50)).toEqual({ current: 5, span: 7 });
    expect(levelXpText(1, 50)).toBe("5 / 7 XP");
    expect(levelXpBar(2, 100)).toEqual({ current: 3, span: 25 });
    expect(levelXpText(2, 100)).toBe("3 / 25 XP");
    expect(levelXpBar(1, 69).current).toBe(7);
    expect(levelXpBar(99, 0)).toEqual({ current: 0, span: 0 });
    expect(levelXpText(99, 0)).toBe("0 XP");
    expect(levelXpPercent(1, 0)).toBe(0);
    expect(levelXpPercent(1, 50)).toBeCloseTo((100 * 5) / 7);
    expect(levelXpPercent(99, 0)).toBe(100);
    expect(weekBarHeight(0, 10)).toBe(3);
    expect(weekBarHeight(-4, 10)).toBe(3);
    expect(weekBarHeight(10, 10)).toBe(28);
    expect(weekBarHeight(1, 10)).toBeGreaterThan(3);
    expect(attributeBreakdown({ base: 5, form: 1, points: 0 })).toBe("Grundwert 5, Training 1, Verteilt 0");
    expect(attributeBreakdown({ base: 6, form: 3, points: 2 })).toBe("Grundwert 6, Training 3, Verteilt 2");
    expect(werteLineLabel("STÄ", { base: 6, form: 3, points: 2 })).toBe("STÄ 11: Grundwert 6, Training 3, Verteilt 2");
    expect(trainingExercises("STR")).toEqual(["PUSHUP", "PLANK"]);
    expect(trainingExercises("END")).toEqual(["SQUAT", "PLANK", "JOG"]);
    expect(recordDayText("PLANK", 30)).toBe("0:30");
    expect(recordDayText("PLANK", 0)).toBe("0:00");
    expect(recordDayText("PUSHUP", 10)).toBe("10");
    expect(recordDayText("JOG", 0)).toBe("0m");
    expect(recordDayText("JOG", 15)).toBe("15m");
  });
});

describe("training days", () => {
  it("counts distinct stored days and skips a voided entry", () => {
    const nowMs = Date.parse("2026-11-26T08:00:00.000Z");
    const logged = (day: string, idMs: number) =>
      exerciseEvent({
        personId: "Held1",
        deviceId: "geraet",
        exercise: "PUSHUP",
        amount: 10,
        localDate: day,
        nowMs: idMs,
      });
    const first = logged("2026-11-26", nowMs);
    const same = logged("2026-11-26", nowMs + 1);
    const next = logged("2026-11-27", nowMs + 86_400_000);
    expect(trainingDayCount([first, same], "Held1")).toBe(1);
    expect(trainingDayCount([first, next], "Held1")).toBe(2);
    const undone = voidEvent({ personId: "Held1", deviceId: "geraet", targetId: first.id, nowMs: nowMs + 3 });
    expect(trainingDayCount([first, undone], "Held1")).toBe(0);
    const late = voidEvent({
      personId: "Held1",
      deviceId: "geraet",
      targetId: first.id,
      nowMs: Date.parse("2026-12-04T08:00:00.000Z"),
    });
    expect(trainingDayCount([first, late], "Held1")).toBe(1);
    expect(trainingDayCount([first], "Held2")).toBe(0);
  });
});

describe("sync warning", () => {
  const now = 10_000_000;

  it("warns only for a failed sync or entries older than one hour", () => {
    expect(syncNeedsAttention(STATUS_SYNCHRON, null, now)).toBe(false);
    expect(syncNeedsAttention(STATUS_NOT_SYNCED, null, now)).toBe(false);
    expect(syncNeedsAttention("offline, 1 ungesendet", now - 60_000, now)).toBe(false);
    expect(syncNeedsAttention("offline, 1 ungesendet", now - UNSENT_WARN_MS, now)).toBe(false);
    expect(syncNeedsAttention("offline, 1 ungesendet", now - UNSENT_WARN_MS - 1, now)).toBe(true);
    expect(syncNeedsAttention(STATUS_FEHLER, null, now)).toBe(true);
    expect(syncNeedsAttention(STATUS_NEW_CODE, null, now)).toBe(true);
    expect(syncNeedsAttention(STATUS_APP_UPDATE, null, now)).toBe(true);
  });

  it("reads the oldest createdAt from outbound bodies", () => {
    const older = JSON.stringify({ createdAt: "2026-11-26T08:00:00.000Z" });
    const newer = JSON.stringify({ createdAt: "2026-11-26T09:00:00.000Z" });
    expect(queueSnapshot([newer, older, "kaputt"])).toEqual({
      count: 3,
      oldestMs: Date.parse("2026-11-26T08:00:00.000Z"),
    });
    expect(queueSnapshot([])).toEqual({ count: 0, oldestMs: null });
    expect(unsentPhrase(0)).toBe("Keine ungesendeten Einträge");
    expect(unsentPhrase(1)).toBe("1 ungesendeter Eintrag");
    expect(unsentPhrase(2)).toBe("2 ungesendete Einträge");
    expect(reloadHintVisible(true)).toBe(true);
    expect(reloadHintVisible(false)).toBe(false);
    expect(updateAction({ ready: false, blocked: false, revision: "a", seenRevision: null })).toBe("idle");
    expect(updateAction({ ready: true, blocked: false, revision: "", seenRevision: null })).toBe("idle");
    expect(updateAction({ ready: true, blocked: true, revision: "a", seenRevision: null })).toBe("hint");
    expect(updateAction({ ready: true, blocked: false, revision: "a", seenRevision: "a" })).toBe("hint");
    expect(updateAction({ ready: true, blocked: false, revision: "a", seenRevision: null })).toBe("reload");
    expect(updateAction({ ready: true, blocked: false, revision: "b", seenRevision: "a" })).toBe("reload");
    expect(decideReload({ ready: true, blocked: false, busy: true, suppressed: false, revision: "a", seenRevision: null })).toBe("hint");
    expect(decideReload({ ready: false, blocked: false, busy: true, suppressed: false, revision: "a", seenRevision: null })).toBe("idle");
    expect(decideReload({ ready: true, blocked: false, busy: true, suppressed: false, revision: "", seenRevision: null })).toBe("idle");
    expect(decideReload({ ready: true, blocked: false, busy: false, suppressed: true, revision: "a", seenRevision: null })).toBe("hint");
    expect(decideReload({ ready: true, blocked: true, busy: false, suppressed: false, revision: "a", seenRevision: null })).toBe("hint");
    expect(decideReload({ ready: true, blocked: false, busy: false, suppressed: false, revision: "a", seenRevision: null })).toBe("reload");
    const memory = new Map<string, string>();
    const storage = {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => {
        memory.set(key, value);
      },
    };
    expect(writeReloadMark("rev-a", () => storage)).toBe(true);
    expect(memory.get("califit-auto-reload")).toBe("rev-a");
    expect(writeReloadMark("rev-b", () => ({
      getItem: () => null,
      setItem: () => undefined,
    }))).toBe(false);
    expect(writeReloadMark("rev-c", () => {
      throw new Error("gesperrt");
    })).toBe(false);
    expect(writeReloadMark("rev-d", () => ({
      getItem: () => {
        throw new Error("gesperrt");
      },
      setItem: () => undefined,
    }))).toBe(false);
  });
});

describe("exercise icons", () => {
  it("points every exercise at its picture", () => {
    expect(ICON_EXERCISES).toEqual(["PUSHUP", "SQUAT", "SITUP", "PLANK", "JOG"]);
    for (const exercise of ICON_EXERCISES) {
      expect(exerciseImage(exercise)).toBe(`/art/stil/ex-${exercise}.webp`);
    }
  });
});

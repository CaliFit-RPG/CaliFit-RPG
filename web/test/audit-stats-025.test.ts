import { describe, expect, it } from "vitest";
import { displayXp, livingEntries, parseEventJson, rosterOf, type Exercise, type GameEvent } from "../src/engine";
import { projectWeeklyGoals } from "../src/game/goals";
import { goldFound, keysOf } from "../src/game/project-game";
import { SPORT_EVENT_TYPES } from "../src/ui/app-types";
import { formatBoardJog, formatBoardPlank } from "../src/ui/board-format";
import { formatCompact } from "../src/ui/format";
import { exerciseEvent, goalClaimedEvent, memberAddedEvent, missionEvent } from "../src/ui/journal";
import { levelXpBar, levelXpText, lifeOriginLabel } from "../src/ui/sheet-model";

const DEV = "01ARZ3NDEKTSV4RRFFQ69G5FAV";

function log(personId: string, exercise: Exercise, amount: number, localDate: string, nowMs: number): GameEvent {
  return exerciseEvent({ personId, deviceId: DEV, exercise, amount, localDate, nowMs });
}

describe("0.25.0 Statistik-, Großzahlen- & Balancing-Fixes", () => {
  it("H1: nutzt kaufmännische Rundung (displayXp) auch in Zielen und verhindert -0", () => {
    expect(Object.is(displayXp(-4), -0)).toBe(false);
    expect(displayXp(-4)).toBe(0);
    // 20 + 20 + 19,5 = 59,5 XP (595 Zehntel) -> displayXp = 60 XP == Lv-3-Wochenziel 60 XP!
    const day = "2026-12-02";
    const t0 = Date.parse("2026-12-02T09:00:00Z");
    const e1 = log("Held1", "PUSHUP", 20, day, t0); // 400 Zehntel = 40 XP
    const e2 = log("Held1", "PLANK", 26, day, t0 + 1000); // 195 Zehntel = 19,5 XP -> Summe 595 -> displayXp = 60 XP!
    const view = projectWeeklyGoals([e1, e2], "Held1", day);
    const xpGoal = view.personal.find((g) => g.id === "personal-xp");
    expect(xpGoal?.current).toBe(60);
    expect(xpGoal?.target).toBe(250);
    expect(xpGoal?.claimable).toBe(false);
  });

  it("H2: Solo-Familie hat lösbares family-variety-Ziel (<= 5 Übungen)", () => {
    const soloAdd = memberAddedEvent({
      personId: "Solo",
      deviceId: DEV,
      memberId: "Solo",
      name: "Solo",
      role: "admin",
      nowMs: Date.parse("2026-11-01T08:00:00Z"),
    });
    // Suche die family-variety-Woche unter 3 aufeinanderfolgenden Wochen
    const weeks = ["2026-12-06", "2026-12-13", "2026-12-20"];
    const varietyView = weeks.map((d) => projectWeeklyGoals([soloAdd], "Solo", d)).find((v) => v.family.id === "family-variety");
    expect(varietyView).toBeDefined();
    expect(varietyView!.family.target).toBeLessThanOrEqual(5);
    expect(varietyView!.family.target).toBe(4);
  });

  it("H3: livingEntries dedupliziert Event-IDs und respektiert asOf-Stichtag", () => {
    const valid = log("Held1", "PUSHUP", 20, "2026-12-05", Date.parse("2026-12-05T10:00:00Z"));
    const future = log("Held1", "PUSHUP", 30, "2026-12-08", Date.parse("2026-12-08T10:00:00Z"));
    const living = livingEntries([valid, valid, future], "Held1", "2026-12-05");
    expect(living).toHaveLength(1);
    expect(living[0]?.amount).toBe(20);
  });

  it("H4: goldFound respektiert asOf in .all und teilt Idle-Spannen verlustfrei über Mitternacht", () => {
    const mJan = missionEvent({
      personId: "Held1",
      deviceId: DEV,
      nowMs: Date.parse("2026-01-15T10:00:00Z"),
      stage: 1,
      won: true,
      durationS: 30,
      goldDelta: 100,
      keyUsed: false,
    });
    const mJun = missionEvent({
      personId: "Held1",
      deviceId: DEV,
      nowMs: Date.parse("2026-06-20T10:00:00Z"),
      stage: 2,
      won: true,
      durationS: 30,
      goldDelta: 500,
      keyUsed: false,
    });
    // Zukunfts-Mission darf in historischem goldFound.all NICHT auftauchen
    expect(goldFound([mJan, mJun], "Held1", "2026-01-30").all).toBe(100);
    expect(goldFound([mJan, mJun], "Held1", "2026-06-30").all).toBe(600);

    // Idle über Wochenwechsel So 2026-12-06 11:00 UTC (12:00 Berlin) -> Mo 2026-12-07 11:00 UTC (12:00 Berlin): genau 50/50!
    const idleCross = parseEventJson(
      JSON.stringify({
        id: "01ARZ3NDEKTSV4RRFFQ69G5FD1",
        type: "IdleCollected",
        personId: "Held1",
        deviceId: DEV,
        createdAt: "2026-12-07T11:00:00Z",
        localDate: "2026-12-07",
        schemaVersion: 1,
        payload: {
          fromTs: "2026-12-06T11:00:00Z",
          toTs: "2026-12-07T11:00:00Z",
          rulesVersion: 1,
          goldDelta: 100,
          materials: {},
        },
      }),
    )!;
    const mon = goldFound([idleCross], "Held1", "2026-12-07");
    expect(mon.week).toBe(50); // nur Montags-Anteil in neuer Woche W50!
    expect(mon.all).toBe(100); // Summe bleibt verlustfrei 100!
  });

  it("H5 & M4 & M5: Großzahlen-Formatierung ohne 100h-Deckel, ohne 1000k und ohne 7/7 vor Level-Up", () => {
    expect(formatBoardJog(6_000)).toBe("100h");
    expect(formatBoardJog(18_000)).toBe("300h");
    expect(formatBoardJog(54_651)).toBe("910h");
    expect(formatBoardPlank(360_000)).toBe("100h");
    expect(formatBoardPlank(1_080_000)).toBe("300h");

    expect(formatCompact(999_500)).toBe("999k");
    expect(formatCompact(999_999)).toBe("999k");
    expect(formatCompact(1_000_000)).toBe("1M");
    expect(formatCompact(-0.4)).toBe("0");
    expect(formatCompact(1_500_000_000)).toBe("1,5Mrd");

    expect(levelXpBar(1, 60)).toEqual({ current: 6, span: 7 });
    expect(levelXpText(99, 200_000)).toBe("20k XP");
    expect(lifeOriginLabel(1, 5, 80, 5)).toContain("Verteidigung 5 mal 4");
  });

  it("H7 & M1 & M2: MemberUpdated in SPORT_EVENT_TYPES, Zwei-Topf-Schlüssel reihenfolgeunabhängig & Date.parse-Sortierung", () => {
    expect(SPORT_EVENT_TYPES.has("MemberUpdated")).toBe(true);

    // M1: Start mit 6 Schlüsseln (6 Tage je 3 Sätze) + Daily (+1) + Familie (+3) ergibt unabhängig von Reihenfolge immer 10!
    const base = Date.parse("2026-11-20T08:00:00Z");
    const sixDays: GameEvent[] = [];
    for (let d = 1; d <= 6; d += 1) {
      const date = `2026-11-${String(20 + d).padStart(2, "0")}`;
      for (let s = 0; s < 3; s += 1) {
        sixDays.push(log("Held1", "PUSHUP", 10, date, base + d * 86_400_000 + s * 1000));
      }
    }
    const famEarly = goalClaimedEvent({ personId: "Held1", deviceId: DEV, goalId: "family-days", periodKey: "2026-W48", goldDelta: 80, keyDelta: 3, nowMs: Date.parse("2026-11-27T08:00:00Z") });
    const dailyLate = goalClaimedEvent({ personId: "Held1", deviceId: DEV, goalId: "daily-all", periodKey: "2026-11-27", goldDelta: 20, keyDelta: 1, nowMs: Date.parse("2026-11-27T09:00:00Z") });
    expect(keysOf([...sixDays, famEarly, dailyLate], "Held1")).toBe(10);

    // M2: .500Z nach Z (500ms später) darf keinen Gratisschlüssel erzeugen (3. Satz an .000Z, Verbrauch an .500Z)
    const ex1 = log("Held2", "PUSHUP", 10, "2026-12-06", Date.parse("2026-12-06T07:58:00.000Z"));
    const ex2 = log("Held2", "PUSHUP", 10, "2026-12-06", Date.parse("2026-12-06T07:59:00.000Z"));
    const exAtZero = log("Held2", "PUSHUP", 10, "2026-12-06", Date.parse("2026-12-06T08:00:00.000Z"));
    const spendHalfSecLater = missionEvent({
      personId: "Held2",
      deviceId: DEV,
      nowMs: Date.parse("2026-12-06T08:00:00.500Z"),
      stage: 1,
      won: true,
      durationS: 10,
      goldDelta: 40,
      keyUsed: true,
    });
    expect(keysOf([ex1, ex2, exAtZero, spendHalfSecLater], "Held2")).toBe(0);

    // Roster: expliziter Admin übernimmt auch wenn vorher ein Nicht-Admin kam
    const childFirst = memberAddedEvent({ personId: "Leo", deviceId: DEV, memberId: "Leo", name: "Leo", role: "member", nowMs: Date.parse("2026-01-01T08:00:00Z") });
    const held1Admin = memberAddedEvent({ personId: "Held1", deviceId: DEV, memberId: "Held1", name: "Held1", role: "admin", nowMs: Date.parse("2026-01-01T08:00:00.500Z") });
    const roster = rosterOf([childFirst, held1Admin]);
    expect(roster.find((m) => m.id === "Held1")?.role).toBe("admin");
    expect(roster.find((m) => m.id === "Leo")?.role).toBe("member");
  });

  it("Block C: Selbstkalibrierende Tagesziele passen sich fair an 6-Jähriges Kind vs. Athleten an", () => {
    // Suche nächsten Tag mit daily-pushup als Fokus-Tagesaufgabe
    let pushupDay = "2026-12-07";
    for (let i = 0; i < 14; i += 1) {
      const candidate = `2026-12-${String(7 + i).padStart(2, "0")}`;
      if (projectWeeklyGoals([], "Leo", candidate).daily.tasks[0]?.id === "daily-pushup") {
        pushupDay = candidate;
        break;
      }
    }
    // 6-jähriges Kind macht vorher 10 Tage je 8 Liegestütze -> Nach Pause sanfter Wiedereinstieg 15, Athlet nach Pause 110 (aktiv 145)!
    const kidEvents: GameEvent[] = [];
    const athleteEvents: GameEvent[] = [];
    for (let d = 1; d <= 10; d += 1) {
      const date = `2026-11-${String(15 + d).padStart(2, "0")}`;
      const ts = Date.parse(`${date}T10:00:00Z`);
      kidEvents.push(log("Leo", "PUSHUP", 8, date, ts));
      athleteEvents.push(log("Alex", "PUSHUP", 120, date, ts));
    }
    const kidTask = projectWeeklyGoals(kidEvents, "Leo", pushupDay, { level: 20, weekXp: 0, todayXp: 0 }).daily.tasks[0];
    const athPaused = projectWeeklyGoals(athleteEvents, "Alex", pushupDay, { level: 20, weekXp: 0, todayXp: 0 }).daily.tasks[0];
    const athActive = projectWeeklyGoals(
      [...athleteEvents, log("Alex", "PUSHUP", 150, "2026-12-05", Date.parse("2026-12-05T10:00:00Z"))],
      "Alex",
      pushupDay,
      { level: 20, weekXp: 0, todayXp: 0 },
    ).daily.tasks[0];
    expect(kidTask?.target).toBe(15);
    expect(athPaused?.target).toBe(110);
    expect(athActive?.target).toBe(145);
  });
});

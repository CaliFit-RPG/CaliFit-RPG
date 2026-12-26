import { describe, expect, it } from "vitest";
import { canonicalEventJson, parseEventJson, type Exercise, type GameEvent } from "../src/engine";
import { today } from "../src/engine/time";
import { dailyGoalIdFor, isoWeekKey, planGoalClaim, projectWeeklyGoals, scaleByLevel, weeklyXpTarget } from "../src/game/goals";
import { dayKeyProgress, goldFound, goldOf, keysOf } from "../src/game/project-game";
import { exerciseEvent, goalClaimedEvent, voidEvent } from "../src/ui/journal";

const DEV = "01ARZ3NDEKTSV4RRFFQ69G5FAV";

function log(personId: string, exercise: Exercise, amount: number, localDate: string, nowMs: number): GameEvent {
  return exerciseEvent({ personId, deviceId: DEV, exercise, amount, localDate, nowMs });
}

describe("Tages- & Wochenziele (0.27.0)", () => {
  it("berechnet ISO-Wochenschlüssel auch über Jahreswechsel korrekt", () => {
    expect(isoWeekKey("2026-01-01")).toBe("2026-W01");
    expect(isoWeekKey("2025-12-29")).toBe("2026-W01");
    expect(isoWeekKey("2026-12-06")).toBe("2026-W49");
    expect(isoWeekKey("2026-12-07")).toBe("2026-W50");
  });

  it("skaliert Aufgaben und Wochen-XP anspruchsvoll mit dem Helden-Level", () => {
    expect(scaleByLevel(1, 10, 45, 5)).toBe(10);
    expect(scaleByLevel(20, 10, 45, 5)).toBe(45);
    expect(weeklyXpTarget(1)).toBe(250);
    expect(weeklyXpTarget(5)).toBe(370);
    expect(weeklyXpTarget(10)).toBe(520);
    expect(weeklyXpTarget(30)).toBe(800);
  });

  it("rotiert alle 5 Fokus-Übungen der 3 Tagesaufgaben ohne direkte Wiederholung", () => {
    const days = ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"];
    const ids = days.map((d) => dailyGoalIdFor(d));
    expect(new Set(ids).size).toBe(5);
    expect(dailyGoalIdFor("2026-12-13")).not.toBe(dailyGoalIdFor("2026-12-14"));
  });

  it("vergibt den 3. Tagesschlüssel erst nach Abschluss ALLER 3 anspruchsvollen Tagesaufgaben", () => {
    const day = "2026-12-06";
    const t0 = Date.parse("2026-12-06T09:00:00Z");
    // 3×3 Sätze geben 2 Sport-Schlüssel, reichen aber noch NICHT für alle 3 Tagesaufgaben (z.B. 12 Sätze / 4×3 / 5 Übungen)
    const threeByThree: GameEvent[] = [
      log("Held1", "PUSHUP", 10, day, t0),
      log("Held1", "PUSHUP", 10, day, t0 + 1000),
      log("Held1", "PUSHUP", 10, day, t0 + 2000),
      log("Held1", "SQUAT", 10, day, t0 + 3000),
      log("Held1", "SQUAT", 10, day, t0 + 4000),
      log("Held1", "SQUAT", 10, day, t0 + 5000),
      log("Held1", "SITUP", 10, day, t0 + 6000),
      log("Held1", "SITUP", 10, day, t0 + 7000),
      log("Held1", "SITUP", 10, day, t0 + 8000),
    ];
    const partial = projectWeeklyGoals(threeByThree, "Held1", day);
    expect(partial.daily.id).toBe("daily-all");
    expect(partial.daily.tasks).toHaveLength(3);
    expect(partial.daily.claimable).toBe(false);
    expect(dayKeyProgress(threeByThree, "Held1", day).earnedToday).toBe(2);

    // Starkes Ganzkörper-Workout über alle 5 Übungen (15 Sätze, hohes Volumen) erfüllt alle 3 Tagesaufgaben!
    const fullDay: GameEvent[] = [
      ...[0, 1, 2].map((i) => log("Held1", "PUSHUP", 30, day, t0 + i * 1000)),
      ...[0, 1, 2].map((i) => log("Held1", "SQUAT", 45, day, t0 + (3 + i) * 1000)),
      ...[0, 1, 2].map((i) => log("Held1", "SITUP", 45, day, t0 + (6 + i) * 1000)),
      ...[0, 1, 2].map((i) => log("Held1", "PLANK", 100, day, t0 + (9 + i) * 1000)),
      ...[0, 1, 2].map((i) => log("Held1", "JOG", 15, day, t0 + (12 + i) * 1000)),
    ];

    const view = projectWeeklyGoals(fullDay, "Held1", day);
    expect(view.daily.periodKey).toBe(day);
    expect(view.daily.keyReward).toBe(1);
    expect(view.daily.current).toBe(3);
    expect(view.daily.target).toBe(3);
    expect(view.daily.claimable).toBe(true);
    expect(dayKeyProgress(fullDay, "Held1", day).totalToday).toBe(2);
    expect(keysOf(fullDay, "Held1")).toBe(2);

    const plan = planGoalClaim(fullDay, "Held1", day, view.daily.id);
    expect(plan).not.toBeNull();
    const claim = goalClaimedEvent({
      personId: "Held1",
      deviceId: DEV,
      goalId: plan!.id,
      periodKey: plan!.periodKey,
      goldDelta: plan!.goldReward,
      keyDelta: plan!.keyReward,
      nowMs: t0 + 30_000,
    });
    expect(parseEventJson(canonicalEventJson(claim))).toEqual(claim);

    const withClaim = [...fullDay, claim];
    expect(dayKeyProgress(withClaim, "Held1", day).dailyClaimed).toBe(true);
    expect(dayKeyProgress(withClaim, "Held1", day).totalToday).toBe(3);
    expect(keysOf(withClaim, "Held1")).toBe(3);
    expect(planGoalClaim(withClaim, "Held1", day, view.daily.id)).toBeNull();
  });

  it("rotiert Familien-Koop-Mottos über 3 Wochen mit anspruchsvollen Zielen und +3 Extraschlüsseln (Deckel 10)", () => {
    const weeks = ["2026-12-06", "2026-12-13", "2026-12-20"];
    const familyViews = weeks.map((d) => projectWeeklyGoals([], "Held3", d).family);
    expect(new Set(familyViews.map((f) => f.id))).toEqual(new Set(["family-days", "family-variety", "family-sets"]));
    // Bei 4 Standard-Familienmitgliedern: 20 Tage / 16 Übungen (je ≥3 Sätze) / 100 Sätze
    expect(familyViews.find((f) => f.id === "family-days")?.target).toBe(20);
    expect(familyViews.find((f) => f.id === "family-variety")?.target).toBe(16);
    expect(familyViews.find((f) => f.id === "family-sets")?.target).toBe(100);

    // 4 verschiedene persönliche Wochen-Challenges über 4 Wochen
    const fourWeeks = ["2026-12-06", "2026-12-13", "2026-12-20", "2026-12-27"];
    const rotatingPersonalIds = fourWeeks.map((d) => projectWeeklyGoals([], "Held3", d).personal[1]?.id);
    expect(new Set(rotatingPersonalIds)).toEqual(
      new Set(["personal-variety", "personal-sets", "personal-strength", "personal-combos"]),
    );

    // Familien-Wochenziel gibt +3 Schlüssel und stapelt ohne Vorratsobergrenze weiter
    const base = Date.parse("2026-11-20T08:00:00Z");
    const events: GameEvent[] = [];
    for (let d = 1; d <= 7; d += 1) {
      const date = `2026-11-${String(20 + d).padStart(2, "0")}`;
      for (let s = 0; s < 3; s += 1) {
        events.push(log("Held2", "PUSHUP", 10, date, base + d * 86_400_000 + s * 1000));
      }
    }
    expect(keysOf(events, "Held2")).toBe(7);

    const famClaim = goalClaimedEvent({
      personId: "Held2",
      deviceId: DEV,
      goalId: "family-days",
      periodKey: "2026-W49",
      goldDelta: 80,
      keyDelta: 3,
      nowMs: Date.parse("2026-12-06T12:00:00Z"),
    });
    const dupClaim = goalClaimedEvent({
      personId: "Held2",
      deviceId: DEV,
      goalId: "family-days",
      periodKey: "2026-W49",
      goldDelta: 80,
      keyDelta: 3,
      nowMs: Date.parse("2026-12-06T12:05:00Z"),
    });
    expect(keysOf([...events, famClaim], "Held2")).toBe(10);
    expect(keysOf([...events, famClaim, dupClaim], "Held2")).toBe(10);
    const day8 = [0, 1, 2].map((s) => log("Held2", "PUSHUP", 10, "2026-11-28", Date.parse("2026-11-28T08:00:00Z") + s * 1000));
    expect(keysOf([...events, famClaim, ...day8], "Held2")).toBe(11);
    expect(goldOf([...events, famClaim, dupClaim], "Held2")).toBe(80);
    expect(goldFound([...events, famClaim], "Held2", "2026-12-06").week).toBe(80);
  });

  it("ignoriert stornierte Einträge und schaltet die kumulierte Wochenbelohnung (+3× Gold + 1 Schlüssel) erst nach allen 3 Wochenzielen frei", () => {
    const t0 = Date.parse("2026-12-01T08:00:00Z");
    const e1 = log("Held1", "PUSHUP", 25, "2026-12-01", t0);
    const e2 = log("Held1", "SQUAT", 25, "2026-12-02", t0 + 86_400_000);
    const e3 = log("Held1", "PLANK", 60, "2026-12-03", t0 + 2 * 86_400_000);
    const e4 = log("Held1", "SITUP", 25, "2026-12-04", t0 + 3 * 86_400_000);
    const eVoid = log("Held1", "JOG", 10, "2026-12-05", t0 + 4 * 86_400_000);
    const v = voidEvent({ personId: "Held1", deviceId: DEV, targetId: eVoid.id, nowMs: t0 + 4 * 86_400_000 + 1000 });

    const partial = projectWeeklyGoals([e1, e2, e3, e4, eVoid, v], "Held1", "2026-12-06");
    const daysGoal = partial.personal.find((g) => g.id === "personal-days");
    expect(daysGoal?.target).toBe(4);
    expect(daysGoal?.current).toBe(4);
    expect(daysGoal?.done).toBe(true);
    expect(daysGoal?.claimable).toBe(false);
    expect(partial.weekly.id).toBe("personal-all");
    expect(partial.weekly.current).toBe(1);
    expect(partial.weekly.target).toBe(3);
    expect(partial.weekly.keyReward).toBe(1);
    expect(partial.weekly.claimable).toBe(false);
    expect(planGoalClaim([e1, e2, e3, e4, eVoid, v], "Held1", "2026-12-06", "personal-days")).toBeNull();
    expect(planGoalClaim([e1, e2, e3, e4, eVoid, v], "Held1", "2026-12-06", "personal-all")).toBeNull();

    // Alle 3 Wochenziele abschließen (5 Tage aktiv, 25 Sätze über alle 5 Übungen, hohes Volumen & Wochen-XP)
    const fullWeek: GameEvent[] = [0, 1, 2, 3, 4].flatMap((d) => {
      const date = `2026-12-0${d + 1}`;
      const dayMs = t0 + d * 86_400_000;
      return [
        log("Held1", "PUSHUP", 35, date, dayMs + 1000),
        log("Held1", "SQUAT", 45, date, dayMs + 2000),
        log("Held1", "SITUP", 35, date, dayMs + 3000),
        log("Held1", "PLANK", 60, date, dayMs + 4000),
        log("Held1", "JOG", 15, date, dayMs + 5000),
      ];
    });
    const doneView = projectWeeklyGoals(fullWeek, "Held1", "2026-12-06");
    expect(doneView.weekly.current).toBe(3);
    expect(doneView.weekly.target).toBe(3);
    expect(doneView.weekly.done).toBe(true);
    expect(doneView.weekly.claimable).toBe(true);
    expect(doneView.weekly.keyReward).toBe(1);
    expect(doneView.weekly.goldReward).toBe(120);

    const plan = planGoalClaim(fullWeek, "Held1", "2026-12-06", "personal-all");
    expect(plan).not.toBeNull();
    const claim = goalClaimedEvent({
      personId: "Held1",
      deviceId: DEV,
      goalId: plan!.id,
      periodKey: plan!.periodKey,
      goldDelta: plan!.goldReward,
      keyDelta: plan!.keyReward,
      nowMs: t0 + 5 * 86_400_000,
    });
    expect(parseEventJson(canonicalEventJson(claim))).toEqual(claim);
    const keysBefore = keysOf(fullWeek, "Held1");
    expect(keysOf([...fullWeek, claim], "Held1")).toBe(keysBefore + 1);
    expect(goldOf([...fullWeek, claim], "Held1")).toBe(120);
    expect(projectWeeklyGoals([...fullWeek, claim], "Held1", "2026-12-06").weekly.claimed).toBe(true);
  });

  it("startet Joggen-Daily bei 5 Min., skaliert mit eigenem Verlauf und zählt Mini-Sätze (<5 Wdh. / <3 Min.) nicht als Satz", () => {
    const jogDays = ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"];
    const jogDay = jogDays.find((d) => dailyGoalIdFor(d) === "daily-jog")!;
    const coldJog = projectWeeklyGoals([], "Held3", jogDay).daily.tasks.find((t) => t.id === "daily-jog");
    expect(coldJog?.target).toBe(5);
    expect(coldJog?.title).toBe("5 Min. Laufen");

    // Nach 3× 10 Min. Joggen in den Vortagen skaliert die Joggen-Tagesaufgabe selbstkalibrierend mit:
    // Ohne erledigtes 2026-12-04-Jog-Daily -> "ease" (10 Min.), mit 1× erledigt -> "normal" (12 Min.), mit 2× in Folge -> "flow" (13 Min.)
    const hist = [
      log("Held3", "JOG", 10, "2026-12-01", Date.parse("2026-12-01T10:00:00Z")),
      log("Held3", "JOG", 10, "2026-12-02", Date.parse("2026-12-02T10:00:00Z")),
      log("Held3", "JOG", 10, "2026-12-03", Date.parse("2026-12-03T10:00:00Z")),
    ];
    const easeJog = projectWeeklyGoals(hist, "Held3", jogDay).daily.tasks.find((t) => t.id === "daily-jog");
    expect(easeJog?.target).toBe(10);
    const withDec4 = [
      ...hist,
      log("Held3", "JOG", 12, "2026-12-04", Date.parse("2026-12-04T10:00:00Z")),
    ];
    const normalJog = projectWeeklyGoals(withDec4, "Held3", jogDay).daily.tasks.find((t) => t.id === "daily-jog");
    expect(normalJog?.target).toBe(12);
    const withBothJog = [
      ...withDec4,
      log("Held3", "JOG", 12, "2026-11-26", Date.parse("2026-11-26T10:00:00Z")),
    ];
    const flowJog = projectWeeklyGoals(withBothJog, "Held3", jogDay).daily.tasks.find((t) => t.id === "daily-jog");
    expect(flowJog?.target).toBe(13);

    // Mini-Einträge (<5 Wdh. / <3 Min. Joggen) vergeben keine Satz-Schlüssel und erhöhen keine Satz-Ziele
    const setsDay = ["2026-12-06", "2026-12-13", "2026-12-20"].find((d) => projectWeeklyGoals([], "Held3", d).family.id === "family-sets")!;
    const t0 = Date.parse(`${setsDay}T09:00:00Z`);
    const miniSets: GameEvent[] = [
      log("Held3", "PUSHUP", 4, setsDay, t0),
      log("Held3", "PUSHUP", 4, setsDay, t0 + 1000),
      log("Held3", "PUSHUP", 4, setsDay, t0 + 2000),
      log("Held3", "JOG", 2, setsDay, t0 + 3000),
      log("Held3", "JOG", 2, setsDay, t0 + 4000),
      log("Held3", "JOG", 2, setsDay, t0 + 5000),
    ];
    expect(dayKeyProgress(miniSets, "Held3", setsDay).earnedToday).toBe(0);
    expect(keysOf(miniSets, "Held3")).toBe(0);
    const setsView = projectWeeklyGoals(miniSets, "Held3", setsDay);
    expect(setsView.family.id).toBe("family-sets");
    expect(setsView.family.current).toBe(0);
  });

  it("liefert Übungs-Aufschlüsselung für 4×3-Sätze, Alle-5-Übungen und persönliche Vielfalt", () => {
    const day = ["2026-12-07", "2026-12-08", "2026-12-09"].find((d) =>
      projectWeeklyGoals([], "Held3", d).daily.tasks.some((t) => t.id === "daily-variety"),
    )!;
    const t0 = Date.parse(`${day}T10:00:00Z`);
    const events: GameEvent[] = [
      log("Held3", "PUSHUP", 10, day, t0),
      log("Held3", "PUSHUP", 10, day, t0 + 1000),
      log("Held3", "PUSHUP", 10, day, t0 + 2000),
      log("Held3", "SQUAT", 10, day, t0 + 3000),
      log("Held3", "SQUAT", 10, day, t0 + 4000),
      log("Held3", "PLANK", 30, day, t0 + 5000),
    ];
    const variety = projectWeeklyGoals(events, "Held3", day).daily.tasks.find((t) => t.id === "daily-variety");
    expect(variety?.breakdown).toEqual([
      { exercise: "PUSHUP", count: 3, target: 3 },
      { exercise: "SQUAT", count: 2, target: 3 },
      { exercise: "SITUP", count: 0, target: 3 },
      { exercise: "PLANK", count: 1, target: 3 },
      { exercise: "JOG", count: 0, target: 3 },
    ]);

    const all5Day = ["2026-12-07", "2026-12-08", "2026-12-09"].find((d) =>
      projectWeeklyGoals([], "Held3", d).daily.tasks.some((t) => t.id === "daily-all5"),
    )!;
    const tAll5 = Date.parse(`${all5Day}T10:00:00Z`);
    const all5 = projectWeeklyGoals([log("Held3", "JOG", 5, all5Day, tAll5)], "Held3", all5Day).daily.tasks.find(
      (t) => t.id === "daily-all5",
    );
    expect(all5?.breakdown?.find((b) => b.exercise === "JOG")).toEqual({ exercise: "JOG", count: 1, target: 1 });

    const varietyWeekDay = ["2026-12-06", "2026-12-13", "2026-12-20", "2026-12-27"].find((d) =>
      projectWeeklyGoals([], "Held3", d).personal.some((p) => p.id === "personal-variety"),
    )!;
    const w0 = Date.parse(`${varietyWeekDay}T10:00:00Z`);
    const pVariety = projectWeeklyGoals([log("Held3", "SITUP", 12, varietyWeekDay, w0)], "Held3", varietyWeekDay).personal.find(
      (p) => p.id === "personal-variety",
    );
    expect(pVariety?.breakdown?.find((b) => b.exercise === "SITUP")).toEqual({ exercise: "SITUP", count: 1, target: 3 });
  });

  it("wechselt offene Tages- und Wochenaufgaben exakt um 0 Uhr Europe/Berlin (Winter- & Sommerzeit)", () => {
    // Winterzeit (CET = UTC+1): 22:59:59Z ist noch Vortag, 23:00:00Z bereits Folgetag
    const d1Winter = today({ now: () => Date.parse("2026-12-07T22:59:59Z") });
    const d2Winter = today({ now: () => Date.parse("2026-12-07T23:00:00Z") });
    expect(d1Winter).toBe("2026-12-07");
    expect(d2Winter).toBe("2026-12-08");
    const partialDay = [log("Held1", "PUSHUP", 10, d1Winter, Date.parse("2026-12-07T18:00:00Z"))];
    const g1W = projectWeeklyGoals(partialDay, "Held1", d1Winter);
    const g2W = projectWeeklyGoals(partialDay, "Held1", d2Winter);
    expect(g1W.daily.tasks[0]?.id).not.toBe(g2W.daily.tasks[0]?.id);
    expect(g2W.daily.tasks[0]?.current).toBe(0);

    // Sommerzeit (CEST = UTC+2): 21:59:59Z ist noch Vortag, 22:00:00Z bereits Folgetag
    const d1Summer = today({ now: () => Date.parse("2026-06-15T21:59:59Z") });
    const d2Summer = today({ now: () => Date.parse("2026-06-15T22:00:00Z") });
    expect(d1Summer).toBe("2026-06-15");
    expect(d2Summer).toBe("2026-06-16");
    expect(dailyGoalIdFor(d1Summer)).not.toBe(dailyGoalIdFor(d2Summer));

    // Wochenwechsel Montag 0 Uhr Europe/Berlin (trotz unvollständiger Vorwochen-Aufgaben)
    const sunNight = today({ now: () => Date.parse("2026-12-13T22:59:59Z") });
    const monMidnight = today({ now: () => Date.parse("2026-12-13T23:00:00Z") });
    const wSun = projectWeeklyGoals(partialDay, "Held1", sunNight);
    const wMon = projectWeeklyGoals(partialDay, "Held1", monMidnight);
    expect(wSun.periodKey).toBe("2026-W50");
    expect(wMon.periodKey).toBe("2026-W51");
    expect(wSun.personal[1]?.id).not.toBe(wMon.personal[1]?.id);
    expect(wSun.family.id).not.toBe(wMon.family.id);
  });

  it("passt Tagesaufgaben wie ein adaptiver Trainingsplan in beide Richtungen an (Flow, Normal, Entlastung, Wiedereinstieg)", () => {
    const day = "2026-12-09"; // daily-squat (Vorzyklen: 2026-12-06, 2026-12-01)
    expect(dailyGoalIdFor(day)).toBe("daily-squat");
    expect(dailyGoalIdFor("2026-12-06")).toBe("daily-squat");
    expect(dailyGoalIdFor("2026-12-01")).toBe("daily-squat");

    // 1. Freundliche Kaltstart-Werte auf Stufe 1 ohne Historie
    const coldPush = projectWeeklyGoals([], "Held3", "2026-12-08", { level: 1, todayXp: 0, weekXp: 0 });
    const coldSquat = projectWeeklyGoals([], "Held3", "2026-12-09", { level: 1, todayXp: 0, weekXp: 0 });
    const coldSitup = projectWeeklyGoals([], "Held3", "2026-12-10", { level: 1, todayXp: 0, weekXp: 0 });
    const coldPlank = projectWeeklyGoals([], "Held3", "2026-12-11", { level: 1, todayXp: 0, weekXp: 0 });
    const coldJog = projectWeeklyGoals([], "Held3", "2026-12-12", { level: 1, todayXp: 0, weekXp: 0 });
    expect(coldPush.daily.tasks.find((t) => t.id === "daily-pushup")?.target).toBe(25);
    expect(coldSquat.daily.tasks.find((t) => t.id === "daily-squat")?.target).toBe(35);
    expect(coldSitup.daily.tasks.find((t) => t.id === "daily-situp")?.target).toBe(35);
    expect(coldPlank.daily.tasks.find((t) => t.id === "daily-plank")?.target).toBe(90);
    expect(coldJog.daily.tasks.find((t) => t.id === "daily-jog")?.target).toBe(5);
    expect(coldPush.daily.tasks.find((t) => t.id === "daily-xp")?.target).toBe(60);

    // 2. Held1 mit 28-Tage-Median 70 Kniebeugen (70 auf Nicht-Focus-Tagen 2026-12-07 & 2026-12-08)
    const held1Base: GameEvent[] = [
      log("Held1", "SQUAT", 70, "2026-12-07", Date.parse("2026-12-07T10:00:00Z")),
      log("Held1", "SQUAT", 70, "2026-12-08", Date.parse("2026-12-08T10:00:00Z")),
    ];
    // Keine älteren Focus-Tage vor firstEntryDate -> "normal" (70 * 1.20 = 84 -> 85)
    expect(
      projectWeeklyGoals(held1Base, "Held1", day, { level: 10, weekXp: 0, todayXp: 0 }).daily.tasks.find((t) => t.id === "daily-squat")?.target,
    ).toBe(85);

    // Pause / beide Vorzyklen (2026-12-06 & 2026-12-01) verpasst -> "rebound" (70 * 0.90 = 63 -> 65)
    const held1Rebound: GameEvent[] = [
      ...held1Base,
      log("Held1", "SQUAT", 70, "2026-11-29", Date.parse("2026-11-29T10:00:00Z")),
    ];
    expect(
      projectWeeklyGoals(held1Rebound, "Held1", day, { level: 10, weekXp: 0, todayXp: 0 }).daily.tasks.find((t) => t.id === "daily-squat")?.target,
    ).toBe(65);

    // Vorvorzyklus 2026-12-01 geschafft, letzten (2026-12-06) nicht geschafft -> "ease" (70 * 1.05 = 73.5 -> 75)
    const held1Ease: GameEvent[] = [
      ...held1Rebound,
      goalClaimedEvent({
        personId: "Held1",
        deviceId: DEV,
        goalId: "daily-all",
        periodKey: "2026-12-01",
        goldDelta: 30,
        keyDelta: 1,
        nowMs: Date.parse("2026-12-01T18:00:00Z"),
      }),
    ];
    expect(
      projectWeeklyGoals(held1Ease, "Held1", day, { level: 10, weekXp: 0, todayXp: 0 }).daily.tasks.find((t) => t.id === "daily-squat")?.target,
    ).toBe(75);

    // Letzten Focus-Tag 2026-12-06 geschafft, 2026-12-01 nicht -> "normal" (85)
    const held1Normal: GameEvent[] = [
      ...held1Rebound,
      log("Held1", "SQUAT", 70, "2026-12-06", Date.parse("2026-12-06T10:00:00Z")),
      goalClaimedEvent({
        personId: "Held1",
        deviceId: DEV,
        goalId: "daily-all",
        periodKey: "2026-12-06",
        goldDelta: 30,
        keyDelta: 1,
        nowMs: Date.parse("2026-12-06T18:00:00Z"),
      }),
    ];
    expect(
      projectWeeklyGoals(held1Normal, "Held1", day, { level: 10, weekXp: 0, todayXp: 0 }).daily.tasks.find((t) => t.id === "daily-squat")?.target,
    ).toBe(85);

    // Beide Vorzyklen 2026-12-01 & 2026-12-06 geschafft -> "flow" (70 * 1.30 = 91 -> 90)
    const held1Flow: GameEvent[] = [
      ...held1Normal,
      goalClaimedEvent({
        personId: "Held1",
        deviceId: DEV,
        goalId: "daily-all",
        periodKey: "2026-12-01",
        goldDelta: 30,
        keyDelta: 1,
        nowMs: Date.parse("2026-12-01T18:00:00Z"),
      }),
    ];
    expect(
      projectWeeklyGoals(held1Flow, "Held1", day, { level: 10, weekXp: 0, todayXp: 0 }).daily.tasks.find((t) => t.id === "daily-squat")?.target,
    ).toBe(90);

    // Heutige Einträge verändern das heutige Ziel nicht
    const held1WithToday = [...held1Flow, log("Held1", "SQUAT", 150, day, Date.parse(`${day}T09:00:00Z`))];
    expect(
      projectWeeklyGoals(held1WithToday, "Held1", day, { level: 10, weekXp: 0, todayXp: 0 }).daily.tasks.find((t) => t.id === "daily-squat")?.target,
    ).toBe(90);

    // 3. Held3 mit Median 55 Kniebeugen: 70 (Flow), 65 (Normal), 60 (Ease), 50 (Rebound)
    const held3Base: GameEvent[] = [
      log("Held3", "SQUAT", 55, "2026-12-07", Date.parse("2026-12-07T10:00:00Z")),
      log("Held3", "SQUAT", 55, "2026-12-08", Date.parse("2026-12-08T10:00:00Z")),
    ];
    expect(
      projectWeeklyGoals(held3Base, "Held3", day, { level: 6, weekXp: 0, todayXp: 0 }).daily.tasks.find((t) => t.id === "daily-squat")?.target,
    ).toBe(65);
    const held3Rebound = [...held3Base, log("Held3", "SQUAT", 55, "2026-11-29", Date.parse("2026-11-29T10:00:00Z"))];
    expect(
      projectWeeklyGoals(held3Rebound, "Held3", day, { level: 6, weekXp: 0, todayXp: 0 }).daily.tasks.find((t) => t.id === "daily-squat")?.target,
    ).toBe(50);
    const held3Ease = [
      ...held3Rebound,
      goalClaimedEvent({
        personId: "Held3",
        deviceId: DEV,
        goalId: "daily-squat",
        periodKey: "2026-12-01",
        goldDelta: 20,
        keyDelta: 1,
        nowMs: Date.parse("2026-12-01T18:00:00Z"),
      }),
    ];
    expect(
      projectWeeklyGoals(held3Ease, "Held3", day, { level: 6, weekXp: 0, todayXp: 0 }).daily.tasks.find((t) => t.id === "daily-squat")?.target,
    ).toBe(60);
    const held3Flow = [
      ...held3Ease,
      goalClaimedEvent({
        personId: "Held3",
        deviceId: DEV,
        goalId: "daily-squat",
        periodKey: "2026-12-06",
        goldDelta: 20,
        keyDelta: 1,
        nowMs: Date.parse("2026-12-06T18:00:00Z"),
      }),
    ];
    expect(
      projectWeeklyGoals(held3Flow, "Held3", day, { level: 6, weekXp: 0, todayXp: 0 }).daily.tasks.find((t) => t.id === "daily-squat")?.target,
    ).toBe(70);

    // 4. daily-xp Regelkreis über die 2 Vortage (2026-12-07 & 2026-12-08)
    // Je 50 Liegestütz = 100 XP Basis -> Median bleibt 100 XP
    const xpHist: GameEvent[] = [
      log("Held1", "PUSHUP", 50, "2026-12-04", Date.parse("2026-12-04T10:00:00Z")),
      log("Held1", "PUSHUP", 50, "2026-12-05", Date.parse("2026-12-05T10:00:00Z")),
      log("Held1", "PUSHUP", 50, "2026-12-06", Date.parse("2026-12-06T10:00:00Z")),
    ];
    // 2 Vortage (12-07 & 12-08) ohne Aktivität -> Rebound (100 * 0.90 = 90 XP)
    expect(
      projectWeeklyGoals(xpHist, "Held1", day, { level: 10, weekXp: 0, todayXp: 0 }).daily.tasks.find((t) => t.id === "daily-xp")?.target,
    ).toBe(90);
    // 12-07 erledigt (65 Liegestütz = 130 XP >= 120), 12-08 verpasst -> Ease (100 * 1.05 -> 110 XP)
    const xpEase = [
      ...xpHist,
      log("Held1", "PUSHUP", 65, "2026-12-07", Date.parse("2026-12-07T10:00:00Z")),
    ];
    expect(
      projectWeeklyGoals(xpEase, "Held1", day, { level: 10, weekXp: 0, todayXp: 0 }).daily.tasks.find((t) => t.id === "daily-xp")?.target,
    ).toBe(110);
    // 12-08 erledigt, 12-07 verpasst -> Normal (100 * 1.20 = 120 XP)
    const xpNormal = [
      ...xpHist,
      log("Held1", "PUSHUP", 65, "2026-12-08", Date.parse("2026-12-08T10:00:00Z")),
    ];
    expect(
      projectWeeklyGoals(xpNormal, "Held1", day, { level: 10, weekXp: 0, todayXp: 0 }).daily.tasks.find((t) => t.id === "daily-xp")?.target,
    ).toBe(120);
    // Beide Vortage (12-07 & 12-08) erledigt -> Flow (100 * 1.25 -> 130 XP)
    const xpFlow = [
      ...xpNormal,
      log("Held1", "PUSHUP", 65, "2026-12-07", Date.parse("2026-12-07T10:00:00Z")),
    ];
    expect(
      projectWeeklyGoals(xpFlow, "Held1", day, { level: 10, weekXp: 0, todayXp: 0 }).daily.tasks.find((t) => t.id === "daily-xp")?.target,
    ).toBe(130);
  });

  it("hält persönliche Wochenziele und Familien-Wochenziel trotz Level-Up und Aktivitätswechsel mitten in der Woche stabil", () => {
    // 1. Level-Up mitten in der Woche (Montag 2026-12-07 bis Sonntag 2026-12-13)
    const mon = "2026-12-07";
    const wed = "2026-12-09";
    const sun = "2026-12-13";
    const nextMon = "2026-12-14";
    const monBase = projectWeeklyGoals([], "Held3", mon);
    const midWeekEvents: GameEvent[] = [
      log("Held3", "PUSHUP", 150, mon, Date.parse("2026-12-07T09:00:00Z")),
      log("Held3", "SQUAT", 200, "2026-12-08", Date.parse("2026-12-08T09:00:00Z")),
      log("Held3", "SITUP", 200, wed, Date.parse("2026-12-09T09:00:00Z")),
    ];
    // Selbst mit aktuellem Hint { level: 7 } bleiben alle Wochenziele von Montag bis Sonntag exakt wie am Montagmorgen
    const wedView = projectWeeklyGoals(midWeekEvents, "Held3", wed, { level: 7 });
    const sunView = projectWeeklyGoals(midWeekEvents, "Held3", sun, { level: 7 });
    expect(wedView.personal.map((g) => g.target)).toEqual(monBase.personal.map((g) => g.target));
    expect(sunView.personal.map((g) => g.target)).toEqual(monBase.personal.map((g) => g.target));
    expect(sunView.personal.find((g) => g.id === "personal-days")?.target).toBe(4);
    // Erst ab Montag der neuen Woche (2026-12-14) greift das neue Level (>= 5 -> 5 Tage aktiv)
    const nextMonView = projectWeeklyGoals(midWeekEvents, "Held3", nextMon);
    expect(nextMonView.personal.find((g) => g.id === "personal-days")?.target).toBe(5);

    // 2. Familien-Wochenziel: activeCount bleibt die gesamte Woche auf Stand Sonntag vor Wochenbeginn
    // 2 aktive Mitglieder (Held1 & Held2 am 2026-11-26) in [2026-11-23 .. 2026-12-06] -> activeCount = 2
    const famHist: GameEvent[] = [
      log("Held1", "PUSHUP", 20, "2026-11-26", Date.parse("2026-11-26T10:00:00Z")),
      log("Held2", "SQUAT", 20, "2026-11-26", Date.parse("2026-11-26T10:01:00Z")),
    ];
    const famMon = projectWeeklyGoals(famHist, "Held1", mon).family;
    // Held3 steigt am Donnerstag (10.12.) neu ein und Admins/Helden2 Eintrag rutscht am Freitag (11.12.) aus [day-14..day]
    const famWithMidWeekJoin = [
      ...famHist,
      log("Held3", "PUSHUP", 20, "2026-12-10", Date.parse("2026-12-10T10:00:00Z")),
    ];
    const famThu = projectWeeklyGoals(famWithMidWeekJoin, "Held1", "2026-12-10").family;
    const famFri = projectWeeklyGoals(famWithMidWeekJoin, "Held1", "2026-12-11").family;
    const famSun = projectWeeklyGoals(famWithMidWeekJoin, "Held1", sun).family;
    expect(famThu.target).toBe(famMon.target);
    expect(famFri.target).toBe(famMon.target);
    expect(famSun.target).toBe(famMon.target);
    // Ab nächstem Montag (2026-12-14) gilt das neue 14-Tage-Fenster [2026-11-30 .. 2026-12-13] (nur noch Held3 aktiv -> 1)
    const famNextMon = projectWeeklyGoals(famWithMidWeekJoin, "Held1", nextMon).family;
    expect(famNextMon.target).not.toBe(famMon.target);
  });
});

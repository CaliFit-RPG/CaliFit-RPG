import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import {
  berlinDate,
  board,
  canonicalEventJson,
  displayXp,
  parseEventJson,
  project,
  sportTotals,
  type Exercise,
  type GameEvent,
} from "../src/engine";
import { DROP_CELLS, IDLE_DROP_CHANCE, IDLE_PITY_HOURS, dropWeights } from "../src/game/drops";
import { dailyGoalIdFor, isoWeekKey, projectWeeklyGoals } from "../src/game/goals";
import { dayKeyProgress, goldFound, goldOf, keysOf } from "../src/game/project-game";
import { BOSS_TROPHY_CHANCE, idleDryHours, idleLootFor, inventory, wornItems } from "../src/game/worn";
import {
  chestBoughtEvent,
  correctEvent,
  exerciseEvent,
  goalClaimedEvent,
  idleEvent,
  itemEvent,
  itemSoldEvent,
  itemUpgradedEvent,
  lookEvent,
  memberAddedEvent,
  missionEvent,
  pointEvent,
  skillLoadoutEvent,
  skillUnlockEvent,
  voidEvent,
} from "../src/ui/journal";

const DEV_A = "01ARZ3NDEKTSV4RRFFQ69G5FAV";
const DEV_B = "01ARZ3NDEKTSV4RRFFQ69G5FBW";
const HOUR_MS = 3_600_000;

function ex(personId: string, exercise: Exercise, amount: number, localDate: string, nowMs: number, deviceId = DEV_A): GameEvent {
  return exerciseEvent({ personId, deviceId, exercise, amount, localDate, nowMs });
}

describe("Live-Update-Schutz, Kalenderwechsel, Kinder-Joggen & Idle-Carry (v0.30.x)", () => {
  it("schützt Live-Spielstände deterministisch vor XP-Verlust, Doppelzählung und Item-Schwund (Golden Savegame)", () => {
    const t0 = Date.parse("2026-12-01T07:30:00.000Z");
    const mHeld1 = memberAddedEvent({ personId: "Held1", deviceId: DEV_A, memberId: "Held1", name: "Held1", role: "admin", nowMs: t0 });
    const mHeld3 = memberAddedEvent({ personId: "Held1", deviceId: DEV_A, memberId: "Held3", name: "Held3", role: "member", nowMs: t0 + 10 });
    const look = lookEvent({
      personId: "Held3",
      deviceId: DEV_B,
      choice: { sex: "m", hair: 1, hairColor: 2, eyeColor: 1, top: 3, pants: 2, shoes: 1 },
      nowMs: t0 + 100,
    });
    const set1 = ex("Held3", "PUSHUP", 15, "2026-12-01", t0 + 1_000, DEV_B);
    const set2 = ex("Held3", "SQUAT", 25, "2026-12-01", t0 + 2_000, DEV_B);
    const set2Corr = correctEvent({ personId: "Held3", deviceId: DEV_B, targetId: set2.id, amount: 30, nowMs: t0 + 3_000 });
    const setMistake = ex("Held3", "PUSHUP", 99, "2026-12-01", t0 + 4_000, DEV_B);
    const setVoid = voidEvent({ personId: "Held3", deviceId: DEV_B, targetId: setMistake.id, nowMs: t0 + 5_000 });
    const set3 = ex("Held3", "SITUP", 20, "2026-12-01", t0 + 6_000, DEV_B);
    const alloc = pointEvent({ personId: "Held3", deviceId: DEV_B, attribute: "STR", nowMs: t0 + 7_000 });

    const sword = {
      itemId: "01ARZ3NDEKTSV4RRFFQ69G5SWD",
      slot: "waffe" as const,
      ilvl: 1,
      quality: 1 as const,
      bonus: { dmg: 4 },
    };
    const boots = {
      itemId: "01ARZ3NDEKTSV4RRFFQ69G5BTS",
      slot: "schuhe" as const,
      ilvl: 1,
      quality: 0 as const,
      bonus: { life: 2 },
    };
    const ringTrophy = {
      itemId: "01ARZ3NDEKTSV4RRFFQ69G5RNG",
      slot: "ring" as const,
      ilvl: 16,
      quality: 5 as const,
      uniqueId: "klingenRing",
      bonus: { dmg: 12, critChance: 6 },
    };

    const win1 = missionEvent({
      personId: "Held3",
      deviceId: DEV_B,
      stage: 1,
      won: true,
      durationS: 32,
      goldDelta: 65,
      keyUsed: true,
      loot: [sword, boots],
      nowMs: t0 + 10_000,
    });
    const bossWin = missionEvent({
      personId: "Held3",
      deviceId: DEV_B,
      stage: 20,
      won: true,
      durationS: 48,
      goldDelta: 350,
      keyUsed: true,
      loot: [ringTrophy],
      nowMs: t0 + 20_000,
    });
    const idleClaim = idleEvent({
      personId: "Held3",
      deviceId: DEV_B,
      fromMs: t0 + 20_000,
      goldDelta: 120,
      loot: [],
      nowMs: t0 + 20_000 + 2 * HOUR_MS,
    });
    const eqSword = itemEvent({ personId: "Held3", deviceId: DEV_B, itemId: sword.itemId, slot: "waffe", nowMs: t0 + 3 * HOUR_MS });
    const eqRing = itemEvent({ personId: "Held3", deviceId: DEV_B, itemId: ringTrophy.itemId, slot: "ring1", nowMs: t0 + 3 * HOUR_MS + 100 });
    const upgSword = itemUpgradedEvent({
      personId: "Held3",
      deviceId: DEV_B,
      itemId: sword.itemId,
      kind: "level",
      ilvl: 2,
      quality: 1,
      bonus: { dmg: 4 },
      goldSpent: 20,
      nowMs: t0 + 3 * HOUR_MS + 200,
    });
    const soldBoots = itemSoldEvent({ personId: "Held3", deviceId: DEV_B, itemId: boots.itemId, tier: 1, stage: 1, nowMs: t0 + 3 * HOUR_MS + 300 });
    const chestItem = {
      itemId: "01ARZ3NDEKTSV4RRFFQ69G5CHS",
      slot: "umhang" as const,
      ilvl: 2,
      quality: 2 as const,
      bonus: { life: 5, gold: 4 },
    };
    const chest = chestBoughtEvent({
      personId: "Held3",
      deviceId: DEV_B,
      stage: 1,
      goldSpent: 150,
      loot: [chestItem],
      nowMs: t0 + 3 * HOUR_MS + 400,
    });
    const skillUnlock = skillUnlockEvent({ personId: "Held3", deviceId: DEV_B, skillId: "spurt", goldSpent: 150, nowMs: t0 + 3 * HOUR_MS + 500 });
    const loadout = skillLoadoutEvent({
      personId: "Held3",
      deviceId: DEV_B,
      slots: ["charge", "breath", "spurt", null],
      nowMs: t0 + 3 * HOUR_MS + 600,
    });
    const goalClaim = goalClaimedEvent({
      personId: "Held3",
      deviceId: DEV_B,
      goalId: "daily-all",
      periodKey: "2026-12-01",
      goldDelta: 45,
      keyDelta: 1,
      nowMs: t0 + 3 * HOUR_MS + 700,
    });

    const originalEvents: GameEvent[] = [
      mHeld1,
      mHeld3,
      look,
      set1,
      set2,
      set2Corr,
      setMistake,
      setVoid,
      set3,
      alloc,
      win1,
      bossWin,
      idleClaim,
      eqSword,
      eqRing,
      upgSword,
      soldBoots,
      chest,
      skillUnlock,
      loadout,
      goalClaim,
    ];

    // Kanonisches JSONL-Roundtrip wie in califit-gruppe.jsonl + doppelter Sync-Import (Idempotenz!)
    const jsonlLines = originalEvents.map((ev) => canonicalEventJson(ev));
    const parsedOnce = jsonlLines.map((line) => {
      const parsed = parseEventJson(line);
      expect(parsed).not.toBeNull();
      return parsed!;
    });
    const duplicatedAcrossDevices = [...parsedOnce, ...parsedOnce.slice().reverse()];

    const famOnce = project(parsedOnce, "2026-12-01");
    const famDup = project(duplicatedAcrossDevices, "2026-12-01");
    expect(famDup.Held3.view).toEqual(famOnce.Held3.view);
    expect(famDup.Held3.board).toEqual(famOnce.Held3.board);
    expect(famDup.Held3.look).toEqual(famOnce.Held3.look);

    // Exakte Sportmengen: Korrektur (25 -> 30) übernommen, Storno (99) ignoriert, keine Doppelzählung!
    const totals = sportTotals("Held3", duplicatedAcrossDevices, "2026-12-01");
    expect(totals.PUSHUP.all).toBe(15);
    expect(totals.SQUAT.all).toBe(30);
    expect(totals.SITUP.all).toBe(20);

    // Exaktes Gold, Schlüssel & Ausrüstungs-Inventar bleiben bei Re-Sync und Updates 1:1 erhalten
    expect(goldOf(duplicatedAcrossDevices, "Held3")).toBe(goldOf(parsedOnce, "Held3"));
    expect(goldOf(parsedOnce, "Held3")).toBe(65 + 350 + 120 + 3 + 45 - 20 - 150 - 150);
    expect(keysOf(duplicatedAcrossDevices, "Held3")).toBe(keysOf(parsedOnce, "Held3"));
    const inv = inventory(duplicatedAcrossDevices, "Held3");
    expect(inv.map((i) => i.itemId)).toEqual([sword.itemId, ringTrophy.itemId, chestItem.itemId]);
    const worn = wornItems(duplicatedAcrossDevices, "Held3", famOnce.Held3.view.level);
    expect(worn.waffe?.ilvl).toBe(2);
    expect(worn.ring1?.uniqueId).toBe("klingenRing");
  });

  it("fordert bei Tagesaufgabe Joggen kindgerechte 5 Min. Basis und skaliert mit eigener Laufleistung", () => {
    // Finde einen Kalendertag, dessen Fokus-Aufgabe daily-jog ist
    const candidates = ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"];
    const jogDay = candidates.find((d) => dailyGoalIdFor(d) === "daily-jog");
    expect(jogDay).toBeDefined();

    // Level 1 Kind ohne Historie -> sanfte 5 Min. Joggen
    const kidView = projectWeeklyGoals([], "Held3", jogDay!, { level: 1 });
    const jogTaskLv1 = kidView.daily.tasks.find((t) => t.id === "daily-jog");
    expect(jogTaskLv1?.target).toBe(5);
    expect(jogTaskLv1?.title).toBe("5 Min. Laufen");

    // Level 25 Held mit langen 40–50-Min.-Läufen: nach 2 verpassten Jog-Dailys (26.11 & 04.12) Wiedereinstieg 41 Min., mit erledigtem 04.12-Daily (55 Min.) -> 52 Min.
    const priorRuns: GameEvent[] = [
      ex("Held1", "JOG", 45, "2026-11-25", Date.parse("2026-11-25T10:00:00Z")),
      ex("Held1", "JOG", 50, "2026-11-28", Date.parse("2026-11-28T10:00:00Z")),
      ex("Held1", "JOG", 40, "2026-12-02", Date.parse("2026-12-02T10:00:00Z")),
    ];
    const adultView = projectWeeklyGoals(priorRuns, "Held1", jogDay!, { level: 25 });
    const jogTaskLv25 = adultView.daily.tasks.find((t) => t.id === "daily-jog");
    expect(jogTaskLv25?.target).toBe(41);
    expect(jogTaskLv25?.title).toBe("41 Min. Laufen");

    const activeRuns = [...priorRuns, ex("Held1", "JOG", 55, "2026-12-04", Date.parse("2026-12-04T10:00:00Z"))];
    const activeJogTask = projectWeeklyGoals(activeRuns, "Held1", jogDay!, { level: 25 }).daily.tasks.find((t) => t.id === "daily-jog");
    expect(activeJogTask?.target).toBe(52);
    expect(activeJogTask?.title).toBe("52 Min. Laufen");
  });

  it("meistert Tages-, Wochen-, Monats-, Schaltjahres-, Sommerzeit- und Jahreswechsel (inkl. 2026-W53 -> 2027-01-01)", () => {
    // 1. Mitternachts- & Sommerzeit-Wechsel Europe/Berlin (2027-03-28: 01:59 CET -> 03:00 CEST)
    expect(berlinDate(Date.parse("2026-12-31T22:59:59.000Z"))).toBe("2026-12-31");
    expect(berlinDate(Date.parse("2026-12-31T23:00:00.000Z"))).toBe("2027-01-01");
    expect(berlinDate(Date.parse("2027-03-27T22:59:59.000Z"))).toBe("2027-03-27");
    expect(berlinDate(Date.parse("2027-03-27T23:00:00.000Z"))).toBe("2027-03-28");

    // 2. Jahreswechsel 2026 -> 2027 mitten in ISO-Woche 2026-W53 (Mo 28.12.2026 bis So 03.01.2027)!
    expect(isoWeekKey("2026-12-28")).toBe("2026-W53");
    expect(isoWeekKey("2026-12-31")).toBe("2026-W53");
    expect(isoWeekKey("2027-01-01")).toBe("2026-W53");
    expect(isoWeekKey("2027-01-03")).toBe("2026-W53");
    expect(isoWeekKey("2027-01-04")).toBe("2027-W01");

    const evDec28 = ex("Held1", "JOG", 10, "2026-12-28", Date.parse("2026-12-28T10:00:00Z"));
    const evDec30 = ex("Held1", "PUSHUP", 20, "2026-12-30", Date.parse("2026-12-30T10:00:00Z"));
    const evDec31 = ex("Held1", "SQUAT", 30, "2026-12-31", Date.parse("2026-12-31T10:00:00Z"));
    const winDec31 = missionEvent({
      personId: "Held1",
      deviceId: DEV_A,
      stage: 2,
      won: true,
      durationS: 30,
      goldDelta: 80,
      keyUsed: false,
      nowMs: Date.parse("2026-12-31T11:00:00Z"),
    });
    const evJan01 = ex("Held1", "SITUP", 25, "2027-01-01", Date.parse("2027-01-01T10:00:00Z"));
    const events = [evDec28, evDec30, evDec31, winDec31, evJan01];

    // Am Freitag 01.01.2027: Monat & Jahr starten sauber neu (nur Sit-ups vom 01.01.),
    // ABER die laufende Woche (2026-W53) behält alle 4 aktiven Tage (28.12., 30.12., 31.12., 01.01.)!
    const boardJan01 = board("Held1", events, "2027-01-01");
    expect(boardJan01.activeDays.week).toBe(4);
    expect(boardJan01.activeDays.month).toBe(1);
    expect(boardJan01.activeDays.year).toBe(1);
    expect(boardJan01.activeDays.all).toBe(4);
    expect(boardJan01.periods.week).toBeGreaterThan(boardJan01.periods.year);

    const sportJan01 = sportTotals("Held1", events, "2027-01-01");
    expect(sportJan01.PUSHUP.week).toBe(20);
    expect(sportJan01.PUSHUP.year).toBe(0);
    expect(sportJan01.PUSHUP.all).toBe(20);
    expect(sportJan01.SITUP.year).toBe(25);
    expect(sportJan01.SITUP.month).toBe(25);

    const goldJan01 = goldFound(events, "Held1", "2027-01-01");
    expect(goldJan01.week).toBe(80);
    expect(goldJan01.month).toBe(0);
    expect(goldJan01.year).toBe(0);
    expect(goldJan01.all).toBe(80);

    const goalsJan01 = projectWeeklyGoals(events, "Held1", "2027-01-01", {
      level: boardJan01.level,
      weekXp: displayXp(boardJan01.weekTenths),
    });
    expect(goalsJan01.family.periodKey).toBe("2026-W53");
    expect(goalsJan01.daily.periodKey).toBe("2027-01-01");
    expect(goalsJan01.personal.find((g) => g.id === "personal-days")?.current).toBe(4);

    // Tages-Schlüsselzähler steht am neuen Tag bei 0/3
    expect(dayKeyProgress(events, "Held1", "2027-01-01").totalToday).toBe(0);

    // Am Montag 04.01.2027 (Wochenwechsel -> 2027-W01): Woche startet frisch bei 0, Serie wurde für 2026-W53 gewertet!
    const boardJan04 = board("Held1", events, "2027-01-04");
    expect(boardJan04.activeDays.week).toBe(0);
    expect(boardJan04.periods.week).toBe(0);
    expect(boardJan04.weeksInRow).toBe(1);
    const goalsJan04 = projectWeeklyGoals(events, "Held1", "2027-01-04", { level: boardJan04.level, weekXp: 0 });
    expect(goalsJan04.family.periodKey).toBe("2027-W01");
    expect(goalsJan04.personal.find((g) => g.id === "personal-days")?.current).toBe(0);

    // 3. Schaltjahr-Monatswechsel 2028-02-29 -> 2028-03-01 (Di -> Mi in derselben Woche!)
    const evLeap = ex("Held1", "PLANK", 60, "2028-02-29", Date.parse("2028-02-29T09:00:00Z"));
    const boardMar01 = board("Held1", [evLeap], "2028-03-01");
    expect(boardMar01.activeDays.week).toBe(1);
    expect(boardMar01.activeDays.month).toBe(0);
    expect(boardMar01.activeDays.year).toBe(1);
  });

  it("überträgt unterstündiges Idle-Beutel-Abholen verlustfrei auf Item-Drops & 20h-Pity und hält Rarity-Chancen ein", () => {
    const startMs = Date.parse("2026-12-07T08:00:00.000Z");
    const win = missionEvent({
      personId: "Held3",
      deviceId: DEV_A,
      stage: 5,
      won: true,
      durationS: 35,
      goldDelta: 40,
      keyUsed: false,
      nowMs: startMs,
    });

    // 72× alle 30 Minuten abholen (= 36 Stunden gesamt): darf NICHT leer ausgehen, sondern muss exakt wie 36h am Stück droppen!
    const events: GameEvent[] = [win];
    let totalDroppedSubHour = 0;
    for (let step = 0; step < 72; step += 1) {
      const fromMs = startMs + step * 30 * 60_000;
      const toMs = fromMs + 30 * 60_000;
      const dropped = idleLootFor({
        events,
        personId: "Held3",
        day: "2026-12-07",
        fromMs,
        toMs,
        stage: 5,
      });
      totalDroppedSubHour += dropped.length;
      const ev = idleEvent({
        personId: "Held3",
        deviceId: DEV_A,
        fromMs,
        goldDelta: 5,
        loot: dropped,
        nowMs: toMs,
      });
      // Jedes unterstündige Event (auch mit Carry-Over-Item!) muss kanonisch gültiges JSONL sein
      expect(parseEventJson(canonicalEventJson(ev))).toEqual(ev);
      events.push(ev);
    }

    const oneShot36h = idleLootFor({
      events: [win],
      personId: "Held3",
      day: "2026-12-07",
      fromMs: startMs,
      toMs: startMs + 36 * HOUR_MS,
      stage: 5,
    });
    expect(totalDroppedSubHour).toBeGreaterThanOrEqual(1);
    expect(totalDroppedSubHour).toBe(oneShot36h.length);
    expect(inventory(events, "Held3").map((i) => i.itemId)).toEqual(oneShot36h.map((i) => i.itemId));
    expect(idleDryHours(events, "Held3", startMs + 36 * HOUR_MS)).toBeLessThan(IDLE_PITY_HOURS);

    // Prüfe verankerte Rarities & Drop-Konstanten (Idle seltener & schlichter als aktiv)
    expect(IDLE_DROP_CHANCE).toBe(0.05);
    expect(IDLE_PITY_HOURS).toBe(36);
    expect(BOSS_TROPHY_CHANCE).toBe(0.01);
    expect(DROP_CELLS).toHaveLength(14);
    const normalWeights0 = dropWeights(false, 0);
    const idleWeights0 = dropWeights("idle", 0);
    const totalW = normalWeights0.reduce((s, w) => s + w, 0);
    expect(totalW).toBe(10_000);
    expect(idleWeights0.reduce((s, w) => s + w, 0)).toBe(10_000);
    // Orange (Legendär quality 5): 2 Zellen (5 + 5 = 10 / 10.000 = 0,1 % aktiv, 3 / 10.000 = 0,03 % Idle, 40 / 10.000 = 0,4 % Boss)
    const bossWeights0 = dropWeights(true, 0);
    expect((normalWeights0[12] ?? 0) + (normalWeights0[13] ?? 0)).toBe(10);
    expect((idleWeights0[12] ?? 0) + (idleWeights0[13] ?? 0)).toBe(3);
    expect((bossWeights0[12] ?? 0) + (bossWeights0[13] ?? 0)).toBe(40);
  });
});

import { describe, expect, it } from "vitest";
import { parseEventJson, project, type GameEvent } from "../src/engine";
import { chosenAreaId, idleGoldAmount, idleOffer, idleSpan, idleStage, wonStage } from "../src/game/idle";
import { heroStats } from "../src/game/hero";
import { simulate, wall } from "../src/game/fight";
import { stageOf } from "../src/game/project-game";
import { areaEvent, exerciseEvent, missionEvent } from "../src/ui/journal";

const DEVICE = "01ADMNADMNADMNADMNADMNADMN";
const HOUR = 3_600_000;

function mission(day: string, stage: number, won: boolean, gold = 10): GameEvent {
  return missionEvent({
    personId: "Held1",
    deviceId: DEVICE,
    nowMs: Date.parse(`${day}T18:00:00Z`),
    stage,
    won,
    durationS: 40,
    goldDelta: gold,
    keyUsed: false,
  });
}

function idle(id: string, from: string, to: string, gold: number): GameEvent {
  const event = parseEventJson(
    JSON.stringify({
      id,
      type: "IdleCollected",
      personId: "Held1",
      deviceId: DEVICE,
      createdAt: to,
      localDate: to.slice(0, 10),
      schemaVersion: 1,
      payload: { fromTs: from, toTs: to, rulesVersion: 1, goldDelta: gold, materials: {} },
    }),
  );
  if (event === null) {
    throw new Error("idle");
  }
  return event;
}

describe("Ruhe-Weg", () => {
  it("rechnet 0 h, 1 h, 30 h und den Deckel von 168 h", () => {
    const win = mission("2026-11-01", 1, true);
    const from = Date.parse(win.createdAt);
    expect(idleOffer([win], "Held1", 2, from).gold).toBe(0);
    expect(idleOffer([win], "Held1", 2, from).hours).toBe(0);
    expect(idleOffer([win], "Held1", 2, from + HOUR)).toEqual(expect.objectContaining({ hours: 1, gold: 3, stage: 1 }));
    expect(idleGoldAmount(1, 1)).toBe(3);
    expect(idleOffer([win], "Held1", 2, from + 30 * HOUR).gold).toBe(90);
    expect(idleGoldAmount(1, 30)).toBe(90);
    const long = idleOffer([win], "Held1", 2, from + 200 * HOUR);
    expect(long.hours).toBe(168);
    expect(long.gold).toBe(504);
    expect(idleGoldAmount(1, 200)).toBe(504);
    expect(idleGoldAmount(0, 10)).toBe(0);
    expect(idleGoldAmount(1, 0)).toBe(0);
    expect(idleGoldAmount(1, -4)).toBe(0);
  });

  it("beginnt beim ersten Sieg und ignoriert eine Zukunftszeit", () => {
    const first = mission("2026-11-01", 1, true);
    const later = mission("2026-11-03", 2, true);
    const from = Date.parse(first.createdAt);
    const offer = idleOffer([later, first], "Held1", 37, from + 10 * HOUR);
    expect(offer.fromMs).toBe(from);
    expect(offer.stage).toBe(2);
    expect(offer.gold).toBe(idleGoldAmount(2, 10));
    expect(idleOffer([first], "Held1", 37, from - HOUR).gold).toBe(0);
    expect(idleOffer([first], "Held1", 37, from - HOUR).hours).toBe(0);
    expect(wonStage([later, first], "Held1")).toBe(2);
    expect(wonStage([mission("2026-11-02", 4, false)], "Held1")).toBe(0);
    expect(idleOffer([], "Held1", 37, from).gold).toBe(0);
    expect(idleOffer([mission("2026-11-02", 4, false)], "Held1", 37, from).gold).toBe(0);
  });

  it("nimmt das spätere Einsammeln und hält die Etappe unter dem Sieg", () => {
    const win = mission("2026-11-01", 4, true);
    const collected = idle("01ARZ3NDEKTSV4RRFFQ69G5FC1", "2026-11-01T18:00:00.000Z", "2026-11-02T04:00:00.000Z", 8);
    const laterSame = { ...collected, id: "01ARZ3NDEKTSV4RRFFQ69G5FC9" };
    const earlierSame = { ...collected, id: "01ARZ3NDEKTSV4RRFFQ69G5FC0" };
    const offer = idleOffer([win, collected, laterSame], "Held1", 37, Date.parse("2026-11-02T14:00:00.000Z"));
    expect(offer.fromMs).toBe(Date.parse("2026-11-02T04:00:00.000Z"));
    expect(offer.hours).toBe(10);
    expect(idleStage(37, 4)).toBe(4);
    expect(idleStage(2, 4)).toBe(2);
    expect(idleStage(37, 0)).toBe(0);
    expect(idleStage(0, 4)).toBe(0);
    expect(offer.stage).toBeLessThanOrEqual(wonStage([win], "Held1"));
    expect(idleOffer([win, collected], "Held1", 9, Date.parse("2026-11-02T04:00:00.000Z")).gold).toBe(0);
    expect(idleOffer([win, laterSame, earlierSame], "Held1", 9, Date.parse("2026-11-02T14:00:00.000Z")).fromMs).toBe(Date.parse("2026-11-02T04:00:00.000Z"));
    const tiedWin = { ...win, id: "01ARZ3NDEKTSV4RRFFQ69G5FA0" };
    const other = { ...win, id: "01ARZ3NDEKTSV4RRFFQ69G5FB0" };
    expect(idleOffer([other, tiedWin], "Held1", 5, Date.parse(win.createdAt) + HOUR).fromMs).toBe(Date.parse(win.createdAt));
    const broken = { ...win, createdAt: "nope" };
    expect(idleOffer([broken], "Held1", 5, Date.parse("2026-11-03T00:00:00Z")).gold).toBe(0);
    const badIdle = {
      ...collected,
      payload: { ...collected.payload, toTs: "nope" },
    };
    expect(idleOffer([win, badIdle], "Held1", 5, Date.parse("2026-11-02T00:00:00Z")).fromMs).toBe(Date.parse(win.createdAt));
    expect(idleOffer([win], "Held2", 5, Date.parse("2026-11-03T00:00:00Z")).gold).toBe(0);
    const held2 = { ...win, personId: "Held2" as const, id: "01ARZ3NDEKTSV4RRFFQ69G5FD0" };
    expect(idleOffer([held2, win], "Held1", 5, Date.parse(win.createdAt) + HOUR).fromMs).toBe(Date.parse(win.createdAt));
  });

  it("beschneidet die geschriebene Spanne auf sieben Tage", () => {
    const from = Date.parse("2026-11-01T00:00:00Z");
    const now = from + 10 * HOUR;
    expect(idleSpan(from, now)).toEqual({ fromMs: from, toMs: now });
    const far = from + 200 * HOUR;
    expect(idleSpan(from, far)).toEqual({ fromMs: far - 168 * HOUR, toMs: far });
    expect(idleSpan(from, from).toMs).toBe(from);
    expect(idleSpan(from, from - 1).toMs).toBe(from - 1);
  });

  it("bleibt in einer Sportpause gleich oder sinkt, Gold bleibt nicht negativ", () => {
    const events: GameEvent[] = [];
    for (const day of ["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05"]) {
      events.push(
        exerciseEvent({
          personId: "Held1",
          deviceId: DEVICE,
          exercise: "PUSHUP",
          amount: 20,
          localDate: day,
          nowMs: Date.parse(`${day}T08:00:00Z`),
        }),
      );
    }
    events.push(mission("2026-11-05", 1, true));
    const early = heroStats(project(events, "2026-11-05").Held1.view);
    const late = heroStats(project(events, "2026-12-20").Held1.view);
    const earlyWall = wall(early);
    const lateWall = wall(late);
    expect(lateWall).toBeLessThanOrEqual(earlyWall);
    expect(earlyWall - lateWall).toBeLessThanOrEqual(3);
    expect(late.damage).toBeLessThanOrEqual(early.damage);
    const offer = idleOffer(events, "Held1", lateWall, Date.parse("2026-12-20T12:00:00Z"));
    expect(offer.gold).toBeGreaterThanOrEqual(0);
    expect(offer.stage).toBeLessThanOrEqual(wonStage(events, "Held1"));
    expect(offer.stage).toBeLessThanOrEqual(lateWall);
  });
});

describe("Trainingsheld der Oberfläche", () => {
  it("gewinnt mit Seed 1 die angebotene Etappe und verliert Etappe 8 nach einem Liegestütz", () => {
    const plan = [
      ["PUSHUP", 40],
      ["SQUAT", 40],
      ["SITUP", 40],
      ["PLANK", 60],
      ["JOG", 600],
    ] as const;
    const events = ["2026-11-20", "2026-11-21", "2026-11-22"].flatMap((day) =>
      plan.map(([exercise, amount]) =>
        exerciseEvent({
          personId: "Held1",
          deviceId: DEVICE,
          exercise,
          amount,
          localDate: day,
          nowMs: Date.parse(`${day}T08:00:00Z`) + amount,
        }),
      ),
    );
    const hero = heroStats(project(events, "2026-11-30").Held1.view);
    const offered = stageOf(events, "Held1");
    expect(offered).toBe(1);
    expect(simulate(hero, offered, 1).won).toBe(true);
    const push = exerciseEvent({
      personId: "Held1",
      deviceId: DEVICE,
      exercise: "PUSHUP",
      amount: 10,
      localDate: "2026-11-30",
      nowMs: Date.parse("2026-11-30T08:00:00Z"),
    });
    const weak = heroStats(project([push], "2026-11-30").Held1.view);
    const loss = simulate(weak, 8, 1);
    expect(loss.won).toBe(false);
    expect(loss.defeated).toBeGreaterThanOrEqual(1);
    expect(loss.defeated).toBeLessThan(9);
  });

  it("behält eine gültige Gebietswahl und übergeht eine unerreichbare", () => {
    const other = "01MEMBMEMBMEMBMEMBMEMBMEMB";
    const events = [
      mission("2026-11-20", 40, true, 10),
      area("01ARZ3NDEKTSV4RRFFQ69G5FD1", DEVICE, 1, "2026-11-20T19:00:00Z"),
      area("01ARZ3NDEKTSV4RRFFQ69G5FD2", other, 8, "2026-11-20T20:00:00Z"),
    ];
    expect(events).toHaveLength(3);
    expect(events[2]?.payload).toMatchObject({ type: "IdleAreaChosen", areaId: 8 });
    expect(areaEvent({ personId: "Held1", deviceId: DEVICE, nowMs: Date.parse("2026-11-20T19:00:00Z"), areaId: 1 }).payload).toEqual({
      type: "IdleAreaChosen",
      areaId: 1,
    });
    expect(chosenAreaId(events, "Held1")).toBe(1);
    expect(idleOffer(events, "Held1", 40, Date.parse("2026-11-21T19:00:00Z")).stage).toBe(20);
    const next = [...events, area("01ARZ3NDEKTSV4RRFFQ69G5FD3", other, 2, "2026-11-20T21:00:00Z")];
    expect(chosenAreaId(next, "Held1")).toBe(2);
    expect(idleStage(40, 40, 40)).toBe(40);
    expect(idleOffer(next, "Held1", 40, Date.parse("2026-11-21T19:00:00Z")).stage).toBe(40);
  });
});

function area(id: string, deviceId: string, areaId: number, at: string): GameEvent {
  const event = parseEventJson(
    JSON.stringify({
      id,
      type: "IdleAreaChosen",
      personId: "Held1",
      deviceId,
      createdAt: at,
      localDate: at.slice(0, 10),
      schemaVersion: 1,
      payload: { areaId },
    }),
  );
  if (event === null) {
    throw new Error("gebiet");
  }
  return event;
}

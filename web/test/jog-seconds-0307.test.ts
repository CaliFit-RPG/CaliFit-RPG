import { describe, expect, it } from "vitest";
import {
  board,
  canonicalEventJson,
  displayXp,
  isQualifyingSet,
  livingEntries,
  parseEventJson,
  preview,
  projectPerson,
  sportTotals,
  today,
  type GameEvent,
} from "../src/engine";
import { amountAccepted, basisTenths } from "../src/engine/mechanics";
import { familyBossBonusProgress } from "../src/game/family-boss-rules";
import { dailyGoalIdFor, projectWeeklyGoals } from "../src/game/goals";
import { FakeRelay, sha256Hex } from "../src/sync/fake";
import type { JsonObject } from "../src/sync/json";
import { entryLabel, interpretCapture, parseAmount } from "../src/ui/capture";
import { formatBoardJog } from "../src/ui/board-format";
import { changeEffect, changeQuestion, draftAmount } from "../src/ui/correct-model";
import { correctEvent, exerciseEvent } from "../src/ui/journal";
import { addAmount, addLabel, canAdd, canSubtract, formatJog, stepAmount } from "../src/ui/sport-amount";

const DEVICE = "01ADMNADMNADMNADMNADMNADMN";
const NOW = Date.parse("2026-12-08T10:00:00.000Z");
const DAY = today({ now: () => NOW });

describe("Joggen mit Sekunden (v0.30.7)", () => {
  it("hält ganze Minuten im Legacy-Format und speichert Restsekunden mit unit: 's'", () => {
    const whole = exerciseEvent({
      personId: "Held1",
      deviceId: DEVICE,
      exercise: "JOG",
      amount: 15,
      localDate: DAY,
      nowMs: NOW,
    });
    expect(whole.payload).toEqual({ type: "ExerciseLogged", exercise: "JOG", amount: 15 });
    const wholeBody = JSON.parse(canonicalEventJson(whole)) as { payload: Record<string, unknown> };
    expect(Object.keys(wholeBody.payload).sort()).toEqual(["amount", "exercise"]);
    expect(parseEventJson(canonicalEventJson(whole))?.payload).toEqual(whole.payload);

    const withSecs = exerciseEvent({
      personId: "Held1",
      deviceId: DEVICE,
      exercise: "JOG",
      amount: 750 / 60,
      localDate: DAY,
      nowMs: NOW + 1,
    });
    expect(withSecs.payload).toEqual({ type: "ExerciseLogged", exercise: "JOG", amount: 750, unit: "s" });
    const secsBody = JSON.parse(canonicalEventJson(withSecs)) as { payload: Record<string, unknown> };
    expect(Object.keys(secsBody.payload).sort()).toEqual(["amount", "exercise", "unit"]);
    expect(parseEventJson(canonicalEventJson(withSecs))?.payload).toEqual(withSecs.payload);

    const subMin = exerciseEvent({
      personId: "Held1",
      deviceId: DEVICE,
      exercise: "JOG",
      amount: 45 / 60,
      localDate: DAY,
      nowMs: NOW + 2,
    });
    expect(subMin.payload).toEqual({ type: "ExerciseLogged", exercise: "JOG", amount: 45, unit: "s" });
    expect(parseEventJson(canonicalEventJson(subMin))?.payload).toEqual(subMin.payload);
  });

  it("unterstützt EntryCorrected mit und ohne unit: 's' und lehnt unit: 's' für Nicht-Joggen ab", () => {
    const origin = exerciseEvent({
      personId: "Held1",
      deviceId: DEVICE,
      exercise: "JOG",
      amount: 15,
      localDate: DAY,
      nowMs: NOW,
    });
    const toSecs = correctEvent({
      personId: "Held1",
      deviceId: DEVICE,
      targetId: origin.id,
      amount: 750 / 60,
      exercise: "JOG",
      nowMs: NOW + 1,
    });
    expect(toSecs.payload).toEqual({ type: "EntryCorrected", targetId: origin.id, amount: 750, unit: "s" });
    expect(parseEventJson(canonicalEventJson(toSecs))?.payload).toEqual(toSecs.payload);
    expect(livingEntries([origin, toSecs], "Held1", DAY)[0]?.amount).toBeCloseTo(12.5, 10);

    const backToWhole = correctEvent({
      personId: "Held1",
      deviceId: DEVICE,
      targetId: origin.id,
      amount: 20,
      exercise: "JOG",
      nowMs: NOW + 2,
    });
    expect(backToWhole.payload).toEqual({ type: "EntryCorrected", targetId: origin.id, amount: 20 });
    expect(livingEntries([origin, toSecs, backToWhole], "Held1", DAY)[0]?.amount).toBe(20);

    // unit: "s" auf Nicht-JOG wird vom Parser und in livingEntries/projectPerson abgelehnt
    const badJson = JSON.stringify({
      createdAt: new Date(NOW).toISOString(),
      deviceId: DEVICE,
      id: "01J9G1FT000000000000000099",
      localDate: DAY,
      payload: { amount: 30, exercise: "PUSHUP", unit: "s" },
      personId: "Held1",
      schemaVersion: 1,
      type: "ExerciseLogged",
    });
    expect(parseEventJson(badJson)).toBeNull();

    const pushupOrigin = exerciseEvent({
      personId: "Held1",
      deviceId: DEVICE,
      exercise: "PUSHUP",
      amount: 10,
      localDate: DAY,
      nowMs: NOW + 3,
    });
    const badPushupCorr: GameEvent = {
      ...pushupOrigin,
      id: "01J9G1FT000000000000000098",
      payload: { type: "EntryCorrected", targetId: pushupOrigin.id, amount: 300, unit: "s" },
    };
    expect(livingEntries([pushupOrigin, badPushupCorr], "Held1", DAY)[0]?.amount).toBe(10);
    expect(projectPerson("Held1", [pushupOrigin, badPushupCorr], DAY).lifetimeTenths).toBe(
      projectPerson("Held1", [pushupOrigin], DAY).lifetimeTenths,
    );
  });

  it("rechnet Joggen-XP exakt in Sekunden ohne Gleitkomma-Drift und synchronisiert über FakeRelay", async () => {
    expect(basisTenths("JOG", 750 / 60)).toBe(750);
    expect(basisTenths("JOG", 45 / 60)).toBe(45);
    expect(displayXp(45)).toBe(5);
    expect(isQualifyingSet("JOG", 179 / 60)).toBe(false);
    expect(isQualifyingSet("JOG", 180 / 60)).toBe(true);
    expect(amountAccepted("JOG", 1 / 60)).toBe(true);
    expect(amountAccepted("JOG", 300)).toBe(true);
    expect(amountAccepted("JOG", 18_001 / 60)).toBe(false);

    // 12:20 + 12:20 + 12:20 = exakt 37:00 ohne Float-Drift
    const a = exerciseEvent({ personId: "Held1", deviceId: DEVICE, exercise: "JOG", amount: 740 / 60, localDate: DAY, nowMs: NOW });
    const b = exerciseEvent({ personId: "Held1", deviceId: DEVICE, exercise: "JOG", amount: 740 / 60, localDate: DAY, nowMs: NOW + 1 });
    const c = exerciseEvent({ personId: "Held1", deviceId: DEVICE, exercise: "JOG", amount: 740 / 60, localDate: DAY, nowMs: NOW + 2 });
    const totals = sportTotals("Held1", [a, b, c], DAY);
    expect(totals.JOG.all).toBe(37);
    expect(board("Held1", [a, b, c], DAY).records.JOG.bestDay).toBe(37);
    expect(projectPerson("Held1", [a, b, c], DAY).lifetimeTenths).toBe(2220);

    // preview() stimmt exakt mit projectPerson() überein
    const pSec = preview([a], "Held1", "JOG", 45 / 60, DAY, DAY);
    const evSec = exerciseEvent({ personId: "Held1", deviceId: DEVICE, exercise: "JOG", amount: 45 / 60, localDate: DAY, nowMs: NOW + 3 });
    expect(pSec.xpTenths).toBe(
      projectPerson("Held1", [a, evSec], DAY).lifetimeTenths - projectPerson("Held1", [a], DAY).lifetimeTenths,
    );

    // Familien-Boss Bonus: 3:20 + 3:20 + 3:20 = exakt 10:00 -> earned === true
    const b1 = exerciseEvent({ personId: "Held1", deviceId: DEVICE, exercise: "JOG", amount: 200 / 60, localDate: DAY, nowMs: NOW + 10 });
    const b2 = exerciseEvent({ personId: "Held1", deviceId: DEVICE, exercise: "JOG", amount: 200 / 60, localDate: DAY, nowMs: NOW + 11 });
    const b3 = exerciseEvent({ personId: "Held1", deviceId: DEVICE, exercise: "JOG", amount: 200 / 60, localDate: DAY, nowMs: NOW + 12 });
    const bossBonus = familyBossBonusProgress([b1, b2, b3], "Held1", DAY);
    expect(bossBonus.jogMinutes).toBe(10);
    expect(bossBonus.earned).toBe(true);

    // Tagesziel: 2:20 + 2:40 = exakt 5m -> erledigt auf einem daily-jog Tag
    const jogDay = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07"].find(
      (d) => dailyGoalIdFor(d) === "daily-jog",
    )!;
    const g1 = exerciseEvent({ personId: "Held3", deviceId: DEVICE, exercise: "JOG", amount: 140 / 60, localDate: jogDay, nowMs: Date.parse(`${jogDay}T10:00:00Z`) });
    const g2 = exerciseEvent({ personId: "Held3", deviceId: DEVICE, exercise: "JOG", amount: 160 / 60, localDate: jogDay, nowMs: Date.parse(`${jogDay}T10:01:00Z`) });
    const jogTask = projectWeeklyGoals([g1, g2], "Held3", jogDay).daily.tasks.find((t) => t.id === "daily-jog");
    expect(jogTask?.done).toBe(true);

    // FakeRelay akzeptiert ExerciseLogged & EntryCorrected mit unit: "s"
    const FAMILY = "family-fixture";
    const relay = new FakeRelay("secret", sha256Hex(FAMILY));
    relay.handle("POST", "/v1/join", FAMILY, JSON.stringify({ deviceId: DEVICE, personId: "Held1" }));
    const corrSec = correctEvent({
      personId: "Held1",
      deviceId: DEVICE,
      targetId: a.id,
      amount: 750 / 60,
      exercise: "JOG",
      nowMs: NOW + 15,
    });
    const wire = [a, corrSec].map((ev) => JSON.parse(canonicalEventJson(ev)) as JsonObject);
    const pushed = await relay.asApi(FAMILY).postEvents(wire);
    expect(pushed.status).toBe(200);
  });

  it("parst, steppt und formatiert Sekunden beim Joggen konsistent", () => {
    expect(parseAmount("JOG", "12:30")).toBeCloseTo(12.5, 10);
    expect(parseAmount("JOG", "0:45")).toBeCloseTo(0.75, 10);
    expect(parseAmount("JOG", "12m 30s")).toBeCloseTo(12.5, 10);
    expect(parseAmount("JOG", "45s")).toBeCloseTo(0.75, 10);
    expect(parseAmount("JOG", "15m")).toBe(15);
    expect(parseAmount("JOG", "15")).toBe(15);
    expect(parseAmount("JOG", "12:60")).toBeNull();
    expect(parseAmount("JOG", "0:00")).toBeNull();
    expect(parseAmount("JOG", "12:5")).toBeNull();

    const subMinConfirm = interpretCapture("JOG", "0:45", false, false, NOW);
    expect(subMinConfirm).toEqual({ ok: false, message: "Wirklich so kurz?", really: true });
    const subMinOk = interpretCapture("JOG", "0:45", false, true, NOW);
    expect(subMinOk.ok).toBe(true);

    expect(addAmount("JOG", "0m", 10 / 60)).toBe("0:10");
    expect(addAmount("JOG", "0:10", 5)).toBe("5:10");
    expect(stepAmount("JOG", "5:10", 1)).toBe("6:10");
    expect(addAmount("JOG", "6:10", -1 / 60)).toBe("6:09");
    expect(addAmount("JOG", "299:55", 10 / 60)).toBe("300m");
    expect(canAdd("JOG", "299:59")).toBe(true);
    expect(canAdd("JOG", "300m")).toBe(false);
    expect(canSubtract("JOG", "0:01")).toBe(true);
    expect(canSubtract("JOG", "0m")).toBe(false);

    expect(addLabel("JOG", 1 / 60)).toBe("+1s");
    expect(addLabel("JOG", -10 / 60)).toBe("−10s");
    expect(addLabel("JOG", 5)).toBe("+5m");

    expect(formatJog(0)).toBe("0m");
    expect(formatJog(15)).toBe("15m");
    expect(formatJog(12.5)).toBe("12:30");
    expect(formatJog(0.75)).toBe("0:45");

    expect(entryLabel("JOG", 1)).toBe("1 min Laufen");
    expect(entryLabel("JOG", 15)).toBe("15 min Laufen");
    expect(entryLabel("JOG", 12.5)).toBe("12:30 Laufen");

    expect(formatBoardJog(0)).toBe("0m");
    expect(formatBoardJog(313 / 60)).toBe("5:13");
    expect(formatBoardJog(5999 / 60)).toBe("99:59");
    expect(formatBoardJog(100)).toBe("1:40h");
    expect(formatBoardJog(6000)).toBe("100h");
  });

  it("korrigiert Joggen-Einträge zwischen ganzen Minuten und Sekunden sauber", () => {
    const origin = exerciseEvent({
      personId: "Held1",
      deviceId: DEVICE,
      exercise: "JOG",
      amount: 15,
      localDate: DAY,
      nowMs: NOW,
    });
    const entry = { id: origin.id, exercise: "JOG" as const, amount: 15, localDate: DAY };
    const parsedSec = draftAmount("JOG", "12:30");
    expect(parsedSec.ok).toBe(true);
    if (parsedSec.ok) {
      const effect = changeEffect([origin], "Held1", DAY, entry, parsedSec.amount, NOW + 1);
      expect(effect.xpDelta).toBe(-15);
      expect(changeQuestion(entry, parsedSec.amount, effect)).toContain("auf 12:30 ändern?");
    }

    const originSec = exerciseEvent({
      personId: "Held1",
      deviceId: DEVICE,
      exercise: "JOG",
      amount: 750 / 60,
      localDate: DAY,
      nowMs: NOW + 5,
    });
    const entrySec = { id: originSec.id, exercise: "JOG" as const, amount: 12.5, localDate: DAY };
    const parsedWhole = draftAmount("JOG", "15m");
    expect(parsedWhole.ok).toBe(true);
    if (parsedWhole.ok) {
      const effect = changeEffect([originSec], "Held1", DAY, entrySec, parsedWhole.amount, NOW + 6);
      expect(effect.xpDelta).toBe(15);
      expect(changeQuestion(entrySec, parsedWhole.amount, effect)).toContain("12:30 Laufen");
      expect(changeQuestion(entrySec, parsedWhole.amount, effect)).toContain("auf 15m ändern?");
    }
  });
});

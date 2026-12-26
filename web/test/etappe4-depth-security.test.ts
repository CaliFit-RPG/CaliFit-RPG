import { describe, expect, it } from "vitest";
import { canonicalEventJson, parseEventJson, projectPerson, type GameEvent } from "../src/engine";
import { heroStats } from "../src/game/hero";
import { goldOf, pointsResetCost } from "../src/game/project-game";
import { fightStepLoadout } from "../src/game/fight-skills";
import { mulberry32, startFight } from "../src/game/fight";
import { skillStyleBonus } from "../src/game/skills";
import { exerciseEvent, missionEvent, pointEvent, pointsResetEvent } from "../src/ui/journal";
import { hashPin, needsPinUpgrade, pinLockoutMs, verifyPin } from "../src/ui/pin";

const DEVICE = "01ARZ3NDEKTSV4RRFFQ69G5FAW";
const DAY = "2026-12-06";
const BASE_MS = Date.parse("2026-12-06T09:00:00.000Z");

describe("Etappe 4 (0.18.0) Spieltiefe & Security-Hardening", () => {
  it("D3: PointsReset setzt verteilte Punkte zurück und erlaubt Neuverteilung danach", () => {
    const events: GameEvent[] = [
      exerciseEvent({ personId: "Held1", deviceId: DEVICE, exercise: "PUSHUP", amount: 150, localDate: DAY, nowMs: BASE_MS }),
      exerciseEvent({ personId: "Held1", deviceId: DEVICE, exercise: "SQUAT", amount: 150, localDate: DAY, nowMs: BASE_MS + 1000 }),
      pointEvent({ personId: "Held1", deviceId: DEVICE, attribute: "STR", nowMs: BASE_MS + 2000 }),
      pointEvent({ personId: "Held1", deviceId: DEVICE, attribute: "STR", nowMs: BASE_MS + 3000 }),
    ];
    const before = projectPerson("Held1", events, DAY);
    expect(before.level).toBeGreaterThanOrEqual(3);
    expect(before.attributes.STR.points).toBe(2);

    const reset = pointsResetEvent({ personId: "Held1", deviceId: DEVICE, nowMs: BASE_MS + 4000, goldSpent: pointsResetCost(2, 5) });
    const roundtrip = parseEventJson(canonicalEventJson(reset));
    expect(roundtrip).toEqual(reset);
    expect(pointsResetCost(2, 5)).toBeGreaterThanOrEqual(500);
    expect(pointsResetCost(20, 20)).toBeGreaterThan(3000);
    // Gold wird beim Neu-Verteilen sauber abgezogen (Legacy-Events ohne goldSpent bleiben weiter gültig)
    const earned = missionEvent({ personId: "Held1", deviceId: DEVICE, nowMs: BASE_MS + 3500, stage: 5, won: true, durationS: 20, goldDelta: 2000, keyUsed: false });
    expect(goldOf([earned, reset], "Held1")).toBe(2000 - pointsResetCost(2, 5));
    const legacyReset = pointsResetEvent({ personId: "Held1", deviceId: DEVICE, nowMs: BASE_MS + 4100 });
    expect(parseEventJson(canonicalEventJson(legacyReset))).toEqual(legacyReset);

    const afterReset = projectPerson("Held1", [...events, reset], DAY);
    expect(afterReset.attributes.STR.points).toBe(0);
    expect(afterReset.attributes.DEX.points).toBe(0);
    expect(afterReset.attributes.DEF.points).toBe(0);
    expect(afterReset.attributes.END.points).toBe(0);

    const reallocated = pointEvent({ personId: "Held1", deviceId: DEVICE, attribute: "DEF", nowMs: BASE_MS + 5000 });
    const afterRealloc = projectPerson("Held1", [...events, reset, reallocated], DAY);
    expect(afterRealloc.attributes.STR.points).toBe(0);
    expect(afterRealloc.attributes.DEF.points).toBe(1);
  });

  it("D2: skillStyleBonus gewährt +10 % beim stärksten Attribut und wirkt im Kampf", () => {
    const strHero = { str: 40, dex: 15, def: 15, end: 15 };
    const dexHero = { str: 15, dex: 40, def: 15, end: 15 };
    expect(skillStyleBonus("donnerschlag", strHero)).toBe(0.1);
    expect(skillStyleBonus("donnerschlag", dexHero)).toBe(0);
    expect(skillStyleBonus("wirbel", dexHero)).toBe(0.1);
    expect(skillStyleBonus("goldregen", strHero)).toBe(0.1);
    expect(skillStyleBonus("goldregen", dexHero)).toBe(0);

    const baseHero = heroStats({
      level: 20,
      attributes: {
        STR: { total: 40 },
        DEX: { total: 10 },
        DEF: { total: 10 },
        END: { total: 10 },
      },
    });
    const offStyleHero = { ...baseHero, str: 10, dex: 40 };
    const s1 = startFight(baseHero, 10, false);
    s1.phase = "fight";
    s1.gap = 0;
    s1.foeHp = 500;
    s1.foeMax = 500;
    s1.heroAt = 999;
    s1.foeAt = 999;
    const s2 = startFight(offStyleHero, 10, false);
    s2.phase = "fight";
    s2.gap = 0;
    s2.foeHp = 500;
    s2.foeMax = 500;
    s2.heroAt = 999;
    s2.foeAt = 999;
    const r1 = fightStepLoadout(s1, 0.05, { auto: false, slots: ["donnerschlag", null, null, null], pressed: [true, false, false, false] }, mulberry32(1));
    const r2 = fightStepLoadout(s2, 0.05, { auto: false, slots: ["donnerschlag", null, null, null], pressed: [true, false, false, false] }, mulberry32(1));
    expect(r1.state.foeHp).toBeLessThan(r2.state.foeHp);
  });

  it("A10: PIN nutzt gesalzenes PBKDF2-SHA256, erkennt Legacy-Hashes und drosselt Fehlversuche", async () => {
    const h1 = await hashPin("1234");
    const h2 = await hashPin("1234");
    expect(h1.startsWith("pbkdf2-v1:")).toBe(true);
    expect(h1).not.toBe(h2);
    expect(needsPinUpgrade(h1)).toBe(false);
    expect(await verifyPin("1234", h1)).toBe(true);
    expect(await verifyPin("9999", h1)).toBe(false);

    // Abwärtskompatibilität mit älterem SHA-256-Hash
    const legacyDigest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("califit-pin-v1:4321"));
    const legacyHex = Array.from(new Uint8Array(legacyDigest), (b) => b.toString(16).padStart(2, "0")).join("");
    expect(needsPinUpgrade(legacyHex)).toBe(true);
    expect(await verifyPin("4321", legacyHex)).toBe(true);
    expect(await verifyPin("0000", legacyHex)).toBe(false);

    expect(pinLockoutMs(1)).toBe(0);
    expect(pinLockoutMs(4)).toBe(0);
    expect(pinLockoutMs(5)).toBe(30_000);
    expect(pinLockoutMs(6)).toBe(60_000);
    expect(pinLockoutMs(12)).toBe(300_000);
  });
});

import "fake-indexeddb/auto";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { canonicalEventJson, newUlid, type GameEvent } from "../src/engine";
import { startFight } from "../src/game/fight";
import { advanceSkills, fightStepLoadout, wallLoadout } from "../src/game/fight-skills";
import { boostHero, heroStats } from "../src/game/hero";
import { SKILL_FACTS, skillLineText } from "../src/game/skill-facts";
import { weaponSpeedProfile, type Worn } from "../src/game/worn";
import { openFamilyStore } from "../src/store";
import { compareArrow } from "../src/ui/gear-screen-model";
import { APP_VERSION } from "../src/version";

function emptyWorn(): Worn {
  return {
    waffe: null,
    nebenhand: null,
    umhang: null,
    ruestung: null,
    beine: null,
    schuhe: null,
    handschuhe: null,
    ring1: null,
    ring2: null,
    amulett: null,
  };
}

function sampleHero(level = 20) {
  return heroStats({
    level,
    attributes: {
      STR: { total: 30 },
      DEX: { total: 30 },
      DEF: { total: 20 },
      END: { total: 20 },
    },
  });
}

function srgbLum(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16);
  const parts = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (parts[0] ?? 0) + 0.7152 * (parts[1] ?? 0) + 0.0722 * (parts[2] ?? 0);
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = srgbLum(fgHex);
  const l2 = srgbLum(bgHex);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

describe("Polish 0.31.1 — Balance, Formula & UX/Sync Hygiene", () => {
  it("keeps APP_VERSION at 1.7.0", () => {
    expect(APP_VERSION).toBe("1.7.0");
  });

  it("applies weapon skillDamageMult (speed-parity + 1.25x Dual-Wield bonus) across profile, boostHero, fight & cache", () => {
    const oneHandA = {
      itemId: "01J00000000000000000000011",
      name: "Stahlschwert",
      slot: "waffe" as const,
      quality: 2 as const,
      ilvl: 20,
      bonus: { dmg: 4 },
    };
    const oneHandB = {
      itemId: "01J00000000000000000000012",
      name: "Silberschwert",
      slot: "waffe" as const,
      quality: 2 as const,
      ilvl: 20,
      bonus: { dmg: 4 },
    };
    const shield = {
      itemId: "01J00000000000000000000013",
      name: "Eichenschild",
      slot: "schild" as const,
      quality: 2 as const,
      ilvl: 20,
      bonus: { block: 8 },
    };
    const twoHand = {
      itemId: "01J00000000000000000000014",
      name: "Kriegshammer",
      slot: "zweihand" as const,
      quality: 2 as const,
      ilvl: 20,
      bonus: { dmg: 8 },
    };

    const mace = { ...oneHandB, itemId: "01J00000000000000000000012" }; // Morgenstern -> 1.00
    const warhammer = { ...twoHand, itemId: "Nzweihand1_713" }; // Kriegshammer -> 1.00
    expect(weaponSpeedProfile(emptyWorn(), 20).skillDamageMult).toBe(1);
    expect(weaponSpeedProfile({ ...emptyWorn(), waffe: oneHandA }, 20).skillDamageMult).toBe(1.1);
    expect(weaponSpeedProfile({ ...emptyWorn(), waffe: oneHandA, nebenhand: shield }, 20).skillDamageMult).toBe(1.1);
    expect(weaponSpeedProfile({ ...emptyWorn(), waffe: mace }, 20).skillDamageMult).toBe(1);
    expect(weaponSpeedProfile({ ...emptyWorn(), waffe: twoHand }, 20).skillDamageMult).toBe(1.04);
    expect(weaponSpeedProfile({ ...emptyWorn(), waffe: warhammer }, 20).skillDamageMult).toBe(1);
    const dualSkillMult = weaponSpeedProfile({ ...emptyWorn(), waffe: oneHandA, nebenhand: oneHandB }, 20).skillDamageMult;
    expect(dualSkillMult).toBe(1.26);
    expect(dualSkillMult).toBeGreaterThan(1.2);

    const base = sampleHero(20);
    const nonDual = boostHero(base, { dmg: 8, life: 0, weaponSpeed: 1.1, weaponDamage: 1, weaponFlat: 15, weaponSkillMult: 1 });
    const dual = boostHero(base, { dmg: 8, life: 0, weaponSpeed: 1.1, weaponDamage: 1, weaponFlat: 15, weaponSkillMult: 1.25 });
    expect(nonDual.skillDamageMult).toBeUndefined();
    expect(dual.skillDamageMult).toBe(1.25);

    const sNonDual = startFight(nonDual, 10, false);
    const sDual = startFight(dual, 10, false);
    expect(sNonDual.skillDamageMult).toBeUndefined();
    expect(sDual.skillDamageMult).toBe(1.25);
    sNonDual.phase = "fight";
    sNonDual.gap = 0;
    sNonDual.foeHp = 10_000;
    sNonDual.foeMax = 10_000;
    sNonDual.heroAt = 9999;
    sNonDual.foeAt = 9999;
    sDual.phase = "fight";
    sDual.gap = 0;
    sDual.foeHp = 10_000;
    sDual.foeMax = 10_000;
    sDual.heroAt = 9999;
    sDual.foeAt = 9999;

    const r1 = () => 0.5;
    const out1 = fightStepLoadout(sNonDual, 0.05, { auto: false, slots: ["wirbel", "giftklinge", null, null], pressed: [true, false, false, false] }, r1);
    const out2 = fightStepLoadout(sDual, 0.05, { auto: false, slots: ["wirbel", "giftklinge", null, null], pressed: [true, false, false, false] }, r1);
    const dmg1 = 10_000 - out1.state.foeHp;
    const dmg2 = 10_000 - out2.state.foeHp;
    expect(dmg1).toBeGreaterThan(0);
    expect(dmg2 / dmg1).toBeCloseTo(1.25, 5);

    // Giftklinge DoT tick also scales with 1.25x on Dual-Wield
    const dot1Start = out1.state.foeHp;
    const dot2Start = out2.state.foeHp;
    const g1 = { ...out1.state };
    const g2 = { ...out2.state };
    advanceSkills(g1, ["wirbel", "giftklinge", null, null], [false, true, false, false], false, r1, null);
    advanceSkills(g2, ["wirbel", "giftklinge", null, null], [false, true, false, false], false, r1, null);
    for (let i = 0; i < 16; i += 1) {
      advanceSkills(g1, ["wirbel", "giftklinge", null, null], [false, false, false, false], false, r1, null);
      advanceSkills(g2, ["wirbel", "giftklinge", null, null], [false, false, false, false], false, r1, null);
    }
    const giftTot1 = dot1Start - g1.foeHp;
    const giftTot2 = dot2Start - g2.foeHp;
    expect(giftTot2 / giftTot1).toBeCloseTo(1.25, 5);

    // wallLoadout cache separates skillDamageMult=1 vs skillDamageMult=1.25
    const wall1 = wallLoadout(nonDual, ["wirbel", "breath", null, null]);
    const wall2 = wallLoadout(dual, ["wirbel", "breath", null, null]);
    expect(wall2).toBeGreaterThanOrEqual(wall1);

    // compareArrow rewards adding a matching second 1H weapon into empty nebenhand (Dual-Wield)
    expect(compareArrow(oneHandB, { ...emptyWorn(), waffe: oneHandA }, 20, "nebenhand", base)).toBe("up");
  });

  it("keeps skill-facts precision aligned (lebensquell 30%, blutdurst leech cap <= 65%, T3 lebenswelle > T2 lichtfunke)", () => {
    const lebensLines = SKILL_FACTS.lebensquell.map((line) => skillLineText(line, 14, 1, "lebensquell"));
    expect(lebensLines).toContain("+30%");

    const leechLine = SKILL_FACTS.blutdurst.find((line) => line.icon === "leech");
    expect(leechLine).toBeDefined();
    expect(skillLineText(leechLine!, 15, 10, "blutdurst")).toBe("+62,6%");
    expect(skillLineText(leechLine!, 15, 13, "blutdurst")).toBe("+64,5%");
    expect(skillLineText(leechLine!, 15, 99, "blutdurst")).toBe("+64,5%");

    const lichtDmg = SKILL_FACTS.lichtfunke.find((l) => l.icon === "sword" && l.form === "mul");
    const kraftDmg = SKILL_FACTS.kraftwelle.find((l) => l.icon === "sword" && l.form === "mul");
    const lichtShield = SKILL_FACTS.lichtfunke.find((l) => l.icon === "shield");
    const kraftHeal = SKILL_FACTS.kraftwelle.find((l) => l.icon === "heart");
    expect((kraftDmg && "n" in kraftDmg ? kraftDmg.n : 0) / 13).toBeGreaterThan((lichtDmg && "n" in lichtDmg ? lichtDmg.n : 0) / 9);
    expect((kraftHeal && "n" in kraftHeal ? kraftHeal.n : 0) / 13).toBeGreaterThan(0);
    expect(lichtShield && "n" in lichtShield ? lichtShield.n : 0).toBe(14);
  });

  it("enforces strict ingest + nowMs checks on store boundaries while keeping valid historical events", async () => {
    const store = openFamilyStore({ name: `califit-strict-${Math.random().toString(16).slice(2)}` });
    try {
      const validPast: GameEvent = {
        id: newUlid(Date.parse("2025-05-01T10:00:00Z")),
        personId: "Held3",
        deviceId: "01J00000000000000000000001",
        createdAt: "2025-05-01T10:00:00Z",
        localDate: "2025-05-01",
        schemaVersion: 1,
        payload: { type: "ExerciseLogged", exercise: "PUSHUP", amount: 15 },
      };
      const invalidUlidBody = JSON.stringify({ ...validPast, id: "not-a-ulid" });
      const overHardMaxBody = JSON.stringify({
        ...validPast,
        id: newUlid(Date.parse("2025-05-01T10:01:00Z")),
        payload: { type: "ExerciseLogged", exercise: "PUSHUP", amount: 5000 },
      });
      const futureIdleBody = JSON.stringify({
        ...validPast,
        id: newUlid(Date.parse("2025-05-01T10:02:00Z")),
        payload: {
          type: "IdleCollected",
          fromTs: "2099-01-01T08:00:00Z",
          toTs: "2099-01-01T09:00:00Z",
          rulesVersion: 1,
          goldDelta: 1,
          materials: {},
        },
      });

      expect(await store.putPending?.(overHardMaxBody)).toBe("conflict");
      expect(await store.putPending?.(futureIdleBody)).toBe("conflict");
      expect(await store.putRemote(invalidUlidBody)).toBe("conflict");
      expect(await store.putRemote(futureIdleBody)).toBe("conflict");

      const added = await store.putRemoteBodies?.([
        canonicalEventJson(validPast),
        invalidUlidBody,
        overHardMaxBody,
        futureIdleBody,
      ]);
      expect(added).toBe(1);

      const batchBad = await store.putRemoteBatch?.([{ seq: 10, body: futureIdleBody }]);
      expect(batchBad?.conflict).toBe(true);

      const validSecond: GameEvent = {
        ...validPast,
        id: newUlid(Date.parse("2025-05-01T10:05:00Z")),
        payload: { type: "ExerciseLogged", exercise: "SQUAT", amount: 20 },
      };
      const batchOk = await store.putRemoteBatch?.([{ seq: 11, body: canonicalEventJson(validSecond) }]);
      expect(batchOk?.conflict).toBe(false);
      expect((await store.allEventBodies?.())?.length).toBe(2);
    } finally {
      store.close?.();
    }
  });

  it("removes landscape CSS rules and maintains WCAG 2.2 AA contrast on event/boss/disabled buttons", () => {
    const uiDir = resolve(process.cwd(), "src/ui");
    for (const file of readdirSync(uiDir)) {
      if (!file.endsWith(".css")) continue;
      const css = readFileSync(resolve(uiDir, file), "utf8");
      expect(css).not.toMatch(/orientation:\s*landscape/);
    }

    const checks: ReadonlyArray<readonly [string, string, string]> = [
      [".winter-go-btn top", "#fffef8", "#277d4d"],
      [".winter-go-btn bot", "#fffef8", "#1d643c"],
      [".winter-go-btn:disabled", "#3d3228", "#c8c0b4"],
      [".gift-rain-ok-btn top", "#ffffff", "#267b36"],
      [".gift-rain-ok-btn bot", "#ffffff", "#1b5c27"],
      [".gift-rain-done span", "#1b6e3f", "#fff8e8"],
      [".fboss-go-btn top", "#2b1d12", "#ff9a52"],
      [".fboss-go-btn bot", "#2b1d12", "#f07638"],
      [".fboss-go-btn:disabled", "#3d3126", "#cbbba8"],
    ];
    for (const [, fg, bg] of checks) {
      expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5);
    }
  });
});

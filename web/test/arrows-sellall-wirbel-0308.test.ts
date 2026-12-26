import { describe, expect, it } from "vitest";
import { EQUIP_SLOTS, type LootItem } from "../src/engine/types";
import { DT, startFight, type FightState, type FloatText, type Rng } from "../src/game/fight";
import { advanceSkills } from "../src/game/fight-skills";
import { heroStats } from "../src/game/hero";
import type { Worn } from "../src/game/worn";
import { compareArrow } from "../src/ui/gear-screen-model";
import { MULTI_STRIKE_COUNT } from "../src/ui/skill-fx";

function blankWorn(): Worn {
  return Object.fromEntries(EQUIP_SLOTS.map((slot) => [slot, null])) as Worn;
}

function clash(level = 10): FightState {
  const stat = 4 + level;
  const hero = heroStats({
    level,
    attributes: {
      STR: { total: stat },
      DEX: { total: stat },
      DEF: { total: stat },
      END: { total: stat },
    },
  });
  const state = startFight(hero, 1, false);
  state.phase = "fight";
  state.gap = 0;
  state.heroAt = 99_999;
  state.foeAt = 99_999;
  state.damage = 10;
  state.foeHp = 500;
  state.foeMax = 500;
  return state;
}

const mid: Rng = () => 0.5;
const quiet: readonly boolean[] = [false, false, false, false];

describe("Vergleichspfeile & Wirbel 4-Hit-Animation (v0.30.8)", () => {
  it("zeigt für beide grünen Umhänge aus Held3s Screenshot grüne Pfeile (↑) gegen den grauen Umhang", () => {
    const baseHero = heroStats({
      level: 8,
      attributes: { STR: { total: 13 }, DEX: { total: 13 }, DEF: { total: 13 }, END: { total: 13 } },
    });
    const wornGrayCloak: LootItem = {
      itemId: "cloak-gray-4",
      slot: "umhang",
      ilvl: 4,
      quality: 0,
      bonus: { dmg: 3 }, // eff ~2,8% bei Lv 8
    };
    const greenCloakSpeed: LootItem = {
      itemId: "cloak-green-4",
      slot: "umhang",
      ilvl: 4,
      quality: 1,
      bonus: { dmg: 2, hit: 1 }, // eff ~1,9% Schaden + 0,9% Angriffsgeschw.
    };
    const greenCloakGold: LootItem = {
      itemId: "cloak-green-1",
      slot: "umhang",
      ilvl: 1,
      quality: 1,
      bonus: { dmg: 3, gold: 3 }, // eff ~2,2% Schaden + 2,2% Goldfund
    };
    const weakerGrayCloak: LootItem = {
      itemId: "cloak-gray-1",
      slot: "umhang",
      ilvl: 1,
      quality: 0,
      bonus: { dmg: 1 },
    };

    const worn = {
      ...blankWorn(),
      umhang: wornGrayCloak,
      waffe: { itemId: "w1", slot: "waffe" as const, ilvl: 4, quality: 1 as const, bonus: { dmg: 4 } },
    };

    expect(compareArrow(greenCloakSpeed, worn, 8, undefined, baseHero)).toBe("up");
    expect(compareArrow(greenCloakGold, worn, 8, undefined, baseHero)).toBe("up");
    expect(compareArrow(weakerGrayCloak, worn, 8, undefined, baseHero)).toBe("down");
    expect(compareArrow({ ...wornGrayCloak, itemId: "same-cloak" }, worn, 8, undefined, baseHero)).toBeNull();
  });

  it("hält Gleichstände wie +1,8% Angriffsgeschw. vs +3,7% Beuteglück neutral (null) und erkennt eindeutige Upgrades", () => {
    const baseHero = heroStats({
      level: 3,
      attributes: { STR: { total: 8 }, DEX: { total: 8 }, DEF: { total: 8 }, END: { total: 8 } },
    });
    const bluePants: LootItem = { itemId: "blue-pants", slot: "beine", ilvl: 2, quality: 2, bonus: { life: 2, magicFind: 4 } };
    const greenPants: LootItem = { itemId: "green-pants", slot: "beine", ilvl: 2, quality: 1, bonus: { life: 2, hit: 2 } };
    const wornBlue = { ...blankWorn(), beine: bluePants };
    expect(compareArrow(greenPants, wornBlue, 3, undefined, baseHero)).toBeNull();

    const betterBlue: LootItem = { itemId: "better-blue", slot: "beine", ilvl: 2, quality: 2, bonus: { life: 3, magicFind: 4 } };
    expect(compareArrow(betterBlue, wornBlue, 3, undefined, baseHero)).toBe("up");
    expect(compareArrow({ itemId: "weak-gray", slot: "beine", ilvl: 1, quality: 0, bonus: { life: 1, gold: 1 } }, wornBlue, 3, undefined, baseHero)).toBe("down");
  });

  it("emittiert bei Wirbel 4 gestaffelte Einzeltreffer-Zahlen (und 2/3/5 bei den übrigen Multi-Hits)", () => {
    expect(MULTI_STRIKE_COUNT).toEqual({
      wirbel: 4,
      flinkstich: 2,
      zeitklinge: 3,
      klingensturm: 5,
    });

    const wState = clash();
    const wFloats: FloatText[] = [];
    advanceSkills(wState, ["wirbel", null, null, null], quiet, true, mid, wFloats);
    expect(wState.foeHp).toBeCloseTo(500 - 30, 6);
    expect(wFloats).toHaveLength(4);
    expect(wFloats.map((f) => f.delayMs)).toEqual([0, 105, 210, 315]);
    expect(wFloats.map((f) => f.burstIndex)).toEqual([0, 1, 2, 3]);
    expect(wFloats.every((f) => f.burstTotal === 4 && f.kind === "hit" && f.amount === 8)).toBe(true);
    expect(wState.kit?.cd[0]).toBe(Math.round(8 / DT));

    const fState = clash();
    const fFloats: FloatText[] = [];
    advanceSkills(fState, ["flinkstich", null, null, null], quiet, true, mid, fFloats);
    expect(fFloats).toHaveLength(2);
    expect(fFloats.every((f) => f.burstTotal === 2)).toBe(true);

    const zState = clash();
    const zFloats: FloatText[] = [];
    advanceSkills(zState, ["zeitklinge", null, null, null], quiet, true, mid, zFloats);
    expect(zFloats).toHaveLength(3);
    expect(zFloats.every((f) => f.burstTotal === 3)).toBe(true);

    const kState = clash();
    const kFloats: FloatText[] = [];
    advanceSkills(kState, ["klingensturm", null, null, null], quiet, true, mid, kFloats);
    expect(kFloats).toHaveLength(5);
    expect(kFloats.every((f) => f.burstTotal === 5)).toBe(true);
  });
});

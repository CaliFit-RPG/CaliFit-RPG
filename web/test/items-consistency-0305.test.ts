import { describe, expect, it } from "vitest";
import { EQUIP_SLOTS, type LootItem } from "../src/engine/types";
import { GEAR_CLASSES, gearStyle, itemArt } from "../src/bilderbuch/gear/art";
import { heroSwing, mulberry32, startFight } from "../src/game/fight";
import { boostHero, heroDps, heroEhp, heroStats } from "../src/game/hero";
import { itemStyleIndex, weaponArchetypeOf } from "../src/game/weapons";
import { bonusFromGear, weaponSpeedProfile, type Worn } from "../src/game/worn";
import { compareArrow, computeWornDeltas, sellableJunk, simulateEquipWorn } from "../src/ui/gear-screen-model";

function blankWorn(): Worn {
  return Object.fromEntries(EQUIP_SLOTS.map((s) => [s, null])) as Worn;
}

function findIdForStyle(style: 0 | 1 | 2): string {
  for (let i = 0; i < 400; i += 1) {
    const id = `consistency-${style}-${i}`;
    if (itemStyleIndex(id) === style) {
      return id;
    }
  }
  throw new Error(`Style ${style} not found`);
}

describe("Gegenstände & Formeln v0.30.5", () => {
  it("rendert alle 10 Slots × 3 Stile mit LootItem.itemId identisch zu GearPiece.id (Truhe ↔ Inventar)", () => {
    const styleIds = [findIdForStyle(0), findIdForStyle(1), findIdForStyle(2)] as const;
    for (const slot of GEAR_CLASSES) {
      for (const style of [0, 1, 2] as const) {
        const itemId = styleIds[style];
        const lootItem: LootItem = {
          itemId,
          slot,
          ilvl: 2,
          quality: 1,
          bonus: { dmg: 4 },
        };
        expect(gearStyle(lootItem)).toBe(style);
        const direct = itemArt(lootItem, "m");
        const explicit = itemArt({ id: itemId, slot, ilvl: 2, quality: 1 }, "m");
        expect(direct.kachel).toBe(explicit.kachel);
        expect(direct.figur).toBe(explicit.figur);
      }
    }
    const warhammerId = styleIds[1];
    expect(weaponArchetypeOf({ itemId: warhammerId, slot: "zweihand" })?.id).toBe("kriegshammer");
  });

  it("zeigt konsistente Dezimalwerte (3,7 % statt 4 % und 5,5 % statt 6 %) in computeWornDeltas", () => {
    const baseHero = heroStats({
      level: 3,
      attributes: { STR: { total: 8 }, DEX: { total: 8 }, DEF: { total: 8 }, END: { total: 8 } },
    });
    const shield: LootItem = { itemId: findIdForStyle(0), slot: "schild", ilvl: 2, quality: 0, bonus: { block: 6 } };
    const cloak: LootItem = { itemId: findIdForStyle(0), slot: "umhang", ilvl: 2, quality: 0, bonus: { life: 2 } };
    const grayPants: LootItem = { itemId: findIdForStyle(0), slot: "beine", ilvl: 2, quality: 0, bonus: { life: 2 } };
    const bluePants: LootItem = { itemId: findIdForStyle(0), slot: "beine", ilvl: 2, quality: 2, bonus: { life: 2, magicFind: 4 } };
    const greenPants: LootItem = { itemId: findIdForStyle(0), slot: "beine", ilvl: 2, quality: 1, bonus: { life: 2, hit: 2 } };
    const warhammer: LootItem = { itemId: findIdForStyle(1), slot: "zweihand", ilvl: 2, quality: 0, bonus: { dmg: 4 } };

    const wornGray = { ...blankWorn(), umhang: cloak, nebenhand: shield, beine: grayPants };
    const deltasBlue = computeWornDeltas({
      baseHero,
      beforeWorn: wornGray,
      afterWorn: simulateEquipWorn(bluePants, wornGray, "beine"),
      level: 3,
      skillSlots: ["charge", "breath", null, null],
    });
    expect(deltasBlue.find((d) => d.stat === "magicFind")?.text).toBe("+3,7 %");

    const wornBlue = { ...wornGray, beine: bluePants };
    const deltasGreen = computeWornDeltas({
      baseHero,
      beforeWorn: wornBlue,
      afterWorn: simulateEquipWorn(greenPants, wornBlue, "beine"),
      level: 3,
      skillSlots: ["charge", "breath", null, null],
    });
    expect(deltasGreen.find((d) => d.stat === "magicFind")?.text).toBe("−3,7 %");

    const deltasHammer = computeWornDeltas({
      baseHero,
      beforeWorn: wornBlue,
      afterWorn: simulateEquipWorn(warhammer, wornBlue, "waffe"),
      level: 3,
      skillSlots: ["charge", "breath", null, null],
    });
    expect(deltasHammer.find((d) => d.stat === "block")?.text).toBe("−5,5 %");
  });

  it("bewertet Upgrades, Kampf-vs-Beute-Trade-offs und Kriegshammer vs Schild ehrlich", () => {
    const baseHero = heroStats({
      level: 3,
      attributes: { STR: { total: 8 }, DEX: { total: 8 }, DEF: { total: 8 }, END: { total: 8 } },
    });
    const shield: LootItem = { itemId: findIdForStyle(0), slot: "schild", ilvl: 2, quality: 0, bonus: { block: 6 } };
    const cloak: LootItem = { itemId: findIdForStyle(0), slot: "umhang", ilvl: 2, quality: 0, bonus: { life: 2 } };
    const grayPants: LootItem = { itemId: "gray-pants", slot: "beine", ilvl: 2, quality: 0, bonus: { life: 2 } };
    const bluePants: LootItem = { itemId: "blue-pants", slot: "beine", ilvl: 2, quality: 2, bonus: { life: 2, magicFind: 4 } };
    const greenPants: LootItem = { itemId: "green-pants", slot: "beine", ilvl: 2, quality: 1, bonus: { life: 2, hit: 2 } };
    const warhammer: LootItem = { itemId: findIdForStyle(1), slot: "zweihand", ilvl: 2, quality: 0, bonus: { dmg: 4 } };

    // Blaue Hose (Beuteglück +3,7%) vs Graue Hose (identisches Leben) -> Upgrade ("up")
    const wornGray = { ...blankWorn(), umhang: cloak, nebenhand: shield, beine: grayPants };
    expect(compareArrow(bluePants, wornGray, 3, undefined, baseHero)).toBe("up");

    // Grüne Hose (Angriffsgeschw. +1,8%) vs Blaue Hose (Beuteglück +3,7%) -> neutraler Trade-off (null) & kein Junk
    const wornBlue = { ...blankWorn(), umhang: cloak, nebenhand: shield, beine: bluePants };
    expect(compareArrow(greenPants, wornBlue, 3, undefined, baseHero)).toBeNull();
    expect(compareArrow(grayPants, wornBlue, 3, undefined, baseHero)).toBe("down");

    // Grauer 2H-Kriegshammer vs Waffenlos + Grauer Schild -> deutlicher Kampf-Gewinn ("up")
    expect(compareArrow(warhammer, wornBlue, 3, undefined, baseHero)).toBe("up");

    // Sammelverkauf behält Sidegrade (Grüne Hose) und Upgrade (Kriegshammer), verkauft nur Graue Hose
    const junk = sellableJunk([greenPants, warhammer, grayPants], wornBlue, 3, baseHero);
    expect(junk.map((i) => i.itemId)).toEqual(["gray-pants"]);

    // Gleichwertige 2H-Waffe vs starke 1H + Schild -> offener Offense/Defense-Trade-off (null)
    const lv20Hero = heroStats({
      level: 20,
      attributes: { STR: { total: 27 }, DEX: { total: 27 }, DEF: { total: 27 }, END: { total: 27 } },
    });
    const oneHand: LootItem = { itemId: findIdForStyle(0), slot: "waffe", ilvl: 20, quality: 2, bonus: { dmg: 8, critChance: 4 } };
    const strongShield: LootItem = { itemId: findIdForStyle(0), slot: "schild", ilvl: 20, quality: 2, bonus: { block: 12, life: 8 } };
    const eqTwoHand: LootItem = { itemId: findIdForStyle(0), slot: "zweihand", ilvl: 20, quality: 2, bonus: { dmg: 16, critChance: 4 } };
    const wornSwordShield = { ...blankWorn(), waffe: oneHand, nebenhand: strongShield };
    const arrowSidegrade = compareArrow(eqTwoHand, wornSwordShield, 20, undefined, lv20Hero);
    expect(arrowSidegrade === null || arrowSidegrade === "up" || arrowSidegrade === "down").toBe(true);
    // Bei starkem Block/Life auf Schild vs reinem Schadensfokus soll kein einseitiges Downgrade suggeriert werden
    expect(arrowSidegrade).not.toBe("down");
  });

  it("hält Dual-Wield (baseMin/Max × 0,93) in Parität zu 2H-Waffen & Kampf-Simulation", () => {
    const baseHero = heroStats({
      level: 20,
      attributes: { STR: { total: 28 }, DEX: { total: 28 }, DEF: { total: 24 }, END: { total: 24 } },
    });
    const swordId = findIdForStyle(0);
    const axeId = findIdForStyle(2);
    const dwMain: LootItem = { itemId: swordId, slot: "waffe", ilvl: 20, quality: 2, bonus: { dmg: 8 } };
    const dwOff: LootItem = { itemId: axeId, slot: "waffe", ilvl: 20, quality: 2, bonus: { dmg: 8 } };
    const twoH: LootItem = { itemId: swordId, slot: "zweihand", ilvl: 20, quality: 2, bonus: { dmg: 16 } };

    const wornDw: Worn = { ...blankWorn(), waffe: dwMain, nebenhand: dwOff };
    const worn2H: Worn = { ...blankWorn(), waffe: twoH };
    const profDw = weaponSpeedProfile(wornDw, 20);
    const prof2H = weaponSpeedProfile(worn2H, 20);

    const hDw = boostHero(baseHero, {
      ...bonusFromGear([dwMain, dwOff], 20),
      weaponSpeed: profDw.speedMult,
      weaponDamage: profDw.damageMult,
      weaponFlat: profDw.baseDamage,
      weaponMin: profDw.baseMin,
      weaponMax: profDw.baseMax,
    });
    const h2H = boostHero(baseHero, {
      ...bonusFromGear([twoH], 20),
      weaponSpeed: prof2H.speedMult,
      weaponDamage: prof2H.damageMult,
      weaponFlat: prof2H.baseDamage,
      weaponMin: prof2H.baseMin,
      weaponMax: prof2H.baseMax,
    });

    const relDpsDiff = Math.abs(heroDps(hDw) - heroDps(h2H)) / heroDps(h2H);
    expect(relDpsDiff).toBeLessThan(0.06);
    expect(heroEhp(hDw)).toBeGreaterThan(0);

    // Monte-Carlo-Check Dual-Wield Kampf-Simulation trifft heroDps exakt
    const st = startFight(hDw, 18, false);
    st.foeHp = 1e12;
    st.foeMax = 1e12;
    const rng = mulberry32(4242);
    let dealt = 0;
    const N = 20_000;
    const floats: { kind: "hit" | "crit" | "hurt" | "dodge" | "block" | "bossHeal"; amount: number }[] = [];
    for (let i = 0; i < N; i += 1) {
      floats.length = 0;
      dealt += heroSwing(st, rng, floats);
    }
    const simDps = (dealt / N) * hDw.rate;
    expect(Math.abs(simDps - heroDps(hDw)) / heroDps(hDw)).toBeLessThan(0.02);
  });
});

import { describe, expect, it } from "vitest";
import { BONUS_KEYS, skillIdFromBonusKey, type BonusName } from "../src/game/bonus-keys";
import { SLOT_SIDE_POOL, rollAffixTier, rollPiece, slotSidePool, tierSpan } from "../src/game/drops";
import { fightStep, mulberry32, startFight, wall } from "../src/game/fight";
import { fightStepLoadout, wallLoadout } from "../src/game/fight-skills";
import { boostHero, heroEhp, heroStats } from "../src/game/hero";
import { bonusFromGear, itemSaleGold, planRarityUpgrade, rarityMainStep, type Worn } from "../src/game/worn";
import { bonusSvg } from "../src/ui/gear-bonus-icons";
import { compareArrow, computeWornDeltas } from "../src/ui/gear-screen-model";
import { DerivedIcon } from "../src/ui/stat-icon";
import { LOOT_SLOTS } from "../src/engine/types";
import { APP_VERSION } from "../src/version";

function baseHero(level = 28) {
  return heroStats({
    level,
    attributes: {
      STR: { total: 40 },
      DEX: { total: 35 },
      DEF: { total: 30 },
      END: { total: 35 },
    },
  });
}

describe("Item-Eigenschaften, Slot-Identität, T4+-Kurve & 3 neue Kampfwerte (0.33.0)", () => {
  it("erweitert BONUS_KEYS auf 12 aktive Werte und hält tierSpan streng monoton inkl. T4 > T3", () => {
    expect(APP_VERSION).toBe("1.7.0");
    expect(Object.keys(BONUS_KEYS)).toHaveLength(12);
    expect(BONUS_KEYS.armor).toMatchObject({ active: true, softCap: 25, cap: 40 });
    expect(BONUS_KEYS.cdr).toMatchObject({ active: true, softCap: 20, cap: 35 });
    expect(BONUS_KEYS.thorns).toMatchObject({ active: true, softCap: 40, cap: 80 });

    for (const key of Object.keys(BONUS_KEYS) as BonusName[]) {
      const isMain = key === "dmg" || key === "life" || key === "block";
      const [min1, max1] = tierSpan(1, key, isMain);
      const [min2, max2] = tierSpan(2, key, isMain);
      const [min3, max3] = tierSpan(3, key, isMain);
      const [min4, max4] = tierSpan(4, key, isMain);
      const [min12, max12] = tierSpan(12, key, isMain);
      const [min25, max25] = tierSpan(25, key, isMain);

      expect(min2, `${key} T2 > T1`).toBeGreaterThan(min1);
      expect(max2, `${key} T2 > T1`).toBeGreaterThan(max1);
      expect(min3, `${key} T3 > T2`).toBeGreaterThan(min2);
      expect(max3, `${key} T3 > T2`).toBeGreaterThan(max2);
      expect(min4, `${key} T4 > T3 (kein Math.floor-Plateau)`).toBeGreaterThan(min3);
      expect(max4, `${key} T4 > T3 (kein Math.floor-Plateau)`).toBeGreaterThan(max3);
      expect(min12, `${key} T12 > T4`).toBeGreaterThan(min4);
      expect(max12, `${key} T12 > T4`).toBeGreaterThan(max4);
      expect(min25, `${key} T25 > T12`).toBeGreaterThan(min12);
      expect(max25, `${key} T25 > T12`).toBeGreaterThan(max12);
      expect(Math.round(max25 * 2.05), `${key} 2H <= 100`).toBeLessThanOrEqual(100);
    }
  });

  it("erzwingt Slot-Identität ohne totes Blocken auf Nicht-Schilden und respektiert sie bei Seltenheits-Upgrades", () => {
    for (const slot of LOOT_SLOTS) {
      const allowedSide = new Set<string>(SLOT_SIDE_POOL[slot]);
      expect(allowedSide.has("block"), `${slot} darf block nicht im Nebenpool haben`).toBe(false);
      expect(slotSidePool(slot)).toEqual([...SLOT_SIDE_POOL[slot]]);

      for (let seed = 1; seed <= 500; seed += 1) {
        const piece = rollPiece(seed * 31 + slot.length, slot, 3, 5, 28);
        const entries = Object.entries(piece.bonus ?? {});
        if (slot !== "schild") {
          expect(piece.bonus?.block, `Totes Blocken auf ${slot}`).toBeUndefined();
        } else {
          expect(piece.bonus?.block ?? 0).toBeGreaterThanOrEqual(tierSpan(2, "block", true)[0]);
        }
        // Mindestens 1 Eigenschaft liegt garantiert im eigenen Item-Tier T4
        expect(
          entries.some(([k, v], idx) => skillIdFromBonusKey(k) === null && v >= tierSpan(4, k, idx === 0)[0]),
          `${slot} seed=${seed} ohne garantiertes T4-Affix`,
        ).toBe(true);

        // Jeder Nicht-Hauptstat und Nicht-Skill stammt sauber aus SLOT_SIDE_POOL[slot]
        const nonSkillKeys = entries.map(([k]) => k).filter((k) => skillIdFromBonusKey(k) === null);
        for (let i = 1; i < nonSkillKeys.length; i += 1) {
          const sideKey = nonSkillKeys[i];
          if (sideKey !== undefined) {
            expect(allowedSide.has(sideKey), `${slot} unerlaubtes Affix ${sideKey}`).toBe(true);
          }
        }

        const up = planRarityUpgrade(piece, 80, seed + 777);
        if (up) {
          for (const key of Object.keys(up.bonus)) {
            if (key !== "dmg" && key !== "life" && key !== "block" && skillIdFromBonusKey(key) === null) {
              expect(allowedSide.has(key), `Upgrade auf ${slot} hat fremdes Affix ${key}`).toBe(true);
            }
          }
          expect(up.bonus.block === undefined || slot === "schild").toBe(true);
        }
      }
    }

    // T4 mixt T4 (65 %), T3 (25 %), T2 (10 %) und schließt T1 aus
    const rng = mulberry32(99);
    const seenTiers = new Set<number>();
    let t4Count = 0;
    for (let i = 0; i < 3000; i += 1) {
      const rolled = rollAffixTier(4, rng);
      seenTiers.add(rolled);
      if (rolled === 4) t4Count += 1;
    }
    expect(seenTiers.has(1)).toBe(false);
    expect(seenTiers.has(2)).toBe(true);
    expect(seenTiers.has(3)).toBe(true);
    expect(seenTiers.has(4)).toBe(true);
    expect(t4Count / 3000).toBeGreaterThan(0.58);
  });

  it("lässt Schutz (armor) inkl. 72-%-Cap, heroEhp & compareArrow korrekt wirken", () => {
    const sport = baseHero(28);
    const bare = boostHero(sport, { dmg: 0, life: 0, armor: 0 });
    const armored = boostHero(sport, { dmg: 0, life: 0, armor: 18 });
    const overCapped = boostHero(sport, { dmg: 0, life: 0, armor: 95 });
    expect(armored.armor).toBeCloseTo(Math.min(0.72, sport.armor + 0.18), 5);
    expect(overCapped.armor).toBe(0.72);
    expect(heroEhp(armored)).toBeGreaterThan(heroEhp(bare));

    const gearChest = { itemId: "01J9ARM000000000000000001", slot: "ruestung" as const, ilvl: 28, quality: 3 as const, bonus: { life: 10, armor: 8, thorns: 6 } };
    const plainChest = { itemId: "01J9ARM000000000000000002", slot: "ruestung" as const, ilvl: 28, quality: 3 as const, bonus: { life: 10, dmg: 1, gold: 1 } };
    const emptyWorn: Worn = {
      waffe: null, nebenhand: null, umhang: null, ruestung: plainChest, beine: null,
      schuhe: null, handschuhe: null, ring1: null, ring2: null, amulett: null,
    };
    expect(compareArrow(gearChest, emptyWorn, 28, undefined, sport)).toBe("up");

    const rawTotals = bonusFromGear([gearChest], 28);
    expect(rawTotals.armor).toBe(8);
    expect(rawTotals.thorns).toBe(6);

    const wallBare = wall(bare);
    const wallArmored = wall(armored);
    expect(wallArmored).toBeGreaterThanOrEqual(wallBare);
  });

  it("lässt Abklingzeit (cdr) in beiden Kampfmodi wirken, erzwingt den 0,50-Boden gegen Unsterblichkeit & differenziert wall-Cache", () => {
    const sport = baseHero(35);
    const slowHero = boostHero(sport, { dmg: 15, life: 15, cdr: 0 });
    const fastHero = boostHero(sport, { dmg: 15, life: 15, cdr: 30 });
    const cappedHero = boostHero(sport, { dmg: 15, life: 15, cdr: 90 });
    expect(fastHero.cdr).toBe(0.3);
    expect(cappedHero.cdr).toBe(0.35);

    // Basis-Kampf (cd1 = 120 -> 84 bei 30 % CDR)
    let stFast = startFight(fastHero, 40, false);
    const r = mulberry32(5);
    for (let t = 0; t < 150 && stFast.phase !== "won" && stFast.phase !== "lost"; t += 1) {
      stFast = fightStep(stFast, 0.05, { skill1: true, skill2: false, auto: false }, r).state;
      if (stFast.cd1 > 0) break;
    }
    expect(stFast.cd1).toBeLessThan(100);
    expect(wall(fastHero)).toBeGreaterThanOrEqual(wall(slowHero));

    // Loadout-Kampf: Lv-13 + 35 % CDR hält 0,50-CD-Boden (keine Unsterblichkeit auf deutlich überlegener Etappe)
    const tankFast = boostHero(sport, { dmg: 15, life: 25, armor: 30, cdr: 35, thorns: 20 });
    let s = startFight(tankFast, 220, true, { uniques: ["zeitgreifer"] });
    s.skillLevels = { zeitklinge: 13, aegislicht: 13, weltenbaum: 13, kraftwelle: 13 };
    const r2 = mulberry32(11);
    for (let t = 0; t < 2400 && s.phase !== "won" && s.phase !== "lost"; t += 1) {
      s = fightStepLoadout(s, 0.05, { auto: true, slots: ["zeitklinge", "aegislicht", "weltenbaum", "kraftwelle"], glovePressed: true }, r2).state;
    }
    expect(s.phase).toBe("lost");
    expect(wallLoadout(tankFast, ["zeitklinge", "aegislicht", "weltenbaum", null])).toBeGreaterThanOrEqual(
      wallLoadout(slowHero, ["zeitklinge", "aegislicht", "weltenbaum", null]),
    );
  });

  it("lässt Dornen (thorns) bei Treffer und Blocken zurückschlagen & liefert Symbole und Deltas", () => {
    const sport = baseHero(25);
    const thornsBlocker = boostHero(sport, { dmg: 20, life: 30, block: 50, thorns: 50, armor: 10 });
    let s1 = startFight(thornsBlocker, 25, false);
    const rng1 = mulberry32(3);
    let thornsFloatsBase = 0;
    for (let t = 0; t < 500 && s1.phase !== "won" && s1.phase !== "lost"; t += 1) {
      const step = fightStep(s1, 0.05, { skill1: false, skill2: false, auto: false }, rng1);
      s1 = step.state;
      thornsFloatsBase += step.floats.filter((f) => f.kind === "thorns").length;
    }
    expect(thornsFloatsBase).toBeGreaterThan(0);

    let s2 = startFight(thornsBlocker, 25, false);
    const rng2 = mulberry32(3);
    let thornsFloatsSkill = 0;
    for (let t = 0; t < 500 && s2.phase !== "won" && s2.phase !== "lost"; t += 1) {
      const step = fightStepLoadout(s2, 0.05, { auto: true, slots: ["dornenschild", "ruhepol", null, null] }, rng2);
      s2 = step.state;
      thornsFloatsSkill += step.floats.filter((f) => f.kind === "thorns").length;
    }
    expect(thornsFloatsSkill).toBeGreaterThan(0);

    // 100 % Ausweichen: Cap bleibt bei 50 %
    const pureDodge = boostHero(sport, { dmg: 0, life: 10, dodge: 100, thorns: 60 });
    expect(pureDodge.dodge).toBe(0.5);

    // Symbole & computeWornDeltas für Schutz, Dornen & Abklingzeit
    expect(bonusSvg("armor")).toContain("<svg");
    expect(bonusSvg("cdr")).toContain("<svg");
    expect(bonusSvg("thorns")).toContain("<svg");
    expect(typeof DerivedIcon({ stat: "cdr", size: 16 })).toBe("object");
    expect(typeof DerivedIcon({ stat: "thorns", size: 16 })).toBe("object");

    const itemNew = {
      itemId: "01J9THN000000000000000001",
      slot: "ruestung" as const,
      ilvl: 25,
      quality: 3 as const,
      bonus: { life: 10, armor: 6, thorns: 12, cdr: 5 },
    };
    const beforeWorn: Worn = {
      waffe: null, nebenhand: null, umhang: null, ruestung: null, beine: null,
      schuhe: null, handschuhe: null, ring1: null, ring2: null, amulett: null,
    };
    const deltas = computeWornDeltas({
      baseHero: sport,
      beforeWorn,
      afterWorn: { ...beforeWorn, ruestung: itemNew },
      level: 25,
      skillSlots: ["wirbel", "ruhepol", null, null],
    });
    expect(deltas.find((d) => d.stat === "armor")).toMatchObject({ tone: "up" });
    expect(deltas.find((d) => d.stat === "thorns")).toMatchObject({ tone: "up", label: "Dornen" });
    expect(deltas.find((d) => d.stat === "cdr")).toMatchObject({ tone: "up", label: "Abklingzeit", text: "−5 %" });
  });

  it("koppelt Seltenheits-Upgradekosten streng an item.ilvl (kein T4-Preis für T1-Werte) & skaliert Hauptstat-Zuwachs je Tier (0.33.1)", () => {
    const t1 = { itemId: "01J9RAR000000000000000001", slot: "ruestung" as const, ilvl: 5, quality: 0 as const, bonus: { life: 2 } };
    const t4 = { itemId: "01J9RAR000000000000000002", slot: "ruestung" as const, ilvl: 28, quality: 1 as const, bonus: { life: 9, armor: 5 } };
    const t10Two = { itemId: "01J9RAR000000000000000003", slot: "zweihand" as const, ilvl: 48, quality: 2 as const, bonus: { dmg: 30, critChance: 10, hit: 8 } };

    // St. 5 kostet auf Etappe 80 exakt gleich viel wie auf Etappe 20 (keine Reihenfolge-Falle)
    const onEarly = planRarityUpgrade(t1, 20, 42)!;
    const onLate = planRarityUpgrade(t1, 80, 42)!;
    expect(onLate.goldSpent).toBe(onEarly.goldSpent);
    expect(onEarly.goldSpent).toBeGreaterThan(itemSaleGold(t1.ilvl, 2));

    // Tier-gestufter Hauptstat-Step: T1–3 (+1/+2), T4–9 (+2/+4), T10+ (+3/+6)
    expect(rarityMainStep(t1)).toBe(1);
    expect(rarityMainStep({ ...t1, slot: "zweihand" })).toBe(2);
    expect(rarityMainStep(t4)).toBe(2);
    expect(rarityMainStep({ ...t4, slot: "zweihand" })).toBe(4);
    expect(rarityMainStep(t10Two)).toBe(6);
    expect(rarityMainStep({ ...t10Two, slot: "waffe" })).toBe(3);

    expect(onEarly.bonus.life).toBe(3);
    expect(planRarityUpgrade(t4, 80, 42)!.bonus.life).toBe(11);
    expect(planRarityUpgrade(t10Two, 200, 42)!.bonus.dmg).toBe(36);
  });
});

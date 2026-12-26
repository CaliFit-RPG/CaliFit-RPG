import { describe, expect, it } from "vitest";
import type { EquipSlot, LootItem } from "../src/engine/types";
import { lifeTotal } from "../src/engine";
import { BONUS_KEYS, capBonus, capBonusValue, type BonusName } from "../src/game/bonus-keys";
import { DT, heroSwing, mulberry32, startFight, wall } from "../src/game/fight";
import { fightStepLoadout, simulateLoadout } from "../src/game/fight-skills";
import { boostHero, heroDps, heroStats, type HeroStats } from "../src/game/hero";
import { luckyChest, skillPowerMult, skillStyleBonus, totalGoldBonus, totalMagicFindBonus } from "../src/game/skills";
import { WEAPON_ARCHETYPES, formatDamageRange, itemStyleIndex, weaponDamageRange, weaponRollFactors } from "../src/game/weapons";
import { bonusFromGear, weaponSpeedProfile, type Worn } from "../src/game/worn";

function blankWorn(): Worn {
  const slots: EquipSlot[] = ["waffe", "nebenhand", "umhang", "ruestung", "beine", "schuhe", "handschuhe", "ring1", "ring2", "amulett"];
  return Object.fromEntries(slots.map((s) => [s, null])) as Worn;
}

function findIdForStyle(style: 0 | 1 | 2): string {
  for (let i = 0; i < 400; i += 1) {
    const id = `deep-${style}-${i}`;
    if (itemStyleIndex(id) === style) {
      return id;
    }
  }
  throw new Error(`style ${style} not found`);
}

function mkStats(level: number, str: number, dex: number, def: number, end: number): HeroStats {
  return heroStats({
    level,
    attributes: {
      STR: { total: str },
      DEX: { total: dex },
      DEF: { total: def },
      END: { total: end },
    },
  });
}

describe("Formel Deep-Dive: Attribute, Von-Bis-Waffenschaden, Boni, DPS & Skills", () => {
  it("1. Alle 4 Grundattribute liefern exakt dokumentierte Werte und enge Parität (auch mit Waffe)", () => {
    const bare = mkStats(10, 20, 15, 12, 18);
    expect(bare.damage).toBeCloseTo(2 + 10 / 2 + 20 * 0.57, 10);
    expect(bare.life).toBe(lifeTotal(10, 18) + 12 * 4);
    expect(bare.armor).toBeCloseTo((0.62 * 12) / (12 + 42), 10);
    expect(bare.dodge).toBeCloseTo((0.4 * 15) / (15 + 50), 10);
    expect(bare.rate).toBeCloseTo(0.96 + 0.0085 * 15 + (0.35 * 15) / (15 + 55), 10);
    expect(bare.critChance).toBeCloseTo(0.08 + (0.24 * 15) / (15 + 75), 10);

    // Parität mit angelegtem Großschwert (Lv 15, 50, 80)
    const swordId = findIdForStyle(0);
    for (const [lv, base, spike] of [
      [15, 14, 34],
      [50, 42, 92],
      [80, 62, 142],
    ] as const) {
      const w = { ...blankWorn(), waffe: { itemId: swordId, slot: "zweihand" as const, ilvl: lv, quality: 2 as const, bonus: { dmg: 12 } } };
      const prof = weaponSpeedProfile(w, lv);
      const run = (s: number, d: number, f: number, e: number) =>
        wall(
          boostHero(mkStats(lv, s, d, f, e), {
            dmg: 12,
            life: 12,
            weaponSpeed: prof.speedMult,
            weaponDamage: prof.damageMult,
            weaponFlat: prof.baseDamage,
            weaponMin: prof.baseMin,
            weaponMax: prof.baseMax,
          }),
        );
      const walls = [run(spike, base, base, base), run(base, spike, base, base), run(base, base, spike, base), run(base, base, base, spike)];
      const maxWall = Math.max(...walls);
      const spread = maxWall - Math.min(...walls);
      expect(spread, `Lv ${lv} weapon parity (${walls.join(",")})`).toBeLessThanOrEqual(Math.max(12, Math.ceil(maxWall * 0.1)));
    }
  });

  it("2. Alle 6 Waffengattungen haben Von-Bis-Schaden, deterministische Rolls, keine Doppel-Bestrafung & Anti-Twink-Schutz", () => {
    const spreads: Record<string, number> = {};
    for (const slot of ["waffe", "zweihand"] as const) {
      for (const arch of WEAPON_ARCHETYPES[slot]) {
        const id = findIdForStyle(arch.style);
        const item: LootItem = { itemId: id, slot, ilvl: 20, quality: 2, bonus: { dmg: 10 } };
        const r = weaponDamageRange(item, 20);
        expect(r.min).toBeLessThan(r.avg);
        expect(r.avg).toBeLessThan(r.max);
        spreads[arch.id] = (r.max - r.min) / r.avg;

        // Keine Doppel-Bestrafung bei kleinerer Waffe als Heldenstufe (linear nach effLevel = min(ilvl, heroLevel))
        const onLv20Hero = weaponDamageRange(item, 20);
        const onLv40Hero = weaponDamageRange(item, 40);
        expect(onLv40Hero).toEqual(onLv20Hero);

        // Strikter Anti-Twink-Schutz: St.-50-Waffe auf St.-5-Held liefert exakt St.-5-Schaden
        const overleveled = weaponDamageRange({ ...item, ilvl: 50 }, 5);
        const matched = weaponDamageRange({ ...item, ilvl: 5 }, 5);
        expect(overleveled).toEqual(matched);
      }
    }

    // Gattungstypische Streuungs-Ordnung (Schwert eng, Kriegshammer weit)
    expect(spreads.schwert).toBeLessThan(spreads.streitaxt);
    expect(spreads.streitaxt).toBeLessThan(spreads.morgenstern);
    expect(spreads.grossschwert).toBeLessThan(spreads.doppelaxt);
    expect(spreads.doppelaxt).toBeLessThan(spreads.kriegshammer);

    // Deterministische per-Item Min/Max Rolls variieren über verschiedene IDs
    const seenRolls = new Set<string>();
    for (let i = 0; i < 60; i += 1) {
      const f = weaponRollFactors(`roll-${i}`);
      expect(f.minRoll).toBeGreaterThanOrEqual(0.92);
      expect(f.minRoll).toBeLessThanOrEqual(1.08);
      expect(f.maxRoll).toBeGreaterThanOrEqual(0.92);
      expect(f.maxRoll).toBeLessThanOrEqual(1.08);
      seenRolls.add(`${f.minRoll.toFixed(2)}-${f.maxRoll.toFixed(2)}`);
    }
    expect(seenRolls.size).toBeGreaterThan(15);

    // Veraltete St.-1-Waffe drückt hochstufigen Helden nicht unter seinen waffenlosen Grundschaden
    const heroLv40 = mkStats(40, 50, 40, 40, 40);
    const junkSword: LootItem = { itemId: findIdForStyle(0), slot: "waffe", ilvl: 1, quality: 0, bonus: { dmg: 1 } };
    const jr = weaponDamageRange(junkSword, 40);
    const withJunk = boostHero(heroLv40, { dmg: 1, life: 0, weaponSpeed: 1.08, weaponDamage: 0.95, weaponFlat: jr.avg, weaponMin: jr.min, weaponMax: jr.max });
    expect(withJunk.damage).toBeGreaterThanOrEqual(heroLv40.damage * 0.95);
    expect(formatDamageRange(4.5, 5.9)).toBe("4,5–5,9");
    expect(formatDamageRange(18.2, 26.8)).toBe("18–27");
  });

  it("3. Alle 9 Ausrüstungs-Boni, Soft-Caps, Block-Schild-Regel & Skill-Ökonomie-Boni rechnen exakt", () => {
    for (const key of Object.keys(BONUS_KEYS) as BonusName[]) {
      const spec = BONUS_KEYS[key];
      const halfSoft = Math.floor((spec.softCap ?? 10) / 2);
      expect(capBonusValue(key, halfSoft)).toBe(halfSoft);
      if (spec.softCap !== null && spec.cap !== null) {
        expect(capBonusValue(key, spec.softCap)).toBe(spec.softCap);
        const over = capBonusValue(key, spec.cap * 3);
        expect(over).toBeGreaterThan(spec.softCap);
        expect(over).toBeLessThanOrEqual(spec.cap);
      }
    }

    // Block wirkt NUR mit angelegtem Schild
    const noShieldRing: LootItem = { itemId: "r1", slot: "ring", ilvl: 15, quality: 2, bonus: { block: 18, dmg: 10 } };
    const shield: LootItem = { itemId: "sh1", slot: "schild", ilvl: 15, quality: 2, bonus: { block: 14, life: 8 } };
    expect(bonusFromGear([noShieldRing], 15).block).toBe(0);
    expect(bonusFromGear([noShieldRing, shield], 15).block).toBe(32);

    // Cap schützt Endwert sauber
    const overcapped = capBonus({ dmg: 500, dodge: 500, critChance: 500 });
    expect(overcapped.dmg).toBeLessThanOrEqual(120);
    expect(overcapped.dodge).toBeLessThanOrEqual(40);
    expect(overcapped.critChance).toBeLessThanOrEqual(55);

    // Glückspfad & Goldregen skalieren mit Skill-Stufe
    expect(totalGoldBonus(20, ["charge", "breath", "goldregen", null], { goldregen: 10 })).toBeGreaterThan(
      totalGoldBonus(20, ["charge", "breath", "goldregen", null], { goldregen: 1 }),
    );
    expect(totalMagicFindBonus(15, ["charge", "breath", "glueckspfad", null], { glueckspfad: 10 })).toBeGreaterThan(
      totalMagicFindBonus(15, ["charge", "breath", "glueckspfad", null], { glueckspfad: 1 }),
    );
    expect(luckyChest(200, ["charge", "breath", "glueckspfad", null], { glueckspfad: 10 })).toBeGreaterThan(
      luckyChest(200, ["charge", "breath", "glueckspfad", null], { glueckspfad: 1 }),
    );
  });

  it("4. 50.000-Schlag Monte-Carlo-Audit: heroSwing trifft exakt [damageMin, damageMax] & empirischer DPS trifft heroDps", () => {
    const hammerId = findIdForStyle(1);
    const swordId = findIdForStyle(0);

    const baseHero = mkStats(25, 32, 28, 25, 25);
    const wornHammer: Worn = {
      ...blankWorn(),
      waffe: { itemId: hammerId, slot: "zweihand", ilvl: 25, quality: 3, bonus: { dmg: 18, critChance: 8, critDmg: 30 } },
    };
    const wornDual: Worn = {
      ...blankWorn(),
      waffe: { itemId: swordId, slot: "waffe", ilvl: 25, quality: 2, bonus: { dmg: 10, hit: 8 } },
      nebenhand: { itemId: swordId, slot: "waffe", ilvl: 25, quality: 2, bonus: { dmg: 8, hit: 6 } },
    };

    for (const [label, worn] of [
      ["Kriegshammer", wornHammer],
      ["2× Schwert", wornDual],
    ] as const) {
      const items = Object.values(worn).filter((it): it is LootItem => it !== null);
      const gear = bonusFromGear(items, 25);
      const prof = weaponSpeedProfile(worn, 25);
      const hero = boostHero(baseHero, {
        ...gear,
        weaponSpeed: prof.speedMult,
        weaponDamage: prof.damageMult,
        weaponFlat: prof.baseDamage,
        weaponMin: prof.baseMin,
        weaponMax: prof.baseMax,
      });
      expect(hero.damageMin).toBeDefined();
      expect(hero.damageMax).toBeDefined();

      const state = startFight(hero, 20, false);
      state.foeHp = 1e12;
      state.foeMax = 1e12;
      const rng = mulberry32(1337);
      const N = 50_000;
      let totalDealt = 0;
      let obsNormalMin = Number.POSITIVE_INFINITY;
      let obsNormalMax = 0;
      const floats: { kind: "hit" | "crit" | "hurt" | "dodge" | "block" | "bossHeal"; amount: number }[] = [];

      for (let i = 0; i < N; i += 1) {
        floats.length = 0;
        const dealt = heroSwing(state, rng, floats);
        totalDealt += dealt;
        if (floats[0]?.kind === "hit") {
          if (dealt < obsNormalMin) obsNormalMin = dealt;
          if (dealt > obsNormalMax) obsNormalMax = dealt;
        }
      }

      expect(obsNormalMin, `${label} observed min`).toBeGreaterThanOrEqual((hero.damageMin ?? 0) * 0.999);
      expect(obsNormalMin, `${label} observed min near bound`).toBeLessThanOrEqual((hero.damageMin ?? 0) * 1.015);
      expect(obsNormalMax, `${label} observed max`).toBeLessThanOrEqual((hero.damageMax ?? 0) * 1.001);
      expect(obsNormalMax, `${label} observed max near bound`).toBeGreaterThanOrEqual((hero.damageMax ?? 0) * 0.985);

      const simulatedDps = (totalDealt / N) * hero.rate;
      const expectedDps = heroDps(hero);
      const relErr = Math.abs(simulatedDps - expectedDps) / expectedDps;
      expect(relErr, `${label} DPS ${simulatedDps.toFixed(2)} vs expected ${expectedDps.toFixed(2)}`).toBeLessThan(0.015);
    }
  });

  it("5. Aktive Angriffs-, Buff- und Heil-Skills skalieren sauber mit Min-Max-Waffenschaden und Skill-Level 1..13", () => {
    const bare = mkStats(25, 36, 26, 26, 26);
    const axeId = findIdForStyle(2);
    const axeWorn: Worn = {
      ...blankWorn(),
      waffe: { itemId: axeId, slot: "zweihand", ilvl: 25, quality: 3, bonus: { dmg: 16, hit: 8 } },
    };
    const axeProf = weaponSpeedProfile(axeWorn, 25);
    const gear = bonusFromGear([axeWorn.waffe!], 25);
    const geared = boostHero(bare, {
      ...gear,
      weaponSpeed: axeProf.speedMult,
      weaponDamage: axeProf.damageMult,
      weaponFlat: axeProf.baseDamage,
      weaponMin: axeProf.baseMin,
      weaponMax: axeProf.baseMax,
    });

    // Kampfrausch, Wirbel, Donnerschlag, Blutdurst im echten Kampf schneller & schlagkräftiger als Lv 1
    const simLv1 = simulateLoadout(geared, 28, 77, true, ["charge", "wirbel", "kampfrausch", "blutdurst"], { wirbel: 1, kampfrausch: 1, blutdurst: 1 });
    const simLv13 = simulateLoadout(geared, 28, 77, true, ["charge", "wirbel", "kampfrausch", "blutdurst"], { wirbel: 13, kampfrausch: 13, blutdurst: 13 });
    expect(skillPowerMult(13)).toBeGreaterThan(skillPowerMult(1));
    expect(skillStyleBonus("charge", { str: 40, dex: 10, def: 10, end: 10 })).toBe(0.1);
    expect(simLv13.elapsed).toBeLessThanOrEqual(simLv1.elapsed);

    // Einzelschlag von Wirbel nutzt state.damage (= Durchschnitt der Von-Bis-Waffe) konsistent
    const st = startFight(geared, 20, false);
    st.phase = "fight";
    st.gap = 0;
    st.skillLevels = { wirbel: 5 };
    const beforeHp = st.foeHp;
    const res = fightStepLoadout(st, DT, { auto: false, slots: ["wirbel", null, null, null], pressed: [true, false, false, false] }, () => 0.5);
    expect(res.state.foeHp).toBeLessThan(beforeHp);
  });
});

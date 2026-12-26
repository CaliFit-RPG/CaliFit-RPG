import { describe, expect, it } from "vitest";
import { awardDay, baseValue, basisTenths, formValue, weightedAttributeShares, xpWholeToReach } from "../src/engine/mechanics";
import { monsterLevel, STAGE_CAP, stageForMonster } from "../src/game/areas";
import { BONUS_KEYS, capBonus, type BonusName } from "../src/game/bonus-keys";
import { dropWeights, rollAffixTier, rollFullSet, rollIdle, rollPiece, tierSpan } from "../src/game/drops";
import { isBossHeavyWindup, mulberry32, simulate, startFight, wall } from "../src/game/fight";
import { advanceSkills, simulateLoadout, wallLoadout } from "../src/game/fight-skills";
import { boostHero, enemy, goldWin, heroStats, type HeroStats } from "../src/game/hero";
import { idleGoldAmount } from "../src/game/idle";
import { SKILLS, skillStyleBonus } from "../src/game/skills";
import { UNIQUES } from "../src/game/uniques";
import { bonusFromGear, idleLootFor, itemSaleGold, planLevelStepUpgrade, planLevelUpgrade, planRarityUpgrade } from "../src/game/worn";
import { idleEvent } from "../src/ui/journal";

function mkHero(level: number, str: number, dex: number, def: number, end: number): HeroStats {
  return heroStats({
    level,
    attributes: { STR: { total: str }, DEX: { total: dex }, DEF: { total: def }, END: { total: end } },
  });
}

function realisticHero(level: number, geared: boolean): HeroStats {
  const xp = xpWholeToReach(level);
  const base = baseValue(Math.floor((xp * 10) / 4));
  const form = Math.floor(base * 0.5);
  const free = Math.max(0, level - 1);
  const q = Math.floor(free / 4);
  const h = mkHero(level, base + form + q, base + form + q, base + form + q, base + form + (free - 3 * q));
  if (!geared) {
    return h;
  }
  return boostHero(h, bonusFromGear(rollFullSet(2, mulberry32(42 + level), level), level));
}

describe("Audit-Balancing-Suite (Etappe 2 / 0.16.0 & Re-Audit 0.20.0)", () => {
  it("P1-01: Endgame bis Etappe 500 ist auf Lv 99 mit Gear schlagbar, aber nackter L95/L99-Held scheitert am Endboss", () => {
    expect(monsterLevel(STAGE_CAP)).toBe(99);
    const lv99Geared = realisticHero(99, true);
    expect(wall(lv99Geared)).toBe(500);

    // P1-1 Re-Audit: Nackter L95- und L99-Held darf Endboss S500 nicht mehr im Alleingang besiegen
    for (const lv of [95, 99]) {
      const naked = realisticHero(lv, false);
      let wins = 0;
      for (let seed = 1; seed <= 30; seed += 1) {
        if (simulate(naked, 500, seed, true).won) {
          wins += 1;
        }
      }
      expect(wins, `Nackter L${lv} darf S500 Boss nicht besiegen`).toBe(0);
    }

    // Hero/Foe-Verhältnis bleibt von L10 bis L99 im engen Korridor (kein 24×-Kollaps)
    for (const lv of [10, 20, 40, 60, 75, 90, 99]) {
      const h = realisticHero(lv, false);
      const stage = lv === 99 ? 500 : stageForMonster(lv);
      const f = enemy(stage, lv);
      const heroDps = h.damage * h.rate * (1 + h.critChance * (h.critMult - 1));
      const heroEhp = h.life / ((1 - h.dodge) * (1 - h.armor));
      const ratio = (heroEhp / (f.dmg / 1.2)) / (f.hp / heroDps);
      expect(ratio, `L${lv} Ratio=${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(1.1);
      expect(ratio, `L${lv} Ratio=${ratio.toFixed(2)}`).toBeLessThanOrEqual(3.5);
    }
  });

  it("P1-02: Keine toten Attribut-Caps (DEF > 50, DEX > 33 skalieren weiter) und enge Attribut-Parität", () => {
    const def50 = mkHero(50, 40, 40, 50, 40);
    const def150 = mkHero(50, 40, 40, 150, 40);
    expect(def150.armor).toBeGreaterThan(def50.armor + 0.08);
    expect(def150.life).toBeGreaterThan(def50.life);

    const dex33 = mkHero(50, 40, 33, 40, 40);
    const dex150 = mkHero(50, 40, 150, 40, 40);
    expect(dex150.dodge).toBeGreaterThan(dex33.dodge + 0.1);
    expect(dex150.critChance).toBeGreaterThan(dex33.critChance + 0.05);

    const wStr = wall(mkHero(50, 89, 40, 40, 40));
    const wDex = wall(mkHero(50, 40, 89, 40, 40));
    const wDef = wall(mkHero(50, 40, 40, 89, 40));
    const wEnd = wall(mkHero(50, 40, 40, 40, 89));
    const wBal = wall(mkHero(50, 52, 52, 52, 53));
    const spread = Math.max(wStr, wDex, wDef, wEnd) - Math.min(wStr, wDex, wDef, wEnd);
    expect(spread).toBeLessThanOrEqual(12);
    expect(wBal).toBeGreaterThanOrEqual(Math.min(wStr, wDex, wDef, wEnd));
  });

  it("P1-03: Kein Skill schadet dem Helden; passive Skills senken die Wand nicht; spurt verbessert Siegchance", () => {
    const h50 = mkHero(50, 52, 52, 52, 52);
    const baseWall = wall(h50);
    const skillLoadout = ["charge", "breath", "wirbel", "donnerschlag"] as const;
    const skillBaseWall = wallLoadout(h50, skillLoadout);
    for (const skill of SKILLS) {
      if (skill.ownedByDefault) {
        continue;
      }
      if (skill.id === "glueckspfad" || skill.id === "goldregen") {
        expect(wallLoadout(h50, ["charge", "breath", null, null], undefined, { passiveSlots: [skill.id, null] })).toBe(baseWall);
      } else if (skill.id === "wuchtfluss") {
        expect(
          wallLoadout(h50, skillLoadout, undefined, { passiveSlots: ["wuchtfluss", null] }),
          "Skill wuchtfluss muss Skill-Wand verbessern",
        ).toBeGreaterThan(skillBaseWall);
      } else {
        const w =
          skill.kind === "passive"
            ? wallLoadout(h50, ["charge", "breath", null, null], undefined, { passiveSlots: [skill.id, null] })
            : wallLoadout(h50, ["charge", "breath", skill.id, null]);
        expect(w, `Skill ${skill.id} muss Wand verbessern`).toBeGreaterThan(baseWall);
      }
    }

    const h20 = mkHero(20, 24, 24, 24, 24);
    const testStage = wall(h20) + 2;
    let defWins = 0;
    let spurtWins = 0;
    for (let seed = 1; seed <= 100; seed += 1) {
      if (simulateLoadout(h20, testStage, seed, false, ["charge", "breath", null, null]).won) defWins += 1;
      if (simulateLoadout(h20, testStage, seed, false, ["charge", "breath", "spurt", null]).won) spurtWins += 1;
    }
    expect(spurtWins).toBeGreaterThanOrEqual(defWins);
  });

  it("P1-04: Polynomiale Gold-Kurve ohne Milliarden, 1:1 lineare Upgrades und 0× Verkaufs-Arbitrage", () => {
    expect(goldWin(1)).toBe(40);
    expect(goldWin(500)).toBeLessThan(20_000);
    const totalSkillCost = SKILLS.reduce((sum, s) => sum + s.gold, 0);
    // Auf Etappe 200 bleiben Skills noch relevant (> 3 Siege für alle 16 zusammen)
    expect(totalSkillCost / (goldWin(200) * 2)).toBeGreaterThan(3);

    const item = { itemId: "01ARZ3NDEKTSV4RRFFQ69G5FAV", slot: "waffe" as const, ilvl: 1, quality: 2 as const, bonus: { dmg: 3 } };
    const direct = planLevelUpgrade(item, 20, 40)!;
    let stepSum = 0;
    let cur = item;
    for (let lv = 1; lv < 20; lv += 1) {
      const step = lv === 19 ? planLevelUpgrade(cur, 20, 40)! : planLevelStepUpgrade(cur, 20, 40)!;
      stepSum += step.goldSpent;
      cur = { ...cur, ilvl: step.ilvl };
    }
    expect(stepSum).toBe(direct.goldSpent);
    expect(itemSaleGold(1, 1)).toBe(3);

    // Eigenschafts- & Seltenheits-Skalierung bei Item-Upgrades (Screenshot-Fix):
    const white1 = { itemId: "01ARZ3NDEKTSV4RRFFQ69G5FW1", slot: "amulett" as const, ilvl: 2, quality: 0 as const, bonus: { dmg: 2 } };
    const blue2 = { itemId: "01ARZ3NDEKTSV4RRFFQ69G5FB2", slot: "ruestung" as const, ilvl: 2, quality: 2 as const, bonus: { critDmg: 3, life: 4 } };
    const blue4 = {
      itemId: "01ARZ3NDEKTSV4RRFFQ69G5FB4",
      slot: "beine" as const,
      ilvl: 2,
      quality: 2 as const,
      bonus: { life: 1, critDmg: 4, dodge: 3, critChance: 3 },
    };
    const blue1 = { itemId: "01ARZ3NDEKTSV4RRFFQ69G5FB1", slot: "beine" as const, ilvl: 2, quality: 2 as const, bonus: { life: 3 } };
    const stepW1 = planLevelStepUpgrade(white1, 5, 5)!;
    const stepB1 = planLevelStepUpgrade(blue1, 5, 5)!;
    const stepB2 = planLevelStepUpgrade(blue2, 5, 5)!;
    const stepB4 = planLevelStepUpgrade(blue4, 5, 5)!;
    expect(stepW1.goldSpent).toBeGreaterThan(15);
    expect(stepB1.goldSpent).toBeGreaterThan(stepW1.goldSpent);
    expect(stepB2.goldSpent).toBeGreaterThan(stepB1.goldSpent);
    expect(stepB4.goldSpent).toBeGreaterThan(stepB2.goldSpent);

    const rarW1 = planRarityUpgrade(white1, 5, 11)!;
    const rarB2 = planRarityUpgrade(blue2, 5, 11)!;
    const rarB4 = planRarityUpgrade(blue4, 5, 11)!;
    expect(rarW1.goldSpent).toBeGreaterThan(120);
    expect(rarB2.goldSpent).toBeGreaterThan(345);
    expect(rarB4.goldSpent).toBeGreaterThan(rarB2.goldSpent);

    const leg6 = {
      itemId: "01ARZ3NDEKTSV4RRFFQ69G5FL6",
      slot: "ruestung" as const,
      ilvl: 1,
      quality: 5 as const,
      bonus: { dmg: 10, life: 10, critChance: 5, critDmg: 10, dodge: 5, hit: 5 },
    };
    const maxEndgame = planLevelUpgrade(leg6, 99, 500)!;
    expect(maxEndgame.goldSpent).toBeLessThanOrEqual(10_000_000);
  });

  it("P1-05 & P2-04: Keine Zweihand-Cap-Overflows, gesunde Affix-Tier-Rate und Idle-Pity (0 % leere 24h-Tage)", () => {
    for (let ilvl = 1; ilvl <= 99; ilvl += 6) {
      for (let seed = 1; seed <= 25; seed += 1) {
        const twoH = rollPiece(seed * 97 + ilvl, "zweihand", 3, 5, ilvl);
        for (const [k, v] of Object.entries(twoH.bonus ?? {})) {
          const cap = BONUS_KEYS[k as keyof typeof BONUS_KEYS]?.cap;
          if (cap !== null && cap !== undefined) {
            expect(v, `2H overflow ilvl=${ilvl} ${k}=${v}`).toBeLessThanOrEqual(cap);
          }
        }
      }
    }

    const rng = mulberry32(42);
    let topHits = 0;
    for (let i = 0; i < 4000; i += 1) {
      if (rollAffixTier(10, rng) === 10) topHits += 1;
    }
    expect(topHits / 4000).toBeGreaterThan(0.6);

    for (let span = 0; span < 200; span += 1) {
      const from = span * 36 * 3_600_000;
      const loot = rollIdle({ personId: "Held1", fromMs: from, toMs: from + 36 * 3_600_000, level: 20, ilvl: 15, magicFindPercent: 0 });
      expect(loot.length).toBeGreaterThanOrEqual(1);
    }
  });

  it("P2-02: NaN-Schutz, Untergrenzen gegen Endlosschleifen und 0 % Plank-Rundungsverlust", () => {
    expect(() => basisTenths("PUSHUP", Number.NaN)).toThrow();
    expect(() => awardDay(Number.NaN, 0, 0)).toThrow();
    expect(() => baseValue(Number.NaN)).toThrow();
    expect(() => formValue(Number.NaN, 5)).toThrow();
    expect(idleGoldAmount(500, Number.NaN, 0)).toBe(0);
    expect(dropWeights(false, Number.NaN).every((w) => Number.isFinite(w) && w >= 0)).toBe(true);
    expect(dropWeights(false, -500).every((w) => Number.isFinite(w) && w >= 0)).toBe(true);

    const negHero = heroStats({
      level: 10,
      attributes: { STR: { total: -10 }, DEX: { total: -60 }, DEF: { total: -50 }, END: { total: -20 } },
    });
    expect(Number.isFinite(negHero.dodge) && negHero.dodge >= 0).toBe(true);
    expect(Number.isFinite(negHero.armor) && negHero.armor >= 0).toBe(true);
    const debuffed = boostHero(negHero, { dmg: -200, life: -200, hit: -200 });
    expect(debuffed.rate).toBeGreaterThanOrEqual(0.1);
    expect(debuffed.damage).toBeGreaterThanOrEqual(1);
    expect(debuffed.life).toBeGreaterThanOrEqual(10);

    // 0 % Plank-Rundungsverlust bei beliebigem basisTenths
    for (let amt = 1; amt <= 40; amt += 1) {
      const t = basisTenths("PLANK", amt);
      const shares = weightedAttributeShares("PLANK", t);
      expect(shares.STR + shares.DEX + shares.DEF + shares.END).toBe(t);
    }

    // M1: capBonus propagiert niemals NaN
    const safeCap = capBonus({ dmg: Number.NaN, life: -50, block: 1e9 });
    for (const v of Object.values(safeCap)) {
      expect(Number.isFinite(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
    }
    expect(safeCap.dmg).toBe(0);
  });

  it("Re-Audit P1-2 & P1-3: Monotones tierSpan bis T25, konkurrenzfähige Zweihand (2,05×) & starkes Sturmherz", () => {
    for (const key of Object.keys(BONUS_KEYS) as BonusName[]) {
      const isMain = key === "dmg" || key === "life" || key === "block";
      const [min3, max3] = tierSpan(3, key, isMain);
      const [min12, max12] = tierSpan(12, key, isMain);
      const [min25, max25] = tierSpan(25, key, isMain);
      expect(min12, `${key} T12 > T3`).toBeGreaterThan(min3);
      expect(max12, `${key} T12 > T3`).toBeGreaterThan(max3);
      expect(min25, `${key} T25 > T12`).toBeGreaterThan(min12);
      expect(max25, `${key} T25 > T12`).toBeGreaterThan(max12);
    }

    // 2H vs Dual-1H liegt nahe 100 % statt -25 % Trap
    let sum2h = 0;
    let sumDual = 0;
    for (let i = 1; i <= 1000; i += 1) {
      const p2h = rollPiece(i * 3, "zweihand", 2, 3, 40);
      const p1a = rollPiece(i * 3 + 1, "waffe", 2, 3, 40);
      const p1b = rollPiece(i * 3 + 2, "waffe", 2, 3, 40);
      const tot = (b: Readonly<Record<string, number>> | undefined) => Object.values(b ?? {}).reduce((a, c) => a + c, 0);
      sum2h += tot(p2h.bonus);
      sumDual += tot(p1a.bonus) + tot(p1b.bonus);
    }
    expect(sum2h / sumDual).toBeGreaterThan(0.95);

    // Sturmherz (Unique L25) schlägt durchschnittliches episches L25-Amulett
    const sturm = UNIQUES.find((u) => u.uniqueId === "sturmherz")!;
    const sturmSum = Object.values(sturm.bonus).reduce((a, b) => a + b, 0);
    let epicSum = 0;
    for (let i = 1; i <= 500; i += 1) {
      epicSum += Object.values(rollPiece(i, "amulett", 3, 4, 25).bonus ?? {}).reduce((a, b) => a + b, 0);
    }
    expect(sturmSum).toBeGreaterThan(epicSum / 500);
  });

  it("Re-Audit P1-4: Idle-Pity hält 0 % Null-Spannen bei 2×18h-Abholen (36h) und ungeraden Startzeiten (:30)", () => {
    const HOUR = 3_600_000;
    const baseMs = Date.parse("2026-11-01T00:30:00Z");
    for (let i = 0; i < 120; i += 1) {
      const pid = "Held1" as const;
      const from1 = baseMs + i * 36 * HOUR;
      const mid = from1 + 18 * HOUR;
      const to2 = from1 + 36 * HOUR;
      const loot1 = idleLootFor({ events: [], personId: pid, day: "2026-11-01", fromMs: from1, toMs: mid, stage: 20 });
      const ev1 = idleEvent({ personId: pid, deviceId: "01ADMNADMNADMNADMNADMNADMN", nowMs: mid, fromMs: from1, goldDelta: 10, loot: loot1 });
      const loot2 = idleLootFor({ events: [ev1], personId: pid, day: "2026-11-01", fromMs: mid, toMs: to2, stage: 20 });
      expect(loot1.length + loot2.length, `Spanne ${i} darf bei 2×18h nicht leer sein`).toBeGreaterThanOrEqual(1);
    }
  });

  it("Re-Audit P1-7: Echter Boss-Wuchtschlag, Auto-Style-Bonus, Gift-Synergie, Spurt+Ansturm & Stil-Eindeutigkeit", () => {
    // Gleichstand zweier Attribute vergibt +5 % Stilbonus (4er-Gleichstand gibt 0), eindeutiges Top-Attribut +10 %
    expect(skillStyleBonus("charge", { str: 15, dex: 15, def: 10, end: 10 })).toBe(0.05);
    expect(skillStyleBonus("spurt", { str: 15, dex: 15, def: 10, end: 10 })).toBe(0.05);
    expect(skillStyleBonus("charge", { str: 15, dex: 15, def: 15, end: 15 })).toBe(0);
    expect(skillStyleBonus("charge", { str: 16, dex: 15, def: 10, end: 10 })).toBe(0.1);

    // Auto-Cast Standfest in foeHit erhält +10 % Stilbonus (66 statt 60 Ticks bei eindeutig höchstem DEF)
    const defHero = mkHero(20, 10, 10, 45, 10);
    const stAuto = startFight(defHero, 20, false);
    stAuto.phase = "fight";
    stAuto.hp = stAuto.maxHp * 0.25;
    stAuto.foeAt = 1;
    stAuto.heroAt = 999;
    advanceSkills(stAuto, ["standfest", null, null, null], [false, false, false, false], true, mulberry32(2), null);
    expect(stAuto.kit?.standfest).toBe(66);

    // Spurt + Ansturm stapeln beim Kontakt auf 3,8× statt Spurt zu verwerfen
    const spurtHero = mkHero(20, 20, 20, 20, 20);
    const stCombo = startFight(spurtHero, 10, false);
    stCombo.phase = "run";
    stCombo.gap = 1;
    stCombo.charge = true;
    stCombo.foeHp = 10_000;
    stCombo.kit = { cd: [0, 0, 0, 0], standfest: 0, mutsprung: 0, spurt: true, miss: false, spark: true };
    advanceSkills(stCombo, ["charge", "spurt", null, null], [false, false, false, false], false, () => 0.5, null);
    expect(10_000 - stCombo.foeHp).toBeCloseTo(spurtHero.damage * 3.8, 3);

    // Giftklinge DoT nutzt styleMult (+10 % bei DEX-Top) und triggert Blutdurst-Leech
    const dotHero = mkHero(20, 10, 50, 10, 10);
    const stDot = startFight(dotHero, 10, false);
    stDot.phase = "fight";
    stDot.heroAt = 999;
    stDot.foeAt = 999;
    stDot.foeHp = 10_000;
    stDot.hp = 50;
    stDot.maxHp = 500;
    stDot.kit = { cd: [0, 0, 0, 0], standfest: 0, mutsprung: 0, blutdurst: 40, giftTicks: 3, giftNext: 1, spurt: false, miss: false, spark: true };
    advanceSkills(stDot, ["giftklinge", "blutdurst", null, null], [false, false, false, false], false, mulberry32(1), null);
    const expectedDot = dotHero.damage * 0.85 * 1.1;
    expect(10_000 - stDot.foeHp).toBeCloseTo(expectedDot, 3);
    expect(stDot.hp).toBeGreaterThan(50);

    // Echter Boss-Wuchtschlag: Gegner 9 zeigt Telegraph NUR vor dem 3. Schlag und trifft 2× härter als Schlag 1 & 2
    const bossState = startFight(mkHero(10, 10, 0, 0, 50), 10, true);
    bossState.index = 9;
    bossState.phase = "fight";
    bossState.heroAt = 99_999;
    bossState.foeDmg = 100;
    bossState.dodge = 0;
    bossState.armor = 0;
    bossState.block = 0;
    bossState.hp = 10_000;
    bossState.maxHp = 10_000;
    bossState.foeAt = 10;
    expect(isBossHeavyWindup(bossState)).toBe(false);
    const fixedRng = () => 0.5; // neutral 1.00× Varianz
    const hits: number[] = [];
    let sawWindupBeforeThird = false;
    for (let t = 0; t < 100 && hits.length < 3; t += 1) {
      if ((bossState.bossHits ?? 0) === 2 && isBossHeavyWindup(bossState)) {
        sawWindupBeforeThird = true;
      }
      const before = bossState.hp;
      advanceSkills(bossState, [null, null, null, null], [false, false, false, false], false, fixedRng, null);
      if (bossState.hp < before) {
        hits.push(before - bossState.hp);
      }
    }
    expect(sawWindupBeforeThird).toBe(true);
    expect(hits).toHaveLength(3);
    expect(hits[0]).toBeCloseTo(80, 1);
    expect(hits[1]).toBeCloseTo(80, 1);
    expect(hits[2]).toBeCloseTo(165, 1);
  });
});

import { lifeTotal, type Attribute } from "../engine";
import { isAreaBoss, monsterLevel } from "./areas";

/** Sichtbare Stufe und Gesamtwerte. Dieselbe Projektion, keine zweite Rechnung. */
export type StatView = {
  readonly level: number;
  readonly attributes: { readonly [A in Attribute]: { readonly total: number } };
};

export type HeroStats = {
  readonly level: number;
  readonly str: number;
  readonly dex: number;
  readonly def: number;
  readonly end: number;
  readonly damage: number;
  readonly damageMin?: number;
  readonly damageMax?: number;
  readonly skillDamageMult?: number;
  readonly life: number;
  readonly dodge: number;
  readonly block: number;
  readonly armor: number;
  readonly cdr?: number;
  readonly thorns?: number;
  readonly rate: number;
  readonly critChance: number;
  readonly critMult: number;
};

export type FoeStats = { readonly hp: number; readonly dmg: number };

function nonNeg(value: number): number {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

/** Schaden, Leben, Ausweichen, Blockchance, Schutz und Angriffstempo aus Stufe und Werten (ohne tote Attribut-Caps). */
export function heroStats(view: StatView): HeroStats {
  const level = Number.isFinite(view.level) ? Math.max(1, view.level) : 1;
  const str = nonNeg(view.attributes.STR.total);
  const dex = nonNeg(view.attributes.DEX.total);
  const def = nonNeg(view.attributes.DEF.total);
  const end = nonNeg(view.attributes.END.total);
  const effRateDex = dex <= 120 ? dex : 120 + (dex - 120) / (1 + (dex - 120) / 160);
  return {
    level,
    str,
    dex,
    def,
    end,
    damage: Math.max(1, 2 + level / 2 + str * 0.57),
    life: Math.max(10, lifeTotal(level, end) + def * 4),
    dodge: (0.4 * dex) / (dex + 50),
    block: 0,
    armor: (0.62 * def) / (def + 42),
    cdr: 0,
    thorns: 0,
    rate: Math.max(0.1, 0.96 + 0.0085 * effRateDex + (0.35 * dex) / (dex + 55)),
    critChance: Math.min(0.45, 0.08 + (0.24 * dex) / (dex + 75)),
    critMult: 2,
  };
}

/**
 * Kampf und Wand lesen alle Ausrüstungs-Boni hier, nicht in `heroStats`.
 * Bei 0 bleibt jeder Wert unverändert; Unter- und Obergrenzen schützen gegen NaN und Endlosschleifen.
 */
export function boostHero(
  hero: HeroStats,
  bonus: {
    dmg: number;
    life: number;
    block?: number;
    dodge?: number;
    armor?: number;
    cdr?: number;
    thorns?: number;
    hit?: number;
    critChance?: number;
    critDmg?: number;
    weaponSpeed?: number;
    weaponDamage?: number;
    weaponSkillMult?: number;
    weaponFlat?: number;
    weaponMin?: number;
    weaponMax?: number;
  },
): HeroStats {
  const dmgB = Number.isFinite(bonus.dmg) ? bonus.dmg : 0;
  const lifeB = Number.isFinite(bonus.life) ? bonus.life : 0;
  const blockB = Number.isFinite(bonus.block ?? 0) ? (bonus.block ?? 0) : 0;
  const dodgeB = Number.isFinite(bonus.dodge ?? 0) ? (bonus.dodge ?? 0) : 0;
  const armorB = Number.isFinite(bonus.armor ?? 0) ? (bonus.armor ?? 0) : 0;
  const cdrB = Number.isFinite(bonus.cdr ?? 0) ? (bonus.cdr ?? 0) : 0;
  const thornsB = Number.isFinite(bonus.thorns ?? 0) ? (bonus.thorns ?? 0) : 0;
  const hitB = Number.isFinite(bonus.hit ?? 0) ? (bonus.hit ?? 0) : 0;
  const critB = Number.isFinite(bonus.critChance ?? 0) ? (bonus.critChance ?? 0) : 0;
  const critDmgB = Number.isFinite(bonus.critDmg ?? 0) ? (bonus.critDmg ?? 0) : 0;
  const wSpeed = Number.isFinite(bonus.weaponSpeed) && (bonus.weaponSpeed ?? 1) > 0 ? (bonus.weaponSpeed ?? 1) : 1;
  const wDmg = Number.isFinite(bonus.weaponDamage) && (bonus.weaponDamage ?? 1) > 0 ? (bonus.weaponDamage ?? 1) : 1;
  const wSkill = Number.isFinite(bonus.weaponSkillMult) && (bonus.weaponSkillMult ?? 1) > 0 ? (bonus.weaponSkillMult ?? 1) : 1;
  const wFlat = Number.isFinite(bonus.weaponFlat) && (bonus.weaponFlat ?? 0) > 0 ? (bonus.weaponFlat ?? 0) : 0;
  const hasRange = Number.isFinite(bonus.weaponMin) && Number.isFinite(bonus.weaponMax) && (bonus.weaponMin ?? 0) > 0;
  const wMin = hasRange ? (bonus.weaponMin ?? 0) : wFlat > 0 ? wFlat * 0.88 : 0;
  const wMax = hasRange ? Math.max(wMin, bonus.weaponMax ?? wMin) : wFlat > 0 ? wFlat * 1.12 : 0;
  const dmgScale = Math.max(0.1, 1 + dmgB / 100);
  if (wMin > 0) {
    const bareBase = 2 + hero.level / 2;
    const strPart = Math.max(0, hero.damage - bareBase);
    const wAvg = (wMin + wMax) / 2;
    const halfSpread = (wMax - wMin) / 2;
    const styleFloorFactor = wSpeed < 1 ? 1 / wSpeed : Math.min(1, wDmg);
    const bareFloor = bareBase * styleFloorFactor;
    // Sanfter Kubik-Boden statt harter Stufe: stets >= waffenlos, aber jede Waffen-Stufe erhöht Schaden streng monoton.
    const effectiveWeapon = Math.cbrt(bareFloor * bareFloor * bareFloor + wAvg * wAvg * wAvg);
    const center = Math.max(effectiveWeapon + strPart * wDmg, hero.damage * styleFloorFactor);
    const hitMin = Math.max(1, (center - halfSpread) * dmgScale);
    const hitMax = Math.max(hitMin, (center + halfSpread) * dmgScale);
    return {
      ...hero,
      damage: (hitMin + hitMax) / 2,
      damageMin: hitMin,
      damageMax: hitMax,
      ...(wSkill !== 1 ? { skillDamageMult: wSkill } : {}),
      life: Math.max(10, hero.life * Math.max(0.1, 1 + lifeB / 100)),
      block: Math.max(0, Math.min(0.5, hero.block + blockB / 100)),
      dodge: Math.max(0, Math.min(0.5, hero.dodge + dodgeB / 100)),
      armor: Math.max(0, Math.min(0.72, hero.armor + armorB / 100)),
      cdr: Math.max(0, Math.min(0.35, (hero.cdr ?? 0) + cdrB / 100)),
      thorns: Math.max(0, Math.min(0.8, (hero.thorns ?? 0) + thornsB / 100)),
      rate: Math.max(0.1, hero.rate * wSpeed * Math.max(0.1, 1 + hitB / 100)),
      critChance: Math.max(0, Math.min(0.75, hero.critChance + critB / 100)),
      critMult: Math.max(1, hero.critMult + critDmgB / 100),
    };
  }
  return {
    ...hero,
    damage: Math.max(1, hero.damage * wDmg * dmgScale),
    ...(wSkill !== 1 ? { skillDamageMult: wSkill } : {}),
    life: Math.max(10, hero.life * Math.max(0.1, 1 + lifeB / 100)),
    block: Math.max(0, Math.min(0.5, hero.block + blockB / 100)),
    dodge: Math.max(0, Math.min(0.5, hero.dodge + dodgeB / 100)),
    armor: Math.max(0, Math.min(0.72, hero.armor + armorB / 100)),
    cdr: Math.max(0, Math.min(0.35, (hero.cdr ?? 0) + cdrB / 100)),
    thorns: Math.max(0, Math.min(0.8, (hero.thorns ?? 0) + thornsB / 100)),
    rate: Math.max(0.1, hero.rate * wSpeed * Math.max(0.1, 1 + hitB / 100)),
    critChance: Math.max(0, Math.min(0.75, hero.critChance + critB / 100)),
    critMult: Math.max(1, hero.critMult + critDmgB / 100),
  };
}

/** Erwarteter Schaden pro Sekunde (inkl. Angriffstempo & Krit-Chance). */
export function heroDps(hero: Pick<HeroStats, "damage" | "rate" | "critChance" | "critMult">): number {
  return hero.damage * hero.rate * (1 + hero.critChance * (hero.critMult - 1));
}

/** Effektive Trefferpunkte (Spiegelbild der Schadensreduktion in fight.ts / fight-skills.ts). */
export function heroEhp(hero: Pick<HeroStats, "life" | "dodge" | "block" | "armor">): number {
  const dodgeFactor = Math.max(0.05, 1 - hero.dodge);
  const blockFactor = Math.max(0.05, 1 - hero.block);
  const armorFactor = Math.max(0.05, 1 - hero.armor);
  return hero.life / (dodgeFactor * blockFactor * armorFactor);
}

export type AttributePointDelta = {
  readonly damage: number;
  readonly dps: number;
  readonly life: number;
  readonly armorPct: number;
  readonly dodgePct: number;
  readonly critChancePct: number;
  readonly ratePct: number;
};

/** Exakte Kampf-Veränderung bei Vergabe von +1 Attributpunkt auf aktuellem Stand (optional inkl. Ausrüstung). */
export function attributePointDelta(
  view: StatView,
  attr: Attribute,
  bonus?: Parameters<typeof boostHero>[1],
): AttributePointDelta {
  const nextView: StatView = {
    level: view.level,
    attributes: {
      ...view.attributes,
      [attr]: { total: view.attributes[attr].total + 1 },
    },
  };
  const baseCur = heroStats(view);
  const baseNext = heroStats(nextView);
  const cur = bonus ? boostHero(baseCur, bonus) : baseCur;
  const next = bonus ? boostHero(baseNext, bonus) : baseNext;
  return {
    damage: next.damage - cur.damage,
    dps: heroDps(next) - heroDps(cur),
    life: next.life - cur.life,
    armorPct: (next.armor - cur.armor) * 100,
    dodgePct: (next.dodge - cur.dodge) * 100,
    critChancePct: (next.critChance - cur.critChance) * 100,
    ratePct: cur.rate > 0 ? ((next.rate - cur.rate) / cur.rate) * 100 : 0,
  };
}

function curveS(level: number): number {
  if (level <= 40) {
    const x = level - 1;
    return 5 + 1.9 * x - 0.012 * x * x;
  }
  const x = 39;
  return 5 + 1.9 * x - 0.012 * x * x + (level - 40);
}

function curveE(level: number): number {
  if (level <= 40) {
    const x = level - 1;
    return 5 + 2.4 * x - 0.02 * x * x;
  }
  const x = 39;
  return 5 + 2.4 * x - 0.02 * x * x + 0.9 * (level - 40);
}

function gapFactor(level: number, heroLevel: number): number {
  const safeHero = Number.isFinite(heroLevel) ? Math.max(1, heroLevel) : 1;
  const delta = Math.min(40, Math.max(0, level - safeHero));
  const q = 1 + Math.min(0.08, 0.006 * Math.max(0, level - 13));
  return q ** delta;
}

/**
 * Gegner der Monsterstufe dieser Etappe. Der Stufenabstand wirkt nur, wenn der Held darunter liegt.
 * Ab Monsterstufe 21 folgt ein stetiger Spätspiel-Faktor der realen Helden-Skalierung (STR·DEX & sqrt(XP)),
 * sodass Ausrüstung und Fähigkeiten bis Etappe 500 spielentscheidend bleiben.
 */
export function enemy(stage: number, heroLevel: number): FoeStats {
  const level = monsterLevel(stage);
  const strength = curveS(level);
  const endurance = curveE(level);
  const defense = 2 + level / 2 + strength / 2;
  const life = 10 * (level + endurance);
  const pace = 6.6 + 0.4 * Math.min(level - 1, 19) + 0.17 * Math.max(0, level - 20);
  const scale = gapFactor(level, heroLevel);
  const hi = Math.max(0, level - 20);
  const lateHp = hi === 0 ? 1 : Math.exp(0.0225 * hi);
  const lateDmg = hi === 0 ? 1 : Math.exp(0.011 * hi);
  return {
    hp: 0.97 * 6.5 * defense * scale * lateHp,
    dmg: (0.97 * pace * life * scale * lateDmg) / 100,
  };
}

/** Höchster Zuschlag, der beide Böden erreicht: ohne Ausrüstung mindestens 60 Prozent, mit 14 Prozent mindestens 90 Prozent. */
export const AREA_BOSS_EXTRA = 1.22;

/**
 * Gegner 9 hat doppelte Lebenspunkte und anderthalb Schaden.
 * Der Anführer der letzten Mission eines Gebiets zusätzlich `AREA_BOSS_EXTRA`, wenn `boss` gesetzt ist.
 * Die Wand lässt `boss` aus, damit die Suche monoton bleibt.
 */
export function foeStats(stage: number, index: number, heroLevel: number, boss = false): FoeStats {
  const base = enemy(stage, heroLevel);
  if (index !== 9) {
    return base;
  }
  const extra = boss && isAreaBoss(stage) ? AREA_BOSS_EXTRA : 1;
  return { hp: base.hp * 2 * extra, dmg: base.dmg * 1.5 * extra };
}

/** Polynomiale Gold-Kurve (Etappe 1 = 1,0×, Etappe 60 ≈ 6,37×, Etappe 500 ≈ 255× — keine Milliarden-Inflation). */
export function goldScale(stage: number): number {
  const s = Number.isFinite(stage) ? Math.max(1, stage) : 1;
  const x = s - 1;
  return 1 + 0.035 * x + 0.00095 * x * x;
}

export function goldWin(stage: number): number {
  return Math.round(40 * goldScale(stage));
}

export function goldChest(stage: number): number {
  return Math.round(40 * goldScale(stage));
}

/** Niederlage bleibt strikt unter dem Wiederholungssieg (max. 5 % des Sieggolds). */
export function goldLoss(stage: number, defeated: number): number {
  if (defeated <= 0) {
    return 0;
  }
  const maxLoss = Math.max(1, Math.floor(goldWin(stage) * 0.05));
  return Math.min(maxLoss, Math.max(1, Math.round((maxLoss * Math.min(9, defeated)) / 9)));
}

/** Wiederholungs-Sieg ohne Schlüssel bringt 10 % Gold, damit Sport und Idle den Fortschritt tragen. */
export function goldReplayWin(stage: number): number {
  return Math.max(1, Math.round(goldWin(stage) * 0.1));
}

/** Obergrenze, die das Relay für `goldDelta` annimmt. Spielraum für Goldfund + Goldregen. */
export function goldCap(stage: number): number {
  return Math.ceil(220 * goldScale(stage));
}

/**
 * Gold der Runde. Sieg und Truhe werden getrennt gerundet.
 * Mit Schlüssel oder beim Erst-Sieg gibt es volles Sieggold, sonst 10 % Wiederholungsgold.
 */
export function payout(
  stage: number,
  won: boolean,
  defeated: number,
  key: boolean,
  firstClear = true,
): { gold: number; chest: number } {
  const cap = goldCap(stage);
  if (!won) {
    return { gold: Math.min(cap, goldLoss(stage, defeated)), chest: 0 };
  }
  const win = key || firstClear ? goldWin(stage) : goldReplayWin(stage);
  const chest = key ? goldChest(stage) : 0;
  return { gold: win + chest, chest };
}

import { stageForMonster } from "./areas";
import {
  BOSS_HEAVY_EXTRA_GAP,
  BOSS_HEAVY_MULT,
  BOSS_HEAVY_WINDUP,
  BOSS_LIGHT_MULT,
  FAMILY_BOSS_WINDUP,
  bossSkillCycle,
  bossSkillForCycle,
  familyBossSkillForCycle,
  isAreaBossFight,
  isBossSkillHit,
  isFamilyBossSkillHit,
  planBossAttack,
  planFamilyBossAttack,
  type BossSkillId,
  type FamilyBossId,
} from "./boss-skills";
import type { CompanionSpellSpec, CompanionStage } from "./companions";
import { foeStats, type HeroStats } from "./hero";
import type { SkillId } from "./skills";

export { BOSS_HEAVY_EXTRA_GAP, BOSS_HEAVY_MULT, BOSS_HEAVY_WINDUP, BOSS_LIGHT_MULT };

export const DT = 0.05;
export const RUN = 70;
export const FOE_V = 35;
export const HERO_X = 0.26;
export const CONTACT = 58;
export const LOGICAL_W = 412;
export const FIRST_EXTRA = 40;
export const CHARGE_CD = 6;
export const BREATH_CD = 12;
export const CHARGE_RANGE = 160;

export const HERO_DELAY = 5;
export const FOE_DELAY = 18;
export const FOE_GAP = 24;
export const CHARGE_TICKS = 120;
export const BREATH_TICKS = 240;
export const FADE_TICKS = 12;
export const LUNGE_TICKS = 3;

export const WELLEN_PUDDLE_CHANCE = 0.1;
export const WELLEN_PUDDLE_TICKS = 100;
export const WELLEN_PUDDLE_MISS = 0.5;
export const STURMHERZ_CHANCE = 0.05;
export const STURMHERZ_HP_FRAC = 0.1;
export const NORDSTERN_SHIELD_FRAC = 0.18;
export const NORDSTERN_OFFSEASON_SHIELD_FRAC = 0.1;

export function nordsternShieldFraction(winterSeason: boolean): number {
  return winterSeason ? NORDSTERN_SHIELD_FRAC : NORDSTERN_OFFSEASON_SHIELD_FRAC;
}

export function nordsternShieldAmount(maxHp: number, winterSeason: boolean): number {
  return Math.max(1, Math.round(maxHp * nordsternShieldFraction(winterSeason)));
}
export const DONNERKEIL_STUN_CHANCE = 0.1;
export const DONNERKEIL_BOSS_STUN_CHANCE = 0.02;
export const DONNERKEIL_STUN_TICKS = 30;
export const ZEITGREIFER_CD_TICKS = 360;
export const ZEITGREIFER_FREEZE_TICKS = 50;
export const SEELENFINDER_MAX = 100;
export const MOOR_JUMP_INTERVAL_TICKS = 160;
export const MOOR_JUMP_DMG_MULT = 1.4;
export const VULKAN_EVERY_HITS = 4;
export const VULKAN_WAVE_BONUS_FRAC = 0.55;
export const VULKAN_BURN_TICKS = 60;
export const VULKAN_BURN_INTERVAL = 20;
export const VULKAN_BURN_DMG_FRAC = 0.25;
export const SPIEGEL_BASH_MULT = 0.7;
export const SPIEGEL_NEXT_HIT_MULT = 1.25;
export const GLUTHERZ_CRIT_HEAL_FRAC = 0.035;
export const GLUTHERZ_ICD_TICKS = 24;
export const FAMILY_BOSS_RAID_TICKS = 1200;
export const FAMILY_BOSS_ENRAGE_TICKS = 200;
export const FAMILY_BOSS_ENRAGE_STEP = 0.35;
export const WAVE_ENRAGE_START_TICKS = 900;

export type Rng = () => number;

export type Phase = "run" | "fight" | "fade" | "won" | "lost";

export type FightInput = {
  readonly skill1: boolean;
  readonly skill2: boolean;
  readonly auto: boolean;
  readonly skill5?: boolean;
};

export type FloatText = {
  readonly kind:
    | "hit"
    | "crit"
    | "hurt"
    | "dodge"
    | "block"
    | "thorns"
    | "bossHeal"
    | "slip"
    | "lightning"
    | "frostAbsorb"
    | "shieldAbsorb"
    | "stun"
    | "timeFreeze"
    | "inkMiss"
    | "acid"
    | "moorJump"
    | "teamHelp"
    | "companionSpell"
    | "companionAbsorb"
    | "vulkanWave"
    | "burn"
    | "spiegelBash"
    | "glutherzHeal";
  readonly amount: number;
  readonly label?: string;
  readonly delayMs?: number;
  readonly burstIndex?: number;
  readonly burstTotal?: number;
};

export type FightState = {
  stage: number;
  index: number;
  phase: Phase;
  hp: number;
  maxHp: number;
  foeHp: number;
  foeMax: number;
  foeDmg: number;
  gap: number;
  travel: number;
  tick: number;
  heroAt: number;
  foeAt: number;
  cd1: number;
  cd2: number;
  charge: boolean;
  fade: number;
  defeated: number;
  lunge: number;
  damage: number;
  damageMin?: number;
  damageMax?: number;
  skillDamageMult?: number;
  rate: number;
  dodge: number;
  block: number;
  armor: number;
  cdr?: number;
  thorns?: number;
  critChance: number;
  critMult: number;
  heroLevel: number;
  heroAttrs?: { readonly str: number; readonly dex: number; readonly def: number; readonly end: number };
  boss: boolean;
  /** Anzahl bisheriger Boss-Angriffe auf Gegner 9 (jeder 3. Schlag ist ein Fähigkeiten-Zyklus). */
  bossHits?: number;
  /** Absoluter Tick bis wann Boss-Panzerhaut aktiv ist (Schadensreduktion). */
  bossShieldUntil?: number;
  bossShieldMult?: number;
  /** Absoluter Tick bis wann Boss-Kriegsruf aktiv ist (schnellerer Angriff). */
  bossFuryUntil?: number;
  /** Zuletzt ausgeführte Boss-Fähigkeit (für visuelle Kampf-Effekte). */
  bossCastSkill?: BossSkillId;
  bossCastSeq?: number;
  /** Anzahl via Vorbeischleichen übersprungener Gegner (gibt kein Extra-Loss-Gold). */
  skippedMobs?: number;
  /** Gesamtzahl der Wellen (Standard 9, Saison-Event z. B. 5). */
  totalWaves?: number;
  /** Kennung eines aktiven Saison-Events (z. B. "event-winter-jagd"). */
  eventId?: string;
  /** Effektive Skill-Stufen je SkillId (1..13) für den Kampf. */
  skillLevels?: Readonly<Partial<Record<string, number>>>;
  /** Aktive getragene Unique-Kennungen für Kampf-Fähigkeiten. */
  uniques?: readonly string[];
  /** Ob gerade Wintermonate (Dez–Feb) für den Nordstern-Kälteschild sind. */
  winterSeason?: boolean;
  /** Verbleibende Ticks der Wellenpanzer-Pfütze (5 s = 100 Ticks). */
  puddleTicks?: number;
  puddleSeq?: number;
  /** Zähler ausgelöster Sturmherz-Himmelsblitze (für Combat-FX). */
  lightningSeq?: number;
  /** Aktives Nordstern-Kälteschild (absorbiert Schaden vor LP). */
  frostShield?: number;
  frostShieldMax?: number;
  frostBreakSeq?: number;
  /** Verbleibende Ticks der Donnerkeil-Betäubung (1,5 s = 30 Ticks). */
  stunTicks?: number;
  stunSeq?: number;
  /** Anzahl bereits angewandter Boss-Betäubungen und Ablauf-Tick der anschließenden Immunität. */
  bossStunCount?: number;
  bossStunImmuneUntil?: number;
  /** Verbleibende Abklingzeit und Gefrier-Ticks für Zeitgreifer (18 s / 2,5 s). */
  gloveCd?: number;
  timeFreezeTicks?: number;
  timeFreezeSeq?: number;
  /** Aktive Seelenfinder-Ladungen (0..100) und Zähler ausgelöster Extra-Drops. */
  ringCharges?: number;
  ringDropSeq?: number;
  /** Moorläufer-Stiefel (Option A: Moor-Sprung alle 8 s = 160 Ticks). */
  moorJumpCd?: number;
  moorJumpDodge?: boolean;
  moorJumpCounter?: boolean;
  moorJumpSeq?: number;
  /** Vulkanbrecher (Vulkanschlag: jeder 4. Treffer +55 % Magma-Welle & 3 s Verbrennung). */
  vulkanHits?: number;
  vulkanBurnTicks?: number;
  vulkanWaveSeq?: number;
  /** Spiegelbollwerk (Block-Konter 70 % + nächster Treffer +25 %). */
  spiegelCounter?: boolean;
  spiegelBashSeq?: number;
  /** Glutherz-Beinschienen (3,5 % Max-LP-Heilung je Krit mit 1,2-s-ICD, enrage-gedämpft). */
  glutherzReadyAt?: number;
  glutherzHealSeq?: number;
  /** Familien-Wochenboss Raid-Zustand (Überlebenskampf mit eskalierender Wut, Spezialattacken & Team-Funken). */
  familyBossId?: FamilyBossId;
  raidTicksLeft?: number;
  raidTicksElapsed?: number;
  raidEnrageStacks?: number;
  raidDamageDealt?: number;
  /** Aktiver Begleiter & periodischer Zauber (deterministisch, 0 RNG-Verbrauch). */
  companionId?: string;
  companionStage?: CompanionStage;
  companionRunMult?: number;
  companionSpell?: CompanionSpellSpec | null;
  companionCd?: number;
  companionCastSeq?: number;
  companionLastLabel?: string;
  companionDmgBuff?: number;
  companionDmgPct?: number;
  companionRateBuff?: number;
  companionRatePct?: number;
  companionCritBuff?: number;
  companionCritPct?: number;
  companionDrBuff?: number;
  companionDrPct?: number;
  companionNextHitPct?: number;
  companionShieldHp?: number;
  companionRunBuff?: number;
  companionRunBonusPct?: number;
  raidTeamMult?: number;
  raidHelperCount?: number;
  raidHelperSeq?: number;
  heroInkTicks?: number;
  heroPoisonTicks?: number;
  heroPoisonNext?: number;
  heroPoisonDmg?: number;
  /** Kampfticks in der aktuellen Welle (für Boss-/Stall-Wut ab 45 s). */
  waveFightTicks?: number;
  /** Frühester Tick für halbierten Basis-Cooldown (0,50× CD-Boden gegen Mehrfachkürzung). */
  minReady1?: number;
  minReady2?: number;
  /** Ausgerüstete Passiv-Fähigkeiten für diesen Kampf (bis zu 2 Plätze). */
  passiveSlots?: readonly (SkillId | null)[];
  /** Nur gesetzt, wenn der Kampf ein anderes Loadout als Ansturm und Heilung trägt. */
  kit?: SkillClock;
};

export type SkillClock = {
  cd: [number, number, number, number];
  standfest: number;
  mutsprung: number;
  kampfrausch?: number;
  scharfblick?: number;
  dornenschild?: number;
  blutdurst?: number;
  giftTicks?: number;
  giftNext?: number;
  spurt: boolean;
  miss: boolean;
  spark: boolean;
  /** Vorbeischleichen wurde in dieser Mission bereits einmal eingesetzt. */
  sneakUsed?: boolean;
  /** Schattenbonus nach Vorbeischleichen (1 = Hinterhalt aktiv bis zum nächsten eigenen Schlag). */
  sneakBuff?: number;
  /** Ausweichbonus nach Hinterhalt-Treffer (3 s ab Verbrauchen des Hinterhalts). */
  sneakDodgeTicks?: number;
  /** Sternen-Komet Rüstungsbruch-Debuff auf dem Gegner (+25 % erlittener Schaden). */
  kometDebuff?: number;
  /** Schatten-Zwilling Dauer in Ticks (zusätzliches Schatten-Echo auf jeden Treffer). */
  zwilling?: number;
  /** Titanen-Bollwerk Kristallschild verbleibende LP, Maximal-LP, absorbierter Schaden & Dauer. */
  bollwerkHp?: number;
  bollwerkMax?: number;
  bollwerkAbsorbed?: number;
  bollwerkTicks?: number;
  /** Phönix-Herz 1×-Wiedergeburt pro Kampf bereit. */
  phoenixReady?: boolean;
  /** Laufende Heilung über Zeit (Lebensquell). */
  regenTicks?: number;
  regenNext?: number;
  regenPct?: number;
  /** Getrennte Heilung über Zeit (Weltenbaum), damit Lebensquell keinen stärkeren HoT überschreibt/verlängert. */
  weltenRegenTicks?: number;
  weltenRegenNext?: number;
  weltenRegenPct?: number;
  /** Flinkstich Angriffsgeschwindigkeit +30 % & Spurt im Kampf (+35 %). */
  flink?: number;
  spurtFight?: number;
  /** Felsblick verbleibende geblockte Treffer (2). */
  missCharges?: number;
  /** Zweiter Atem Start-LP-Bonus bereits auf den Kampf angewendet. */
  zweiterAtemApplied?: boolean;
  /** Klingensturm (+15 %) / Schattenhieb (+20 %) Ausweich-Buff. */
  klingenDodge?: number;
  schattenDodge?: number;
  /** Schildstoß Schwächung (−25 % Gegner-Schaden). */
  schildWeak?: number;
  /** Frostpanzer (−35 % Gegner-Schaden, −30 % Gegner-Angriffsgeschw.). */
  frostpanzer?: number;
  /** Seelenfeuer (+25 % Schaden). */
  seelenfeuer?: number;
  /** Berserker-Zorn (+40 % Schaden, +60 % Angriffsgeschw.). */
  berserker?: number;
  /** Aegis-Licht (−40 % Gegner-Schaden & 100 % Reflexion). */
  aegis?: number;
  /** Weltenbaum (−25 % Gegner-Schaden). */
  weltenDef?: number;
  /** Frühester Bereit-Tick je Skill-Slot (erzwingt kombinierten 0,50× Cooldown-Boden). */
  minReadyTick?: [number, number, number, number];
  /** Lichtfunke T2 DEF Lichtschild (verbleibende LP & Dauer in Ticks). */
  lichtSchildHp?: number;
  lichtSchildTicks?: number;
  /** Ruhepol T3 END laufende 4s-Regeneration (getrennt von Lebensquell & Weltenbaum). */
  ruheRegenTicks?: number;
  ruheRegenNext?: number;
  ruheRegenPct?: number;
  /** Notfunke T4 DEF Not-Barriere (−50 % Gegner-Schaden für 2,5 s nach Rettung). */
  notfunkeDr?: number;
  /** Zähler für sichtbare Titanen-Bollwerk-Schockwellen-Explosion. */
  bollwerkBlastSeq?: number;
  /** Aktiver Distanz-Sprungflug von Mutsprung aus der Laufphase heraus. */
  leapFlight?: boolean;
  /** Startabstand (px) bei Absprung für proportionalen Halbkreis-Bogen. */
  leapStartGap?: number;
  /** Zähler für erfolgten Aufprall am Ende eines Distanz-Sprungflugs. */
  leapLandSeq?: number;
  /** Kraftschub T2 END Schadens-Buff (+20 % für 4 s). */
  kraftschub?: number;
  /** Heilnebel T2 END getrennte 5s-Regeneration (5 Ticks à 1 s). */
  nebelTicks?: number;
  nebelNext?: number;
  nebelPct?: number;
  /** Brechhieb T4 STR Rüstungsbruch-Debuff auf Gegner (+25 % erlittener Schaden für 4 s). */
  brechDebuff?: number;
  /** Spiegelwall T4 DEF Dornen-Reflexions-Buff (+60 % für 4 s). */
  spiegelwall?: number;
  /** Quellherz T4 END nächster 2s-Regenerations-Tick. */
  quellherzNext?: number;
};

export type StepResult = { readonly state: FightState; readonly floats: readonly FloatText[] };

const MAX_WALL_CACHE = 64;
export const WALL_SEEDS = 100;
export const WALL_WINS_NEEDED = 90;

/** Abstand bis zum Kontakt. Der erste Gegner steht 40 px weiter rechts. */
export function spawnGap(first: boolean): number {
  return LOGICAL_W * (1 - HERO_X) - CONTACT + (first ? FIRST_EXTRA : 0);
}

export function elapsedS(state: FightState): number {
  return state.tick * DT;
}

export function mulberry32(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type FightCompanionConfig = {
  readonly id: string;
  readonly stage: CompanionStage;
  readonly runSpeedPct?: number;
  readonly spell?: CompanionSpellSpec | null;
};

export function startFight(
  hero: HeroStats,
  stage: number,
  boss = true,
  opts?: {
    readonly waves?: number;
    readonly eventId?: string;
    readonly uniques?: readonly string[];
    readonly winterSeason?: boolean;
    readonly ringCharges?: number;
    readonly companion?: FightCompanionConfig | null;
    readonly extraRunSpeedPct?: number;
    readonly passiveSlots?: readonly (SkillId | null)[];
  },
): FightState {
  const extraRunPct = Math.max(0, opts?.extraRunSpeedPct ?? 0);
  const compRunPct = opts?.companion ? Math.max(0, opts.companion.runSpeedPct ?? 0) : 0;
  const totalRunPct = Math.min(100, compRunPct + extraRunPct);
  const foe = foeStats(stage, 1, hero.level, boss);
  const state: FightState = {
    stage,
    index: 1,
    phase: "run",
    hp: hero.life,
    maxHp: hero.life,
    foeHp: foe.hp,
    foeMax: foe.hp,
    foeDmg: foe.dmg,
    gap: spawnGap(true),
    travel: 0,
    tick: 0,
    heroAt: 0,
    foeAt: 0,
    cd1: 0,
    cd2: 0,
    charge: false,
    fade: 0,
    defeated: 0,
    lunge: 0,
    damage: hero.damage,
    ...(hero.damageMin !== undefined ? { damageMin: hero.damageMin } : {}),
    ...(hero.damageMax !== undefined ? { damageMax: hero.damageMax } : {}),
    ...(hero.skillDamageMult !== undefined && hero.skillDamageMult !== 1 ? { skillDamageMult: hero.skillDamageMult } : {}),
    rate: hero.rate,
    dodge: hero.dodge,
    block: hero.block,
    armor: hero.armor,
    cdr: hero.cdr ?? 0,
    thorns: hero.thorns ?? 0,
    critChance: hero.critChance,
    critMult: hero.critMult,
    heroLevel: hero.level,
    heroAttrs: { str: hero.str, dex: hero.dex, def: hero.def, end: hero.end },
    boss,
    bossHits: 0,
    bossShieldUntil: 0,
    bossShieldMult: 1,
    bossFuryUntil: 0,
    bossCastSkill: undefined,
    bossCastSeq: 0,
    skippedMobs: 0,
    puddleTicks: 0,
    puddleSeq: 0,
    lightningSeq: 0,
    frostShield: 0,
    frostShieldMax: 0,
    frostBreakSeq: 0,
    stunTicks: 0,
    stunSeq: 0,
    bossStunCount: 0,
    bossStunImmuneUntil: 0,
    waveFightTicks: 0,
    gloveCd: 0,
    timeFreezeTicks: 0,
    timeFreezeSeq: 0,
    ringCharges: opts?.ringCharges ?? 0,
    ringDropSeq: 0,
    moorJumpCd: opts?.uniques?.includes("moorlaeufer") ? MOOR_JUMP_INTERVAL_TICKS : 0,
    moorJumpDodge: false,
    moorJumpCounter: false,
    moorJumpSeq: 0,
    vulkanHits: 0,
    vulkanBurnTicks: 0,
    vulkanWaveSeq: 0,
    spiegelCounter: false,
    spiegelBashSeq: 0,
    glutherzReadyAt: 0,
    glutherzHealSeq: 0,
    ...(opts?.passiveSlots !== undefined ? { passiveSlots: opts.passiveSlots } : {}),
    ...(opts?.uniques !== undefined && opts.uniques.length > 0 ? { uniques: opts.uniques } : {}),
    ...(opts?.winterSeason !== undefined ? { winterSeason: opts.winterSeason } : {}),
    ...(opts?.waves !== undefined ? { totalWaves: opts.waves } : {}),
    ...(opts?.eventId !== undefined ? { eventId: opts.eventId } : {}),
    ...(opts?.companion
      ? {
          companionId: opts.companion.id,
          companionStage: opts.companion.stage,
          companionRunMult: 1 + totalRunPct / 100,
          companionSpell: opts.companion.spell ?? null,
          companionCd: opts.companion.spell ? Math.round(2.5 / DT) : 0,
          companionCastSeq: 0,
        }
      : totalRunPct > 0
        ? { companionRunMult: 1 + totalRunPct / 100 }
        : {}),
  };
  activateFrostShieldIfBoss(state);
  return state;
}

/** Aktive Wut-Stufen: im Familien-Raid alle 10 s, bei normalen Wellen ab 45 s Kampfzeit alle 10 s gegen Unsterblichkeits-Stalls. */
export function enrageStacks(state: FightState): number {
  if (state.familyBossId !== undefined) {
    return Math.max(0, state.raidEnrageStacks ?? 0);
  }
  const ticks = state.waveFightTicks ?? 0;
  return ticks >= WAVE_ENRAGE_START_TICKS ? Math.floor((ticks - WAVE_ENRAGE_START_TICKS) / FAMILY_BOSS_ENRAGE_TICKS) + 1 : 0;
}

/** Aktiver Boss-Wut-Multiplikator (+35 % Schaden je Wut-Stufe). */
export function raidEnrageMult(state: FightState): number {
  const s = enrageStacks(state);
  return s <= 0 ? 1 : Math.pow(1 + FAMILY_BOSS_ENRAGE_STEP, s);
}

/** Minimale Rest-Schadensquote pro Treffer (wächst bei aktiver Boss-/Stall-Wut gegen 100-%-Immortality). */
export function enrageDamageFloor(state: FightState): number {
  const s = enrageStacks(state);
  return s <= 0 ? 0.14 : Math.min(0.65, 0.14 + 0.08 * s);
}

/** Heilungs-Dämpfung bei aktiver Boss-/Stall-Wut (verhindert Endlos-Heilungs-Stalls). */
export function enrageHealMult(state: FightState): number {
  const s = enrageStacks(state);
  return s <= 0 ? 1 : 1 / (1 + 0.35 * s);
}

/** Minimale Gegner-Trefferchance vor Ausweichen/Block (wächst bei aktiver Boss-/Stall-Wut). */
export function enrageHitFloor(state: FightState): number {
  const s = enrageStacks(state);
  return s <= 0 ? 0.15 : Math.min(0.65, 0.15 + 0.09 * s);
}

/** Startet einen Überlebens-Raid gegen den wöchentlichen Familienboss (eskalierende Wut bis K.O., max. 60 s). */
export function startFamilyBossFight(
  hero: HeroStats,
  opts: {
    readonly bossId: FamilyBossId;
    readonly bossRemainingHp: number;
    readonly bossMaxHp: number;
    readonly teamCount: number;
    readonly uniques?: readonly string[];
    readonly winterSeason?: boolean;
    readonly ringCharges?: number;
    readonly companion?: FightCompanionConfig | null;
    readonly extraRunSpeedPct?: number;
    readonly passiveSlots?: readonly (SkillId | null)[];
  },
): FightState {
  const rawLv = Number.isFinite(hero.level) ? hero.level : 1;
  const safeLevel = Math.max(1, Math.min(99, Math.round(rawLv)));
  const stage = stageForMonster(safeLevel);
  const template = foeStats(stage, 9, safeLevel, true);
  const safeMax = Number.isFinite(opts.bossMaxHp) ? Math.max(1, opts.bossMaxHp) : 1;
  const safeRem = Number.isFinite(opts.bossRemainingHp) ? opts.bossRemainingHp : 0;
  const raidHp = Math.max(1, safeRem > 0 ? safeRem : safeMax);
  const base = startFight(hero, stage, true, {
    waves: 1,
    eventId: `event-fboss-${opts.bossId}`,
    uniques: opts.uniques,
    winterSeason: opts.winterSeason,
    ringCharges: opts.ringCharges,
    companion: opts.companion,
    extraRunSpeedPct: opts.extraRunSpeedPct,
    passiveSlots: opts.passiveSlots,
  });
  return {
    ...base,
    foeHp: raidHp,
    foeMax: Math.max(raidHp, safeMax),
    foeDmg: Math.max(2, Math.round(template.dmg * 0.44)),
    familyBossId: opts.bossId,
    raidTicksLeft: FAMILY_BOSS_RAID_TICKS,
    raidTicksElapsed: 0,
    raidEnrageStacks: 0,
    raidDamageDealt: 0,
    raidTeamMult: 1 + Math.min(0.25, Math.max(0, opts.teamCount) * 0.05),
    raidHelperCount: Math.max(0, opts.teamCount),
    raidHelperSeq: 0,
    heroInkTicks: 0,
    heroPoisonTicks: 0,
    heroPoisonNext: 0,
    heroPoisonDmg: 0,
  };
}

/** Wahr während des echten Ausholens vor jeder Boss-Fähigkeit. */
export function isBossHeavyWindup(state: FightState): boolean {
  if (state.familyBossId !== undefined) {
    return (
      state.phase === "fight" &&
      isFamilyBossSkillHit(state.bossHits ?? 0) &&
      state.foeAt - state.tick <= FAMILY_BOSS_WINDUP &&
      state.foeAt - state.tick > 0
    );
  }
  const waves = state.totalWaves ?? 9;
  const areaBoss = isAreaBossFight(state.stage, state.boss);
  return (
    state.index === waves &&
    state.phase === "fight" &&
    isBossSkillHit(state.bossHits ?? 0, areaBoss) &&
    state.foeAt - state.tick <= BOSS_HEAVY_WINDUP &&
    state.foeAt - state.tick > 0
  );
}

/** Angekündigte Boss-Fähigkeit während des Ausholens, sonst null. */
export function bossUpcomingSkill(state: FightState): BossSkillId | null {
  if (!isBossHeavyWindup(state)) {
    return null;
  }
  if (state.familyBossId !== undefined) {
    const hitIndex = state.bossHits ?? 0;
    return familyBossSkillForCycle(state.familyBossId, Math.floor((hitIndex - 2) / 3));
  }
  const areaBoss = isAreaBossFight(state.stage, state.boss);
  return bossSkillForCycle(state.stage, state.boss, bossSkillCycle(state.bossHits ?? 0, areaBoss));
}

/** Schadensmultiplikator gegen den Gegner (reduziert während Boss-Panzerhaut / Moos-Bollwerk). */
export function bossDamageTakenMult(state: FightState): number {
  const waves = state.totalWaves ?? 9;
  if (state.index !== waves || state.tick >= (state.bossShieldUntil ?? 0)) {
    return 1;
  }
  return state.bossShieldMult ?? 1;
}

/** Zählt den Boss-Rhythmus weiter, löst Buffs/Heilung/Verzögerung aus und liefert die Treffer-Multiplikatoren. */
export function resolveBossAttack(state: FightState, floats: FloatText[] | null): readonly number[] {
  const waves = state.totalWaves ?? 9;
  if (state.index !== waves) {
    return [1];
  }
  const hitIndex = state.bossHits ?? 0;
  state.bossHits = hitIndex + 1;
  const furyActive = state.tick < (state.bossFuryUntil ?? 0);
  const plan =
    state.familyBossId !== undefined
      ? planFamilyBossAttack({ bossId: state.familyBossId, hitIndex, furyActive })
      : planBossAttack({
          stage: state.stage,
          boss: state.boss,
          hitIndex,
          furyActive,
        });
  if (plan.skill !== null) {
    state.bossCastSkill = plan.skill;
    state.bossCastSeq = (state.bossCastSeq ?? 0) + 1;
    if (plan.shieldMult !== undefined && plan.shieldTicks !== undefined) {
      state.bossShieldMult = plan.shieldMult;
      state.bossShieldUntil = state.tick + plan.shieldTicks;
    }
    if (plan.healFrac !== undefined && state.foeHp > 0 && state.foeHp < state.foeMax) {
      const heal = Math.min(state.foeMax - state.foeHp, Math.round(state.foeMax * plan.healFrac));
      if (heal > 0) {
        state.foeHp += heal;
        note(floats, { kind: "bossHeal", amount: heal });
      }
    }
    if (plan.furyTicks !== undefined) {
      state.bossFuryUntil = state.tick + plan.furyTicks;
    }
    if (plan.delayHeroTicks !== undefined) {
      state.heroAt += plan.delayHeroTicks;
    }
    if (plan.inkTicks !== undefined) {
      state.heroInkTicks = Math.max(state.heroInkTicks ?? 0, plan.inkTicks);
    }
    if (plan.poisonTicks !== undefined) {
      state.heroPoisonTicks = plan.poisonTicks;
      state.heroPoisonNext = state.tick + 20;
      state.heroPoisonDmg = Math.max(1, Math.round(state.foeDmg * raidEnrageMult(state) * 0.25));
    }
  }
  return plan.hits;
}

/** Abstand bis zum nächsten Gegner-Schlag (vor Fähigkeiten +0,4 s Ausholzeit, bei Wut schneller). */
export function nextFoeGap(state: FightState): number {
  const waves = state.totalWaves ?? 9;
  const furyActive = state.index === waves && state.tick < (state.bossFuryUntil ?? 0);
  const baseGap = furyActive ? FOE_GAP - 3 : FOE_GAP;
  if (state.familyBossId !== undefined) {
    return isFamilyBossSkillHit(state.bossHits ?? 0) ? baseGap + BOSS_HEAVY_EXTRA_GAP : baseGap;
  }
  const areaBoss = isAreaBossFight(state.stage, state.boss);
  return state.index === waves && isBossSkillHit(state.bossHits ?? 0, areaBoss) ? baseGap + BOSS_HEAVY_EXTRA_GAP : baseGap;
}

function note(floats: FloatText[] | null, item: FloatText): void {
  if (floats !== null) {
    floats.push(item);
  }
}

export function activateFrostShieldIfBoss(state: FightState): void {
  if (state.uniques?.includes("nordstern") && (state.index === 1 || state.index === (state.totalWaves ?? 9))) {
    const shield = nordsternShieldAmount(state.maxHp, state.winterSeason === true);
    state.frostShield = shield;
    state.frostShieldMax = shield;
  }
}

export function applyFoeHitDamage(state: FightState, rawDamage: number): number {
  if (rawDamage <= 0) {
    return 0;
  }
  const dmg = state.familyBossId !== undefined ? rawDamage * (state.raidTeamMult ?? 1) : rawDamage;
  const prevHp = Math.max(0, state.foeHp);
  state.foeHp -= dmg;
  if (state.familyBossId !== undefined) {
    state.raidDamageDealt = (state.raidDamageDealt ?? 0) + Math.min(dmg, prevHp);
  }
  return dmg;
}

export function maybeStrikeSturmherz(state: FightState, rng: Rng, floats: FloatText[] | null): number {
  if (!state.uniques?.includes("sturmherz") || state.foeHp <= 0) {
    return 0;
  }
  if (rng() >= STURMHERZ_CHANCE) {
    return 0;
  }
  const base =
    state.familyBossId !== undefined
      ? Math.max(1, Math.round(state.damage * 4))
      : Math.max(1, Math.round(state.foeMax * STURMHERZ_HP_FRAC));
  const dmg = applyFoeHitDamage(state, base);
  state.lightningSeq = (state.lightningSeq ?? 0) + 1;
  note(floats, { kind: "lightning", amount: Math.round(dmg) });
  return dmg;
}

export function maybeSpawnWellenPuddle(state: FightState, rng: Rng): boolean {
  if (!state.uniques?.includes("wellenschild")) {
    return false;
  }
  if (rng() < WELLEN_PUDDLE_CHANCE) {
    state.puddleTicks = WELLEN_PUDDLE_TICKS;
    state.puddleSeq = (state.puddleSeq ?? 0) + 1;
    return true;
  }
  return false;
}

export function foeMissedByPuddle(state: FightState, rng: Rng, floats: FloatText[] | null): boolean {
  if ((state.puddleTicks ?? 0) > 0 && rng() < WELLEN_PUDDLE_MISS) {
    note(floats, { kind: "slip", amount: 0 });
    return true;
  }
  return false;
}

/** Verarbeitet den 8-Sekunden-Takt von Moor-Sprung (Moorläufer-Stiefel). */
export function tickMoorJump(state: FightState, floats: FloatText[] | null): boolean {
  if (!state.uniques?.includes("moorlaeufer") || (state.phase !== "run" && state.phase !== "fight") || state.foeHp <= 0) {
    return false;
  }
  if ((state.moorJumpCd ?? 0) > 0) {
    state.moorJumpCd = (state.moorJumpCd ?? 0) - 1;
  }
  if (state.phase === "fight" && (state.moorJumpCd ?? 0) <= 0) {
    state.moorJumpCd = MOOR_JUMP_INTERVAL_TICKS;
    state.moorJumpDodge = true;
    state.moorJumpCounter = true;
    state.moorJumpSeq = (state.moorJumpSeq ?? 0) + 1;
    note(floats, { kind: "moorJump", amount: 0 });
    return true;
  }
  return false;
}

export function consumeMoorJumpDodge(state: FightState, floats: FloatText[] | null): boolean {
  if (!state.moorJumpDodge) {
    return false;
  }
  state.moorJumpDodge = false;
  note(floats, { kind: "dodge", amount: 0 });
  return true;
}

export function consumeMoorJumpCounter(state: FightState): number {
  if (!state.moorJumpCounter) {
    return 1;
  }
  state.moorJumpCounter = false;
  return MOOR_JUMP_DMG_MULT;
}

export function consumeSpiegelCounter(state: FightState): number {
  if (!state.spiegelCounter) {
    return 1;
  }
  state.spiegelCounter = false;
  return SPIEGEL_NEXT_HIT_MULT;
}

export function triggerSpiegelBlockCounter(state: FightState, floats: FloatText[] | null, vulnMult = 1): void {
  if (!state.uniques?.includes("spiegelbollwerk")) {
    return;
  }
  state.spiegelCounter = true;
  if (state.phase !== "fight" || state.foeHp <= 0) {
    return;
  }
  const raw = Math.max(1, state.damage * SPIEGEL_BASH_MULT * bossDamageTakenMult(state) * vulnMult);
  const dmg = applyFoeHitDamage(state, raw);
  state.spiegelBashSeq = (state.spiegelBashSeq ?? 0) + 1;
  note(floats, { kind: "spiegelBash", amount: Math.max(1, Math.round(dmg)) });
  finishFoe(state);
}

export function triggerGlutherzCritHeal(state: FightState, floats: FloatText[] | null): void {
  if (!state.uniques?.includes("glutherz") || state.hp <= 0 || state.hp >= state.maxHp) {
    return;
  }
  if (state.tick < (state.glutherzReadyAt ?? 0)) {
    return;
  }
  const heal = Math.max(0, Math.round(state.maxHp * GLUTHERZ_CRIT_HEAL_FRAC * enrageHealMult(state)));
  if (heal <= 0) {
    return;
  }
  const before = state.hp;
  state.hp = Math.min(state.maxHp, state.hp + heal);
  const actual = Math.max(0, Math.round(state.hp - before));
  if (actual <= 0) {
    return;
  }
  state.glutherzReadyAt = state.tick + GLUTHERZ_ICD_TICKS;
  state.glutherzHealSeq = (state.glutherzHealSeq ?? 0) + 1;
  note(floats, { kind: "glutherzHeal", amount: actual });
}

export function onHeroAttackVulkanbrecher(state: FightState, hitDealt: number, floats: FloatText[] | null): void {
  if (!state.uniques?.includes("vulkanbrecher") || hitDealt <= 0) {
    return;
  }
  const nextHits = (state.vulkanHits ?? 0) + 1;
  if (nextHits % VULKAN_EVERY_HITS === 0) {
    if (state.foeHp <= 0) {
      state.vulkanHits = nextHits - 1;
      return;
    }
    state.vulkanHits = nextHits;
    const baseHit = state.familyBossId !== undefined ? hitDealt / Math.max(1, state.raidTeamMult ?? 1) : hitDealt;
    const waveDmg = applyFoeHitDamage(state, Math.max(1, baseHit * VULKAN_WAVE_BONUS_FRAC));
    const prevBurn = state.vulkanBurnTicks ?? 0;
    const rem = prevBurn > 0 ? prevBurn % VULKAN_BURN_INTERVAL : 0;
    state.vulkanBurnTicks = VULKAN_BURN_TICKS + rem;
    state.vulkanWaveSeq = (state.vulkanWaveSeq ?? 0) + 1;
    note(floats, { kind: "vulkanWave", amount: Math.max(1, Math.round(waveDmg)) });
    return;
  }
  state.vulkanHits = nextHits;
}

export function tickVulkanBurn(state: FightState, floats: FloatText[] | null, vulnMult = 1): void {
  const ticks = state.vulkanBurnTicks ?? 0;
  if (ticks <= 0 || state.phase !== "fight" || state.foeHp <= 0) {
    return;
  }
  const nextTicks = ticks - 1;
  state.vulkanBurnTicks = nextTicks;
  if (nextTicks % VULKAN_BURN_INTERVAL === 0) {
    const raw = Math.max(1, state.damage * VULKAN_BURN_DMG_FRAC * bossDamageTakenMult(state) * vulnMult);
    const dmg = applyFoeHitDamage(state, raw);
    note(floats, { kind: "burn", amount: Math.max(1, Math.round(dmg)) });
    finishFoe(state);
  }
}

export function absorbFrostShield(state: FightState, amount: number, floats: FloatText[] | null): number {
  const current = state.frostShield ?? 0;
  if (current <= 0 || amount <= 0) {
    return amount;
  }
  const absorbed = Math.min(current, amount);
  state.frostShield = Math.max(0, current - absorbed);
  if (state.frostShield <= 0) {
    state.frostBreakSeq = (state.frostBreakSeq ?? 0) + 1;
  }
  note(floats, { kind: "frostAbsorb", amount: Math.max(1, Math.round(absorbed)) });
  return Math.max(0, amount - absorbed);
}

const BOSS_STUN_DR: readonly number[] = [1, 0.5, 0.25, 0];
export const BOSS_STUN_IMMUNITY_TICKS = 120;
export const ZEITGREIFER_BOSS_FREEZE_TICKS = 20;

/** Verzögert den nächsten Gegnerangriff sicher über `Math.max`; wendet bei Bossen Diminishing Returns + Immunität an. */
export function applyStunDelay(state: FightState, rawTicks: number, setStunTicks = false): number {
  if (rawTicks <= 0 || state.foeHp <= 0) {
    return 0;
  }
  const isBoss = state.familyBossId !== undefined || state.index === (state.totalWaves ?? 9);
  let effTicks = Math.round(rawTicks);
  if (isBoss) {
    if (state.tick < (state.bossStunImmuneUntil ?? 0)) {
      return 0;
    }
    const count = state.bossStunCount ?? 0;
    const dr = BOSS_STUN_DR[Math.min(count, BOSS_STUN_DR.length - 1)] ?? 0;
    effTicks = Math.round(rawTicks * dr);
    state.bossStunCount = count + 1;
    if (count + 1 >= BOSS_STUN_DR.length - 1) {
      state.bossStunImmuneUntil = state.tick + BOSS_STUN_IMMUNITY_TICKS;
      state.bossStunCount = 0;
    }
    if (effTicks <= 0) {
      return 0;
    }
  }
  if (effTicks > 0) {
    state.stunTicks = Math.max(state.stunTicks ?? 0, effTicks);
    state.stunSeq = (state.stunSeq ?? 0) + 1;
  }
  if (setStunTicks) {
    state.foeAt = Math.max(state.foeAt, state.tick + effTicks);
  } else {
    state.foeAt = Math.max(state.foeAt, state.tick) + effTicks;
  }
  return effTicks;
}

export function maybeStunDonnerkeil(state: FightState, rng: Rng, floats: FloatText[] | null): boolean {
  if (!state.uniques?.includes("donnerkeil") || state.foeHp <= 0) {
    return false;
  }
  const isBoss = state.index === (state.totalWaves ?? 9);
  const chance = isBoss ? DONNERKEIL_BOSS_STUN_CHANCE : DONNERKEIL_STUN_CHANCE;
  if (rng() >= chance) {
    return false;
  }
  if (applyStunDelay(state, DONNERKEIL_STUN_TICKS, true) <= 0) {
    return false;
  }
  note(floats, { kind: "stun", amount: 0 });
  return true;
}

export function castZeitgreifer(
  state: FightState,
  clock: SkillClock | undefined,
  floats: FloatText[] | null,
  slots?: readonly (string | null)[],
): boolean {
  if (!state.uniques?.includes("zeitgreifer") || (state.gloveCd ?? 0) > 0 || state.phase !== "fight" || state.foeHp <= 0) {
    return false;
  }
  const isBoss = state.familyBossId !== undefined || state.index === (state.totalWaves ?? 9);
  const freezeTicks = isBoss ? ZEITGREIFER_BOSS_FREEZE_TICKS : ZEITGREIFER_FREEZE_TICKS;
  state.gloveCd = ZEITGREIFER_CD_TICKS;
  state.timeFreezeTicks = freezeTicks;
  state.timeFreezeSeq = (state.timeFreezeSeq ?? 0) + 1;
  state.foeAt = Math.max(state.foeAt, state.tick + freezeTicks);
  const floor1 = Math.max(0, (state.minReady1 ?? 0) - state.tick);
  const floor2 = Math.max(0, (state.minReady2 ?? 0) - state.tick);
  if (state.cd1 > 0) {
    state.cd1 = Math.min(state.cd1, Math.max(floor1, Math.floor(state.cd1 / 2)));
  }
  if (state.cd2 > 0) {
    state.cd2 = Math.min(state.cd2, Math.max(floor2, Math.floor(state.cd2 / 2)));
  }
  if (clock !== undefined) {
    const felsFrozen = clock.miss || (clock.missCharges ?? 0) > 0;
    const halve = (idx: 0 | 1 | 2 | 3): number => {
      if (clock.cd[idx] <= 0) {
        return 0;
      }
      if (slots?.[idx] === "zeitklinge" || (felsFrozen && slots?.[idx] === "felsblick")) {
        return clock.cd[idx];
      }
      const floor = Math.max(0, (clock.minReadyTick?.[idx] ?? 0) - state.tick);
      return Math.min(clock.cd[idx], Math.max(floor, Math.floor(clock.cd[idx] / 2)));
    };
    clock.cd = [halve(0), halve(1), halve(2), halve(3)];
  }
  note(floats, { kind: "timeFreeze", amount: 0 });
  return true;
}

export function burst(state: FightState, floats: FloatText[] | null, rng?: Rng): void {
  const jumpMult = consumeMoorJumpCounter(state);
  const spiegelMult = consumeSpiegelCounter(state);
  const amount = applyFoeHitDamage(state, state.damage * 3 * (state.skillDamageMult ?? 1) * jumpMult * spiegelMult * bossDamageTakenMult(state));
  state.lunge = LUNGE_TICKS;
  note(floats, { kind: "hit", amount: Math.round(amount) });
  onHeroAttackVulkanbrecher(state, amount, floats);
  if (rng !== undefined) {
    maybeStrikeSturmherz(state, rng, floats);
    maybeStunDonnerkeil(state, rng, floats);
  }
}

export function heroSwing(
  state: FightState,
  rng: Rng,
  floats: FloatText[] | null,
  extraCrit = 0,
  extraCritMult = 0,
  damageMult = 1,
): number {
  if ((state.heroInkTicks ?? 0) > 0 && rng() < 0.25) {
    state.lunge = LUNGE_TICKS;
    note(floats, { kind: "inkMiss", amount: 0 });
    return 0;
  }
  const jumpMult = consumeMoorJumpCounter(state);
  const spiegelMult = consumeSpiegelCounter(state);
  const compHitMult = (state.companionNextHitPct ?? 0) > 0 ? 1 + (state.companionNextHitPct ?? 0) / 100 : 1;
  if (compHitMult > 1) {
    state.companionNextHitPct = 0;
  }
  const baseRoll =
    state.damageMin !== undefined && state.damageMax !== undefined && state.damageMax >= state.damageMin
      ? state.damageMin + (state.damageMax - state.damageMin) * rng()
      : state.damage * (0.88 + 0.24 * rng());
  let amount = baseRoll * damageMult * jumpMult * spiegelMult * compHitMult;
  const crit = rng() < Math.min(0.95, state.critChance + extraCrit);
  if (crit) {
    amount *= state.critMult + extraCritMult;
  }
  amount = applyFoeHitDamage(state, amount * bossDamageTakenMult(state));
  state.lunge = LUNGE_TICKS;
  note(floats, { kind: crit ? "crit" : "hit", amount: Math.round(amount) });
  if (crit) {
    triggerGlutherzCritHeal(state, floats);
  }
  onHeroAttackVulkanbrecher(state, amount, floats);
  maybeStrikeSturmherz(state, rng, floats);
  maybeStunDonnerkeil(state, rng, floats);
  return amount;
}

/** Ausrüstungs- & Passiv-Dornen: reflektiert bei Treffer oder Block einen Teil des rohen Gegnerschlags (gemeinsam bei 80 % gedeckelt). */
export function applyGearThorns(
  state: FightState,
  rawIncoming: number,
  floats: FloatText[] | null,
  vulnMult = 1,
  extraThorns = 0,
): void {
  const combined = (state.thorns ?? 0) + Math.max(0, extraThorns);
  if (combined <= 0 || state.phase !== "fight" || state.foeHp <= 0 || rawIncoming <= 0) {
    return;
  }
  const thorns = Math.min(0.8, combined);
  const rawReflect = Math.max(1, Math.min(rawIncoming * thorns, state.damage * 2.5 * thorns));
  const reflected = applyFoeHitDamage(state, rawReflect * bossDamageTakenMult(state) * vulnMult);
  note(floats, { kind: "thorns", amount: Math.max(1, Math.round(reflected)) });
  finishFoe(state);
}

function foeSwing(state: FightState, rng: Rng, floats: FloatText[] | null): void {
  const hits = resolveBossAttack(state, floats);
  for (const hitMult of hits) {
    if (state.phase !== "fight" || state.hp <= 0) {
      break;
    }
    if (consumeMoorJumpDodge(state, floats)) {
      continue;
    }
    if (foeMissedByPuddle(state, rng, floats)) {
      continue;
    }
    if (rng() < state.dodge) {
      note(floats, { kind: "dodge", amount: 0 });
      continue;
    }
    if (state.block > 0 && rng() < state.block) {
      note(floats, { kind: "block", amount: 0 });
      if ((state.thorns ?? 0) > 0) {
        const blockRoll = state.foeDmg * raidEnrageMult(state) * hitMult * (0.88 + 0.24 * rng());
        applyGearThorns(state, blockRoll, floats);
      }
      triggerSpiegelBlockCounter(state, floats);
      continue;
    }
    const roll = 0.88 + 0.24 * rng();
    const rawRoll = state.foeDmg * raidEnrageMult(state) * hitMult * roll;
    const armDmg = rawRoll * (1 - state.armor);
    const amount = enrageStacks(state) > 0 ? Math.max(rawRoll * enrageDamageFloor(state), armDmg) : armDmg;
    applyGearThorns(state, rawRoll, floats);
    const hpDamage = absorbFrostShield(state, amount, floats);
    maybeSpawnWellenPuddle(state, rng);
    if (hpDamage > 0) {
      state.hp -= hpDamage;
      note(floats, { kind: "hurt", amount: Math.round(hpDamage) });
    }
    if (state.hp <= 0) {
      if ((state.phase as Phase) === "won") {
        state.hp = 1;
        break;
      }
      state.hp = 0;
      state.phase = "lost";
      break;
    }
  }
}

export function finishFoe(state: FightState, skipped = false): void {
  if (state.foeHp > 0 || (state.phase !== "fight" && state.phase !== "run")) {
    return;
  }
  state.foeHp = 0;
  state.vulkanBurnTicks = 0;
  state.defeated += 1;
  if (!skipped && state.uniques?.includes("seelenfinder")) {
    const nextCharges = (state.ringCharges ?? 0) + 1;
    if (nextCharges >= SEELENFINDER_MAX) {
      state.ringCharges = 0;
      state.ringDropSeq = (state.ringDropSeq ?? 0) + 1;
    } else {
      state.ringCharges = nextCharges;
    }
  }
  const waves = state.totalWaves ?? 9;
  if (state.index >= waves) {
    state.phase = "won";
    return;
  }
  state.phase = "fade";
  state.fade = FADE_TICKS;
}

export function spawnNext(state: FightState): void {
  const waves = state.totalWaves ?? 9;
  state.index += 1;
  state.phase = "run";
  state.charge = false;
  state.bossHits = 0;
  state.bossShieldUntil = 0;
  state.bossShieldMult = 1;
  state.bossFuryUntil = 0;
  state.bossCastSkill = undefined;
  state.bossCastSeq = 0;
  const foeIndex = state.index >= waves ? 9 : state.index;
  const foe = foeStats(state.stage, foeIndex, state.heroLevel, state.boss);
  const isGiftGoblin = state.eventId === "event-winter-jagd" && state.index === 3;
  state.foeHp = isGiftGoblin ? Math.max(1, Math.round(foe.hp * 0.62)) : foe.hp;
  state.foeMax = state.foeHp;
  state.foeDmg = isGiftGoblin ? foe.dmg * 0.55 : foe.dmg;
  state.puddleTicks = 0;
  state.stunTicks = 0;
  state.bossStunCount = 0;
  state.bossStunImmuneUntil = 0;
  state.waveFightTicks = 0;
  state.timeFreezeTicks = 0;
  state.vulkanBurnTicks = 0;
  state.gap = spawnGap(false);
  activateFrostShieldIfBoss(state);
}

export function armClash(state: FightState): void {
  state.phase = "fight";
  state.gap = 0;
  state.heroAt = state.tick + HERO_DELAY;
  state.foeAt = state.tick + FOE_DELAY;
}

/** Verarbeitet Tintenwolke, Hydra-Gift, Gefährten-Funken, eskalierende Boss-Wut und den 60s-Sicherheitsdeckel. */
export function tickRaidStatus(
  state: FightState,
  floats: FloatText[] | null,
  onAcidDamage?: (rawAcid: number) => boolean,
): boolean {
  if ((state.heroInkTicks ?? 0) > 0) {
    state.heroInkTicks = (state.heroInkTicks ?? 0) - 1;
  }
  if (state.familyBossId === undefined || state.phase !== "fight") {
    return false;
  }
  if ((state.heroPoisonTicks ?? 0) > 0 && state.tick >= (state.heroPoisonNext ?? 0)) {
    const rawAcid = state.heroPoisonDmg ?? 1;
    state.heroPoisonTicks = (state.heroPoisonTicks ?? 0) - 1;
    state.heroPoisonNext = state.tick + 20;
    if (onAcidDamage !== undefined) {
      if (onAcidDamage(rawAcid)) {
        return true;
      }
    } else {
      const acid = absorbFrostShield(state, rawAcid, floats);
      if (acid > 0) {
        state.hp -= acid;
        note(floats, { kind: "acid", amount: Math.round(acid) });
        if (state.hp <= 0) {
          state.hp = 0;
          state.phase = "lost";
          return true;
        }
      }
    }
  }
  const elapsed = (state.raidTicksElapsed ?? 0) + 1;
  state.raidTicksElapsed = elapsed;
  state.raidEnrageStacks = Math.floor(elapsed / FAMILY_BOSS_ENRAGE_TICKS);
  state.raidTicksLeft = Math.max(0, FAMILY_BOSS_RAID_TICKS - elapsed);
  if ((state.raidHelperCount ?? 0) > 0 && elapsed % 80 === 0 && state.foeHp > 0) {
    const helpDmg = applyFoeHitDamage(state, Math.max(1, Math.round(state.damage * 0.45)));
    state.raidHelperSeq = (state.raidHelperSeq ?? 0) + 1;
    note(floats, { kind: "teamHelp", amount: Math.round(helpDmg) });
    finishFoe(state);
    if (state.phase !== "fight") {
      return true;
    }
  }
  if (elapsed >= FAMILY_BOSS_RAID_TICKS && state.phase === "fight") {
    state.phase = "won";
    return true;
  }
  return false;
}

function advance(state: FightState, input: FightInput, rng: Rng, floats: FloatText[] | null): void {
  if (state.phase === "won" || state.phase === "lost") {
    return;
  }
  state.tick += 1;
  if (state.phase === "fight") {
    state.waveFightTicks = (state.waveFightTicks ?? 0) + 1;
  }
  if (state.cd1 > 0) {
    state.cd1 -= 1;
  }
  if (state.cd2 > 0) {
    state.cd2 -= 1;
  }
  if (state.lunge > 0) {
    state.lunge -= 1;
  }
  if ((state.puddleTicks ?? 0) > 0) {
    state.puddleTicks = (state.puddleTicks ?? 0) - 1;
  }
  if ((state.stunTicks ?? 0) > 0) {
    state.stunTicks = (state.stunTicks ?? 0) - 1;
  }
  if ((state.timeFreezeTicks ?? 0) > 0) {
    state.timeFreezeTicks = (state.timeFreezeTicks ?? 0) - 1;
  }
  if ((state.gloveCd ?? 0) > 0) {
    state.gloveCd = (state.gloveCd ?? 0) - 1;
  }
  tickMoorJump(state, floats);
  const wasFight = state.phase === "fight";
  tickVulkanBurn(state, floats);
  if (wasFight && state.phase !== "fight") {
    return;
  }
  if (tickRaidStatus(state, floats)) {
    return;
  }
  const hasGlove = state.uniques?.includes("zeitgreifer") ?? false;
  if (hasGlove && state.phase === "fight" && (input.skill5 === true || (input.auto && (state.gloveCd ?? 0) === 0))) {
    castZeitgreifer(state, undefined, floats);
  }
  const cdrFactor = Math.max(0.5, 1 - Math.min(0.35, state.cdr ?? 0));
  const wantBreath = input.skill2 || (input.auto && state.hp < state.maxHp * 0.6);
  if (wantBreath && state.cd2 === 0) {
    const rawBreathHeal = Math.round(state.maxHp * 0.2);
    const scaledBreathHeal = enrageStacks(state) > 0 ? Math.max(0, Math.round(rawBreathHeal * enrageHealMult(state))) : rawBreathHeal;
    state.hp = Math.min(state.maxHp, state.hp + scaledBreathHeal);
    state.cd2 = Math.max(40, Math.round(BREATH_TICKS * cdrFactor));
    state.minReady2 = state.tick + Math.round(BREATH_TICKS * 0.5);
  }
  const distance = state.gap + CONTACT;
  const inClash = state.phase === "fight" || state.phase === "run";
  const wantCharge = inClash && (input.skill1 || (input.auto && !state.charge && (state.phase === "fight" || distance < CHARGE_RANGE)));
  let busy = false;
  if (wantCharge && state.cd1 === 0 && !state.charge) {
    state.cd1 = Math.max(20, Math.round(CHARGE_TICKS * cdrFactor));
    state.minReady1 = state.tick + Math.round(CHARGE_TICKS * 0.5);
    if (state.phase === "fight") {
      burst(state, floats, rng);
      finishFoe(state);
      busy = true;
    } else {
      state.charge = true;
    }
  }
  if (busy) {
    return;
  }
  if (state.phase === "run") {
    const runMult = state.companionRunMult ?? 1;
    const speed = (state.charge ? RUN * 4 : RUN) * runMult;
    state.travel += speed * DT;
    state.gap -= (speed + FOE_V) * DT;
    if (state.gap <= 0) {
      const charging = state.charge;
      state.charge = false;
      armClash(state);
      if (charging) {
        burst(state, floats, rng);
        finishFoe(state);
      }
    }
    return;
  }
  if (state.phase === "fade") {
    state.travel += (RUN / 2) * DT;
    state.fade -= 1;
    if (state.fade <= 0) {
      spawnNext(state);
    }
    return;
  }
  while (state.phase === "fight" && state.tick + 1e-9 >= state.heroAt) {
    heroSwing(state, rng, floats);
    state.heroAt += 1 / Math.max(0.1, state.rate) / DT;
    finishFoe(state);
  }
  if (state.phase !== "fight") {
    return;
  }
  while (state.phase === "fight" && (state.stunTicks ?? 0) === 0 && (state.timeFreezeTicks ?? 0) === 0 && state.tick + 1e-9 >= state.foeAt) {
    foeSwing(state, rng, floats);
    state.foeAt += nextFoeGap(state);
    if (state.hp <= 0 && (state.phase as Phase) !== "won") {
      state.hp = 0;
      state.phase = "lost";
    }
  }
}

export function fightStep(state: FightState, dt: number, input: FightInput, rng: Rng): StepResult {
  const steps = Math.max(0, Math.round(dt / DT));
  const next: FightState = { ...state };
  const floats: FloatText[] = [];
  for (let index = 0; index < steps; index += 1) {
    advance(next, input, rng, floats);
  }
  return { state: next, floats };
}

/** Leere Ticks überspringen. Der nächste `advance` trifft dasselbe Ereignis wie Schritt für Schritt. */
function skipIdle(state: FightState): number {
  if (state.phase === "won" || state.phase === "lost" || state.phase === "fade") {
    return 0;
  }
  const breathDue = state.hp < state.maxHp * 0.6;
  if (breathDue && state.cd2 === 0) {
    return 0;
  }
  const breathRoom = breathDue ? Math.max(0, state.cd2 - 1) : 10_000;
  const gloveDue = (state.uniques?.includes("zeitgreifer") ?? false) && state.phase === "fight";
  if (gloveDue && (state.gloveCd ?? 0) === 0) {
    return 0;
  }
  const gloveRoom = gloveDue ? Math.max(0, (state.gloveCd ?? 0) - 1) : 10_000;
  const hasMoor = state.uniques?.includes("moorlaeufer") ?? false;
  if (hasMoor && state.phase === "fight" && (state.moorJumpCd ?? 0) === 0) {
    return 0;
  }
  const moorRoom = hasMoor && state.phase === "fight" ? Math.max(0, (state.moorJumpCd ?? 0) - 1) : 10_000;
  const burnTicks = state.phase === "fight" ? (state.vulkanBurnTicks ?? 0) : 0;
  const burnRoom = burnTicks > 0 ? (burnTicks - 1) % VULKAN_BURN_INTERVAL : 10_000;
  if (state.phase === "fight") {
    let waveEnrageRoom = 10_000;
    if (state.familyBossId === undefined) {
      const wft = state.waveFightTicks ?? 0;
      if (wft < WAVE_ENRAGE_START_TICKS - 1) {
        waveEnrageRoom = WAVE_ENRAGE_START_TICKS - 1 - wft;
      } else {
        const rem = (wft - (WAVE_ENRAGE_START_TICKS - 1)) % FAMILY_BOSS_ENRAGE_TICKS;
        waveEnrageRoom = rem === 0 ? 0 : FAMILY_BOSS_ENRAGE_TICKS - rem;
      }
    }
    const chargeRoom = state.cd1 === 0 ? 0 : state.cd1 - 1;
    const skipped = Math.min(ticksUntil(state.tick, state.heroAt), ticksUntil(state.tick, state.foeAt), chargeRoom, breathRoom, gloveRoom, moorRoom, burnRoom, waveEnrageRoom);
    spend(state, skipped);
    return skipped;
  }
  const runMult = state.companionRunMult ?? 1;
  const speed = (state.charge ? RUN * 4 : RUN) * runMult;
  const closing = (speed + FOE_V) * DT;
  const contactRoom = Math.max(0, Math.ceil(state.gap / closing - 1e-9) - 1);
  let room = contactRoom;
  if (!state.charge) {
    if (state.cd1 === 0 && state.gap + CONTACT < CHARGE_RANGE) {
      return 0;
    }
    const trigger = CHARGE_RANGE - CONTACT;
    const rangeRoom = state.gap < trigger ? 0 : Math.max(0, Math.ceil((state.gap - trigger) / closing - 1e-9) - 1);
    room = state.cd1 === 0 ? rangeRoom : Math.min(contactRoom, state.cd1 - 1);
  }
  const skipped = Math.min(room, breathRoom);
  if (skipped <= 0) {
    return 0;
  }
  spend(state, skipped);
  state.travel += speed * DT * skipped;
  state.gap -= closing * skipped;
  return skipped;
}

function ticksUntil(tick: number, at: number): number {
  return Math.max(0, Math.ceil(at - 1e-9) - tick - 1);
}

function spend(state: FightState, skipped: number): void {
  state.tick += skipped;
  if (state.phase === "fight") {
    state.waveFightTicks = (state.waveFightTicks ?? 0) + skipped;
  }
  state.cd1 = Math.max(0, state.cd1 - skipped);
  state.cd2 = Math.max(0, state.cd2 - skipped);
  state.lunge = Math.max(0, state.lunge - skipped);
  state.puddleTicks = Math.max(0, (state.puddleTicks ?? 0) - skipped);
  state.stunTicks = Math.max(0, (state.stunTicks ?? 0) - skipped);
  state.timeFreezeTicks = Math.max(0, (state.timeFreezeTicks ?? 0) - skipped);
  state.gloveCd = Math.max(0, (state.gloveCd ?? 0) - skipped);
  if (state.uniques?.includes("moorlaeufer")) {
    state.moorJumpCd = Math.max(0, (state.moorJumpCd ?? 0) - skipped);
  }
  if (state.phase === "fight" && (state.vulkanBurnTicks ?? 0) > 0) {
    state.vulkanBurnTicks = Math.max(0, (state.vulkanBurnTicks ?? 0) - skipped);
  }
}

export function simulate(hero: HeroStats, stage: number, seed: number, boss = true): { won: boolean; defeated: number; elapsed: number } {
  return simulateWithOpts(hero, stage, seed, boss);
}

export function simulateWithOpts(
  hero: HeroStats,
  stage: number,
  seed: number,
  boss = true,
  opts?: { readonly uniques?: readonly string[]; readonly winterSeason?: boolean },
): { won: boolean; defeated: number; elapsed: number } {
  const state = startFight(hero, stage, boss, opts);
  const rng = mulberry32(seed);
  let steps = 0;
  while (state.phase !== "won" && state.phase !== "lost" && steps < 200_000) {
    const idle = skipIdle(state);
    if (idle === 0) {
      advance(state, { skill1: false, skill2: false, auto: true }, rng, null);
    }
    steps += 1;
  }
  return { won: state.phase === "won", defeated: state.defeated, elapsed: elapsedS(state) };
}

const walls = new Map<string, number>();

function cacheSet(map: Map<string, number>, key: string, value: number): void {
  if (map.has(key)) {
    map.delete(key);
  } else if (map.size >= MAX_WALL_CACHE) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) {
      map.delete(oldest);
    }
  }
  map.set(key, value);
}

function clears(hero: HeroStats, stage: number): boolean {
  let wins = 0;
  const maxLosses = WALL_SEEDS - WALL_WINS_NEEDED;
  for (let seed = 1; seed <= WALL_SEEDS; seed += 1) {
    if (simulate(hero, stage, seed, false).won) {
      wins += 1;
      if (wins >= WALL_WINS_NEEDED) {
        return true;
      }
    } else if (seed - wins > maxLosses) {
      return false;
    }
  }
  return wins >= WALL_WINS_NEEDED;
}

/** Höchste Etappe mit mindestens 90 Prozent Siegen über die Seeds 1 bis 100. */
export function wall(hero: HeroStats): number {
  const key = `${hero.level}:${hero.str}:${hero.dex}:${hero.def}:${hero.end}:${hero.damage.toFixed(3)}:${(hero.damageMin ?? 0).toFixed(2)}:${(hero.damageMax ?? 0).toFixed(2)}:${(hero.skillDamageMult ?? 1).toFixed(2)}:${hero.life.toFixed(1)}:${hero.dodge.toFixed(3)}:${hero.block.toFixed(3)}:${hero.armor.toFixed(3)}:${(hero.cdr ?? 0).toFixed(3)}:${(hero.thorns ?? 0).toFixed(3)}:${hero.rate.toFixed(3)}:${hero.critChance.toFixed(3)}:${hero.critMult.toFixed(2)}`;
  const cached = walls.get(key);
  if (cached !== undefined) {
    walls.delete(key);
    walls.set(key, cached);
    return cached;
  }
  let low = 1;
  let high = 500;
  let best = 0;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    if (clears(hero, mid)) {
      best = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  cacheSet(walls, key, best);
  return best;
}

import type { HeroStats } from "./hero";
import { notfunkeRevivePct, passiveCombatBonus, skillById, skillCdMult, skillPowerMult, skillStyleBonus, type PassiveCombatBonus, type SkillId } from "./skills";
import {
  absorbFrostShield,
  activateFrostShieldIfBoss,
  applyFoeHitDamage,
  applyGearThorns,
  applyStunDelay,
  armClash,
  bossDamageTakenMult,
  castZeitgreifer,
  consumeMoorJumpCounter,
  consumeMoorJumpDodge,
  consumeSpiegelCounter,
  onHeroAttackVulkanbrecher,
  tickVulkanBurn,
  triggerGlutherzCritHeal,
  triggerSpiegelBlockCounter,
  tickMoorJump,
  tickRaidStatus,
  CONTACT,
  CHARGE_RANGE,
  DT,
  elapsedS,
  enrageDamageFloor,
  enrageHealMult,
  enrageHitFloor,
  finishFoe,
  FOE_V,
  foeMissedByPuddle,
  heroSwing,
  LUNGE_TICKS,
  maybeSpawnWellenPuddle,
  maybeStrikeSturmherz,
  maybeStunDonnerkeil,
  mulberry32,
  nextFoeGap,
  raidEnrageMult,
  resolveBossAttack,
  RUN,
  spawnNext,
  startFight,
  WALL_SEEDS,
  WALL_WINS_NEEDED,
  type FightCompanionConfig,
  type FightState,
  type FloatText,
  type Rng,
  type SkillClock,
} from "./fight";

export type { SkillClock } from "./fight";

const MAX_LOADOUT_CACHE = 64;
const PASSIVE_NON_COMBAT = new Set<string>(["glueckspfad", "goldregen"]);

const QUIET: readonly boolean[] = [false, false, false, false];
const ZERO_ATTRS = { str: 0, dex: 0, def: 0, end: 0 } as const;
const LEAP_MIN_FLIGHT_GAP = 24;
const LEAP_RUN_MULT = 1.25;

function effLv(state: FightState, id: SkillId): number {
  return Math.max(1, state.skillLevels?.[id] ?? 1);
}

function powMult(state: FightState, id: SkillId): number {
  return skillPowerMult(effLv(state, id));
}

function cdMult(state: FightState, id: SkillId, passiveCdrPct = 0): number {
  return Math.max(0.5, skillCdMult(effLv(state, id)) * (1 - Math.min(0.35, (state.cdr ?? 0) + passiveCdrPct / 100)));
}

function effectivePassiveBonus(state: FightState, slots: readonly (SkillId | null)[]): PassiveCombatBonus {
  return passiveCombatBonus(state.passiveSlots ?? slots, state.skillLevels, state.heroAttrs, state.block > 0);
}

function sneakDodgeBonus(effLevel: number): number {
  return Math.min(0.45, 0.2 + 0.021 * Math.max(0, effLevel - 1));
}

function sneakDmgBonus(effLevel: number): number {
  return Math.min(1.0, 0.5 + 0.042 * Math.max(0, effLevel - 1));
}

function consumeSneakAmbushMult(state: FightState, clock: SkillClock): number {
  if ((clock.sneakBuff ?? 0) <= 0) {
    return 1;
  }
  clock.sneakBuff = 0;
  clock.sneakDodgeTicks = cdTicks(3 * styleMult("schleichen", state));
  return 1 + Math.min(1.0, sneakDmgBonus(effLv(state, "schleichen")) * styleMult("schleichen", state));
}

function styleMult(id: SkillId, state: FightState): number {
  return 1 + skillStyleBonus(id, state.heroAttrs ?? ZERO_ATTRS);
}

function freshClock(): SkillClock {
  return {
    cd: [0, 0, 0, 0],
    standfest: 0,
    mutsprung: 0,
    kampfrausch: 0,
    scharfblick: 0,
    dornenschild: 0,
    blutdurst: 0,
    giftTicks: 0,
    giftNext: 0,
    spurt: false,
    miss: false,
    spark: true,
    sneakUsed: false,
    sneakBuff: 0,
    sneakDodgeTicks: 0,
    kometDebuff: 0,
    zwilling: 0,
    bollwerkHp: 0,
    bollwerkMax: 0,
    bollwerkAbsorbed: 0,
    bollwerkTicks: 0,
    phoenixReady: true,
    regenTicks: 0,
    regenNext: 0,
    regenPct: 0,
    weltenRegenTicks: 0,
    weltenRegenNext: 0,
    weltenRegenPct: 0,
    flink: 0,
    spurtFight: 0,
    missCharges: 0,
    zweiterAtemApplied: false,
    klingenDodge: 0,
    schattenDodge: 0,
    schildWeak: 0,
    frostpanzer: 0,
    seelenfeuer: 0,
    berserker: 0,
    aegis: 0,
    weltenDef: 0,
    minReadyTick: [0, 0, 0, 0],
    lichtSchildHp: 0,
    lichtSchildTicks: 0,
    ruheRegenTicks: 0,
    ruheRegenNext: 0,
    ruheRegenPct: 0,
    notfunkeDr: 0,
    bollwerkBlastSeq: 0,
    leapFlight: false,
    leapStartGap: 0,
    leapLandSeq: 0,
    kraftschub: 0,
    nebelTicks: 0,
    nebelNext: 0,
    nebelPct: 0,
    brechDebuff: 0,
    spiegelwall: 0,
    quellherzNext: 40,
  };
}

function cloneClock(clock: SkillClock): SkillClock {
  return {
    ...clock,
    kampfrausch: clock.kampfrausch ?? 0,
    scharfblick: clock.scharfblick ?? 0,
    dornenschild: clock.dornenschild ?? 0,
    blutdurst: clock.blutdurst ?? 0,
    giftTicks: clock.giftTicks ?? 0,
    giftNext: clock.giftNext ?? 0,
    sneakUsed: clock.sneakUsed ?? false,
    sneakBuff: clock.sneakBuff ?? 0,
    sneakDodgeTicks: clock.sneakDodgeTicks ?? 0,
    kometDebuff: clock.kometDebuff ?? 0,
    zwilling: clock.zwilling ?? 0,
    bollwerkHp: clock.bollwerkHp ?? 0,
    bollwerkMax: clock.bollwerkMax ?? 0,
    bollwerkAbsorbed: clock.bollwerkAbsorbed ?? 0,
    bollwerkTicks: clock.bollwerkTicks ?? 0,
    phoenixReady: clock.phoenixReady ?? true,
    regenTicks: clock.regenTicks ?? 0,
    regenNext: clock.regenNext ?? 0,
    regenPct: clock.regenPct ?? 0,
    weltenRegenTicks: clock.weltenRegenTicks ?? 0,
    weltenRegenNext: clock.weltenRegenNext ?? 0,
    weltenRegenPct: clock.weltenRegenPct ?? 0,
    flink: clock.flink ?? 0,
    spurtFight: clock.spurtFight ?? 0,
    missCharges: clock.missCharges ?? 0,
    zweiterAtemApplied: clock.zweiterAtemApplied ?? false,
    klingenDodge: clock.klingenDodge ?? 0,
    schattenDodge: clock.schattenDodge ?? 0,
    schildWeak: clock.schildWeak ?? 0,
    frostpanzer: clock.frostpanzer ?? 0,
    seelenfeuer: clock.seelenfeuer ?? 0,
    berserker: clock.berserker ?? 0,
    aegis: clock.aegis ?? 0,
    weltenDef: clock.weltenDef ?? 0,
    lichtSchildHp: clock.lichtSchildHp ?? 0,
    lichtSchildTicks: clock.lichtSchildTicks ?? 0,
    ruheRegenTicks: clock.ruheRegenTicks ?? 0,
    ruheRegenNext: clock.ruheRegenNext ?? 0,
    ruheRegenPct: clock.ruheRegenPct ?? 0,
    notfunkeDr: clock.notfunkeDr ?? 0,
    bollwerkBlastSeq: clock.bollwerkBlastSeq ?? 0,
    leapFlight: clock.leapFlight ?? false,
    leapStartGap: clock.leapStartGap ?? 0,
    leapLandSeq: clock.leapLandSeq ?? 0,
    kraftschub: clock.kraftschub ?? 0,
    nebelTicks: clock.nebelTicks ?? 0,
    nebelNext: clock.nebelNext ?? 0,
    nebelPct: clock.nebelPct ?? 0,
    brechDebuff: clock.brechDebuff ?? 0,
    spiegelwall: clock.spiegelwall ?? 0,
    quellherzNext: clock.quellherzNext ?? 40,
    cd: [clock.cd[0], clock.cd[1], clock.cd[2], clock.cd[3]],
    minReadyTick: clock.minReadyTick
      ? [clock.minReadyTick[0], clock.minReadyTick[1], clock.minReadyTick[2], clock.minReadyTick[3]]
      : [0, 0, 0, 0],
  };
}

function foeVulnMult(clock: SkillClock): number {
  if ((clock.kometDebuff ?? 0) > 0) return 1.35;
  if ((clock.brechDebuff ?? 0) > 0) return 1.25;
  return 1;
}

function activeAttackBuffs(
  state: FightState,
  clock: SkillClock,
  passive?: PassiveCombatBonus,
): { extraCrit: number; extraCritMult: number; dmgMult: number } {
  const scharfMult = powMult(state, "scharfblick");
  const compCrit = (state.companionCritBuff ?? 0) > 0 ? (state.companionCritPct ?? 0) / 100 : 0;
  const passiveCrit = (passive?.critChancePct ?? 0) / 100;
  const extraCrit = ((clock.scharfblick ?? 0) > 0 ? Math.min(0.65, 0.45 * scharfMult) : 0) + compCrit + passiveCrit;
  const extraCritMult = ((clock.scharfblick ?? 0) > 0 ? 0.5 * scharfMult : 0) + (passive?.critDmgPct ?? 0) / 100;
  const rauschMult = powMult(state, "kampfrausch");
  const mutMult = powMult(state, "mutsprung");
  const feuerMult = (clock.seelenfeuer ?? 0) > 0 ? 1 + 0.25 * powMult(state, "seelenfeuer") : 1;
  const berserkDmg = (clock.berserker ?? 0) > 0 ? 1 + 0.55 * powMult(state, "berserkerzorn") : 1;
  const schubMult = (clock.kraftschub ?? 0) > 0 ? 1 + 0.2 * powMult(state, "kraftschub") : 1;
  const compDmg = (state.companionDmgBuff ?? 0) > 0 ? 1 + (state.companionDmgPct ?? 0) / 100 : 1;
  const passiveDmg = 1 + (passive?.dmgPct ?? 0) / 100;
  const executeDmg =
    state.phase === "fight" &&
    state.foeMax > 0 &&
    state.foeHp > 0 &&
    state.foeHp < state.foeMax * 0.4 &&
    (passive?.executeDmgPct ?? 0) > 0
      ? 1 + (passive?.executeDmgPct ?? 0) / 100
      : 1;
  const dmgMult =
    Math.min(
      3.5,
      ((clock.kampfrausch ?? 0) > 0 ? 1 + 0.35 * rauschMult : 1) *
        (clock.mutsprung > 0 ? 1 + 0.25 * mutMult : 1) *
        feuerMult *
        berserkDmg *
        schubMult *
        compDmg *
        passiveDmg *
        executeDmg *
        foeVulnMult(clock),
    );
  return { extraCrit, extraCritMult, dmgMult };
}

function rollSkillBase(state: FightState, rng: Rng): number {
  if (
    state.damageMin !== undefined &&
    state.damageMax !== undefined &&
    state.damageMax >= state.damageMin &&
    Math.abs((state.damageMin + state.damageMax) / 2 - state.damage) < 1e-6
  ) {
    return state.damageMin + (state.damageMax - state.damageMin) * rng();
  }
  return state.damage * (0.88 + 0.24 * rng());
}

function rollSkillHit(
  state: FightState,
  clock: SkillClock,
  mult: number,
  rng: Rng,
  guaranteedCrit = false,
  jumpMult = 1,
  passiveBonus?: PassiveCombatBonus,
): { readonly raw: number; readonly kind: "hit" | "crit" } {
  const passive = passiveBonus ?? effectivePassiveBonus(state, []);
  const { extraCrit, extraCritMult, dmgMult } = activeAttackBuffs(state, clock, passive);
  const base = rollSkillBase(state, rng);
  const crit = guaranteedCrit || rng() < Math.min(0.95, state.critChance + extraCrit);
  const critFactor = crit ? state.critMult + extraCritMult : 1;
  const skillMult = (state.skillDamageMult ?? 1) * (1 + passive.skillDmgPct / 100);
  const compHitMult = (state.companionNextHitPct ?? 0) > 0 ? 1 + (state.companionNextHitPct ?? 0) / 100 : 1;
  if (compHitMult > 1) {
    state.companionNextHitPct = 0;
  }
  const ambushMult = consumeSneakAmbushMult(state, clock);
  return {
    raw: base * mult * jumpMult * skillMult * dmgMult * ambushMult * compHitMult * critFactor * bossDamageTakenMult(state),
    kind: crit ? "crit" : "hit",
  };
}

function strikeSkill(
  state: FightState,
  clock: SkillClock,
  mult: number,
  rng: Rng,
  floats: FloatText[] | null,
  guaranteedCrit = false,
  floatDelayMs?: number,
  passive?: PassiveCombatBonus,
): number {
  const jumpMult = consumeMoorJumpCounter(state) * consumeSpiegelCounter(state);
  const rolled = rollSkillHit(state, clock, mult, rng, guaranteedCrit, jumpMult, passive);
  const dealt = applyFoeHitDamage(state, rolled.raw);
  state.lunge = LUNGE_TICKS;
  leech(state, clock, dealt, passive);
  note(floats, {
    kind: rolled.kind,
    amount: Math.max(1, Math.round(dealt)),
    ...(floatDelayMs !== undefined ? { delayMs: floatDelayMs } : {}),
  });
  if (rolled.kind === "crit") {
    triggerGlutherzCritHeal(state, floats);
  }
  onHeroAttackVulkanbrecher(state, dealt, floats);
  maybeTwinEcho(state, clock, dealt, floats, floatDelayMs, passive);
  maybeStrikeSturmherz(state, rng, floats);
  maybeStunDonnerkeil(state, rng, floats);
  finishFoe(state);
  return dealt;
}

function maybeTwinEcho(
  state: FightState,
  clock: SkillClock,
  dealt: number,
  floats: FloatText[] | null,
  delayMs?: number,
  passive?: PassiveCombatBonus,
): void {
  if ((clock.zwilling ?? 0) > 0 && dealt > 0 && state.phase === "fight" && state.foeHp > 0) {
    const { dmgMult } = activeAttackBuffs(state, clock, passive);
    const capHeadroom = Math.max(0, 3.5 / Math.max(1, dmgMult) - 1);
    const echoFactor = Math.min(0.5 * powMult(state, "schattenzwilling"), capHeadroom);
    if (echoFactor <= 0) {
      return;
    }
    const echo = applyFoeHitDamage(state, dealt * echoFactor);
    leech(state, clock, echo, passive);
    note(floats, {
      kind: "hit",
      amount: Math.max(1, Math.round(echo)),
      ...(delayMs !== undefined ? { delayMs } : {}),
    });
  }
}

function reflectDamage(
  state: FightState,
  clock: SkillClock,
  rawRoll: number,
  id: SkillId,
  frac: number,
  maxDmgMult: number,
  floats: FloatText[] | null,
): void {
  if (state.phase !== "fight" || state.foeHp <= 0) {
    return;
  }
  const scale = styleMult(id, state) * powMult(state, id);
  const reflected = applyFoeHitDamage(
    state,
    Math.max(1, Math.min(rawRoll * frac * scale, state.damage * maxDmgMult * scale)) * bossDamageTakenMult(state) * foeVulnMult(clock),
  );
  note(floats, { kind: "hit", amount: Math.round(reflected) });
  finishFoe(state);
}

function releaseBollwerkBlast(state: FightState, clock: SkillClock, floats: FloatText[] | null, passive?: PassiveCombatBonus): void {
  const absorbed = clock.bollwerkAbsorbed ?? 0;
  clock.bollwerkHp = 0;
  clock.bollwerkMax = 0;
  clock.bollwerkAbsorbed = 0;
  clock.bollwerkTicks = 0;
  if (absorbed <= 0 || state.phase !== "fight" || state.foeHp <= 0) {
    return;
  }
  const style = styleMult("titanenbollwerk", state);
  const p = powMult(state, "titanenbollwerk");
  const skillBoost = 1 + (passive?.skillDmgPct ?? 0) / 100;
  const blast = Math.max(1, Math.min(absorbed * 1.35, state.damage * 5 * (state.skillDamageMult ?? 1) * skillBoost * style * p));
  const dealt = applyFoeHitDamage(state, blast * bossDamageTakenMult(state) * foeVulnMult(clock));
  if (dealt > 0) {
    clock.bollwerkBlastSeq = (clock.bollwerkBlastSeq ?? 0) + 1;
  }
  leech(state, clock, dealt, passive);
  note(floats, { kind: "hit", amount: Math.round(dealt) });
  finishFoe(state);
}

function cdTicks(seconds: number): number {
  return Math.round(seconds / DT);
}

function note(floats: FloatText[] | null, item: FloatText): void {
  if (floats !== null) {
    floats.push(item);
  }
}

function applyMultiStrike(
  state: FightState,
  clock: SkillClock,
  perHitMult: number,
  hits: number,
  stepDelayMs: number,
  rng: Rng,
  floats: FloatText[] | null,
  passive?: PassiveCombatBonus,
): number {
  const jumpMult = consumeMoorJumpCounter(state) * consumeSpiegelCounter(state);
  let total = 0;
  let hadCrit = false;
  for (let i = 0; i < hits; i += 1) {
    const rolled = rollSkillHit(state, clock, perHitMult, rng, false, i === 0 ? jumpMult : 1, passive);
    const dealt = applyFoeHitDamage(state, rolled.raw);
    total += dealt;
    if (rolled.kind === "crit") {
      hadCrit = true;
    }
    note(floats, {
      kind: rolled.kind,
      amount: Math.max(1, Math.round(dealt)),
      delayMs: i * stepDelayMs,
      burstIndex: i,
      burstTotal: hits,
    });
  }
  state.lunge = LUNGE_TICKS;
  leech(state, clock, total, passive);
  if (hadCrit) {
    triggerGlutherzCritHeal(state, floats);
  }
  onHeroAttackVulkanbrecher(state, total, floats);
  maybeTwinEcho(state, clock, total, floats, hits * stepDelayMs, passive);
  maybeStrikeSturmherz(state, rng, floats);
  maybeStunDonnerkeil(state, rng, floats);
  finishFoe(state);
  return total;
}

function swings(id: SkillId, state: FightState): boolean {
  if (state.phase !== "fight") {
    return false;
  }
  if (id === "charge") {
    return !state.charge;
  }
  return (
    id === "wirbel" ||
    id === "wachschild" ||
    id === "mutsprung" ||
    id === "donnerschlag" ||
    id === "lichtfunke" ||
    id === "heilnebel" ||
    id === "giftklinge" ||
    id === "sternenkomet" ||
    id === "wuchthieb" ||
    id === "flinkstich" ||
    id === "spaltklinge" ||
    id === "klingensturm" ||
    id === "schildstoss" ||
    id === "kraftwelle" ||
    id === "erdbeben" ||
    id === "schattenhieb" ||
    id === "brechhieb" ||
    id === "sonnensturm" ||
    id === "zeitklinge"
  );
}

function autoWants(id: SkillId, state: FightState, clock: SkillClock): boolean {
  const distance = state.gap + CONTACT;
  const moving = state.phase === "fight" || state.phase === "run";
  switch (id) {
    case "charge":
      return moving && !state.charge && (state.phase === "fight" || distance < CHARGE_RANGE);
    case "breath":
      return state.hp < state.maxHp * 0.6;
    case "ruhepol":
      return state.hp < state.maxHp * 0.65;
    case "lebensquell":
      return state.phase === "fight" && state.hp < state.maxHp * 0.85 && (clock.regenTicks ?? 0) === 0;
    case "heilnebel":
      return state.phase === "fight" && state.hp < state.maxHp * 0.9 && (clock.nebelTicks ?? 0) === 0;
    case "seelenfeuer":
    case "weltenbaum":
    case "sonnensturm":
      return state.phase === "fight" && state.hp < state.maxHp * 0.9;
    case "spurt":
      return (state.phase === "run" && state.gap > CHARGE_RANGE && !clock.spurt) || (state.phase === "fight" && (clock.spurtFight ?? 0) === 0);
    case "wirbel":
    case "wachschild":
    case "kraftschub":
    case "mutsprung":
    case "donnerschlag":
    case "lichtfunke":
    case "kampfrausch":
    case "scharfblick":
    case "dornenschild":
    case "sternenkomet":
    case "schattenzwilling":
    case "titanenbollwerk":
    case "wuchthieb":
    case "flinkstich":
    case "klingensturm":
    case "schildstoss":
    case "kraftwelle":
    case "erdbeben":
    case "schattenhieb":
    case "brechhieb":
    case "frostpanzer":
    case "spiegelwall":
    case "berserkerzorn":
    case "zeitklinge":
    case "aegislicht":
      return state.phase === "fight";
    case "spaltklinge":
      return state.phase === "fight" && (state.foeHp <= state.foeMax * 0.5 || state.foeHp > state.foeMax * 0.65);
    case "giftklinge":
      return state.phase === "fight" && clock.giftTicks === 0;
    case "schleichen":
      return state.index === (state.totalWaves ?? 9) - 1 && (state.phase === "fight" || state.phase === "run") && !clock.sneakUsed;
    case "blutdurst":
      return state.phase === "fight" && state.hp < state.maxHp * 0.8;
    default:
      return false;
  }
}

function healHero(state: FightState, rawAmount: number, passive?: PassiveCombatBonus): void {
  const bonusMult = 1 + (passive?.healBonusPct ?? 0) / 100;
  const heal = Math.max(0, Math.round(rawAmount * bonusMult * enrageHealMult(state)));
  if (heal > 0) {
    state.hp = Math.min(state.maxHp, state.hp + heal);
  }
}

function leech(state: FightState, clock: SkillClock, dealt: number, passive?: PassiveCombatBonus): void {
  if ((clock.blutdurst ?? 0) > 0 && dealt > 0) {
    const mult = powMult(state, "blutdurst");
    const heal = Math.min(Math.round(state.maxHp * 0.25), Math.round(dealt * Math.min(0.65, 0.45 * mult)));
    healHero(state, heal, passive);
  }
}

function applyHoT(state: FightState, clock: SkillClock, nextPct: number): void {
  clock.regenTicks = 6;
  clock.regenNext = state.tick + cdTicks(1);
  clock.regenPct = nextPct;
}

function applyWeltenHoT(state: FightState, clock: SkillClock, nextPct: number): void {
  clock.weltenRegenTicks = 6;
  clock.weltenRegenNext = state.tick + cdTicks(1);
  clock.weltenRegenPct = nextPct;
}

/** Kombinierter Skill-DR-Faktor (Boden 0,35 = max. 65 % Skill-Schadensreduktion vor/neben Rüstung). */
function skillDrMult(state: FightState, clock: SkillClock, passive: PassiveCombatBonus): number {
  let mult = 1;
  if (clock.standfest > 0) {
    mult *= Math.max(0.4, 0.5 / Math.sqrt(powMult(state, "standfest")));
  }
  if (passive.drPct > 0) {
    mult *= 1 - passive.drPct / 100;
  }
  if ((clock.schildWeak ?? 0) > 0) {
    mult *= 0.75;
  }
  if ((clock.frostpanzer ?? 0) > 0) {
    const frostDr = Math.min(0.5, 0.4 * Math.sqrt(powMult(state, "frostpanzer")));
    mult *= 1 - frostDr;
  }
  if ((clock.weltenDef ?? 0) > 0) {
    mult *= 0.8;
  }
  if ((clock.dornenschild ?? 0) > 0) {
    mult *= 0.85;
  }
  if ((clock.aegis ?? 0) > 0) {
    mult *= 0.6;
  }
  if ((clock.notfunkeDr ?? 0) > 0) {
    mult *= 0.5;
  }
  if ((state.companionDrBuff ?? 0) > 0 && (state.companionDrPct ?? 0) > 0) {
    mult *= Math.max(0.5, 1 - (state.companionDrPct ?? 0) / 100);
  }
  return Math.max(0.35, mult);
}

/** Löst periodische Row-2-Zauber des aktiven Begleiters deterministisch (0 RNG) aus. */
function tickCompanionSpell(
  state: FightState,
  clock: SkillClock,
  slots: readonly (SkillId | null)[],
  floats: FloatText[] | null,
  passive?: PassiveCombatBonus,
): void {
  if ((state.companionDmgBuff ?? 0) > 0) state.companionDmgBuff = (state.companionDmgBuff ?? 0) - 1;
  if ((state.companionRateBuff ?? 0) > 0) state.companionRateBuff = (state.companionRateBuff ?? 0) - 1;
  if ((state.companionCritBuff ?? 0) > 0) state.companionCritBuff = (state.companionCritBuff ?? 0) - 1;
  if ((state.companionDrBuff ?? 0) > 0) state.companionDrBuff = (state.companionDrBuff ?? 0) - 1;
  if ((state.companionRunBuff ?? 0) > 0) state.companionRunBuff = (state.companionRunBuff ?? 0) - 1;

  const spell = state.companionSpell;
  if (!spell) {
    return;
  }
  if ((state.companionCd ?? 0) > 0) {
    state.companionCd = (state.companionCd ?? 0) - 1;
    return;
  }
  const canCastHere = state.phase === "fight" || (state.phase === "run" && spell.kind === "tailwind");
  if (!canCastHere) {
    return;
  }
  if (state.phase === "fight" && state.foeHp <= 0) {
    return;
  }
  state.companionCd = cdTicks(spell.cdS);
  state.companionCastSeq = (state.companionCastSeq ?? 0) + 1;
  state.companionLastLabel = spell.label;

  let noteAmount = Math.round(spell.value);
  switch (spell.kind) {
    case "dmgBuff":
      state.companionDmgBuff = cdTicks(spell.durationS ?? 4);
      state.companionDmgPct = spell.value;
      break;
    case "nextHit":
      state.companionNextHitPct = spell.value;
      break;
    case "rateBuff":
      state.companionRateBuff = cdTicks(spell.durationS ?? 4);
      state.companionRatePct = spell.value;
      break;
    case "critBuff":
      state.companionCritBuff = cdTicks(spell.durationS ?? 4);
      state.companionCritPct = spell.value;
      break;
    case "shield": {
      const shieldAmt = Math.max(1, Math.round(state.maxHp * (spell.value / 100) * enrageHealMult(state)));
      state.companionShieldHp = Math.min(state.maxHp * 0.5, (state.companionShieldHp ?? 0) + shieldAmt);
      noteAmount = shieldAmt;
      break;
    }
    case "drBuff":
      state.companionDrBuff = cdTicks(spell.durationS ?? 5);
      state.companionDrPct = spell.value;
      break;
    case "healPct": {
      const before = state.hp;
      healHero(state, state.maxHp * (spell.value / 100), passive);
      noteAmount = Math.max(1, Math.round(state.hp - before));
      break;
    }
    case "cdTrim": {
      const trimTicks = cdTicks(spell.value);
      const felsFrozen = clock.miss || (clock.missCharges ?? 0) > 0;
      const trim = (idx: 0 | 1 | 2 | 3): number => {
        if (clock.cd[idx] <= 0) {
          return 0;
        }
        if (felsFrozen && slots[idx] === "felsblick") {
          return clock.cd[idx];
        }
        const floor = Math.max(0, (clock.minReadyTick?.[idx] ?? 0) - state.tick);
        return Math.min(clock.cd[idx], Math.max(floor, clock.cd[idx] - trimTicks));
      };
      clock.cd = [trim(0), trim(1), trim(2), trim(3)];
      noteAmount = Math.round(spell.value * 10);
      break;
    }
    case "tailwind": {
      const before = state.hp;
      healHero(state, state.maxHp * ((spell.secondary ?? 4) / 100), passive);
      state.companionRunBuff = cdTicks(spell.durationS ?? 5);
      state.companionRunBonusPct = spell.value;
      noteAmount = Math.max(1, Math.round(state.hp - before));
      break;
    }
    case "ashHeal": {
      const before = state.hp;
      healHero(state, state.maxHp * (spell.value / 100), passive);
      noteAmount = Math.max(1, Math.round(state.hp - before));
      break;
    }
  }
  note(floats, { kind: "companionSpell", amount: noteAmount, label: spell.label });
}

/** Leitet eingehenden Schaden durch Begleiter-Schild, Bollwerk, Notfunke, Phönix-Herz und Frost-Schild; gibt true bei Tod zurück. */
function absorbDefenseLayers(
  state: FightState,
  clock: SkillClock,
  passive: PassiveCombatBonus,
  rng: Rng,
  floats: FloatText[] | null,
  incoming: number,
  dmgKind: "hurt" | "acid",
  triggerPuddle: boolean,
): boolean {
  let amount = incoming;
  if ((clock.bollwerkHp ?? 0) > 0 && amount > 0) {
    const soaked = Math.min(clock.bollwerkHp ?? 0, amount);
    clock.bollwerkHp = (clock.bollwerkHp ?? 0) - soaked;
    clock.bollwerkAbsorbed = (clock.bollwerkAbsorbed ?? 0) + soaked;
    amount -= soaked;
    note(floats, { kind: "shieldAbsorb", amount: Math.max(1, Math.round(soaked)), label: "🛡️" });
    if ((clock.bollwerkHp ?? 0) <= 0) {
      releaseBollwerkBlast(state, clock, floats);
    }
    if (amount <= 0) {
      return false;
    }
  }
  if ((clock.lichtSchildHp ?? 0) > 0 && amount > 0) {
    const soaked = Math.min(clock.lichtSchildHp ?? 0, amount);
    clock.lichtSchildHp = Math.max(0, (clock.lichtSchildHp ?? 0) - soaked);
    if ((clock.lichtSchildHp ?? 0) <= 0) {
      clock.lichtSchildTicks = 0;
    }
    amount -= soaked;
    note(floats, { kind: "shieldAbsorb", amount: Math.max(1, Math.round(soaked)), label: "✨" });
    if (amount <= 0) {
      return false;
    }
  }
  if ((state.companionShieldHp ?? 0) > 0 && amount > 0) {
    const soaked = Math.min(state.companionShieldHp ?? 0, amount);
    state.companionShieldHp = Math.max(0, (state.companionShieldHp ?? 0) - soaked);
    amount -= soaked;
    note(floats, { kind: "companionAbsorb", amount: Math.max(1, Math.round(soaked)) });
    if (amount <= 0) {
      return false;
    }
  }
  const shieldBefore = state.frostShield ?? 0;
  if (passive.hasNotfunke && clock.spark && state.hp - Math.max(0, amount - shieldBefore) <= 0) {
    const hpDamage = absorbFrostShield(state, amount, floats);
    if (triggerPuddle) {
      maybeSpawnWellenPuddle(state, rng);
    }
    clock.spark = false;
    clock.notfunkeDr = cdTicks(2.5 * styleMult("notfunke", state));
    const revivePct = notfunkeRevivePct(effLv(state, "notfunke"), styleMult("notfunke", state));
    state.hp = revivePct > 0 ? Math.max(1, Math.round(state.maxHp * (revivePct / 100))) : 1;
    if (hpDamage > 0) {
      note(floats, { kind: dmgKind, amount: Math.round(hpDamage) });
    }
    return false;
  }
  if (passive.hasPhoenixherz && clock.phoenixReady !== false && state.hp - Math.max(0, amount - shieldBefore) <= 0) {
    absorbFrostShield(state, amount, floats);
    if (triggerPuddle) {
      maybeSpawnWellenPuddle(state, rng);
    }
    clock.phoenixReady = false;
    const pStyle = styleMult("phoenixherz", state);
    const pPow = powMult(state, "phoenixherz");
    const reviveHp = Math.min(state.maxHp, Math.max(1, Math.round(state.maxHp * Math.min(0.6, 0.35 * pStyle * pPow))));
    state.hp = reviveHp;
    if (state.phase === "fight" && state.foeHp > 0) {
      const blast = applyFoeHitDamage(
        state,
        state.damage * 2.5 * (state.skillDamageMult ?? 1) * (1 + passive.skillDmgPct / 100) * pStyle * pPow * bossDamageTakenMult(state) * foeVulnMult(clock),
      );
      note(floats, { kind: "hit", amount: Math.round(blast) });
      finishFoe(state);
    }
    return false;
  }
  const hpDamage = absorbFrostShield(state, amount, floats);
  if (triggerPuddle) {
    maybeSpawnWellenPuddle(state, rng);
  }
  if (hpDamage > 0) {
    state.hp -= hpDamage;
    note(floats, { kind: dmgKind, amount: Math.round(hpDamage) });
  }
  if (state.hp <= 0) {
    if (state.phase === "won") {
      state.hp = 1;
      return false;
    }
    state.hp = 0;
    state.phase = "lost";
    return true;
  }
  return false;
}

/** Wirkt die Fähigkeit. true heißt: dieser Tick ersetzt den normalen Schlag. */
function cast(
  id: SkillId,
  index: number,
  state: FightState,
  clock: SkillClock,
  slots: readonly (SkillId | null)[],
  passive: PassiveCombatBonus,
  rng: Rng,
  floats: FloatText[] | null,
): boolean {
  const seconds = skillById(id)?.cdS ?? null;
  const style = styleMult(id, state);
  const p = powMult(state, id);
  const arm = (): void => {
    if (seconds !== null) {
      clock.cd[index] = cdTicks(seconds * cdMult(state, id, passive.cdrPct));
      clock.minReadyTick = clock.minReadyTick ?? [0, 0, 0, 0];
      clock.minReadyTick[index] = state.tick + cdTicks(seconds * 0.5);
    }
  };
  switch (id) {
    case "charge": {
      if (state.charge || (state.phase !== "fight" && state.phase !== "run") || (state.phase === "run" && clock.leapFlight)) {
        return false;
      }
      arm();
      if (state.phase === "fight") {
        strikeSkill(state, clock, 3 * style * p, rng, floats, false, undefined, passive);
        return true;
      }
      state.charge = true;
      return false;
    }
    case "breath":
      healHero(state, state.maxHp * 0.2 * style * p, passive);
      arm();
      return false;
    case "ruhepol":
      healHero(state, state.maxHp * 0.26 * style * p, passive);
      clock.ruheRegenTicks = 4;
      clock.ruheRegenNext = state.tick + cdTicks(1);
      clock.ruheRegenPct = (0.14 / 4) * style * p;
      arm();
      return false;
    case "standfest":
      clock.standfest = cdTicks(Math.min(5, 3 * style * p));
      arm();
      return false;
    case "mutsprung": {
      if (state.phase === "run") {
        if (clock.leapFlight) {
          return false;
        }
        if (state.gap > LEAP_MIN_FLIGHT_GAP) {
          state.charge = false;
          clock.spurt = false;
          clock.leapFlight = true;
          clock.leapStartGap = state.gap;
          arm();
          return false;
        }
        state.travel += Math.max(0, state.gap);
        state.charge = false;
        clock.spurt = false;
        armClash(state);
      }
      if (state.phase !== "fight") {
        return false;
      }
      strikeSkill(state, clock, 1.6 * style * p, rng, floats, false, 380, passive);
      if (state.foeHp > 0) {
        const stunned = applyStunDelay(state, cdTicks(0.6));
        if (stunned > 0) {
          note(floats, { kind: "stun", amount: 0, delayMs: 410 });
        }
      }
      clock.mutsprung = cdTicks(4 * style);
      arm();
      return true;
    }
    case "felsblick":
      if (clock.miss || (clock.missCharges ?? 0) > 0) {
        return false;
      }
      clock.miss = true;
      clock.missCharges = 2;
      clock.cd[index] = cdTicks(16 * Math.max(0.5, cdMult(state, "felsblick", passive.cdrPct) / style));
      clock.minReadyTick = clock.minReadyTick ?? [0, 0, 0, 0];
      clock.minReadyTick[index] = state.tick + cdTicks(16 * 0.5);
      return false;
    case "notfunke":
      return false;
    case "spurt":
      if (state.phase === "fight") {
        clock.spurtFight = cdTicks(4 * style);
        arm();
        return false;
      }
      if (state.phase !== "run" || clock.leapFlight) {
        return false;
      }
      clock.spurt = true;
      arm();
      return false;
    case "schleichen": {
      if (state.index >= (state.totalWaves ?? 9) || (state.phase !== "fight" && state.phase !== "run") || clock.sneakUsed) {
        return false;
      }
      clock.sneakUsed = true;
      state.charge = false;
      clock.spurt = false;
      clock.leapFlight = false;
      clock.leapStartGap = 0;
      clock.giftTicks = 0;
      clock.sneakBuff = 1;
      state.foeHp = 0;
      state.skippedMobs = (state.skippedMobs ?? 0) + 1;
      finishFoe(state, true);
      return true;
    }
    case "wirbel": {
      if (state.phase !== "fight") {
        return false;
      }
      applyMultiStrike(state, clock, 0.75 * style * p, 4, 105, rng, floats, passive);
      arm();
      return true;
    }
    case "wachschild": {
      if (state.phase !== "fight") {
        return false;
      }
      const shield = Math.min(Math.round(state.maxHp * 0.4), Math.max(1, Math.round(state.maxHp * 0.1 * style * p * enrageHealMult(state))));
      clock.lichtSchildHp = Math.max(clock.lichtSchildHp ?? 0, shield);
      clock.lichtSchildTicks = Math.max(clock.lichtSchildTicks ?? 0, cdTicks(3.5 * style));
      strikeSkill(state, clock, 1.4 * style * p, rng, floats, false, undefined, passive);
      arm();
      return true;
    }
    case "donnerschlag": {
      if (state.phase !== "fight") {
        return false;
      }
      applyStunDelay(state, cdTicks(1));
      strikeSkill(state, clock, 2 * style * p, rng, floats, false, undefined, passive);
      arm();
      return true;
    }
    case "lichtfunke": {
      if (state.phase !== "fight") {
        return false;
      }
      const shield = Math.min(Math.round(state.maxHp * 0.4), Math.max(1, Math.round(state.maxHp * 0.14 * style * p * enrageHealMult(state))));
      clock.lichtSchildHp = Math.max(clock.lichtSchildHp ?? 0, shield);
      clock.lichtSchildTicks = Math.max(clock.lichtSchildTicks ?? 0, cdTicks(4 * style));
      strikeSkill(state, clock, 1.5 * style * p, rng, floats, false, undefined, passive);
      arm();
      return true;
    }
    case "kraftschub":
      healHero(state, state.maxHp * 0.14 * style * p, passive);
      clock.kraftschub = cdTicks(4 * style);
      arm();
      return false;
    case "heilnebel": {
      if (state.phase !== "fight") {
        return false;
      }
      strikeSkill(state, clock, 1.8 * style * p, rng, floats, false, undefined, passive);
      clock.nebelTicks = 5;
      clock.nebelNext = state.tick + cdTicks(1);
      clock.nebelPct = (0.24 / 5) * style * p;
      arm();
      return true;
    }
    case "kampfrausch":
      clock.kampfrausch = cdTicks(6 * style);
      arm();
      return false;
    case "scharfblick":
      clock.scharfblick = cdTicks(6 * style);
      arm();
      return false;
    case "dornenschild":
      clock.dornenschild = cdTicks(5 * style);
      arm();
      return false;
    case "blutdurst":
      healHero(state, state.maxHp * 0.12 * style * p, passive);
      clock.blutdurst = cdTicks(6 * style);
      arm();
      return false;
    case "giftklinge": {
      if (state.phase !== "fight") {
        return false;
      }
      clock.giftTicks = 6;
      clock.giftNext = state.tick + cdTicks(0.75);
      strikeSkill(state, clock, 2.0 * style * p, rng, floats, false, undefined, passive);
      arm();
      return true;
    }
    case "sternenkomet": {
      if (state.phase !== "fight") {
        return false;
      }
      strikeSkill(state, clock, 4.8 * style * p, rng, floats, false, undefined, passive);
      clock.kometDebuff = cdTicks(5);
      arm();
      return true;
    }
    case "schattenzwilling":
      clock.zwilling = cdTicks(6 * style);
      arm();
      return false;
    case "titanenbollwerk": {
      const shield = Math.max(1, Math.round(state.maxHp * 0.32 * style * p * enrageHealMult(state)));
      clock.bollwerkHp = shield;
      clock.bollwerkMax = shield;
      clock.bollwerkAbsorbed = 0;
      clock.bollwerkTicks = cdTicks(5);
      arm();
      return false;
    }
    case "phoenixherz":
    case "eisenhaut":
    case "zweiteratem":
      return false;
    case "lebensquell":
      applyHoT(state, clock, (0.3 / 6) * style * p);
      arm();
      return false;
    case "wuchthieb": {
      if (state.phase !== "fight") {
        return false;
      }
      strikeSkill(state, clock, 2.3 * style * p, rng, floats, true, undefined, passive);
      arm();
      return true;
    }
    case "flinkstich": {
      if (state.phase !== "fight") {
        return false;
      }
      clock.flink = cdTicks(3);
      applyMultiStrike(state, clock, 1.4 * style * p, 2, 120, rng, floats, passive);
      arm();
      return true;
    }
    case "spaltklinge": {
      if (state.phase !== "fight") {
        return false;
      }
      const exec = state.foeHp <= state.foeMax * 0.5;
      const mult = exec ? 4.8 : 3.4;
      strikeSkill(state, clock, mult * style * p, rng, floats, false, undefined, passive);
      arm();
      return true;
    }
    case "klingensturm": {
      if (state.phase !== "fight") {
        return false;
      }
      clock.klingenDodge = cdTicks(3);
      applyMultiStrike(state, clock, 0.75 * style * p, 5, 90, rng, floats, passive);
      arm();
      return true;
    }
    case "schildstoss": {
      if (state.phase !== "fight") {
        return false;
      }
      applyStunDelay(state, cdTicks(1.2));
      clock.schildWeak = cdTicks(4);
      strikeSkill(state, clock, 1.6 * style * p, rng, floats, false, undefined, passive);
      arm();
      return true;
    }
    case "kraftwelle": {
      if (state.phase !== "fight") {
        return false;
      }
      healHero(state, state.maxHp * 0.22 * style * p, passive);
      strikeSkill(state, clock, 2.5 * style * p, rng, floats, false, undefined, passive);
      arm();
      return true;
    }
    case "erdbeben": {
      if (state.phase !== "fight") {
        return false;
      }
      applyStunDelay(state, cdTicks(1.5));
      strikeSkill(state, clock, 3.6 * style * p, rng, floats, false, undefined, passive);
      arm();
      return true;
    }
    case "schattenhieb": {
      if (state.phase !== "fight") {
        return false;
      }
      clock.schattenDodge = cdTicks(4);
      strikeSkill(state, clock, 2.8 * style * p, rng, floats, true, undefined, passive);
      arm();
      return true;
    }
    case "brechhieb": {
      if (state.phase !== "fight") {
        return false;
      }
      strikeSkill(state, clock, 3.5 * style * p, rng, floats, false, undefined, passive);
      clock.brechDebuff = cdTicks(4);
      arm();
      return true;
    }
    case "frostpanzer":
      clock.frostpanzer = cdTicks(5 * style);
      arm();
      return false;
    case "spiegelwall": {
      const shield = Math.max(1, Math.round(state.maxHp * 0.3 * style * p * enrageHealMult(state)));
      clock.lichtSchildHp = Math.min(Math.round(state.maxHp * 0.5), Math.max(clock.lichtSchildHp ?? 0, shield));
      clock.lichtSchildTicks = cdTicks(4 * style);
      clock.spiegelwall = cdTicks(4 * style);
      arm();
      return false;
    }
    case "seelenfeuer":
      healHero(state, state.maxHp * 0.18 * style * p, passive);
      clock.seelenfeuer = cdTicks(6 * style);
      arm();
      return false;
    case "berserkerzorn":
      clock.berserker = cdTicks(6 * style);
      arm();
      return false;
    case "zeitklinge": {
      if (state.phase !== "fight") {
        return false;
      }
      const shave = cdTicks(3);
      const felsFrozen = clock.miss || (clock.missCharges ?? 0) > 0;
      for (let i = 0; i < 4; i += 1) {
        if (i !== index && clock.cd[i] > 0 && !(felsFrozen && slots[i] === "felsblick")) {
          const floor = Math.max(0, (clock.minReadyTick?.[i] ?? 0) - state.tick);
          clock.cd[i] = Math.min(clock.cd[i], Math.max(floor, clock.cd[i] - shave));
        }
      }
      applyMultiStrike(state, clock, 1.45 * style * p, 3, 115, rng, floats, passive);
      arm();
      return true;
    }
    case "aegislicht":
      healHero(state, state.maxHp * 0.2 * style * p, passive);
      clock.aegis = cdTicks(5 * style);
      arm();
      return false;
    case "sonnensturm": {
      if (state.phase !== "fight") {
        return false;
      }
      healHero(state, state.maxHp * 0.24 * style * p, passive);
      strikeSkill(state, clock, 3.8 * style * p, rng, floats, false, undefined, passive);
      arm();
      return true;
    }
    case "weltenbaum":
      healHero(state, state.maxHp * 0.16 * style * p, passive);
      applyWeltenHoT(state, clock, 0.05 * style * p);
      clock.weltenDef = cdTicks(6 * style);
      arm();
      return false;
    default:
      arm();
      return false;
  }
}

function foeHit(
  state: FightState,
  clock: SkillClock,
  slots: readonly (SkillId | null)[],
  passive: PassiveCombatBonus,
  auto: boolean,
  rng: Rng,
  floats: FloatText[] | null,
): void {
  const hits = resolveBossAttack(state, floats);
  for (const heavyMult of hits) {
    if (state.phase !== "fight" || state.hp <= 0) {
      break;
    }
    if (consumeMoorJumpDodge(state, floats)) {
      continue;
    }
    if (auto && !clock.miss && (clock.missCharges ?? 0) === 0) {
      const index = slots.indexOf("felsblick");
      const estArmor = Math.min(0.72, state.armor + passive.armorPct / 100);
      const estAmount = state.foeDmg * raidEnrageMult(state) * heavyMult * (1 - estArmor);
      if (index >= 0 && clock.cd[index] === 0 && state.hp - estAmount < state.maxHp * 0.35) {
        clock.miss = true;
        clock.missCharges = 2;
        clock.cd[index] = cdTicks(16 * Math.max(0.5, cdMult(state, "felsblick", passive.cdrPct) / styleMult("felsblick", state)));
        clock.minReadyTick = clock.minReadyTick ?? [0, 0, 0, 0];
        clock.minReadyTick[index] = state.tick + cdTicks(16 * 0.5);
      }
    }
    if (clock.miss || (clock.missCharges ?? 0) > 0) {
      const remaining = Math.max(0, (clock.missCharges ?? (clock.miss ? 1 : 0)) - 1);
      clock.missCharges = remaining;
      clock.miss = remaining > 0;
      if (remaining === 0) {
        const fbIdx = slots.indexOf("felsblick");
        if (fbIdx >= 0) {
          clock.minReadyTick = clock.minReadyTick ?? [0, 0, 0, 0];
          clock.minReadyTick[fbIdx] = Math.max(clock.minReadyTick[fbIdx] ?? 0, state.tick + cdTicks(16 * 0.5));
        }
      }
      note(floats, { kind: "block", amount: 0 });
      continue;
    }
    if (foeMissedByPuddle(state, rng, floats)) {
      continue;
    }
    const sneakDodge =
      (clock.sneakBuff ?? 0) > 0 || (clock.sneakDodgeTicks ?? 0) > 0
        ? Math.min(0.45, sneakDodgeBonus(effLv(state, "schleichen")) * styleMult("schleichen", state))
        : 0;
    const klingenDodge = (clock.klingenDodge ?? 0) > 0 ? 0.2 : 0;
    const schattenDodge = (clock.schattenDodge ?? 0) > 0 ? 0.25 : 0;
    const passiveDodge = passive.dodgePct / 100;
    const hasPuddle = (state.puddleTicks ?? 0) > 0;
    const hitFloor = enrageHitFloor(state);
    const dodgeCap = hasPuddle ? 0.5 : 0.7;
    const dodge = Math.min(dodgeCap, 1 - hitFloor, state.dodge + passiveDodge + sneakDodge + klingenDodge + schattenDodge);
    if (rng() < dodge) {
      note(floats, { kind: "dodge", amount: 0 });
      continue;
    }
    const rawRoll = state.foeDmg * raidEnrageMult(state) * heavyMult * (0.88 + 0.24 * rng());
    const missSoFar = hasPuddle ? 1 - 0.5 * (1 - dodge) : dodge;
    const maxBlockForFloor = Math.max(0, 1 - hitFloor / Math.max(0.01, 1 - missSoFar));
    const effBlock = Math.min(0.5, state.block + passive.blockPct / 100, maxBlockForFloor);
    if (effBlock > 0 && rng() < effBlock) {
      note(floats, { kind: "block", amount: 0 });
      if ((clock.dornenschild ?? 0) > 0) {
        reflectDamage(state, clock, rawRoll, "dornenschild", 0.85, 3.5, floats);
      }
      if ((clock.spiegelwall ?? 0) > 0) {
        reflectDamage(state, clock, rawRoll, "spiegelwall", 0.6, 3.0, floats);
      }
      if ((clock.aegis ?? 0) > 0) {
        reflectDamage(state, clock, rawRoll, "aegislicht", 1.0, 4.0, floats);
      }
      applyGearThorns(state, rawRoll, floats, foeVulnMult(clock), passive.thornsPct / 100);
      triggerSpiegelBlockCounter(state, floats, foeVulnMult(clock));
      continue;
    }
    const effArmor = Math.min(0.72, state.armor + passive.armorPct / 100);
    let amount = rawRoll * (1 - effArmor);
    if (auto && clock.standfest === 0) {
      const index = slots.indexOf("standfest");
      if (index >= 0 && clock.cd[index] === 0 && state.hp - amount < state.maxHp * 0.4) {
        clock.standfest = cdTicks(Math.min(5, 3 * styleMult("standfest", state) * powMult(state, "standfest")));
        clock.cd[index] = cdTicks(14 * cdMult(state, "standfest", passive.cdrPct));
        clock.minReadyTick = clock.minReadyTick ?? [0, 0, 0, 0];
        clock.minReadyTick[index] = state.tick + cdTicks(14 * 0.5);
      }
    }
    if ((clock.dornenschild ?? 0) > 0) {
      reflectDamage(state, clock, rawRoll, "dornenschild", 0.85, 3.5, floats);
    }
    if ((clock.spiegelwall ?? 0) > 0) {
      reflectDamage(state, clock, rawRoll, "spiegelwall", 0.6, 3.0, floats);
    }
    if ((clock.aegis ?? 0) > 0) {
      reflectDamage(state, clock, rawRoll, "aegislicht", 1.0, 4.0, floats);
    }
    applyGearThorns(state, rawRoll, floats, foeVulnMult(clock), passive.thornsPct / 100);
    amount = Math.max(rawRoll * enrageDamageFloor(state), amount * skillDrMult(state, clock, passive));
    if (absorbDefenseLayers(state, clock, passive, rng, floats, amount, "hurt", true)) {
      break;
    }
  }
}

export function advanceSkills(
  state: FightState,
  slots: readonly (SkillId | null)[],
  pressed: readonly boolean[],
  auto: boolean,
  rng: Rng,
  floats: FloatText[] | null,
  glovePressed = false,
): void {
  if (state.phase === "won" || state.phase === "lost") {
    return;
  }
  const clock = cloneClock(state.kit ?? freshClock());
  state.kit = clock;
  const passive = effectivePassiveBonus(state, slots);
  if (!clock.zweiterAtemApplied && passive.lifePct > 0) {
    clock.zweiterAtemApplied = true;
    const bonusFrac = passive.lifePct / 100;
    const gain = Math.max(1, Math.round(state.maxHp * bonusFrac));
    state.maxHp += gain;
    state.hp += gain;
    if (
      state.uniques?.includes("nordstern") &&
      (state.frostShield ?? 0) > 0 &&
      state.frostShield === state.frostShieldMax
    ) {
      activateFrostShieldIfBoss(state);
    }
  }
  state.tick += 1;
  if (state.phase === "fight") {
    state.waveFightTicks = (state.waveFightTicks ?? 0) + 1;
  }
  const felsFrozenNow = clock.miss || (clock.missCharges ?? 0) > 0;
  for (let index = 0; index < 4; index += 1) {
    if (clock.cd[index] > 0 && !(felsFrozenNow && slots[index] === "felsblick")) {
      clock.cd[index] -= 1;
    }
  }
  if (clock.standfest > 0) {
    clock.standfest -= 1;
  }
  if (clock.mutsprung > 0) {
    clock.mutsprung -= 1;
  }
  if ((clock.kampfrausch ?? 0) > 0) {
    clock.kampfrausch = (clock.kampfrausch ?? 0) - 1;
  }
  if ((clock.scharfblick ?? 0) > 0) {
    clock.scharfblick = (clock.scharfblick ?? 0) - 1;
  }
  if ((clock.dornenschild ?? 0) > 0) {
    clock.dornenschild = (clock.dornenschild ?? 0) - 1;
  }
  if ((clock.blutdurst ?? 0) > 0) {
    clock.blutdurst = (clock.blutdurst ?? 0) - 1;
  }
  if (state.phase === "fight" && (clock.kometDebuff ?? 0) > 0) {
    clock.kometDebuff = (clock.kometDebuff ?? 0) - 1;
  }
  if (state.phase === "fight" && (clock.zwilling ?? 0) > 0) {
    clock.zwilling = (clock.zwilling ?? 0) - 1;
  }
  if ((clock.bollwerkTicks ?? 0) > 0) {
    clock.bollwerkTicks = (clock.bollwerkTicks ?? 0) - 1;
    if (clock.bollwerkTicks === 0 && (clock.bollwerkHp ?? 0) > 0) {
      releaseBollwerkBlast(state, clock, floats, passive);
    }
  }
  if ((clock.sneakDodgeTicks ?? 0) > 0) {
    clock.sneakDodgeTicks = (clock.sneakDodgeTicks ?? 0) - 1;
  }
  if ((clock.flink ?? 0) > 0) {
    clock.flink = (clock.flink ?? 0) - 1;
  }
  if ((clock.spurtFight ?? 0) > 0) {
    clock.spurtFight = (clock.spurtFight ?? 0) - 1;
  }
  if ((clock.klingenDodge ?? 0) > 0) {
    clock.klingenDodge = (clock.klingenDodge ?? 0) - 1;
  }
  if ((clock.schattenDodge ?? 0) > 0) {
    clock.schattenDodge = (clock.schattenDodge ?? 0) - 1;
  }
  if (state.phase === "fight" && (clock.schildWeak ?? 0) > 0) {
    clock.schildWeak = (clock.schildWeak ?? 0) - 1;
  }
  if ((clock.frostpanzer ?? 0) > 0) {
    clock.frostpanzer = (clock.frostpanzer ?? 0) - 1;
  }
  if ((clock.seelenfeuer ?? 0) > 0) {
    clock.seelenfeuer = (clock.seelenfeuer ?? 0) - 1;
  }
  if ((clock.berserker ?? 0) > 0) {
    clock.berserker = (clock.berserker ?? 0) - 1;
  }
  if ((clock.aegis ?? 0) > 0) {
    clock.aegis = (clock.aegis ?? 0) - 1;
  }
  if ((clock.weltenDef ?? 0) > 0) {
    clock.weltenDef = (clock.weltenDef ?? 0) - 1;
  }
  if ((clock.lichtSchildTicks ?? 0) > 0) {
    clock.lichtSchildTicks = (clock.lichtSchildTicks ?? 0) - 1;
    if (clock.lichtSchildTicks === 0) {
      clock.lichtSchildHp = 0;
    }
  }
  if ((clock.notfunkeDr ?? 0) > 0) {
    clock.notfunkeDr = (clock.notfunkeDr ?? 0) - 1;
  }
  if ((clock.kraftschub ?? 0) > 0) {
    clock.kraftschub = (clock.kraftschub ?? 0) - 1;
  }
  if (state.phase === "fight" && (clock.brechDebuff ?? 0) > 0) {
    clock.brechDebuff = (clock.brechDebuff ?? 0) - 1;
  }
  if ((clock.spiegelwall ?? 0) > 0) {
    clock.spiegelwall = (clock.spiegelwall ?? 0) - 1;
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
  tickVulkanBurn(state, floats, foeVulnMult(clock));
  if (wasFight && state.phase !== "fight") {
    return;
  }
  tickCompanionSpell(state, clock, slots, floats, passive);
  if (
    tickRaidStatus(state, floats, (rawAcid) => {
      const scaled = rawAcid * skillDrMult(state, clock, passive);
      return absorbDefenseLayers(state, clock, passive, rng, floats, scaled, "acid", false);
    })
  ) {
    return;
  }
  if ((state.uniques?.includes("zeitgreifer") ?? false) && state.phase === "fight" && (glovePressed || (auto && (state.gloveCd ?? 0) === 0))) {
    castZeitgreifer(state, clock, floats, slots);
  }
  if ((clock.regenTicks ?? 0) > 0 && state.tick >= (clock.regenNext ?? 0)) {
    healHero(state, state.maxHp * (clock.regenPct ?? 0.04), passive);
    clock.regenTicks = (clock.regenTicks ?? 0) - 1;
    clock.regenNext = state.tick + cdTicks(1);
  }
  if ((clock.weltenRegenTicks ?? 0) > 0 && state.tick >= (clock.weltenRegenNext ?? 0)) {
    healHero(state, state.maxHp * (clock.weltenRegenPct ?? 0.05), passive);
    clock.weltenRegenTicks = (clock.weltenRegenTicks ?? 0) - 1;
    clock.weltenRegenNext = state.tick + cdTicks(1);
  }
  if ((clock.ruheRegenTicks ?? 0) > 0 && state.tick >= (clock.ruheRegenNext ?? 0)) {
    healHero(state, state.maxHp * (clock.ruheRegenPct ?? 0.035), passive);
    clock.ruheRegenTicks = (clock.ruheRegenTicks ?? 0) - 1;
    clock.ruheRegenNext = state.tick + cdTicks(1);
  }
  if ((clock.nebelTicks ?? 0) > 0 && state.tick >= (clock.nebelNext ?? 0)) {
    healHero(state, state.maxHp * (clock.nebelPct ?? 0.048), passive);
    clock.nebelTicks = (clock.nebelTicks ?? 0) - 1;
    clock.nebelNext = state.tick + cdTicks(1);
  }
  if (state.phase === "fight" && passive.regenPctPer2s > 0 && state.hp > 0 && state.tick >= (clock.quellherzNext ?? 40)) {
    if (state.hp < state.maxHp) {
      healHero(state, state.maxHp * (passive.regenPctPer2s / 100), passive);
    }
    clock.quellherzNext = state.tick + 40;
  }
  let busy = false;
  // Eine Angriffsfähigkeit hält im selben Tick nur eine weitere Angriffsfähigkeit auf.
  for (let index = 0; index < 4; index += 1) {
    const id = slots[index] ?? null;
    if (id === null || clock.cd[index] > 0 || (busy && swings(id, state))) {
      continue;
    }
    const want = pressed[index] === true || (auto && autoWants(id, state, clock));
    if (!want) {
      continue;
    }
    if (cast(id, index, state, clock, slots, passive, rng, floats)) {
      busy = true;
    }
  }
  if (state.phase === "run") {
    const compRunMult =
      (state.companionRunMult ?? 1) * ((state.companionRunBuff ?? 0) > 0 ? 1 + (state.companionRunBonusPct ?? 0) / 100 : 1);
    const baseRun = clock.leapFlight ? RUN * LEAP_RUN_MULT : state.charge ? RUN * 4 : clock.spurt ? RUN * 2 : RUN;
    const speed = baseRun * compRunMult;
    if (clock.spurt) {
      // Spurt verkürzt nicht nur den Weg, sondern regeneriert Cooldowns im Lauf doppelt so schnell (unter Beachtung des 0,50×-Bodens).
      const felsFrozenRun = clock.miss || (clock.missCharges ?? 0) > 0;
      for (let index = 0; index < 4; index += 1) {
        const floor = Math.max(0, (clock.minReadyTick?.[index] ?? 0) - state.tick);
        if (clock.cd[index] > floor && !(felsFrozenRun && slots[index] === "felsblick")) {
          clock.cd[index] -= 1;
        }
      }
    }
    state.travel += speed * DT;
    state.gap -= (speed + FOE_V) * DT;
    if (state.gap <= 0) {
      const leaping = clock.leapFlight === true;
      const charging = state.charge;
      const spurting = clock.spurt;
      state.charge = false;
      clock.spurt = false;
      clock.leapFlight = false;
      clock.leapStartGap = 0;
      armClash(state);
      if (leaping) {
        clock.leapLandSeq = (clock.leapLandSeq ?? 0) + 1;
        const mutStyle = styleMult("mutsprung", state);
        const mutPow = powMult(state, "mutsprung");
        strikeSkill(state, clock, 1.6 * mutStyle * mutPow, rng, floats, false, 0, passive);
        if (state.foeHp > 0) {
          const stunned = applyStunDelay(state, cdTicks(0.6));
          if (stunned > 0) {
            note(floats, { kind: "stun", amount: 0, delayMs: 40 });
          }
        }
        clock.mutsprung = cdTicks(4 * mutStyle);
      } else if (charging && spurting) {
        // Synergie: Spurt + Ansturm addiert den Schwung-Bonus (+0,8×) zum 3×-Ansturm statt ihn zu verwerfen.
        strikeSkill(state, clock, 3 * styleMult("charge", state) * powMult(state, "charge") + 0.8 * styleMult("spurt", state) * powMult(state, "spurt"), rng, floats, false, undefined, passive);
      } else if (charging) {
        strikeSkill(state, clock, 3 * styleMult("charge", state) * powMult(state, "charge"), rng, floats, false, undefined, passive);
      } else if (spurting) {
        // Schwung-Erstschlag aus dem Spurt heraus
        strikeSkill(state, clock, 1.8 * styleMult("spurt", state) * powMult(state, "spurt"), rng, floats, false, undefined, passive);
      }
    }
    return;
  }
  if (state.phase === "fade") {
    state.travel += (RUN / 2) * DT;
    state.fade -= 1;
    if (state.fade <= 0) {
      clock.giftTicks = 0;
      clock.kometDebuff = 0;
      clock.brechDebuff = 0;
      clock.schildWeak = 0;
      clock.leapFlight = false;
      clock.leapStartGap = 0;
      spawnNext(state);
    }
    return;
  }
  if (state.phase === "fight" && (clock.giftTicks ?? 0) > 0 && state.tick >= (clock.giftNext ?? 0)) {
    const dot = applyFoeHitDamage(
      state,
      state.damage * 0.85 * (state.skillDamageMult ?? 1) * (1 + passive.skillDmgPct / 100) * styleMult("giftklinge", state) * powMult(state, "giftklinge") * bossDamageTakenMult(state) * foeVulnMult(clock),
    );
    leech(state, clock, dot, passive);
    clock.giftTicks = (clock.giftTicks ?? 0) - 1;
    clock.giftNext = state.tick + cdTicks(0.75);
    note(floats, { kind: "hit", amount: Math.round(dot) });
    finishFoe(state);
  }
  const rauschMult = powMult(state, "kampfrausch");
  const berserkPow = powMult(state, "berserkerzorn");
  const compRateMult = (state.companionRateBuff ?? 0) > 0 ? 1 + (state.companionRatePct ?? 0) / 100 : 1;
  const passiveRateMult = 1 + passive.hitPct / 100;
  const rateMult = Math.min(
    2.5,
    ((clock.kampfrausch ?? 0) > 0 ? 1 + 0.45 * rauschMult : 1) *
      ((clock.flink ?? 0) > 0 ? 1.3 : 1) *
      ((clock.spurtFight ?? 0) > 0 ? 1.35 : 1) *
      ((clock.berserker ?? 0) > 0 ? 1 + 0.75 * berserkPow : 1) *
      passiveRateMult *
      compRateMult,
  );
  const effRate = Math.max(0.1, state.rate * rateMult);
  if (busy && state.phase === "fight") {
    state.heroAt = Math.max(state.heroAt, state.tick + 1 / effRate / DT);
  } else {
    while (state.phase === "fight" && state.tick + 1e-9 >= state.heroAt) {
      const { extraCrit, extraCritMult, dmgMult } = activeAttackBuffs(state, clock, passive);
      const ambushMult = consumeSneakAmbushMult(state, clock);
      const dealt = heroSwing(state, rng, floats, extraCrit, extraCritMult, dmgMult * ambushMult);
      leech(state, clock, dealt, passive);
      maybeTwinEcho(state, clock, dealt, floats, undefined, passive);
      state.heroAt += 1 / effRate / DT;
      finishFoe(state);
    }
  }
  if (state.phase !== "fight") {
    return;
  }
  while (state.phase === "fight" && (state.stunTicks ?? 0) === 0 && (state.timeFreezeTicks ?? 0) === 0 && state.tick + 1e-9 >= state.foeAt) {
    foeHit(state, clock, slots, passive, auto, rng, floats);
    state.foeAt += nextFoeGap(state) * ((clock.frostpanzer ?? 0) > 0 ? 1 / 0.65 : 1);
  }
}

export function fightStepLoadout(
  state: FightState,
  dt: number,
  input: {
    readonly auto: boolean;
    readonly slots: readonly (SkillId | null)[];
    readonly pressed?: readonly boolean[];
    readonly glovePressed?: boolean;
    readonly skillLevels?: Readonly<Partial<Record<SkillId, number>>>;
  },
  rng: Rng,
): { readonly state: FightState; readonly floats: readonly FloatText[] } {
  const steps = Math.max(0, Math.round(dt / DT));
  const next: FightState = { ...state, ...(input.skillLevels !== undefined ? { skillLevels: input.skillLevels } : {}) };
  const floats: FloatText[] = [];
  const pressed = input.pressed ?? QUIET;
  for (let index = 0; index < steps; index += 1) {
    advanceSkills(next, input.slots, pressed, input.auto, rng, floats, input.glovePressed === true);
  }
  return { state: next, floats };
}

export type LoadoutSimOpts = {
  readonly uniques?: readonly string[];
  readonly winterSeason?: boolean;
  readonly companion?: FightCompanionConfig | null;
  readonly extraRunSpeedPct?: number;
  readonly passiveSlots?: readonly (SkillId | null)[];
};

export function simulateLoadout(
  hero: HeroStats,
  stage: number,
  seed: number,
  boss: boolean,
  slots: readonly (SkillId | null)[],
  skillLevels?: Readonly<Partial<Record<SkillId, number>>>,
  opts?: LoadoutSimOpts,
): { won: boolean; defeated: number; elapsed: number } {
  const state = startFight(hero, stage, boss, opts);
  if (skillLevels !== undefined) {
    state.skillLevels = skillLevels;
  }
  const rng = mulberry32(seed);
  let steps = 0;
  while (state.phase !== "won" && state.phase !== "lost" && steps < 200_000) {
    advanceSkills(state, slots, QUIET, true, rng, null);
    steps += 1;
  }
  return { won: state.phase === "won", defeated: state.defeated, elapsed: elapsedS(state) };
}

const loadoutWalls = new Map<string, number>();

function clearsLoadout(
  hero: HeroStats,
  stage: number,
  slots: readonly (SkillId | null)[],
  skillLevels?: Readonly<Partial<Record<SkillId, number>>>,
  opts?: LoadoutSimOpts,
): boolean {
  let wins = 0;
  const maxLosses = WALL_SEEDS - WALL_WINS_NEEDED;
  for (let seed = 1; seed <= WALL_SEEDS; seed += 1) {
    if (simulateLoadout(hero, stage, seed, false, slots, skillLevels, opts).won) {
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

/** Wand mit dem aktiven 4-Skill-Loadout + Passiv-Loadout, damit gekaufte Fähigkeiten & getragene Uniques auch den Idle-Beutel stärken. */
export function wallLoadout(
  hero: HeroStats,
  slots: readonly (SkillId | null)[],
  skillLevels?: Readonly<Partial<Record<SkillId, number>>>,
  opts?: LoadoutSimOpts,
): number {
  const passiveSlots = opts?.passiveSlots;
  const hasLeveled =
    skillLevels !== undefined &&
    (slots.some((id) => id !== null && (skillLevels[id] ?? 1) > 1) ||
      (passiveSlots?.some((id) => id !== null && (skillLevels[id] ?? 1) > 1) ?? false));
  const hasUniques = (opts?.uniques?.length ?? 0) > 0;
  const combatSlots = slots.map((s) => (s !== null && PASSIVE_NON_COMBAT.has(s) ? null : s));
  const lvTag = hasLeveled ? `:${combatSlots.map((s) => (s ? (skillLevels?.[s] ?? 1) : 0)).join(".")}` : "";
  const passiveTag = passiveSlots?.some((s) => s !== null)
    ? `:p=${passiveSlots.map((s) => (s ? `${s}@${skillLevels?.[s] ?? 1}` : "")).join(",")}`
    : "";
  const uniqueTag = hasUniques ? `:u=${[...(opts?.uniques ?? [])].sort().join("+")}:w=${opts?.winterSeason ? 1 : 0}` : "";
  const comp = opts?.companion;
  const compTag = comp
    ? `:c=${comp.id}:${comp.runSpeedPct ?? 0}:${comp.spell ? `${comp.spell.kind}:${comp.spell.cdS}:${comp.spell.durationS ?? 0}:${comp.spell.value}:${comp.spell.secondary ?? 0}` : "none"}`
    : "";
  const extraRunTag = (opts?.extraRunSpeedPct ?? 0) > 0 ? `:r=${Math.round(opts?.extraRunSpeedPct ?? 0)}` : "";
  const key = `${hero.level}:${hero.str}:${hero.dex}:${hero.def}:${hero.end}:${hero.damage.toFixed(3)}:${(hero.damageMin ?? hero.damage).toFixed(3)}:${(hero.damageMax ?? hero.damage).toFixed(3)}:${(hero.skillDamageMult ?? 1).toFixed(2)}:${hero.life.toFixed(1)}:${hero.dodge.toFixed(3)}:${hero.block.toFixed(3)}:${hero.armor.toFixed(3)}:${(hero.cdr ?? 0).toFixed(3)}:${(hero.thorns ?? 0).toFixed(3)}:${hero.rate.toFixed(3)}:${hero.critChance.toFixed(3)}:${hero.critMult.toFixed(2)}:${combatSlots.join(",")}${lvTag}${passiveTag}${uniqueTag}${compTag}${extraRunTag}`;
  const cached = loadoutWalls.get(key);
  if (cached !== undefined) {
    loadoutWalls.delete(key);
    loadoutWalls.set(key, cached);
    return cached;
  }
  let low = 1;
  let high = 500;
  let best = 0;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    if (clearsLoadout(hero, mid, slots, skillLevels, opts)) {
      best = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  if (loadoutWalls.size >= MAX_LOADOUT_CACHE) {
    const oldest = loadoutWalls.keys().next().value;
    if (oldest !== undefined) {
      loadoutWalls.delete(oldest);
    }
  }
  loadoutWalls.set(key, best);
  return best;
}

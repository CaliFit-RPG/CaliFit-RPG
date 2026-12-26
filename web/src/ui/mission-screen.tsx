import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { createPortal, lazy, Suspense } from "preact/compat";
import { dollVars } from "../bilderbuch/colors";
import { companionSvg, isFlyingCompanion } from "../bilderbuch/companions";
import { Portrait } from "../bilderbuch/figure";
import { heldHtml } from "../bilderbuch/figure-model";
import { itemArt } from "../bilderbuch/gear/art";
import { gearSlots } from "../bilderbuch/gear/wear";
import { projectPerson, type CharacterView, type CharmId, type GameEvent, type LookChoice, type PersonId } from "../engine";
import type { LootItem, LootSlot } from "../engine/types";
import { foeMarkup } from "../bilderbuch/foe-draw";
import { areaById, areaOfStage, isAreaBoss, monsterLevel, type Area } from "../game/areas";
import { BOSS_SKILL_META, type BossSkillId } from "../game/boss-skills";
import { bossUpcomingSkill, elapsedS, mulberry32, startFamilyBossFight, startFight, ZEITGREIFER_CD_TICKS, type FightCompanionConfig, type FightState, type FloatText } from "../game/fight";
import { FAMILY_BOSS_DURATION_S, familyBossById, type FamilyBossStatus } from "../game/family-boss";
import { fightStepLoadout, wallLoadout } from "../game/fight-skills";
import { mobDropSlotsForSeed, type MobDropPreview } from "../game/drops";
import {
  WINTER_MISSION_ID,
  WINTER_RAIN_DURATION_MS,
  WINTER_RAIN_KEY_THRESHOLD,
  WINTER_WIN_STARS,
  acceptedWinterRuns,
  activeEvents,
  isWinterMonth,
  winterEventStage,
  WINTER_BONUS_GOLD_PCT,
  WINTER_GIFT_GOLD_PCT,
  winterRainGold,
  winterRainKeyClaimedToday,
  winterRunsLeftToday,
  winterSurpriseForSeed,
  winterTreeProgress,
  type EventItemDef,
  type WinterSurpriseKind,
} from "../game/events";
import { LAUBWACHT_UNIQUE_ID, chosenAreaId, idleGoldAmount, idleOffer, idleSpan, isRaeuberwaldStage, wonStage } from "../game/idle";
import { AreaMap } from "./area-map";
import { areaArt } from "./area-art";
import { sceneTile, sceneTileByTheme } from "./area-scene";
import { heroStats, boostHero, payout } from "../game/hero";
import { activeBonus, activeEffectiveSkillLevels, activeUniqueIds, activeWeaponProfile, bossTrophy, idleLootFor, wornItems, wornPieces } from "../game/worn";
import { activeCompanionCombat, companionById, hasActiveCompanionAura, mergeCompanionAura, type CompanionId, type CompanionStage } from "../game/companions";
import { activeCharmCombat, combineCompanionAndCharmAura, settleCharms } from "../game/charms";
import { isSilvesterActive, silvesterEventStage, silvesterProgress } from "../game/silvester-event";
import { projectYearReview } from "../game/year-review";
const CharmBoxModal = lazy(() => import("./charm-box-modal").then((m) => ({ default: m.CharmBoxModal })));
const SilvesterEventModal = lazy(() => import("./silvester-event-modal").then((m) => ({ default: m.SilvesterEventModal })));
import type { AnyUniqueItem } from "../game/uniques";
import { bagAreaOnGo, canPick, missionPicks, missionPreview, offeredStage, pickInArea } from "./mission-choice";
import { projectGame } from "../game/project-game";
import { familyBossFigure, foeFigure, winterFoeFigure } from "./foe-figure";
import { portraitLook } from "./hero-screen-model";
import { Coin, CoinFlight, flightBetween, prefersStill, type Flight } from "./coin-flight";
import { DetailCard } from "./detail-card";
import { formatCompact } from "./format";
import { playCoin, playUniqueFanfare } from "./sound";
import { rayCrown } from "./reward-sheet-model";
import { foundGrid, foundGroupWord, foundLoot, itemWord, runIds } from "./mission-found-model";
import { IdleScene, Slime } from "./idle-scene";
import { durationSeconds, estimateMissionDifficulty, diagnoseMissionDefeat, foeLeftPercent, parallaxOffset, playStage, pouchSize, shownGold, trailFlags } from "./mission-screen-model";
import { combatActiveBuffs, hasActiveCombatShield, isFamilyBossDefeatedResult } from "./combat-hud-model";
import { skillSvg } from "../bilderbuch/skills";
import { loadoutOf, paidGold, passiveCombatBonus, passiveLoadoutOf, skillById, skillCdMult, totalGoldBonus, totalMagicFindBonus, type SkillId } from "../game/skills";
import { cryptoSeed } from "../game/random-seed";
import { sheetDoll } from "./sheet-model";
import {
  BollwerkBlastFx,
  BossBuffAuras,
  BossSkillFx,
  BossTelegraphBadge,
  CompanionAssistFx,
  computeLeapFlightPose,
  detectCastSkills,
  FamilyBossArenaFx,
  FoeSkillAuras,
  FoeStunFx,
  FrostShieldAura,
  FrostShieldShatterFx,
  GlutherzHealFx,
  HeroSkillAuras,
  LeapImpactFx,
  MULTI_STRIKE_COUNT,
  MoorJumpFx,
  MultiStrikeFx,
  pickHeroDollAnim,
  resolveHeroDollAnim,
  SKILL_FX_TARGET,
  SkillCastFx,
  SpiegelBashFx,
  SturmherzLightningFx,
  TimeFreezeAura,
  TimeFreezeWaveFx,
  VulkanWaveFx,
  WellenPuddleFx,
  type BossSkillCast,
  type HeroDollAnim,
  type SkillCast,
} from "./skill-fx";
import { FamilyBossModal } from "./family-boss-modal";
import { WinterEventModal } from "./winter-event-modal";
import { WinterGiftRain } from "./winter-gift-rain";
import "./mission.css";

const STEP = 0.05;
const BOSS_DEFEAT_HOLD_MS = 750;
const PENDING_WIN_STORAGE_PREFIX = "califit:pending-win:";

function deterministicDailySeed(key: string): number {
  let hash = 2166136261;
  for (let i = 0; i < key.length; i += 1) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) || 1;
}

function readStoredPendingWin(person: PersonId): PendingWin | null {
  try {
    const raw = window.localStorage.getItem(`${PENDING_WIN_STORAGE_PREFIX}${person}`);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as PendingWin & { person?: string };
    if (
      parsed &&
      parsed.person === person &&
      typeof parsed.stage === "number" &&
      typeof parsed.defeated === "number" &&
      typeof parsed.durationS === "number" &&
      typeof parsed.seed === "number"
    ) {
      return {
        stage: parsed.stage,
        defeated: parsed.defeated,
        durationS: parsed.durationS,
        seed: parsed.seed,
        winOnlyGold: parsed.winOnlyGold ?? 0,
        chestGold: parsed.chestGold ?? 0,
        chestItemCount: parsed.chestItemCount ?? 0,
        ...(parsed.missionId !== undefined ? { missionId: parsed.missionId } : {}),
      };
    }
  } catch {
    // ignore storage failures
  }
  return null;
}

function writeStoredPendingWin(person: PersonId, value: PendingWin | null): void {
  try {
    const key = `${PENDING_WIN_STORAGE_PREFIX}${person}`;
    if (value === null) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, JSON.stringify({ person, ...value }));
    }
  } catch {
    // ignore storage failures
  }
}

export type WinterRunSummary = {
  readonly caught: number;
  readonly bonusKey: boolean;
  readonly goldJackpot: boolean;
  readonly goldenSnowman: boolean;
  readonly stars: number;
};

export type MissionCommitResult = {
  readonly won: boolean;
  readonly winGold: number;
  readonly chest: number;
  readonly keyUsed: boolean;
  readonly trophy: AnyUniqueItem | EventItemDef | null;
  readonly winterSummary?: WinterRunSummary;
};

export function MissionScreen(props: {
  person: PersonId;
  look: LookChoice | null;
  events: readonly GameEvent[];
  day: string;
  view?: CharacterView;
  ringCharges?: number;
  familyBoss?: FamilyBossStatus;
  familyBossWinLoot?: LootItem | null;
  onDismissFamilyBossWinLoot?: () => void;
  openFamilyBossNonce?: number;
  onFamilyBossAttack?: (result: { bossId: string; weekKey: string; damage: number; durationS: number; goldDelta: number }) => Promise<boolean> | void;
  onClaimFamilyBoss50?: () => void;
  onClaimFamilyBossWin?: () => void;
  onMission: (result: {
    stage: number;
    won: boolean;
    defeated: number;
    durationS: number;
    goldDelta: number;
    keyUsed: boolean;
    seed: number;
    missionId?: string;
    winterRainCaught?: number;
    winterGoldenSnowman?: boolean;
  }) => Promise<MissionCommitResult | boolean | null> | void;
  onIdle: (result: { fromMs: number; toMs: number; goldDelta: number; stage: number }) => Promise<readonly LootItem[] | boolean | null> | void;
  onArea: (areaId: number) => void;
  onRingDrop?: (result: {
    stage: number;
    boss: boolean;
    seed: number;
    magicFindPercent: number;
    ilvl: number;
  }) => Promise<LootItem | null> | LootItem | null;
  onRingChargesSave?: (charges: number) => void;
  onClaimWinterTree?: () => void;
  onEquipCharm?: (charmId: CharmId | null) => Promise<boolean> | void;
  onCompleteSilvesterRockets?: (result: {
    stage: number;
    durationS: number;
    perfectCount: number;
    goodCount: number;
    puffCount: number;
    goldBonusHit: boolean;
  }) => Promise<{ goldDelta: number; sparks: number } | null>;
  onClaimSilvesterFireworks?: () => Promise<boolean> | void;
  onPourSilvesterOracle?: () => Promise<{ charmId: CharmId; goldDelta: number; keyDelta: 1 } | null>;
  onFightingChange?: (active: boolean) => void;
}) {
  const sport = useMemo(
    () => heroStats(props.view ?? projectPerson(props.person, props.events, props.day)),
    [props.view, props.events, props.person, props.day],
  );
  const bonus = useMemo(
    () => activeBonus({ events: props.events, personId: props.person, level: sport.level }),
    [props.events, props.person, sport.level],
  );
  const weaponProfile = useMemo(
    () => activeWeaponProfile({ events: props.events, personId: props.person, level: sport.level }),
    [props.events, props.person, sport.level],
  );
  const effSkillLevels = useMemo(
    () => activeEffectiveSkillLevels({ events: props.events, personId: props.person, level: sport.level }),
    [props.events, props.person, sport.level],
  );
  const wornUniques = useMemo(
    () => activeUniqueIds({ events: props.events, personId: props.person, level: sport.level }),
    [props.events, props.person, sport.level],
  );
  const winterSeason = isWinterMonth(props.day);
  const companion = useMemo(
    () => activeCompanionCombat(props.events, props.person, props.day, sport.level),
    [props.events, props.person, props.day, sport.level],
  );
  const charm = useMemo(() => activeCharmCombat(props.events, props.person), [props.events, props.person]);
  const combinedAura = useMemo(
    () => combineCompanionAndCharmAura(companion?.aura, charm?.aura),
    [companion, charm],
  );
  const hasShield = useMemo(
    () => wornItems(props.events, props.person, sport.level).nebenhand?.slot === "schild",
    [props.events, props.person, sport.level],
  );
  const effectiveBonus = useMemo(
    () => mergeCompanionAura(bonus, combinedAura, hasShield),
    [bonus, combinedAura, hasShield],
  );
  const charmRunPct = charm?.runSpeedPct ?? 0;
  const fightCompanionConfig = useMemo(
    () =>
      companion
        ? {
            id: companion.companionId,
            stage: companion.stage,
            runSpeedPct: companion.runSpeedPct,
            spell: companion.spell,
          }
        : null,
    [companion],
  );
  const hero = useMemo(
    () =>
      boostHero(sport, {
        ...effectiveBonus,
        weaponSpeed: weaponProfile.speedMult,
        weaponDamage: weaponProfile.damageMult,
        weaponSkillMult: weaponProfile.skillDamageMult,
        weaponFlat: weaponProfile.baseDamage,
        weaponMin: weaponProfile.baseMin,
        weaponMax: weaponProfile.baseMax,
      }),
    [sport, effectiveBonus, weaponProfile],
  );
  const game = useMemo(() => projectGame(props.events, props.person), [props.events, props.person]);
  const [picked, setPicked] = useState<number | null>(null);
  const [listId, setListId] = useState<number | null>(null);
  const offered = offeredStage(game.stage);
  const stage = playStage(offered, picked, null);
  const place = areaOfStage(stage);
  const [fight, setFight] = useState<FightState | null>(null);
  const [token, setToken] = useState(0);
  const [floats, setFloats] = useState<readonly Shown[]>([]);
  const [fx, setFx] = useState<FightFx>({
    foeHit: 0,
    foeCrit: 0,
    lastFoeCrit: false,
    foeStrike: 0,
    heroHurt: 0,
    heroDodge: 0,
    heroBlock: 0,
    heroHeal: 0,
    heroSkill: null,
    foeSkill: null,
    bossHeroFx: null,
    bossFoeFx: null,
    bossShake: 0,
    leapShake: 0,
    leapLand: 0,
    leapLandUntilTick: 0,
    lastShake: null,
    shakeUntilTick: 0,
    sturmLightning: 0,
    frostBreak: 0,
    timeFreeze: 0,
    moorJump: 0,
    vulkanWave: 0,
    spiegelBash: 0,
    glutherzHeal: 0,
    companionSpark: 0,
    familyBossFx: null,
    lootDrop: 0,
    multiStrike: null,
    heroWhirl: 0,
    heroLeap: 0,
    heroSmash: 0,
    heroDash: 0,
    heroGuard: 0,
    heroChannel: 0,
    bollwerkBlast: 0,
    dollAnim: null,
    dollAnimUntilTick: 0,
  });
  const [chestOpen, setChestOpen] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [pendingWin, setPendingWin] = useState<PendingWin | null>(null);
  const pendingWinRef = useRef<PendingWin | null>(null);
  pendingWinRef.current = pendingWin;
  const deferredPendingWin = useRef<PendingWin | null>(null);
  const [bossDying, setBossDying] = useState(false);
  const winHoldTimer = useRef<number | null>(null);
  const clearWinHold = () => {
    if (winHoldTimer.current !== null) {
      window.clearTimeout(winHoldTimer.current);
      winHoldTimer.current = null;
    }
  };
  const [mobDrops, setMobDrops] = useState<readonly (readonly MobDropPreview[])[]>(EMPTY_MOB_DROPS);
  const [lootWave, setLootWave] = useState<LootWave | null>(null);
  const [ringDrops, setRingDrops] = useState<readonly LootItem[]>([]);
  const [ringToast, setRingToast] = useState<LootItem | null>(null);
  const [reduced, setReduced] = useState(false);
  const reducedNow = useRef(reduced);
  reducedNow.current = reduced;
  const [nowMs, setNowMs] = useState(() => Date.now());
  const slots = useMemo(() => loadoutOf(props.events, props.person), [props.events, props.person]);
  const slotsNow = useRef(slots);
  slotsNow.current = slots;
  const passiveSlots = useMemo(() => passiveLoadoutOf(props.events, props.person, sport.level), [props.events, props.person, sport.level]);
  const passiveSlotsNow = useRef(passiveSlots);
  passiveSlotsNow.current = passiveSlots;
  const skillLevelsNow = useRef(effSkillLevels);
  skillLevelsNow.current = effSkillLevels;
  const gearGoldNow = useRef(bonus.gold + (combinedAura?.gold ?? 0));
  gearGoldNow.current = bonus.gold + (combinedAura?.gold ?? 0);
  const bonusMfNow = useRef(bonus.magicFind + (combinedAura?.magicFind ?? 0));
  bonusMfNow.current = bonus.magicFind + (combinedAura?.magicFind ?? 0);
  const heroLevelNow = useRef(sport.level);
  heroLevelNow.current = sport.level;
  const sportNow = useRef(sport);
  sportNow.current = sport;
  const bestWon = useMemo(() => wonStage(props.events, props.person), [props.events, props.person]);
  const bestWonNow = useRef(bestWon);
  bestWonNow.current = bestWon;
  const down = useRef([false, false, false, false]);
  const gloveDown = useRef(false);
  const ringChargesNow = useRef(props.ringCharges ?? 0);
  if (fight === null) {
    ringChargesNow.current = props.ringCharges ?? 0;
  }
  const recorded = useRef(false);
  const starting = useRef(false);
  const ringDropBusy = useRef(false);
  const fightSeedOverride = useRef<number | null>(null);
  const live = useRef<FightState | null>(null);
  const pushedHistoryToken = useRef<number | null>(null);
  const keys = useRef(game.keys);
  keys.current = game.keys;
  const winterRainClaimed = useMemo(
    () => winterRainKeyClaimedToday(props.events, props.person, props.day),
    [props.events, props.person, props.day],
  );
  const winterRainClaimedNow = useRef(winterRainClaimed);
  winterRainClaimedNow.current = winterRainClaimed;
  const winterRunsLeft = useMemo(
    () => winterRunsLeftToday(props.events, props.person, props.day),
    [props.events, props.person, props.day],
  );
  const familyBossNow = useRef(props.familyBoss);
  familyBossNow.current = props.familyBoss;
  const [rainPrompt, setRainPrompt] = useState<{ seed: number; durationMs: number; keyAvailable: boolean } | null>(null);
  const [goldenWave4, setGoldenWave4] = useState(false);
  const [winterSurpriseBanner, setWinterSurpriseBanner] = useState<string | null>(null);
  const rainActiveRef = useRef(false);
  const winterRunRef = useRef<{
    surprise: WinterSurpriseKind;
    goldenWave4: boolean;
    rainTriggered: boolean;
    rainCaught: number;
    goldenDefeated: boolean;
  }>({ surprise: "kakao", goldenWave4: false, rainTriggered: false, rainCaught: 0, goldenDefeated: false });
  const beforeIds = useRef<ReadonlySet<string>>(new Set());
  const doll = useMemo(() => sheetDoll(props.person, props.look), [props.person, props.look]);
  const pieces = useMemo(() => wornPieces(props.events, props.person, hero.level), [props.events, props.person, hero.level]);
  const figure = useMemo(
    () => heldHtml(props.person, "frisch", doll, pieces.length > 0 ? gearSlots(pieces, doll.sex, true) : undefined),
    [props.person, doll, pieces],
  );

  useEffect(() => {
    props.onFightingChange?.(fight !== null);
    return () => {
      props.onFightingChange?.(false);
    };
  }, [fight !== null, props.onFightingChange]);

  useEffect(() => {
    setReduced(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    const tick = () => setNowMs(Date.now());
    const timer = window.setInterval(tick, 30_000);
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", tick);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);

  useEffect(() => {
    if (winterSurpriseBanner === null) {
      return;
    }
    const timer = window.setTimeout(() => setWinterSurpriseBanner(null), 2_400);
    return () => window.clearTimeout(timer);
  }, [winterSurpriseBanner]);

  useEffect(() => {
    if (ringToast === null) {
      return;
    }
    const timer = window.setTimeout(() => setRingToast(null), 3_200);
    return () => window.clearTimeout(timer);
  }, [ringToast]);

  useEffect(() => {
    const restored = readStoredPendingWin(props.person);
    if (restored === null || fight !== null) {
      return;
    }
    if (restored.stage > offered) {
      writeStoredPendingWin(props.person, null);
      return;
    }
    beforeIds.current = runIds(props.events, props.person);
    const synthetic = startFight(hero, restored.stage, true, { uniques: wornUniques, winterSeason, ringCharges: ringChargesNow.current, companion: fightCompanionConfig, extraRunSpeedPct: charmRunPct, passiveSlots: passiveSlotsNow.current });
    synthetic.phase = "won";
    synthetic.defeated = restored.defeated;
    synthetic.index = synthetic.totalWaves ?? 9;
    live.current = synthetic;
    setFight(synthetic);
    setPendingWin(restored);
  }, [props.person]);

  useEffect(() => {
    const state = live.current;
    if (state === null || state.phase === "won" || state.phase === "lost") {
      return;
    }
    let stop = false;
    let frame = 0;
    void currentHooks().then((hooks) => {
      if (stop || live.current === null) {
        return;
      }
      const fightSeed = hooks.seed ?? fightSeedOverride.current ?? cryptoSeed();
      fightSeedOverride.current = null;
      const isWinterFight = state.eventId === WINTER_MISSION_ID;
      const surprise = winterSurpriseForSeed(fightSeed);
      winterRunRef.current = {
        surprise,
        goldenWave4: isWinterFight && surprise === "schneemann",
        rainTriggered: false,
        rainCaught: 0,
        goldenDefeated: false,
      };
      setGoldenWave4(isWinterFight && surprise === "schneemann");
      const rainDurationMs = Math.max(300, hooks.rainMs ?? WINTER_RAIN_DURATION_MS);
      const runDropItems =
        !isWinterFight && keys.current > 0
          ? mobDropSlotsForSeed({
              seed: fightSeed,
              boss: isAreaBoss(state.stage),
              magicFindPercent: totalMagicFindBonus(bonusMfNow.current, passiveSlotsNow.current, skillLevelsNow.current, sportNow.current),
              level: heroLevelNow.current,
              ilvl: Math.max(1, monsterLevel(state.stage)),
              waves: state.totalWaves,
            })
          : EMPTY_MOB_DROPS;
      setMobDrops(runDropItems);
      const rng = mulberry32(fightSeed);
      const scale = Math.min(40, Math.max(1, hooks.scale ?? 1));
      let acc = 0;
      let last = performance.now();
      const loop = (now: number) => {
      const current = live.current;
      if (current === null) {
        return;
      }
      if (hooks.paused() || rainActiveRef.current) {
        last = now;
        frame = requestAnimationFrame(loop);
        return;
      }
      acc += Math.max(0, Math.min(STEP, (now - last) / 1000)) * scale;
      last = now;
      let next = current;
      let born: FloatText[] = [];
      let steps = 0;
      while (acc >= STEP && steps < 8 && next.phase !== "won" && next.phase !== "lost") {
        const chosen = slotsNow.current;
        // Aktive Kämpfe sind immer manuell; Auto-Steuerung nur für deterministische Probe-Tests.
        const auto = import.meta.env.MODE === "probe" && !hooks.manual;
        const step = fightStepLoadout(
          next,
          STEP,
          { auto, slots: chosen, pressed: down.current, glovePressed: gloveDown.current, skillLevels: skillLevelsNow.current },
          rng,
        );
        down.current = [false, false, false, false];
        gloveDown.current = false;
        next = step.state;
        born = born.concat(step.floats);
        acc -= STEP;
        steps += 1;
      }
      if (stop) {
        return;
      }
      if (steps === 0) {
        frame = requestAnimationFrame(loop);
        return;
      }
      live.current = next;
      if (
        isWinterFight &&
        winterRunRef.current.goldenWave4 &&
        current.defeated < 4 &&
        next.defeated >= 4 &&
        (next.skippedMobs ?? 0) === (current.skippedMobs ?? 0)
      ) {
        winterRunRef.current.goldenDefeated = true;
      }
      if (isWinterFight && !winterRunRef.current.rainTriggered && current.index < 4 && next.index >= 4) {
        winterRunRef.current.rainTriggered = true;
        rainActiveRef.current = true;
        setFloats([]);
        setRainPrompt({
          seed: fightSeed,
          durationMs: rainDurationMs,
          keyAvailable: !winterRainClaimedNow.current,
        });
      }
      const foeSwitched = next.index !== current.index;
      const castSkills = detectCastSkills(current, next, slotsNow.current);
      const bossCast: BossSkillId | null =
        (next.bossCastSeq ?? 0) > (current.bossCastSeq ?? 0) && next.bossCastSkill ? next.bossCastSkill : null;
      const lightningHit = (next.lightningSeq ?? 0) > (current.lightningSeq ?? 0);
      const frostBroke = (next.frostBreakSeq ?? 0) > (current.frostBreakSeq ?? 0);
      const timeFreezeHit = (next.timeFreezeSeq ?? 0) > (current.timeFreezeSeq ?? 0);
      const moorJumpHit = (next.moorJumpSeq ?? 0) > (current.moorJumpSeq ?? 0);
      const vulkanWaveHit = (next.vulkanWaveSeq ?? 0) > (current.vulkanWaveSeq ?? 0);
      const spiegelBashHit = (next.spiegelBashSeq ?? 0) > (current.spiegelBashSeq ?? 0);
      const glutherzHealHit = (next.glutherzHealSeq ?? 0) > (current.glutherzHealSeq ?? 0);
      const companionHit = (next.raidHelperSeq ?? 0) > (current.raidHelperSeq ?? 0);
      const bollwerkBlastHit = (next.kit?.bollwerkBlastSeq ?? 0) > (current.kit?.bollwerkBlastSeq ?? 0);
      const ringDropped = (next.ringDropSeq ?? 0) > (current.ringDropSeq ?? 0);
      if (wornUniques.includes("seelenfinder") && next.ringCharges !== current.ringCharges) {
        ringChargesNow.current = next.ringCharges ?? 0;
      }
      if (ringDropped && props.onRingDrop && !ringDropBusy.current) {
        ringDropBusy.current = true;
        const dropSeed = (fightSeed ^ ((next.ringDropSeq ?? 1) * 2654435761)) >>> 0;
        const dropBoss = next.index === (next.totalWaves ?? 9);
        const dropMf = totalMagicFindBonus(bonusMfNow.current, passiveSlotsNow.current, skillLevelsNow.current, sportNow.current);
        const dropIlvl = Math.max(1, monsterLevel(next.stage));
        if (wornUniques.includes("seelenfinder")) {
          props.onRingChargesSave?.(100);
        }
        void Promise.resolve(
          props.onRingDrop({
            stage: next.stage,
            boss: dropBoss,
            seed: dropSeed,
            magicFindPercent: dropMf,
            ilvl: dropIlvl,
          }),
        )
          .then((item) => {
            if (stop || item === null || item === undefined) {
              return;
            }
            setRingDrops((prev) => [...prev, item]);
            setRingToast(item);
            playCoin();
          })
          .finally(() => {
            ringDropBusy.current = false;
          });
      }
      const droppedItems: MobDropPreview[] = [];
      if (!isWinterFight && keys.current > 0 && next.defeated > current.defeated) {
        for (let idx = current.defeated; idx < next.defeated; idx += 1) {
          const waveItems = runDropItems[idx];
          if (waveItems && waveItems.length > 0) {
            droppedItems.push(...waveItems);
          }
        }
      }
      if (droppedItems.length > 0) {
        setLootWave((prev) => ({
          seq: (prev?.seq ?? 0) + 1,
          items: droppedItems,
          foeGap: current.gap,
        }));
      }
      if (born.length > 0 || next.hp > current.hp || foeSwitched || castSkills.length > 0 || bossCast !== null || lightningHit || frostBroke || timeFreezeHit || moorJumpHit || vulkanWaveHit || spiegelBashHit || glutherzHealHit || companionHit || bollwerkBlastHit || droppedItems.length > 0) {
        if (born.length > 0 && !rainActiveRef.current) {
          const fanX = [-66, 18, -56, 28, -16] as const;
          const fanY = [42, 48, -4, 2, 86] as const;
          const shown: Shown[] = born.map((item, index) => {
            const isBurst = (item.burstTotal ?? 0) > 1;
            const slot = isBurst ? (item.burstIndex ?? index) : index;
            const dx = isBurst ? (fanX[slot % fanX.length] ?? 0) : born.length > 1 ? (index % 2 === 0 ? -18 : 18) : 0;
            const dy = isBurst ? (fanY[slot % fanY.length] ?? 0) : born.length > 1 ? index * 12 : 0;
            const delayMs = item.delayMs ?? (born.length > 1 ? index * 110 : 0);
            return {
              ...item,
              id: `${now}-${index}`,
              at: item.kind === "hurt" || item.kind === "block" || item.kind === "frostAbsorb" || item.kind === "shieldAbsorb" || item.kind === "companionAbsorb" || item.kind === "acid" || item.kind === "moorJump" || item.kind === "glutherzHeal" || item.kind === "companionSpell" ? ("hero" as const) : ("foe" as const),
              dx,
              dy,
              delayMs,
              burst: isBurst,
            };
          });
          setFloats((existing) => [...existing, ...shown].slice(-12));
        }
        const hitFoe = born.some((b) => b.kind === "hit");
        const critFoe = born.some((b) => b.kind === "crit");
        const hurtHero = born.some((b) => b.kind === "hurt" || b.kind === "acid");
        const dodged = born.some((b) => b.kind === "dodge");
        const blocked = born.some((b) => b.kind === "block");
        const healed = next.hp > current.hp;
        const heroCast = castSkills.find((id) => id !== "mutsprung" && SKILL_FX_TARGET[id] === "hero") ?? null;
        const foeCast = castSkills.find((id) => SKILL_FX_TARGET[id] === "foe") ?? null;
        const multiSkill = castSkills.find((id) => MULTI_STRIKE_COUNT[id] !== undefined) ?? null;
        const multiCount = multiSkill !== null ? (MULTI_STRIKE_COUNT[multiSkill] ?? 0) : 0;
        const leapLanded = (next.kit?.leapLandSeq ?? 0) > (current.kit?.leapLandSeq ?? 0);
        const inFlightNow = next.phase === "run" && next.kit?.leapFlight === true;
        const meleeLeapHit = castSkills.includes("mutsprung") && !inFlightNow && !leapLanded;
        const animCastSkills = inFlightNow || leapLanded ? castSkills.filter((id) => id !== "mutsprung") : castSkills;
        const nextDollAnim = pickHeroDollAnim(animCastSkills, moorJumpHit);
        const bossTarget = bossCast !== null ? BOSS_SKILL_META[bossCast].target : null;
        const shakeBoss =
          bossCast === "wuchtschlag" ||
          bossCast === "dornenwelle" ||
          bossCast === "flutwelle" ||
          bossCast === "wurzelbeben" ||
          bossCast === "donnersturz" ||
          bossCast === "sturmboe" ||
          bossCast === "giftschwall" ||
          bossCast === "magmaschlag" ||
          castSkills.includes("erdbeben") ||
          castSkills.includes("sternenkomet") ||
          castSkills.includes("donnerschlag") ||
          bollwerkBlastHit ||
          lightningHit ||
          vulkanWaveHit ||
          timeFreezeHit;
        if (
          foeSwitched ||
          hitFoe ||
          critFoe ||
          hurtHero ||
          dodged ||
          blocked ||
          healed ||
          meleeLeapHit ||
          leapLanded ||
          heroCast !== null ||
          foeCast !== null ||
          multiSkill !== null ||
          bossCast !== null ||
          lightningHit ||
          frostBroke ||
          timeFreezeHit ||
          moorJumpHit ||
          vulkanWaveHit ||
          spiegelBashHit ||
          glutherzHealHit ||
          companionHit ||
          bollwerkBlastHit ||
          droppedItems.length > 0
        ) {
          setFx((prev) => {
            const animRes = resolveHeroDollAnim(prev.dollAnim, prev.dollAnimUntilTick, nextDollAnim, next.tick);
            const resetDoll = inFlightNow || leapLanded;
            const nextLastShake = leapLanded
              ? ("leapNow" as const)
              : meleeLeapHit
                ? ("leap" as const)
                : shakeBoss
                  ? ("boss" as const)
                  : critFoe
                    ? ("crit" as const)
                    : foeSwitched
                      ? null
                      : prev.lastShake;
            const nextShakeUntilTick = leapLanded
              ? next.tick + 8
              : meleeLeapHit
                ? next.tick + 16
                : shakeBoss || critFoe
                  ? next.tick + 6
                  : foeSwitched
                    ? 0
                    : prev.shakeUntilTick;
            return {
              foeHit: foeSwitched ? 0 : hitFoe || critFoe || lightningHit || vulkanWaveHit || spiegelBashHit || companionHit ? prev.foeHit + 1 : prev.foeHit,
              foeCrit: foeSwitched ? 0 : critFoe ? prev.foeCrit + 1 : prev.foeCrit,
              lastFoeCrit: foeSwitched ? false : critFoe ? true : hitFoe || lightningHit || vulkanWaveHit || spiegelBashHit || companionHit ? false : prev.lastFoeCrit,
              foeStrike: foeSwitched ? 0 : hurtHero || blocked || dodged ? prev.foeStrike + 1 : prev.foeStrike,
              heroHurt: hurtHero ? prev.heroHurt + 1 : prev.heroHurt,
              heroDodge: dodged ? prev.heroDodge + 1 : prev.heroDodge,
              heroBlock: blocked ? prev.heroBlock + 1 : prev.heroBlock,
              heroHeal: healed ? prev.heroHeal + 1 : prev.heroHeal,
              heroSkill: heroCast !== null ? { skill: heroCast, seq: (prev.heroSkill?.seq ?? 0) + 1 } : prev.heroSkill,
              foeSkill: foeCast !== null ? { skill: foeCast, seq: (prev.foeSkill?.seq ?? 0) + 1 } : foeSwitched ? null : prev.foeSkill,
              bossHeroFx:
                bossTarget === "hero" && bossCast !== null
                  ? { skill: bossCast, seq: (prev.bossHeroFx?.seq ?? 0) + 1 }
                  : prev.bossHeroFx,
              bossFoeFx:
                bossTarget === "foe" && bossCast !== null
                  ? { skill: bossCast, seq: (prev.bossFoeFx?.seq ?? 0) + 1 }
                  : foeSwitched
                    ? null
                    : prev.bossFoeFx,
              bossShake: shakeBoss ? prev.bossShake + 1 : prev.bossShake,
              leapShake: meleeLeapHit ? prev.leapShake + 1 : prev.leapShake,
              leapLand: leapLanded ? prev.leapLand + 1 : prev.leapLand,
              leapLandUntilTick: leapLanded ? next.tick + 7 : prev.leapLandUntilTick,
              lastShake: nextLastShake,
              shakeUntilTick: nextShakeUntilTick,
              sturmLightning: lightningHit ? prev.sturmLightning + 1 : prev.sturmLightning,
              frostBreak: frostBroke ? prev.frostBreak + 1 : prev.frostBreak,
              timeFreeze: timeFreezeHit ? prev.timeFreeze + 1 : prev.timeFreeze,
              moorJump: moorJumpHit ? prev.moorJump + 1 : prev.moorJump,
              vulkanWave: foeSwitched ? 0 : vulkanWaveHit ? prev.vulkanWave + 1 : prev.vulkanWave,
              spiegelBash: spiegelBashHit ? prev.spiegelBash + 1 : prev.spiegelBash,
              glutherzHeal: glutherzHealHit ? prev.glutherzHeal + 1 : prev.glutherzHeal,
              companionSpark: companionHit ? prev.companionSpark + 1 : prev.companionSpark,
              familyBossFx:
                next.familyBossId !== undefined && bossCast !== null
                  ? { skill: bossCast, seq: (prev.familyBossFx?.seq ?? 0) + 1 }
                  : prev.familyBossFx,
              lootDrop: droppedItems.length > 0 ? prev.lootDrop + 1 : prev.lootDrop,
              multiStrike:
                multiSkill !== null && multiCount > 0
                  ? { skill: multiSkill, count: multiCount, seq: (prev.multiStrike?.seq ?? 0) + 1 }
                  : foeSwitched
                    ? null
                    : prev.multiStrike,
              heroWhirl: !resetDoll && animRes.triggered && animRes.anim === "whirl" ? prev.heroWhirl + 1 : prev.heroWhirl,
              heroLeap: meleeLeapHit ? prev.heroLeap + 1 : prev.heroLeap,
              heroSmash: !resetDoll && animRes.triggered && animRes.anim === "smash" ? prev.heroSmash + 1 : prev.heroSmash,
              heroDash: !resetDoll && animRes.triggered && animRes.anim === "dash" ? prev.heroDash + 1 : prev.heroDash,
              heroGuard: !resetDoll && animRes.triggered && animRes.anim === "guard" ? prev.heroGuard + 1 : prev.heroGuard,
              heroChannel: !resetDoll && animRes.triggered && animRes.anim === "channel" ? prev.heroChannel + 1 : prev.heroChannel,
              bollwerkBlast: bollwerkBlastHit ? prev.bollwerkBlast + 1 : prev.bollwerkBlast,
              dollAnim: resetDoll ? null : animRes.anim,
              dollAnimUntilTick: resetDoll ? 0 : animRes.untilTick,
            };
          });
        }
      }
      setFight(next);
      if (next.phase === "won" || next.phase === "lost") {
        if (stop || live.current === null) {
          return;
        }
        const won = next.phase === "won";
        const bossKilled = won && next.foeHp <= 0;
        const holdMs = bossKilled && !reducedNow.current && scale < 10 ? Math.round(BOSS_DEFEAT_HOLD_MS / scale) : 0;
        const waitHold = () =>
          holdMs > 0
            ? new Promise<void>((resolve) => {
                setBossDying(true);
                clearWinHold();
                winHoldTimer.current = window.setTimeout(() => {
                  winHoldTimer.current = null;
                  resolve();
                }, holdMs);
              })
            : Promise.resolve();
        if (next.familyBossId !== undefined) {
          if (!recorded.current) {
            recorded.current = true;
            const fb = familyBossNow.current;
            const dealt = Math.max(1, Math.round(next.raidDamageDealt ?? 0));
            const gold = fb?.participationGold ?? 25;
            const survivedS = Math.max(
              1,
              Math.min(FAMILY_BOSS_DURATION_S, Math.round((next.raidTicksElapsed ?? 0) * STEP) || Math.round(elapsedS(next))),
            );
            const enrageStacks = next.raidEnrageStacks ?? 0;
            const bossDef = familyBossById(next.familyBossId);
            const prevRemaining = fb?.remainingHp ?? 0;
            const newRemaining = Math.max(0, prevRemaining - dealt);
            const maxHp = Math.max(1, fb?.maxHp ?? next.foeMax);
            const newHpPct = Math.max(0, Math.min(100, Math.round((newRemaining / maxHp) * 100)));
            const raidStage = next.stage;
            void Promise.all([
              Promise.resolve(
                props.onFamilyBossAttack?.({
                  bossId: next.familyBossId,
                  weekKey: fb?.weekKey ?? "",
                  damage: dealt,
                  durationS: survivedS,
                  goldDelta: gold,
                }),
              ),
              waitHold(),
            ]).then(
              ([ok]) => {
                setBossDying(false);
                if (stop || live.current === null) return;
                if (ok === false) {
                  recorded.current = false;
                  finishClose(false, raidStage);
                  return;
                }
                setResult({
                  won: true,
                  winGold: gold,
                  chest: 0,
                  keyUsed: false,
                  trophy: null,
                  raidSummary: {
                    bossId: next.familyBossId!,
                    bossName: bossDef.name,
                    damage: dealt,
                    defeated: isFamilyBossDefeatedResult(next.foeHp, prevRemaining, newRemaining),
                    ko: next.phase === "lost" || next.hp <= 0,
                    newHpPercent: newHpPct,
                    survivedS,
                    enrageStacks,
                  },
                });
                setChestOpen(false);
                playCoin();
              },
              () => {
                setBossDying(false);
                recorded.current = false;
                if (!stop && live.current !== null) {
                  finishClose(false, raidStage);
                }
              },
            );
          }
          return;
        }
        const isWinterRun = next.eventId === WINTER_MISSION_ID;
        const firstClear = !isWinterRun && next.stage > bestWonNow.current;
        if (won && keys.current > 0 && !isWinterRun) {
          const winPay = payout(next.stage, true, next.defeated, false, firstClear);
          const winPaid = paidGold(next.stage, winPay, passiveSlotsNow.current, gearGoldNow.current, skillLevelsNow.current, sportNow.current);
          const chestPay = payout(next.stage, true, next.defeated, true, firstClear);
          const chestPaid = paidGold(next.stage, chestPay, passiveSlotsNow.current, gearGoldNow.current, skillLevelsNow.current, sportNow.current);
          const chestItemCount = runDropItems.reduce((sum, list) => sum + list.length, 0);
          const savedPending: PendingWin = {
            stage: next.stage,
            defeated: next.defeated,
            durationS: durationSeconds(elapsedS(next)),
            seed: fightSeed,
            winOnlyGold: winPaid.gold,
            chestGold: chestPaid.chest,
            chestItemCount,
            ...(next.eventId !== undefined ? { missionId: next.eventId } : {}),
          };
          writeStoredPendingWin(props.person, savedPending);
          if (holdMs > 0) {
            deferredPendingWin.current = savedPending;
            void waitHold().then(() => {
              if (stop || live.current === null || deferredPendingWin.current !== savedPending) {
                return;
              }
              deferredPendingWin.current = null;
              setBossDying(false);
              setPendingWin(savedPending);
            });
          } else {
            setPendingWin(savedPending);
          }
          return;
        }
        if (!recorded.current) {
          recorded.current = true;
          const trophy = isWinterRun
            ? null
            : bossTrophy({ events: props.events, personId: props.person, stage: next.stage, won, keyed: false, seed: fightSeed, missionId: next.eventId });
          const pay = payout(next.stage, won, won ? next.defeated : Math.max(0, next.defeated - (next.skippedMobs ?? 0)), false, isWinterRun || firstClear);
          const paid = paidGold(next.stage, pay, passiveSlotsNow.current, gearGoldNow.current, skillLevelsNow.current, sportNow.current);
          const caught = winterRunRef.current.rainCaught;
          const bonusKey = isWinterRun && won && caught >= WINTER_RAIN_KEY_THRESHOLD && !winterRainClaimedNow.current;
          const goldJackpot = isWinterRun && won && caught >= WINTER_RAIN_KEY_THRESHOLD && winterRainClaimedNow.current;
          const goldenSnowman = isWinterRun && won && winterRunRef.current.goldenDefeated;
          const finalGold = isWinterRun && won
            ? winterRainGold({ stage: next.stage, baseWinGold: paid.gold, tappedGifts: caught, goldJackpot, goldenSnowman })
            : paid.gold;
          const fallbackSummary: WinterRunSummary | undefined = isWinterRun
            ? { caught, bonusKey, goldJackpot, goldenSnowman, stars: won ? WINTER_WIN_STARS : 0 }
            : undefined;
          void Promise.all([
            Promise.resolve(
              props.onMission({
                stage: next.stage,
                won,
                defeated: won ? next.defeated : Math.max(0, next.defeated - (next.skippedMobs ?? 0)),
                durationS: durationSeconds(elapsedS(next)),
                goldDelta: finalGold,
                keyUsed: false,
                seed: fightSeed,
                ...(next.eventId !== undefined ? { missionId: next.eventId } : {}),
                ...(isWinterRun
                  ? {
                      winterRainCaught: caught,
                      winterGoldenSnowman: goldenSnowman,
                    }
                  : {}),
              }),
            ),
            waitHold(),
          ]).then(
            ([saved]) => {
              setBossDying(false);
              if (stop || live.current === null) {
                return;
              }
              if (saved === false || saved === null) {
                recorded.current = false;
                finishClose(false, next.stage);
                return;
              }
              const committed: Result =
                typeof saved === "object" && saved !== null
                  ? saved
                  : {
                      won,
                      winGold: finalGold,
                      chest: 0,
                      keyUsed: false,
                      trophy,
                      ...(fallbackSummary !== undefined ? { winterSummary: fallbackSummary } : {}),
                    };
              setResult(committed);
              setChestOpen(false);
            },
            () => {
              setBossDying(false);
              recorded.current = false;
              if (!stop && live.current !== null) {
                finishClose(false, next.stage);
              }
            },
          );
        }
        return;
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    });
    return () => {
      stop = true;
      clearWinHold();
      deferredPendingWin.current = null;
      setBossDying(false);
      if (live.current === state && wornUniques.includes("seelenfinder")) {
        props.onRingChargesSave?.(live.current.ringCharges ?? ringChargesNow.current);
      }
      if (live.current === state) {
        live.current = null;
      }
      cancelAnimationFrame(frame);
    };
  }, [token]);

  useLayoutEffect(() => {
    if (fight === null) {
      return;
    }
    const activeToken = token;
    window.history.pushState({ califitMission: 1, califitMissionToken: activeToken }, "");
    pushedHistoryToken.current = activeToken;
    const onPop = () => {
      const state = window.history.state as { califitMission?: number; califitMissionToken?: number } | null;
      // Verzögertes popstate eines vorherigen Kampfs darf keinen neu gestarteten Kampf schließen.
      if (state && state.califitMissionToken === pushedHistoryToken.current) {
        return;
      }
      if (pushedHistoryToken.current !== activeToken) {
        return;
      }
      pushedHistoryToken.current = null;
      const pendingChoice = pendingWinRef.current ?? deferredPendingWin.current;
      if (pendingChoice !== null && !recorded.current) {
        commitMission(pendingChoice, false, true);
        return;
      }
      live.current = null;
      setFight(null);
      setResult(null);
      setPendingWin(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        const pendingChoice = pendingWinRef.current ?? deferredPendingWin.current;
        if (pushedHistoryToken.current === activeToken) {
          window.history.back();
        } else if (pendingChoice !== null && !recorded.current) {
          commitMission(pendingChoice, false, true);
        } else {
          live.current = null;
          setFight(null);
          setResult(null);
          setPendingWin(null);
        }
      }
    };
    window.addEventListener("popstate", onPop);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("keydown", onKey, true);
      if (pushedHistoryToken.current === activeToken) {
        pushedHistoryToken.current = null;
        if (
          window.history.state &&
          typeof window.history.state === "object" &&
          (window.history.state as { califitMissionToken?: number }).califitMissionToken === activeToken
        ) {
          window.history.replaceState(null, "");
        }
      }
    };
  }, [fight === null, token]);

  const start = (eventMissionId?: string) => {
    if (starting.current) {
      return;
    }
    if (eventMissionId === WINTER_MISSION_ID && winterRunsLeftToday(props.events, props.person, props.day) <= 0) {
      return;
    }
    const isFamilyRaid = eventMissionId === "family-boss";
    const fbNow = familyBossNow.current;
    if (isFamilyRaid && (fbNow === undefined || fbNow.attemptsLeft <= 0)) {
      return;
    }
    starting.current = true;
    beforeIds.current = runIds(props.events, props.person);
    void currentHooks()
      .then((hooks) => {
        const isWinterRun = eventMissionId === WINTER_MISSION_ID;
        const chosen = isWinterRun
          ? hooks.stage !== null
            ? hooks.stage
            : winterEventStage(props.events, props.person)
          : playStage(stage, stage, hooks.stage);
        if (!isWinterRun && !isFamilyRaid) {
          const follow = bagAreaOnGo(chosen, chosenAreaId(props.events, props.person));
          if (follow !== null) {
            props.onArea(follow);
          }
        }
        recorded.current = false;
        clearWinHold();
    deferredPendingWin.current = null;
    setBossDying(false);
    rainActiveRef.current = false;
        setRainPrompt(null);
        setWinterSurpriseBanner(null);
        setGoldenWave4(false);
        down.current = [false, false, false, false];
        gloveDown.current = false;
        setRingDrops([]);
        setRingToast(null);
        if (isWinterRun) {
          const winterIdx = acceptedWinterRuns(props.events, props.person).filter((ev) => ev.localDate === props.day).length;
          fightSeedOverride.current = deterministicDailySeed(`winter|${props.person}|${props.day}|${winterIdx}`);
        } else if (isFamilyRaid && fbNow !== undefined) {
          const raidIdx = fbNow.attemptsToday ?? 0;
          fightSeedOverride.current = deterministicDailySeed(`fboss|${props.person}|${props.day}|${raidIdx}`);
        } else {
          fightSeedOverride.current = null;
        }
        live.current = isFamilyRaid && fbNow !== undefined
          ? startFamilyBossFight(hero, {
              bossId: fbNow.boss.id,
              bossRemainingHp: fbNow.remainingHp,
              bossMaxHp: fbNow.maxHp,
              teamCount: fbNow.teammates.length,
              uniques: wornUniques,
              winterSeason,
              ringCharges: ringChargesNow.current,
              companion: fightCompanionConfig,
              extraRunSpeedPct: charmRunPct,
              passiveSlots: passiveSlotsNow.current,
            })
          : isWinterRun
            ? startFight(hero, chosen, true, { waves: 5, eventId: WINTER_MISSION_ID, uniques: wornUniques, winterSeason, ringCharges: ringChargesNow.current, companion: fightCompanionConfig, extraRunSpeedPct: charmRunPct, passiveSlots: passiveSlotsNow.current })
            : startFight(hero, chosen, true, { uniques: wornUniques, winterSeason, ringCharges: ringChargesNow.current, companion: fightCompanionConfig, extraRunSpeedPct: charmRunPct, passiveSlots: passiveSlotsNow.current });
        clearWinHold();
        deferredPendingWin.current = null;
        setBossDying(false);
        setResult(null);
        writeStoredPendingWin(props.person, null);
        setPendingWin(null);
        setChestOpen(false);
        setMobDrops(EMPTY_MOB_DROPS);
        setLootWave(null);
        setFloats([]);
        setFx({
          foeHit: 0,
          foeCrit: 0,
          lastFoeCrit: false,
          foeStrike: 0,
          heroHurt: 0,
          heroDodge: 0,
          heroBlock: 0,
          heroHeal: 0,
          heroSkill: null,
          foeSkill: null,
          bossHeroFx: null,
          bossFoeFx: null,
          bossShake: 0,
          leapShake: 0,
          leapLand: 0,
          leapLandUntilTick: 0,
          lastShake: null,
          shakeUntilTick: 0,
          sturmLightning: 0,
          frostBreak: 0,
          timeFreeze: 0,
          moorJump: 0,
          vulkanWave: 0,
          spiegelBash: 0,
          glutherzHeal: 0,
          companionSpark: 0,
          familyBossFx: null,
          lootDrop: 0,
          multiStrike: null,
          heroWhirl: 0,
          heroLeap: 0,
          heroSmash: 0,
          heroDash: 0,
          heroGuard: 0,
          heroChannel: 0,
          bollwerkBlast: 0,
          dollAnim: null,
          dollAnimUntilTick: 0,
        });
        setFight(live.current);
        setToken((value) => value + 1);
      })
      .finally(() => {
        starting.current = false;
      });
  };

  const finishClose = (won: boolean, played: number) => {
    if (live.current !== null && wornUniques.includes("seelenfinder")) {
      const savedCharges = live.current.ringCharges ?? ringChargesNow.current;
      ringChargesNow.current = savedCharges;
      props.onRingChargesSave?.(savedCharges);
    }
    clearWinHold();
    deferredPendingWin.current = null;
    setBossDying(false);
    rainActiveRef.current = false;
    setRainPrompt(null);
    setFloats([]);
    setWinterSurpriseBanner(null);
    setGoldenWave4(false);
    setRingToast(null);
    live.current = null;
    setFight(null);
    setResult(null);
    setPendingWin(null);
    writeStoredPendingWin(props.person, null);
    setLootWave(null);
    if (won && played + 1 >= game.stage) {
      setPicked(null);
    }
    if (pushedHistoryToken.current !== null) {
      const closingToken = pushedHistoryToken.current;
      pushedHistoryToken.current = null;
      const state = window.history.state as { califitMission?: number; califitMissionToken?: number } | null;
      if (state && state.califitMissionToken === closingToken) {
        window.history.back();
      }
    }
  };

  const commitMission = (choice: PendingWin, keyUsed: boolean, closeAfter = false) => {
    if (recorded.current) {
      return;
    }
    recorded.current = true;
    const firstClear = choice.stage > bestWonNow.current;
    const trophy = bossTrophy({ events: props.events, personId: props.person, stage: choice.stage, won: true, keyed: keyUsed, seed: choice.seed, missionId: choice.missionId });
    const pay = payout(choice.stage, true, choice.defeated, keyUsed, firstClear);
    const paid = paidGold(choice.stage, pay, passiveSlotsNow.current, gearGoldNow.current, skillLevelsNow.current, sportNow.current);
    void Promise.resolve(
      props.onMission({
        stage: choice.stage,
        won: true,
        defeated: choice.defeated,
        durationS: choice.durationS,
        goldDelta: paid.gold,
        keyUsed,
        seed: choice.seed,
        ...(choice.missionId !== undefined ? { missionId: choice.missionId } : {}),
      }),
    ).then(
      (saved) => {
        if (saved === false || saved === null) {
          recorded.current = false;
          return;
        }
        clearWinHold();
        deferredPendingWin.current = null;
        setBossDying(false);
        writeStoredPendingWin(props.person, null);
        setPendingWin(null);
        if (closeAfter) {
          playCoin();
          finishClose(true, choice.stage);
          return;
        }
        const committed: Result =
          typeof saved === "object" && saved !== null
            ? saved
            : { won: true, winGold: paid.gold - paid.chest, chest: paid.chest, keyUsed, trophy };
        setResult(committed);
        setChestOpen(keyUsed);
        if (keyUsed && committed.trophy !== null) {
          playUniqueFanfare();
        } else {
          playCoin();
        }
      },
      () => {
        recorded.current = false;
      },
    );
  };

  const close = () => {
    const pendingChoice = pendingWinRef.current ?? deferredPendingWin.current;
    if (pendingChoice !== null && !recorded.current) {
      commitMission(pendingChoice, false, true);
      return;
    }
    finishClose(result?.won === true, fight?.stage ?? stage);
  };

  const handleRainFinish = (caught: number) => {
    winterRunRef.current.rainCaught = caught;
    setRainPrompt(null);
    setFloats([]);
    setFx((prev) => ({ ...prev, multiStrike: null, foeSkill: null, bossFoeFx: null }));
    clearWinHold();
    deferredPendingWin.current = null;
    setBossDying(false);
    rainActiveRef.current = false;
    const current = live.current;
    const surprise = winterRunRef.current.surprise;
    if (surprise === "kakao" && current !== null) {
      const heal = Math.round(current.maxHp * 0.4);
      const healedHp = Math.min(current.maxHp, current.hp + heal);
      const updated = { ...current, hp: healedHp };
      live.current = updated;
      setFight(updated);
      setFx((prev) => ({ ...prev, heroHeal: prev.heroHeal + 1 }));
      setWinterSurpriseBanner("☕ +40% ❤️");
    } else if (surprise === "schneeball" && current !== null) {
      const updated: FightState = {
        ...current,
        cd1: 0,
        cd2: 0,
        ...(current.kit !== undefined ? { kit: { ...current.kit, cd: [0, 0, 0, 0] } } : {}),
      };
      live.current = updated;
      setFight(updated);
      setWinterSurpriseBanner("❄️ ⚡");
    } else if (surprise === "schneemann") {
      setWinterSurpriseBanner(`⛄ +${WINTER_BONUS_GOLD_PCT}% 🪙`);
    }
  };

  const found = useMemo(
    () => (result === null ? [] : foundLoot(props.events, props.person, beforeIds.current)),
    [result, props.events, props.person],
  );
  if (fight !== null) {
    return (
      <FightView
        state={fight}
        floats={floats}
        fx={fx}
        mobDrops={mobDrops}
        lootWave={lootWave}
        hasKey={game.keys > 0}
        reduced={reduced}
        result={result}
        pendingWin={pendingWin}
        bossDying={bossDying}
        found={found}
        chestOpen={chestOpen}
        figure={figure}
        sex={doll.sex}
        colors={dollVars(doll)}
        slots={slots}
        passiveSlots={passiveSlots}
        effSkillLevels={effSkillLevels}
        rainPrompt={rainPrompt}
        goldenWave4={goldenWave4}
        winterSurpriseBanner={winterSurpriseBanner}
        winterRunsLeft={winterRunsLeft}
        ringDrops={ringDrops}
        ringToast={ringToast}
        familyBoss={props.familyBoss}
        companionHasAura={hasActiveCompanionAura(companion?.aura)}
        charmCritSparks={charm?.critSparks === true}
        onFinishRain={handleRainFinish}
        onGloveSkill={() => {
          gloveDown.current = true;
        }}
        onSkill={(index) => {
          const next = down.current.slice();
          next[index] = true;
          down.current = next;
        }}
        onStop={close}
        onOpenWithKey={() => {
          if (pendingWinRef.current !== null) {
            commitMission(pendingWinRef.current, true, false);
          }
        }}
        onSkipKey={() => {
          if (pendingWinRef.current !== null) {
            commitMission(pendingWinRef.current, false, true);
          }
        }}
        onChest={() => {
          if (pendingWinRef.current !== null) {
            commitMission(pendingWinRef.current, true, false);
            return;
          }
          if (!chestOpen) {
            if (result?.trophy !== null && result?.trophy !== undefined) {
              playUniqueFanfare();
            } else {
              playCoin();
            }
          }
          setChestOpen(true);
        }}
        onDone={() => {
          if (result !== null && result.chest > 0 && !chestOpen && found.length > 0) {
            if (result.trophy !== null) {
              playUniqueFanfare();
            } else {
              playCoin();
            }
            setChestOpen(true);
            return;
          }
          close();
        }}
        onAgain={() => start(fight.eventId)}
      />
    );
  }

  return (
    <MissionIdleView
      person={props.person}
      events={props.events}
      day={props.day}
      hero={hero}
      bonusGold={bonus.gold + (combinedAura?.gold ?? 0)}
      companionConfig={fightCompanionConfig}
      extraRunSpeedPct={charmRunPct}
      companionIdle={companion ? { id: companion.companionId, stage: companion.stage } : null}
      game={game}
      offered={offered}
      stage={stage}
      place={place}
      slots={slots}
      passiveSlots={passiveSlots}
      effSkillLevels={effSkillLevels}
      wornUniques={wornUniques}
      winterSeason={winterSeason}
      nowMs={nowMs}
      bestWon={bestWonNow.current}
      doll={doll}
      look={props.look}
      figure={figure}
      listId={listId}
      onListId={setListId}
      onPick={setPicked}
      onStart={() => start()}
      onStartWinter={() => start(WINTER_MISSION_ID)}
      onStartFamilyBoss={() => start("family-boss")}
      familyBoss={props.familyBoss}
      familyBossWinLoot={props.familyBossWinLoot ?? null}
      onDismissFamilyBossWinLoot={props.onDismissFamilyBossWinLoot}
      openFamilyBossNonce={props.openFamilyBossNonce}
      onClaimFamilyBoss50={props.onClaimFamilyBoss50}
      onClaimFamilyBossWin={props.onClaimFamilyBossWin}
      onClaimWinterTree={props.onClaimWinterTree}
      onEquipCharm={props.onEquipCharm}
      onCompleteSilvesterRockets={props.onCompleteSilvesterRockets}
      onClaimSilvesterFireworks={props.onClaimSilvesterFireworks}
      onPourSilvesterOracle={props.onPourSilvesterOracle}
      onIdle={props.onIdle}
    />
  );
}

function MissionIdleView(props: {
  person: PersonId;
  events: readonly GameEvent[];
  day: string;
  hero: ReturnType<typeof boostHero>;
  bonusGold: number;
  companionConfig?: FightCompanionConfig | null;
  extraRunSpeedPct?: number;
  companionIdle?: { readonly id: CompanionId; readonly stage: CompanionStage } | null;
  game: ReturnType<typeof projectGame>;
  offered: number;
  stage: number;
  place: Area;
  slots: readonly (SkillId | null)[];
  passiveSlots: readonly (SkillId | null)[];
  effSkillLevels: Readonly<Partial<Record<SkillId, number>>>;
  wornUniques: readonly string[];
  winterSeason: boolean;
  nowMs: number;
  bestWon: number;
  doll: ReturnType<typeof sheetDoll>;
  look: LookChoice | null;
  figure: string;
  listId: number | null;
  onListId: (id: number | null) => void;
  onPick: (stage: number | null) => void;
  onStart: () => void;
  onStartWinter: () => void;
  onStartFamilyBoss: () => void;
  familyBoss?: FamilyBossStatus;
  familyBossWinLoot?: LootItem | null;
  onDismissFamilyBossWinLoot?: () => void;
  openFamilyBossNonce?: number;
  onClaimFamilyBoss50?: () => void;
  onClaimFamilyBossWin?: () => void;
  onClaimWinterTree?: () => void;
  onEquipCharm?: (charmId: CharmId | null) => Promise<boolean> | void;
  onCompleteSilvesterRockets?: (result: {
    stage: number;
    durationS: number;
    perfectCount: number;
    goodCount: number;
    puffCount: number;
    goldBonusHit: boolean;
  }) => Promise<{ goldDelta: number; sparks: number } | null>;
  onClaimSilvesterFireworks?: () => Promise<boolean> | void;
  onPourSilvesterOracle?: () => Promise<{ charmId: CharmId; goldDelta: number; keyDelta: 1 } | null>;
  onIdle: (result: { fromMs: number; toMs: number; goldDelta: number; stage: number }) => Promise<readonly LootItem[] | boolean | null> | void;
}) {
  const { game, offered, stage, place, slots, passiveSlots, effSkillLevels, nowMs, doll, figure } = props;
  const [flight, setFlight] = useState<Flight | null>(null);
  const flightNow = useRef<Flight | null>(null);
  flightNow.current = flight;
  const [idleDropped, setIdleDropped] = useState<readonly LootItem[]>([]);
  const [mapOpen, setMapOpen] = useState(false);
  const [lootInfoOpen, setLootInfoOpen] = useState(false);
  const [winterOpen, setWinterOpen] = useState(false);
  const [silvesterOpen, setSilvesterOpen] = useState(false);
  const [charmBoxOpen, setCharmBoxOpen] = useState(false);
  const [bossOpen, setBossOpen] = useState(false);
  const [asleepHintOpen, setAsleepHintOpen] = useState(false);
  useEffect(() => {
    if ((props.openFamilyBossNonce ?? 0) > 0) {
      setBossOpen(true);
    }
  }, [props.openFamilyBossNonce]);
  const lootInfoRef = useRef<HTMLButtonElement | null>(null);
  const asleepRef = useRef<HTMLButtonElement | null>(null);
  const { listId, onListId } = props;
  const pouchRef = useRef<HTMLButtonElement | null>(null);
  const collecting = useRef(false);

  useEffect(() => {
    if (!mapOpen) {
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setMapOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mapOpen]);

  useEffect(() => {
    if (idleDropped.length === 0) {
      return;
    }
    const timer = window.setTimeout(() => setIdleDropped([]), 5_500);
    return () => window.clearTimeout(timer);
  }, [idleDropped]);

  const reached = useMemo(
    () =>
      wallLoadout(props.hero, slots, effSkillLevels, {
        uniques: props.wornUniques,
        winterSeason: props.winterSeason,
        companion: props.companionConfig,
        extraRunSpeedPct: props.extraRunSpeedPct,
        passiveSlots,
      }),
    [props.hero, slots, passiveSlots, effSkillLevels, props.wornUniques, props.winterSeason, props.companionConfig, props.extraRunSpeedPct],
  );
  const goldBonus = totalGoldBonus(props.bonusGold, passiveSlots, effSkillLevels, props.hero);
  const offer = idleOffer(props.events, props.person, reached, nowMs, goldBonus, props.wornUniques);
  const laubwachtIdleActive =
    props.wornUniques.includes(LAUBWACHT_UNIQUE_ID) && offer.stage >= 1 && isRaeuberwaldStage(offer.stage);
  const pendingIdleLoot = useMemo(() => {
    if (offer.stage < 1 || offer.fromMs === null || offer.toMs <= offer.fromMs) {
      return [];
    }
    const span = idleSpan(offer.fromMs, offer.toMs);
    return idleLootFor({
      events: props.events,
      personId: props.person,
      day: props.day,
      fromMs: span.fromMs,
      toMs: span.toMs,
      stage: offer.stage,
    });
  }, [props.events, props.person, props.day, offer.stage, offer.fromMs, offer.toMs]);
  useEffect(() => {
    if (offer.gold < 1 && pendingIdleLoot.length === 0) {
      collecting.current = false;
    }
  }, [offer.gold, pendingIdleLoot.length]);
  const flags = trailFlags(reached, stage);
  const asleep = offer.stage === 0;
  const isFirstClear = stage > props.bestWon;
  const foeLv = monsterLevel(stage);
  const bossStage = isAreaBoss(stage);
  const difficulty = useMemo(
    () =>
      estimateMissionDifficulty({
        hero: props.hero,
        stage,
        boss: bossStage,
        slots,
        passiveSlots,
        skillLevels: effSkillLevels,
        uniques: props.wornUniques,
        winterSeason: props.winterSeason,
        companion: props.companionConfig,
        extraRunSpeedPct: props.extraRunSpeedPct,
      }),
    [props.hero, stage, bossStage, slots, passiveSlots, effSkillLevels, props.wornUniques, props.winterSeason, props.companionConfig, props.extraRunSpeedPct],
  );
  const diffLabel = difficulty === "easy" ? "Leicht" : difficulty === "fair" ? "Machbar" : "Schwer";
  const previewPay = payout(stage, true, 9, game.keys > 0, isFirstClear);
  const previewPaid = paidGold(stage, previewPay, passiveSlots, props.bonusGold, effSkillLevels, props.hero);
  const collect = () => {
    if (collecting.current || (offer.gold < 1 && pendingIdleLoot.length === 0) || offer.fromMs === null) {
      return;
    }
    collecting.current = true;
    const span = idleSpan(offer.fromMs, offer.toMs);
    const dropped = idleLootFor({
      events: props.events,
      personId: props.person,
      day: props.day,
      fromMs: span.fromMs,
      toMs: span.toMs,
      stage: offer.stage,
    });
    const from = pouchRef.current?.querySelector(".sack")?.getBoundingClientRect();
    const to = document.querySelector('[data-testid="header-gold"] img')?.getBoundingClientRect();
    void Promise.resolve(
      props.onIdle({ fromMs: span.fromMs, toMs: span.toMs, goldDelta: offer.gold, stage: offer.stage }),
    )
      .then(
        (saved) => {
          if (saved === false || saved === null) {
            return;
          }
          const finalDrops = Array.isArray(saved) ? saved : dropped;
          if (finalDrops.length > 0) {
            setIdleDropped(finalDrops);
          }
          playCoin();
          if (prefersStill() || from === undefined || to === undefined) {
            return;
          }
          setFlight((now) => flightBetween((now?.id ?? 0) + 1, from, to, 3, 700));
        },
        () => undefined,
      )
      .finally(() => {
        collecting.current = false;
      });
  };
  const land = (id: number) => {
    if (flightNow.current?.id !== id) {
      return;
    }
    setFlight(null);
  };

  const listed = listId === null ? null : areaById(listId);
  if (listed) {
    return (
      <section class="mission-page" data-testid="mission-page">
        <MissionList
          area={listed}
          stageOf={game.stage}
          stage={stage}
          onPick={(next) => props.onPick(next)}
          onBack={() => {
            onListId(null);
            setMapOpen(true);
          }}
          onGo={props.onStart}
        />
      </section>
    );
  }

  const idleHourlyGold = offer.stage >= 1 ? idleGoldAmount(offer.stage, 1, goldBonus, props.wornUniques) : 0;
  const winterActive = activeEvents(props.day).some((ev) => ev.theme === "winter");
  const winterTree = useMemo(
    () => (winterActive ? winterTreeProgress(props.events, props.person, props.day) : null),
    [winterActive, props.events, props.person, props.day],
  );
  const winterStageNow = useMemo(
    () => (winterActive ? winterEventStage(props.events, props.person) : 1),
    [winterActive, props.events, props.person],
  );
  const silvesterActive = isSilvesterActive(props.day);
  const silvesterProg = useMemo(
    () => (silvesterActive ? silvesterProgress(props.events, props.person, props.day) : null),
    [silvesterActive, props.events, props.person, props.day],
  );
  const silvesterStageNow = useMemo(
    () => (silvesterActive ? silvesterEventStage(props.events, props.person) : 1),
    [silvesterActive, props.events, props.person],
  );
  const silvesterReview = useMemo(
    () =>
      silvesterActive && silvesterProg !== null
        ? projectYearReview(props.events, props.person, silvesterProg.anchorYear, props.day)
        : null,
    [silvesterActive, silvesterProg, props.events, props.person, props.day],
  );
  const charmState = useMemo(() => settleCharms(props.events, props.person), [props.events, props.person]);

  return (
    <section class="mission-page" data-testid="mission-page">
      <div class="mission-head-row">
        <button type="button" class="area-open" data-testid="area-open" onClick={() => setMapOpen(true)}>
          <span class="area-art" dangerouslySetInnerHTML={{ __html: areaArt(place.art) }} />
          <span class="area-open-copy">
            <b>{place.name}</b>
            <small>
              Mission {stage} ·{" "}
              <span class={`mission-diff is-${difficulty}`} data-testid="mission-difficulty" data-difficulty={difficulty}>
                St. {foeLv} · {diffLabel}
              </span>
            </small>
          </span>
        </button>
        <button
          ref={lootInfoRef}
          type="button"
          class="mission-info-btn"
          data-testid="mission-loot-info"
          aria-expanded={lootInfoOpen}
          aria-label="Missions- und Idle-Belohnungen"
          onClick={() => setLootInfoOpen((open) => !open)}
        >
          <MiniChest on={game.keys > 0} />
        </button>
      </div>
      {winterTree !== null && !winterTree.claimed ? (
        <button
          type="button"
          class={winterTree.canClaim ? "winter-event-banner is-ready" : "winter-event-banner"}
          data-testid="winter-event-banner"
          onClick={() => setWinterOpen(true)}
        >
          <svg class="winter-mini-tree" viewBox="0 0 28 28" aria-hidden="true">
            <rect x="12" y="21" width="4" height="5" fill="#784e2f" />
            <polygon points="14,3 6,15 22,15" fill="#2b6b47" stroke="#3a2416" stroke-width="1.8" stroke-linejoin="round" />
            <polygon points="14,10 4,22 24,22" fill="#255c3e" stroke="#3a2416" stroke-width="1.8" stroke-linejoin="round" />
            <circle cx="14" cy="4" r="2.5" fill="#ffd859" />
            <circle cx="23" cy="6" r="1.4" fill="#fff6b8" />
          </svg>
          <span class="winter-banner-body">
            <span class="winter-banner-title">Winterwacht</span>
            <span class="winter-banner-meter">
              <span class="winter-banner-bar" aria-hidden="true">
                <i
                  class="winter-banner-fill"
                  style={{ width: `${Math.min(100, Math.round((winterTree.stars / Math.max(1, winterTree.target)) * 100))}%` }}
                />
              </span>
              <span class="winter-banner-stars">
                {winterTree.stars}/{winterTree.target} ★
              </span>
            </span>
          </span>
          <span class={winterTree.canClaim ? "winter-banner-cta is-ready" : "winter-banner-cta"} data-testid="winter-banner-cta">
            {winterTree.canClaim
              ? "Paket! ›"
              : winterTree.runsLeft > 0
                ? `${winterTree.runsLeft}/${winterTree.runLimit} frei ›`
                : `Baum · 0/${winterTree.runLimit} frei ›`}
          </span>
        </button>
      ) : null}
      {winterOpen && winterTree !== null ? (
        <WinterEventModal
          tree={winterTree}
          eventStage={winterStageNow}
          sex={doll.sex}
          onStartFight={() => {
            setWinterOpen(false);
            props.onStartWinter();
          }}
          onClaimTree={() => props.onClaimWinterTree?.()}
          onClose={() => setWinterOpen(false)}
        />
      ) : null}
      {silvesterProg !== null ? (
        <button
          type="button"
          class={silvesterProg.canPourOracle || silvesterProg.canClaimFireworks ? "silvester-event-banner is-ready" : "silvester-event-banner"}
          data-testid="silvester-event-banner"
          onClick={() => setSilvesterOpen(true)}
        >
          <svg class="silvester-mini-rocket" viewBox="0 0 28 28" aria-hidden="true">
            <path d="M10 21 L7 26 L12 23 Z" fill="#ff9f1c" />
            <path d="M18 21 L21 26 L16 23 Z" fill="#ffd859" />
            <rect x="10" y="9" width="8" height="12" rx="3" fill="#ff5a79" stroke="#2a1909" stroke-width="1.6" />
            <polygon points="14,3 8,10 20,10" fill="#ffd859" stroke="#2a1909" stroke-width="1.6" stroke-linejoin="round" />
            <circle cx="24" cy="6" r="1.6" fill="#ffe066" />
          </svg>
          <span class="silv-banner-body">
            <span class="silv-banner-title">Funkennacht &amp; Neujahr</span>
            <span class="silv-banner-meter">
              <span class="silv-banner-bar" aria-hidden="true">
                <i
                  class="silv-banner-fill"
                  style={{ width: `${Math.min(100, Math.round((silvesterProg.sparks / Math.max(1, silvesterProg.target)) * 100))}%` }}
                />
              </span>
              <span class="silv-banner-sparks">
                {silvesterProg.sparks}/{silvesterProg.target} ✨
              </span>
            </span>
          </span>
          <span
            class={silvesterProg.canPourOracle || silvesterProg.canClaimFireworks ? "silv-banner-cta is-ready" : "silv-banner-cta"}
            data-testid="silvester-banner-cta"
          >
            {silvesterProg.canPourOracle
              ? "Gießen! ›"
              : silvesterProg.canClaimFireworks
                ? "Zünden! ›"
                : silvesterProg.runsLeft > 0
                  ? `${silvesterProg.runsLeft}/${silvesterProg.runLimit} frei ›`
                  : "Rückblick ›"}
          </span>
        </button>
      ) : null}
      {silvesterOpen && silvesterProg !== null && silvesterReview !== null ? (
        <Suspense fallback={null}>
          <SilvesterEventModal
            progress={silvesterProg}
            eventStage={silvesterStageNow}
            personId={props.person}
            look={props.look}
            level={props.hero.level}
            companionIdle={props.companionIdle}
            review={silvesterReview}
            onCompleteRockets={async (summary) =>
              props.onCompleteSilvesterRockets ? await props.onCompleteSilvesterRockets(summary) : null
            }
            onClaimFireworks={() => props.onClaimSilvesterFireworks?.()}
            onPourOracle={async () => (props.onPourSilvesterOracle ? await props.onPourSilvesterOracle() : null)}
            onOpenCharmBox={
              charmState.owned.length > 0
                ? () => {
                    setSilvesterOpen(false);
                    setCharmBoxOpen(true);
                  }
                : undefined
            }
            onClose={() => setSilvesterOpen(false)}
          />
        </Suspense>
      ) : null}
      {charmBoxOpen ? (
        <Suspense fallback={null}>
          <CharmBoxModal
            settled={charmState}
            onEquipCharm={async (id) => {
              if (!props.onEquipCharm) {
                return false;
              }
              const res = await props.onEquipCharm(id);
              return res !== false;
            }}
            onClose={() => setCharmBoxOpen(false)}
          />
        </Suspense>
      ) : null}
      {props.familyBoss !== undefined ? (
        <button
          type="button"
          class={props.familyBoss.canClaim50 || props.familyBoss.canClaimWin ? "family-boss-banner is-ready" : "family-boss-banner"}
          data-testid="family-boss-banner"
          onClick={() => setBossOpen(true)}
        >
          <span
            class="fboss-banner-icon"
            aria-hidden="true"
            dangerouslySetInnerHTML={{ __html: foeMarkup(props.familyBoss.boss.id, 0, "boss") ?? "" }}
          />
          <span class="fboss-banner-body">
            <span class="fboss-banner-title">{props.familyBoss.boss.name}</span>
            <span class="fboss-banner-meter">
              <span class="fboss-banner-bar" aria-hidden="true">
                <i class="fboss-banner-fill" style={{ width: `${props.familyBoss.hpPercent}%` }} />
              </span>
              <span class="fboss-banner-hp">
                {props.familyBoss.defeated ? "Besiegt!" : `${props.familyBoss.hpPercent}% LP`}
              </span>
            </span>
          </span>
          <span class={props.familyBoss.canClaim50 || props.familyBoss.canClaimWin ? "fboss-banner-cta is-ready" : "fboss-banner-cta"} data-testid="fboss-banner-cta">
            {props.familyBoss.canClaimWin
              ? "Schatz! ›"
              : props.familyBoss.canClaim50
                ? "Etappe! ›"
                : props.familyBoss.defeated
                  ? "Statistik ›"
                  : `${props.familyBoss.attemptsLeft}/${props.familyBoss.attemptLimit} frei ›`}
          </span>
        </button>
      ) : null}
      {bossOpen && props.familyBoss !== undefined ? (
        <FamilyBossModal
          status={props.familyBoss}
          sex={doll.sex}
          winLoot={props.familyBossWinLoot ?? null}
          onStartRaid={() => {
            setBossOpen(false);
            props.onStartFamilyBoss();
          }}
          onClaim50={() => props.onClaimFamilyBoss50?.()}
          onClaimWin={() => props.onClaimFamilyBossWin?.()}
          onClose={() => {
            setBossOpen(false);
            props.onDismissFamilyBossWinLoot?.();
          }}
        />
      ) : null}
      {lootInfoOpen ? (
        <DetailCard anchor={lootInfoRef.current} label="Belohnungen" onClose={() => setLootInfoOpen(false)}>
          <div class="mission-loot-card" data-testid="mission-loot-card">
            <div class="keys-card-row">
              <MiniChest on={game.keys > 0} />
              <div class="keys-card-copy">
                <b>Mission {stage}</b>
                <span>
                  Sieg: +{formatCompact(previewPaid.gold)} Gold
                  {game.keys > 0
                    ? ` · Mit 1 Schlüssel (nach Sieg wählbar): gesammelte Beute (Ø ~2 Teile${bossStage ? ", Boss-Rarität & 1 % Trophäe" : ", geringe Unique-Chance"})`
                    : " · Ohne Schlüssel keine Beutetruhe"}
                </span>
              </div>
            </div>
            <div class="keys-card-row">
              <Pouch />
              <div class="keys-card-copy">
                <b>Idle-Belohnung</b>
                <span>
                  {offer.stage >= 1
                    ? `${areaOfStage(offer.stage).name}, Etappe ${offer.stage}: +${formatCompact(idleHourlyGold)} Gold/Std.${laubwachtIdleActive ? " (🍃 ×2 Laubwacht)" : ""} · seltene Ausrüstung ca. alle 17 Std. (schlichter als aktive Missionen, max. 7 Tage)`
                    : "Startet nach dem ersten Sieg in Mission 1."}
                </span>
              </div>
            </div>
          </div>
        </DetailCard>
      ) : null}
      {mapOpen ? (
        <AreaMap
          won={props.bestWon}
          chosen={chosenAreaId(props.events, props.person)}
          onChoose={(areaId) => {
            const chosen = areaById(areaId);
            if (chosen) {
              props.onPick(pickInArea(chosen, game.stage, stage));
              onListId(chosen.id);
            }
            setMapOpen(false);
          }}
          onClose={() => setMapOpen(false)}
        />
      ) : null}
      <div class="mission-scene idle" data-area={String(place.id)}>
        <IdleScene stage={stage} mapOpen={mapOpen} paused={lootInfoOpen || asleepHintOpen || winterOpen || bossOpen || silvesterOpen || charmBoxOpen} companion={props.companionIdle} />
        <div class="mission-stack">
          {asleep ? (
            <button
              ref={asleepRef}
              type="button"
              class="mission-pouch is-asleep"
              data-testid="mission-pouch"
              data-state="asleep"
              aria-expanded={asleepHintOpen}
              aria-label="Idle-Beute noch verschlossen – erst Mission 1 gewinnen"
              onClick={() => setAsleepHintOpen((open) => !open)}
            >
              <Pouch />
              <PouchLock />
            </button>
          ) : null}
          {asleep && asleepHintOpen ? (
            <DetailCard anchor={asleepRef.current} label="Idle-Beute" onClose={() => setAsleepHintOpen(false)}>
              <div class="keys-card" data-testid="pouch-asleep-card">
                <div class="keys-card-row">
                  <PouchLock />
                  <div class="keys-card-copy">
                    <b>Erst ab Mission 1</b>
                  </div>
                </div>
              </div>
            </DetailCard>
          ) : null}
          {offer.gold >= 1 || pendingIdleLoot.length > 0 ? (
            <button
              ref={pouchRef}
              type="button"
              class={pendingIdleLoot.length > 0 ? "mission-pouch is-wobble has-loot" : "mission-pouch is-wobble"}
              data-testid="mission-pouch"
              data-state="ready"
              data-loot={String(pendingIdleLoot.length)}
              data-size={String(pouchSize(offer.gold, idleGoldAmount(offer.stage, 168, goldBonus, props.wornUniques)))}
              aria-label={
                pendingIdleLoot.length > 0
                  ? `Beutel abholen: +${offer.gold} Gold und ${pendingIdleLoot.length} Ausrüstung`
                  : `Beutel abholen: +${offer.gold} Gold`
              }
              onClick={collect}
            >
              <Pouch />
              <span class="mission-pouch-tags">
                {offer.gold >= 1 ? <span>+{formatCompact(offer.gold)}</span> : null}
                {laubwachtIdleActive ? (
                  <span class="mission-pouch-unique" data-testid="laubwacht-idle-badge" title="Laubwacht: +100 % Idle-Gold im Räuberwald">
                    🍃×2
                  </span>
                ) : null}
                {pendingIdleLoot.length > 0 ? (
                  <span class="mission-pouch-loot" data-testid="mission-pouch-loot">
                    <MiniChest on={true} />
                    {pendingIdleLoot.length}
                  </span>
                ) : null}
              </span>
            </button>
          ) : null}
          <div class="mission-hero look-bilderbuch">
            <div class="doll-host" style={dollVars(doll)} dangerouslySetInnerHTML={{ __html: figure }} />
            <i class="idle-slash" aria-hidden="true" />
          </div>
        </div>
      </div>
      <div class="mission-dock">
        <div class="mission-trail" data-testid="mission-trail">
          <div class="mission-track">
            <i class="mission-path" />
            {reached >= 1 ? (
              <span class="mission-flag sleep" style={{ left: `${flags.sleep}%` }} data-testid="mission-flag-sleep" aria-label="Schlafplatz">
                <SleepFlag />
              </span>
            ) : null}
            <span class="mission-flag hero" style={{ left: `${flags.hero}%` }} data-testid="mission-flag-hero">
              <HeroFlag />
            </span>
          </div>
        </div>
        <div class="mission-action-row">
          <div class="mission-pick">
            <button type="button" data-testid="mission-minus" disabled={stage <= 1} aria-label="weniger" onClick={() => props.onPick(stage - 1)}>
              <Minus />
            </button>
            <span class="mission-level" data-testid="mission-level">
              {stage}
            </span>
            <button type="button" data-testid="mission-plus" disabled={stage >= offered} aria-label="mehr" onClick={() => props.onPick(stage + 1)}>
              <Plus />
            </button>
          </div>
          <button type="button" class="mission-go" data-testid="mission-go" onClick={props.onStart}>
            <Play />
            Los!
          </button>
        </div>
        <p class={game.keys > 0 ? "mission-go-sub has-key" : "mission-go-sub"} data-testid="mission-go-sub">
          {game.keys > 0 ? (
            <>
              <KeyIcon />
              <Coin />
              <b>+{formatCompact(previewPaid.gold)}</b>
            </>
          ) : (
            <>
              <span>Ohne Schlüssel · nur</span>
              <Coin />
              <b>+{formatCompact(previewPaid.gold)}</b>
            </>
          )}
        </p>
      </div>
      {idleDropped.length > 0 ? (
        <button
          type="button"
          class="idle-loot-toast"
          data-testid="idle-loot-toast"
          onClick={() => setIdleDropped([])}
        >
          <span class="idle-loot-toast-items">
            {idleDropped.slice(0, 4).map((item) => (
              <span
                key={item.itemId}
                class="idle-loot-toast-tile"
                data-quality={item.quality}
                dangerouslySetInnerHTML={{
                  __html: itemArt(
                    { id: item.itemId, slot: item.slot, ilvl: item.ilvl, quality: item.quality, uniqueId: item.uniqueId },
                    doll.sex,
                  ).kachel,
                }}
              />
            ))}
          </span>
          <span class="idle-loot-toast-copy">
            <b>{idleDropped.length === 1 ? "Neue Ausrüstung!" : `${idleDropped.length} neue Teile!`}</b>
          </span>
        </button>
      ) : null}
      {flight === null ? null : <CoinFlight flight={flight} onLand={land} />}
    </section>
  );
}

function MissionList(props: {
  area: Area;
  stageOf: number;
  stage: number;
  onPick: (stage: number) => void;
  onBack: () => void;
  onGo: () => void;
}) {
  const rows = missionPicks(props.area, props.stageOf);
  return (
    <div class="mission-list" data-testid="mission-list">
      <div class="mission-list-bar">
        <button type="button" data-testid="mission-pick-back" onClick={props.onBack}>
          Zurück
        </button>
        <span class="area-art" dangerouslySetInnerHTML={{ __html: areaArt(props.area.art) }} />
        <b>{props.area.name}</b>
      </div>
      <div class="mission-list-rows">
        {rows.map((row) => {
          const faces = missionPreview(row.stage);
          return (
            <button
              key={row.stage}
              type="button"
              class={`mission-line${row.stage === props.stage ? " on" : ""}${row.mark === "next" ? " next" : ""}${row.boss ? " boss" : ""}`}
              data-testid={`mission-pick-${row.local}`}
              data-stage={String(row.stage)}
              data-status={row.mark}
              disabled={!canPick(row.mark)}
              onClick={() => props.onPick(row.stage)}
            >
              <span class="mission-line-no">{row.local}</span>
              <span class="mission-line-mark" aria-hidden="true">
                {row.mark === "won" ? <Check /> : row.mark === "locked" ? <Lock /> : <NextMark />}
              </span>
              <span class="mission-line-faces">
                {faces.map((face) => (
                  <i key={face.kindId} data-kind={face.kindId} data-role={face.role} dangerouslySetInnerHTML={{ __html: foeMarkup(face.kindId, face.variant, face.role) ?? "" }} />
                ))}
              </span>
              <span class="mission-line-name">
                {row.mark === "locked" ? `Nach Etappe ${row.stage - 1}` : faces.map((face) => face.name).join(" · ")}
              </span>
              {row.boss ? <span class="mission-line-boss">Boss</span> : null}
              <span class="mission-line-gold">
                <Coin />
                {formatCompact(row.gold)}
              </span>
            </button>
          );
        })}
      </div>
      <button type="button" class="mission-go" data-testid="mission-go" onClick={props.onGo}>
        <Play />
        Los!
      </button>
    </div>
  );
}

function FightView(props: {
  state: FightState;
  floats: readonly Shown[];
  fx: FightFx;
  mobDrops: readonly (readonly MobDropPreview[])[];
  lootWave: LootWave | null;
  hasKey: boolean;
  reduced: boolean;
  result: Result | null;
  pendingWin: PendingWin | null;
  bossDying: boolean;
  found: readonly LootItem[];
  chestOpen: boolean;
  figure: string;
  sex: "m" | "w";
  colors: ReturnType<typeof dollVars>;
  slots: readonly (SkillId | null)[];
  passiveSlots: readonly (SkillId | null)[];
  effSkillLevels: Readonly<Partial<Record<SkillId, number>>>;
  rainPrompt: { seed: number; durationMs: number; keyAvailable: boolean } | null;
  goldenWave4: boolean;
  winterSurpriseBanner: string | null;
  winterRunsLeft: number;
  ringDrops: readonly LootItem[];
  ringToast: LootItem | null;
  familyBoss?: FamilyBossStatus;
  companionHasAura?: boolean;
  charmCritSparks?: boolean;
  onFinishRain: (caught: number) => void;
  onGloveSkill: () => void;
  onSkill: (index: number) => void;
  onStop: () => void;
  onOpenWithKey: () => void;
  onSkipKey: () => void;
  onChest: () => void;
  onDone: () => void;
  onAgain: () => void;
}) {
  const state = props.state;
  const [confirmStop, setConfirmStop] = useState(false);
  useEffect(() => {
    if (!confirmStop) {
      return;
    }
    const timer = window.setTimeout(() => setConfirmStop(false), 3_000);
    return () => window.clearTimeout(timer);
  }, [confirmStop]);
  const foeX = foeLeftPercent(state.gap);
  const totalWaves = state.totalWaves ?? 9;
  const isFamilyBoss = state.familyBossId !== undefined;
  const isWinter = state.eventId === WINTER_MISSION_ID;
  const showKeyChest = props.hasKey && !isWinter && !isFamilyBoss;
  const foe = useMemo(
    () =>
      isFamilyBoss && state.familyBossId !== undefined
        ? familyBossFigure(state.familyBossId)
        : isWinter
          ? winterFoeFigure(state.index, props.goldenWave4)
          : foeFigure(state.stage, state.index),
    [isFamilyBoss, state.familyBossId, isWinter, state.stage, state.index, props.goldenWave4],
  );
  const goldText = props.result === null ? 0 : shownGold(props.result.winGold, props.result.chest, props.chestOpen);
  const motion = props.reduced ? "" : ` ${foe.move}`;
  const areaBoss = state.index === totalWaves && (isWinter || isFamilyBoss || isAreaBoss(state.stage)) ? " area-boss" : "";
  const areaId = isFamilyBoss
    ? state.familyBossId === "flutkrake"
      ? 2
      : state.familyBossId === "donnergreif"
        ? 3
        : state.familyBossId === "sumpfhydra"
          ? 4
          : state.familyBossId === "magmakoloss"
            ? 5
            : 1
    : areaOfStage(state.stage).id;
  const fx = props.fx;
  const kit = state.kit;
  const compDef = state.companionId ? companionById(state.companionId) : undefined;
  const compSpellActive =
    (state.companionDmgBuff ?? 0) > 0 ||
    (state.companionRateBuff ?? 0) > 0 ||
    (state.companionCritBuff ?? 0) > 0 ||
    (state.companionDrBuff ?? 0) > 0 ||
    (state.companionNextHitPct ?? 0) > 0 ||
    (state.companionRunBuff ?? 0) > 0 ||
    (state.companionShieldHp ?? 0) > 0;
  const compAuraOn = Boolean(state.companionId && (props.companionHasAura || compSpellActive));
  const hasShield = hasActiveCombatShield(kit, state.companionShieldHp);
  const frostNow = Math.max(0, Math.ceil(state.frostShield ?? 0));
  const frostMax = Math.max(0, Math.round(state.frostShieldMax ?? 0));
  const activeBuffs = combatActiveBuffs({
    kit,
    frostShield: frostNow,
    puddleTicks: state.puddleTicks ?? 0,
    stunTicks: state.stunTicks ?? 0,
    timeFreezeTicks: state.timeFreezeTicks ?? 0,
    moorJumpDodge: state.moorJumpDodge,
    moorJumpCounter: state.moorJumpCounter,
    spiegelCounter: state.spiegelCounter,
    vulkanBurnTicks: state.vulkanBurnTicks,
    companionShieldHp: state.companionShieldHp,
    companionDmgBuff: state.companionDmgBuff,
    companionRateBuff: state.companionRateBuff,
    companionCritBuff: state.companionCritBuff,
    companionDrBuff: state.companionDrBuff,
    companionNextHitPct: state.companionNextHitPct,
    companionRunBuff: state.companionRunBuff,
  });
  const hasSeelenfinder = state.uniques?.includes("seelenfinder") ?? false;
  const activePassives = props.passiveSlots.filter((id): id is SkillId => id !== null);
  const passiveCdr = useMemo(
    () => passiveCombatBonus(props.passiveSlots, props.effSkillLevels, state.heroAttrs, state.block > 0).cdrPct / 100,
    [props.passiveSlots, props.effSkillLevels, state.heroAttrs, state.block],
  );
  const heroHpMax = Math.max(1, Math.round(state.maxHp));
  const heroHpNow = Math.min(heroHpMax, Math.max(0, Math.ceil(state.hp)));
  const foeHpNow = Math.max(0, Math.ceil(state.foeHp));
  const overlayOpen = props.result !== null || props.pendingWin !== null || props.rainPrompt !== null;
  const bossFinishing = props.bossDying && !overlayOpen;
  const collectedLoot = showKeyChest ? props.mobDrops.slice(0, state.defeated).reduce((sum, list) => sum + list.length, 0) : 0;
  const chestRef = useRef<HTMLSpanElement | null>(null);
  const worldRef = useRef<HTMLDivElement | null>(null);
  const foeRef = useRef<HTMLDivElement | null>(null);
  const [flights, setFlights] = useState<readonly LootDropFlight[]>([]);
  const [chestBounce, setChestBounce] = useState(0);
  const flightTimers = useRef<Map<string, number>>(new Map());

  const landFlight = (id: string) => {
    const timer = flightTimers.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      flightTimers.current.delete(id);
    }
    setFlights((prev) => {
      if (!prev.some((item) => item.id === id)) {
        return prev;
      }
      setChestBounce((b) => b + 1);
      return prev.filter((item) => item.id !== id);
    });
  };

  useEffect(() => {
    const wave = props.lootWave;
    if (!showKeyChest || props.reduced || overlayOpen || wave === null || wave.items.length === 0) {
      return;
    }
    const TILE = 42;
    const DURATION_MS = 720;
    const STAGGER_MS = 130;
    const chestRect = chestRef.current?.getBoundingClientRect();
    const foeRect = foeRef.current?.getBoundingClientRect();
    const worldRect = worldRef.current?.getBoundingClientRect();
    const startX =
      foeRect && foeRect.width > 0
        ? foeRect.left + foeRect.width / 2
        : worldRect && worldRect.width > 0
          ? worldRect.left + (worldRect.width * foeLeftPercent(wave.foeGap)) / 100
          : 240;
    const startY =
      foeRect && foeRect.height > 0
        ? foeRect.top + foeRect.height * 0.45
        : worldRect && worldRect.height > 0
          ? worldRect.bottom - 110
          : 520;
    const targetX = chestRect && chestRect.width > 0 ? chestRect.left + chestRect.width / 2 : 36;
    const targetY = chestRect && chestRect.height > 0 ? chestRect.top + chestRect.height / 2 : 108;
    const x1 = Math.round(targetX - TILE / 2);
    const y1 = Math.round(targetY - TILE / 2);
    const created: LootDropFlight[] = wave.items.map((item, index) => {
      const fanX = (index - (wave.items.length - 1) / 2) * 16;
      const x0 = Math.round(startX + fanX - TILE / 2);
      const y0 = Math.round(startY - TILE / 2);
      const yArc = Math.max(14, Math.round(Math.min(y0 - 72, y1 - 28)));
      return {
        id: `${wave.seq}-${index}`,
        slot: item.slot,
        ilvl: item.ilvl,
        x0,
        y0,
        yArc,
        x1,
        y1,
        durationMs: DURATION_MS,
        delayMs: index * STAGGER_MS,
      };
    });
    setFlights((prev) => [...prev, ...created]);
    for (const flight of created) {
      const handle = window.setTimeout(() => {
        landFlight(flight.id);
      }, flight.durationMs + flight.delayMs + 250);
      flightTimers.current.set(flight.id, handle);
    }
  }, [props.lootWave?.seq]);

  useEffect(() => {
    if (!overlayOpen && showKeyChest) {
      return;
    }
    for (const timer of flightTimers.current.values()) {
      window.clearTimeout(timer);
    }
    flightTimers.current.clear();
    setFlights([]);
  }, [overlayOpen, showKeyChest]);

  useEffect(
    () => () => {
      for (const timer of flightTimers.current.values()) {
        window.clearTimeout(timer);
      }
      flightTimers.current.clear();
    },
    [],
  );
  const upcomingBossSkill = bossUpcomingSkill(state);
  const bossTelegraph = upcomingBossSkill !== null;
  const maxLeapArcPx = typeof window !== "undefined" && window.innerHeight <= 640 ? 96 : 138;
  const leapFlightPose =
    !props.reduced && state.phase === "run" && state.kit?.leapFlight === true
      ? computeLeapFlightPose(state.gap, state.kit.leapStartGap ?? state.gap, maxLeapArcPx)
      : null;
  const leapLandActive = !props.reduced && leapFlightPose === null && fx.leapLand > 0 && state.tick < fx.leapLandUntilTick;
  const bodyAnimActive = !props.reduced && fx.dollAnim !== null && state.tick < fx.dollAnimUntilTick;
  const suppressLunge =
    leapFlightPose !== null ||
    leapLandActive ||
    (bodyAnimActive &&
      (fx.dollAnim === "leap" ||
        fx.dollAnim === "whirl" ||
        fx.dollAnim === "moor" ||
        fx.dollAnim === "smash" ||
        fx.dollAnim === "dash"));
  const runnerFx =
    props.reduced
      ? ""
      : `${fx.heroHurt > 0 ? (fx.heroHurt % 2 === 0 ? " hurt-a" : " hurt-b") : ""}${
          fx.heroDodge > 0 ? (fx.heroDodge % 2 === 0 ? " dodge-a" : " dodge-b") : ""
        }${fx.heroBlock > 0 ? (fx.heroBlock % 2 === 0 ? " block-a" : " block-b") : ""}${
          leapFlightPose !== null
            ? " is-leap-flight"
            : leapLandActive
              ? fx.leapLand % 2 === 0
                ? " leap-land-a"
                : " leap-land-b"
              : bodyAnimActive
                ? `${fx.dollAnim === "whirl" && fx.heroWhirl > 0 ? (fx.heroWhirl % 2 === 0 ? " whirl-a" : " whirl-b") : ""}${
                    fx.dollAnim === "moor" && fx.moorJump > 0 ? (fx.moorJump % 2 === 0 ? " moor-hop-a" : " moor-hop-b") : ""
                  }${fx.dollAnim === "leap" && fx.heroLeap > 0 ? (fx.heroLeap % 2 === 0 ? " leap-a" : " leap-b") : ""}${
                    fx.dollAnim === "smash" && fx.heroSmash > 0 ? (fx.heroSmash % 2 === 0 ? " smash-a" : " smash-b") : ""
                  }${fx.dollAnim === "dash" && fx.heroDash > 0 ? (fx.heroDash % 2 === 0 ? " dash-a" : " dash-b") : ""}${
                    fx.dollAnim === "guard" && fx.heroGuard > 0 ? (fx.heroGuard % 2 === 0 ? " guard-a" : " guard-b") : ""
                  }${fx.dollAnim === "channel" && fx.heroChannel > 0 ? (fx.heroChannel % 2 === 0 ? " channel-a" : " channel-b") : ""}`
                : ""
        }`;
  const foeFx =
    props.reduced || (state.phase !== "fight" && !bossFinishing)
      ? ""
      : `${fx.multiStrike !== null ? (fx.multiStrike.seq % 2 === 0 ? " multi-hit-a" : " multi-hit-b") : fx.foeHit > 0 ? (fx.foeHit % 2 === 0 ? " hit-a" : " hit-b") : ""}${
          state.phase === "fight" && fx.foeStrike > 0 ? (fx.foeStrike % 2 === 0 ? " strike-a" : " strike-b") : ""
        }`;
  const worldFx =
    props.reduced ||
    (state.phase !== "fight" && state.phase !== "fade" && !bossFinishing) ||
    fx.lastShake === null ||
    state.tick >= fx.shakeUntilTick
      ? ""
      : fx.lastShake === "leapNow" && fx.leapLand > 0
        ? fx.leapLand % 2 === 0
          ? " leap-shake-now-a"
          : " leap-shake-now-b"
        : fx.lastShake === "leap" && fx.leapShake > 0
          ? fx.leapShake % 2 === 0
            ? " leap-shake-a"
            : " leap-shake-b"
          : fx.lastShake === "boss" && fx.bossShake > 0
            ? fx.bossShake % 2 === 0
              ? " boss-shake-a"
              : " boss-shake-b"
            : fx.foeCrit > 0
              ? fx.foeCrit % 2 === 0
                ? " crit-shake-a"
                : " crit-shake-b"
              : "";
  return (
    <section class="mission-stage" data-testid="mission-stage" data-phase={state.phase} data-area={String(areaId)}>
      <div class="mission-top">
        <div
          class={frostNow > 0 ? "mission-hp has-frost-shield" : "mission-hp"}
          role="progressbar"
          aria-label="Leben"
          aria-valuenow={heroHpNow}
          aria-valuemin={0}
          aria-valuemax={heroHpMax}
          data-maxhp={state.maxHp}
          data-frostshield={frostNow}
        >
          <span style={{ width: `${(state.hp / state.maxHp) * 100}%` }} />
          {frostNow > 0 ? (
            <i
              class="mission-hp-frost"
              data-testid="hero-frost-shield-bar"
              style={{ width: `${Math.min(100, (frostNow / state.maxHp) * 100)}%` }}
            />
          ) : null}
          <em class="mission-hp-num" data-testid="hero-hp-num">
            {heroHpMax >= 10_000 ? `${formatCompact(heroHpNow)}/${formatCompact(heroHpMax)}` : `${heroHpNow}/${heroHpMax}`}
            {frostNow > 0 ? ` · ❄️+${frostNow}` : ""}
          </em>
        </div>
        {!overlayOpen ? (
          <button
            type="button"
            class={confirmStop ? "mission-stop is-confirm" : "mission-stop"}
            data-testid="mission-stop"
            onClick={() => {
              if (confirmStop) {
                setConfirmStop(false);
                props.onStop();
                return;
              }
              setConfirmStop(true);
            }}
          >
            {confirmStop ? "Wirklich?" : "Beenden"}
          </button>
        ) : null}
      </div>
      <div class="mission-progress" aria-hidden="true">
        {Array.from({ length: totalWaves }, (_, index) => (
          <i key={index} class={state.defeated > index ? "done" : state.index === index + 1 ? "now" : ""} />
        ))}
      </div>
      {!overlayOpen && (showKeyChest || isFamilyBoss || hasSeelenfinder || activeBuffs.length > 0 || activePassives.length > 0 || (isWinter && (state.index === 3 || (props.goldenWave4 && state.index === 4)))) ? (
        <div class="fight-hud-strip">
          {showKeyChest ? (
            <span
              ref={chestRef}
              key={chestBounce > 0 ? `b-${chestBounce}` : `d-${fx.lootDrop}`}
              class={chestBounce > 0 || fx.lootDrop > 0 ? "fight-chest-count is-pop" : "fight-chest-count"}
              data-testid="fight-chest-count"
              aria-label={`${collectedLoot} Gegenstände in der Missions-Truhe`}
            >
              <MiniChest on={collectedLoot > 0} />
              <b>{collectedLoot}</b>
            </span>
          ) : null}
          {isFamilyBoss || hasSeelenfinder || activeBuffs.length > 0 || (isWinter && (state.index === 3 || (props.goldenWave4 && state.index === 4))) ? (
            <div class="mission-buffs" data-testid="mission-buffs">
              {isFamilyBoss ? (
                <>
                  <span class="mission-buff is-raid-timer" data-testid="raid-timer">
                    ⏱️ {Math.floor((state.raidTicksElapsed ?? 0) * STEP)}s
                  </span>
                  {(state.raidEnrageStacks ?? 0) > 0 ? (
                    <span class="mission-buff is-raid-enrage" data-testid="raid-enrage">
                      🔥 Wut ×{state.raidEnrageStacks}
                    </span>
                  ) : null}
                  <span class="mission-buff is-raid-dmg" data-testid="raid-damage">
                    ⚔️ {formatCompact(Math.round(state.raidDamageDealt ?? 0))}
                  </span>
                  {(state.raidHelperCount ?? 0) > 0 ? (
                    <span class="mission-buff is-spd" data-testid="raid-team-buff">
                      👥 +{Math.min(25, (state.raidHelperCount ?? 0) * 5)}%
                    </span>
                  ) : null}
                </>
              ) : null}
              {hasSeelenfinder ? (
                <span class="mission-buff is-seelenfinder" data-testid="buff-seelenfinder">
                  🔮 {state.ringCharges ?? 0}/100
                </span>
              ) : null}
              {isWinter && state.index === 3 ? (
                <span class="mission-buff is-atk" data-testid="winter-goblin-badge">
                  Geschenk-Wichtel ★
                </span>
              ) : null}
              {isWinter && props.goldenWave4 && state.index === 4 ? (
                <span class="mission-buff is-atk" data-testid="winter-snowman-badge">
                  Goldener Schneemann ★
                </span>
              ) : null}
              {activeBuffs.map((buff) => (
                <span key={buff.key} class={`mission-buff is-${buff.tone}`}>
                  {buff.label}
                </span>
              ))}
            </div>
          ) : null}
          {activePassives.length > 0 ? (
            <div class="mission-passive-badges" data-testid="mission-passive-badges" aria-label="Aktive passive Fähigkeiten">
              {activePassives.map((id) => {
                const name = skillById(id)?.name ?? id;
                const spent =
                  (id === "notfunke" && state.kit?.spark === false) ||
                  (id === "phoenixherz" && state.kit?.phoenixReady === false);
                return (
                  <span
                    key={id}
                    class={`mission-passive-badge${spent ? " is-spent" : ""}`}
                    data-testid={`mission-passive-${id}`}
                    data-spent={spent ? "1" : "0"}
                    title={spent ? `${name} (verbraucht)` : `${name} (aktiv)`}
                    aria-label={spent ? `${name} verbraucht` : `${name} aktiv`}
                  >
                    <span dangerouslySetInnerHTML={{ __html: skillSvg(id) }} />
                  </span>
                );
              })}
            </div>
          ) : null}
        </div>
      ) : null}
      <div ref={worldRef} class={`mission-world${isWinter ? " is-winter" : ""}${worldFx}`}>
        <Strip
          className="mission-clouds"
          offset={parallaxOffset(state.travel, 0.12, props.reduced)}
          svg={isWinter ? sceneTileByTheme("winter", "clouds") : sceneTile(areaId, "clouds")}
        />
        <Strip
          className="mission-hills back"
          offset={parallaxOffset(state.travel, 0.2, props.reduced)}
          svg={isWinter ? sceneTileByTheme("winter", "hillBack") : sceneTile(areaId, "hillBack")}
        />
        <Strip
          className="mission-hills front"
          offset={parallaxOffset(state.travel, 0.35, props.reduced)}
          svg={isWinter ? sceneTileByTheme("winter", "hillFront") : sceneTile(areaId, "hillFront")}
        />
        <Strip
          className="mission-trees"
          offset={parallaxOffset(state.travel, 0.5, props.reduced)}
          svg={isWinter ? sceneTileByTheme("winter", "trees") : sceneTile(areaId, "trees")}
        />
        <Strip
          className="mission-ground"
          offset={parallaxOffset(state.travel, 1, props.reduced)}
          svg={isWinter ? sceneTileByTheme("winter", "ground") : sceneTile(areaId, "ground")}
        />
        {isWinter && !props.reduced && !overlayOpen ? (
          <div class="winter-snow" aria-hidden="true">
            {Array.from({ length: 12 }, (_, idx) => (
              <i key={idx} class={`flake f-${idx + 1}`} />
            ))}
          </div>
        ) : null}
        {isWinter && props.winterSurpriseBanner !== null && !overlayOpen ? (
          <div class="winter-surprise-toast" data-testid="winter-surprise-banner">
            {props.winterSurpriseBanner}
          </div>
        ) : null}
        {!overlayOpen && props.ringToast !== null ? (
          <div class="ring-drop-toast" data-testid="ring-bonus-drop-toast">
            <span
              class="ring-drop-toast-tile"
              dangerouslySetInnerHTML={{
                __html: itemArt(
                  {
                    id: props.ringToast.itemId,
                    slot: props.ringToast.slot,
                    ilvl: props.ringToast.ilvl,
                    quality: props.ringToast.quality,
                    uniqueId: props.ringToast.uniqueId,
                  },
                  props.sex,
                ).kachel,
              }}
            />
            <div class="ring-drop-toast-text">
              <b>🔮 Seelenfinder · +50% Beuteglück</b>
              <span>{itemWord(props.ringToast)}</span>
            </div>
          </div>
        ) : null}
        <div class="mission-groundline" data-testid="mission-groundline" />
        {isFamilyBoss && (props.familyBoss?.teammates.length ?? 0) > 0 && !overlayOpen ? (
          <div class={state.companionId ? "fboss-companions has-pet" : "fboss-companions"} data-testid="fboss-companions" aria-label="Aktive Familien-Gefährten">
            {props.familyBoss!.teammates.slice(0, 4).map((mate) => (
              <span key={mate.personId} class={mate.attackedBoss ? "fboss-companion is-raider" : "fboss-companion"} title={mate.name}>
                <Portrait person={mate.personId} level={mate.level} look={portraitLook(mate.look)} frame="who" />
              </span>
            ))}
          </div>
        ) : null}
        {isFamilyBoss && !props.reduced && fx.companionSpark > 0 ? <CompanionAssistFx key={`comp-${fx.companionSpark}`} /> : null}
        {isFamilyBoss && !props.reduced && fx.familyBossFx !== null ? (
          <FamilyBossArenaFx key={`fbarena-${fx.familyBossFx.seq}-${fx.familyBossFx.skill}`} cast={fx.familyBossFx} />
        ) : null}
        <div
          class="mission-goal"
          data-testid="mission-goal"
          aria-hidden="true"
          style={{ transform: `translateX(${parallaxOffset(state.travel, 1, props.reduced)}px)` }}
        >
          <span>{state.stage}</span>
          <i />
        </div>
        <div class={`mission-runner look-bilderbuch${props.reduced || state.lunge > 0 || bodyAnimActive || leapFlightPose !== null || leapLandActive ? "" : " hop"}${state.lunge > 0 && !suppressLunge ? " lunge" : ""}${suppressLunge ? " is-body-anim" : ""}${hasShield ? " has-shield" : ""}${frostNow > 0 ? " has-frost" : ""}${(state.heroInkTicks ?? 0) > 0 ? " is-inked" : ""}${(state.moorJumpDodge || state.moorJumpCounter) ? " is-moor-ready" : ""}${runnerFx}`}>
          {compAuraOn ? (
            <i
              class={compSpellActive ? "comp-hero-aura is-spell-active" : "comp-hero-aura"}
              data-testid="comp-hero-aura"
              style={compDef ? { "--comp-accent": compDef.accent } : undefined}
              aria-hidden="true"
            />
          ) : null}
          {state.uniques?.includes("zeitgreifer") && !overlayOpen ? (
            <button
              type="button"
              class={`glove-skill-btn${state.phase === "fight" && (state.gloveCd ?? 0) === 0 ? " is-ready" : ""}`}
              data-testid="glove-skill-btn"
              aria-label="Zeitsprung"
              disabled={state.phase !== "fight" || (state.gloveCd ?? 0) > 0}
              onClick={(event) => {
                event.stopPropagation();
                props.onGloveSkill();
              }}
            >
              <span class="glove-skill-icon" aria-hidden="true">⏳</span>
              <i
                class="mission-ring"
                style={{ "--cool": `${Math.min(100, Math.max(0, ((state.gloveCd ?? 0) / ZEITGREIFER_CD_TICKS) * 100))}%` }}
              />
              <CoolCount ticks={state.gloveCd ?? 0} testId="cd-zeitgreifer" />
            </button>
          ) : null}
          {!props.reduced && fx.timeFreeze > 0 ? <TimeFreezeWaveFx key={`tfreeze-${fx.timeFreeze}`} /> : null}
          <HeroSkillAuras kit={kit} />
          <FrostShieldAura active={frostNow > 0} ratio={frostMax > 0 ? frostNow / frostMax : 0} />
          {!props.reduced && fx.frostBreak > 0 ? <FrostShieldShatterFx key={`fbreak-${fx.frostBreak}`} /> : null}
          {!props.reduced && fx.moorJump > 0 ? <MoorJumpFx key={`moorjump-${fx.moorJump}`} /> : null}
          {leapFlightPose !== null ? (
            <div
              class="leap-flight-shadow"
              data-testid="leap-flight-shadow"
              style={{ transform: `translateX(-50%) scale(${leapFlightPose.shadowScale})` }}
              aria-hidden="true"
            />
          ) : null}
          <div
            class="doll-host"
            style={
              leapFlightPose !== null
                ? {
                    ...props.colors,
                    transform: `translate(${leapFlightPose.xPx}px, ${leapFlightPose.yPx}px) rotate(${leapFlightPose.rotateDeg}deg) scale(${leapFlightPose.scaleX}, ${leapFlightPose.scaleY})`,
                  }
                : props.colors
            }
            dangerouslySetInnerHTML={{ __html: props.figure }}
          />
          {state.lunge > 0 && !leapFlightPose && !leapLandActive && !(bodyAnimActive && (fx.dollAnim === "leap" || fx.dollAnim === "whirl")) ? (
            <SlashArc crit={state.charge || (state.kit?.kampfrausch ?? 0) > 0 || fx.lastFoeCrit} />
          ) : null}
          {!props.reduced && fx.heroHeal > 0 ? <HealHearts key={`heal-${fx.heroHeal}`} /> : null}
          {!props.reduced && fx.heroDodge > 0 ? <DodgeWind key={`dodge-${fx.heroDodge}`} /> : null}
          {!props.reduced && fx.heroBlock > 0 ? <BlockFlash key={`block-${fx.heroBlock}`} /> : null}
          {!props.reduced && fx.glutherzHeal > 0 ? <GlutherzHealFx key={`glutherz-${fx.glutherzHeal}`} /> : null}
          {!props.reduced && fx.spiegelBash > 0 ? <SpiegelBashFx key={`spiegel-${fx.spiegelBash}`} /> : null}
          {!props.reduced && fx.heroSkill !== null ? (
            <SkillCastFx key={`hskill-${fx.heroSkill.seq}-${fx.heroSkill.skill}`} skill={fx.heroSkill.skill} />
          ) : null}
          {!props.reduced && fx.heroLeap > 0 ? (
            <SkillCastFx key={`hleap-${fx.heroLeap}`} skill="mutsprung" />
          ) : null}
          {!props.reduced && fx.leapLand > 0 ? (
            <LeapImpactFx key={`hleap-land-${fx.leapLand}`} />
          ) : null}
          {!props.reduced && fx.bossHeroFx !== null ? (
            <BossSkillFx key={`bhero-${fx.bossHeroFx.seq}-${fx.bossHeroFx.skill}`} skill={fx.bossHeroFx.skill} />
          ) : null}
        </div>
        {state.companionId ? (
          <div
            key={state.companionCastSeq ?? 0}
            class={`mission-companion${isFlyingCompanion(state.companionId as CompanionId) ? " is-flying" : ""}${(state.companionCastSeq ?? 0) > 0 && !props.reduced ? " is-casting" : ""}${compAuraOn ? " has-aura" : ""}${compSpellActive ? " is-spell-active" : ""}`}
            data-companion={state.companionId}
            data-testid="mission-companion"
            style={compDef ? { "--comp-accent": compDef.accent } : undefined}
            aria-hidden="true"
          >
            {compAuraOn ? <i class="comp-pet-aura" data-testid="comp-pet-aura" aria-hidden="true" /> : null}
            <span
              class="comp-art-wrap"
              dangerouslySetInnerHTML={{
                __html: companionSvg(state.companionId as CompanionId, state.companionStage ?? 1),
              }}
            />
          </div>
        ) : null}
        {state.phase !== "won" || bossFinishing ? (
          <div
            ref={foeRef}
            class={`mission-foe${state.index === totalWaves ? " boss" : ""}${areaBoss}${state.phase === "fade" || bossFinishing ? " gone" : ""}${bossTelegraph ? " is-telegraph" : ""}${isFamilyBoss && (state.raidEnrageStacks ?? 0) > 0 ? " is-enraged" : ""}${(state.timeFreezeTicks ?? 0) > 0 ? " is-frozen" : ""}${(state.stunTicks ?? 0) > 0 ? " is-stunned" : ""}${motion}${foeFx}`}
            style={{ left: `${foeX}%`, "--slime-crown": foe.crownPx === null ? undefined : `${foe.crownPx}px` }}
            data-boss={state.index === totalWaves ? "1" : "0"}
            data-kind={foe.kindId}
            data-move={foe.move}
            data-telegraph={upcomingBossSkill ?? undefined}
            data-testid="mission-foe"
          >
            <div class="foe-hp">
              <span style={{ width: `${state.foeMax === 0 ? 0 : Math.max(0, Math.min(100, (state.foeHp / state.foeMax) * 100))}%` }} />
              {state.foeMax > 0 ? <em class="foe-hp-num">{foeHpNow >= 10_000 ? formatCompact(foeHpNow) : foeHpNow}</em> : null}
            </div>
            <FoeSkillAuras kit={kit} />
            <BossBuffAuras state={state} />
            <WellenPuddleFx active={(state.puddleTicks ?? 0) > 0} seq={state.puddleSeq ?? 0} />
            <FoeStunFx active={(state.stunTicks ?? 0) > 0} seq={state.stunSeq ?? 0} />
            <TimeFreezeAura active={(state.timeFreezeTicks ?? 0) > 0} />
            {!props.reduced && upcomingBossSkill !== null ? <BossTelegraphBadge skill={upcomingBossSkill} /> : null}
            {foe.html === null ? <Slime color={foe.color} /> : <div class="slime-slot" dangerouslySetInnerHTML={{ __html: foe.html }} />}
            {!props.reduced && (state.phase === "fight" || state.phase === "fade" || bossFinishing) && fx.foeHit > 0 ? (
              <HitBurst key={`hit-${state.index}-${fx.foeHit}`} crit={fx.lastFoeCrit} charmSparks={fx.lastFoeCrit && props.charmCritSparks === true} />
            ) : null}
            {!props.reduced && fx.sturmLightning > 0 ? <SturmherzLightningFx key={`lightning-${fx.sturmLightning}`} /> : null}
            {!props.reduced && fx.vulkanWave > 0 ? <VulkanWaveFx key={`vulkanwave-${fx.vulkanWave}`} /> : null}
            {!props.reduced && fx.bollwerkBlast > 0 ? <BollwerkBlastFx key={`bblast-${fx.bollwerkBlast}`} /> : null}
            {!props.reduced && fx.foeSkill !== null ? (
              <SkillCastFx key={`fskill-${fx.foeSkill.seq}-${fx.foeSkill.skill}`} skill={fx.foeSkill.skill} />
            ) : null}
            {!props.reduced && fx.multiStrike !== null ? (
              <MultiStrikeFx key={`mstrike-${fx.multiStrike.seq}-${fx.multiStrike.skill}`} skill={fx.multiStrike.skill} count={fx.multiStrike.count} />
            ) : null}
            {!props.reduced && fx.bossFoeFx !== null ? (
              <BossSkillFx key={`bfoe-${fx.bossFoeFx.seq}-${fx.bossFoeFx.skill}`} skill={fx.bossFoeFx.skill} />
            ) : null}
            {!props.reduced && (state.phase === "fade" || bossFinishing) ? <KoPuff key={`ko-${state.index}`} /> : null}
          </div>
        ) : null}
        {showKeyChest && !props.reduced && !overlayOpen && flights.length > 0
          ? createPortal(
              <div class="loot-flight-layer" aria-hidden="true">
                {flights.map((flight) => (
                  <span
                    key={flight.id}
                    class="loot-flight-x"
                    data-testid="fight-loot-drop"
                    data-slot={flight.slot}
                    style={{
                      "--x0": `${flight.x0}px`,
                      "--x1": `${flight.x1}px`,
                      "--ms": `${flight.durationMs}ms`,
                      "--delay": `${flight.delayMs}ms`,
                    }}
                    onAnimationEnd={(event) => {
                      if (event.animationName === "loot-flight-x") {
                        landFlight(flight.id);
                      }
                    }}
                  >
                    <span
                      class="loot-flight-y"
                      style={{
                        "--y0": `${flight.y0}px`,
                        "--y-arc": `${flight.yArc}px`,
                        "--y1": `${flight.y1}px`,
                        "--ms": `${flight.durationMs}ms`,
                        "--delay": `${flight.delayMs}ms`,
                      }}
                    >
                      <span
                        class="loot-flight-tile"
                        dangerouslySetInnerHTML={{
                          __html: itemArt({ slot: flight.slot, ilvl: flight.ilvl, quality: 0 }, props.sex).kachel,
                        }}
                      />
                    </span>
                  </span>
                ))}
              </div>,
              document.body,
            )
          : null}
        {!overlayOpen
          ? props.floats.map((item) => (
              <b
                key={item.id}
                class={item.burst ? `mission-float ${item.kind} is-burst` : `mission-float ${item.kind}`}
                data-testid="mission-hit"
                data-burst={item.burst ? "1" : undefined}
                style={{
                  left: item.at === "hero" ? "24%" : `${item.burst ? Math.min(68, foeX) : foeX}%`,
                  "--float-dx": `${item.dx}px`,
                  "--float-dy": `${item.dy}px`,
                  animationDelay: `${item.delayMs}ms`,
                }}
              >
                {item.kind === "dodge" ? (
                  <Swoosh />
                ) : item.kind === "slip" ? (
                  <span aria-label="Pfütze verfehlt">💧×</span>
                ) : item.kind === "block" ? (
                  <ShieldBlock />
                ) : item.kind === "lightning" ? (
                  <>⚡{Math.round(item.amount)}</>
                ) : item.kind === "frostAbsorb" ? (
                  <>❄️−{Math.round(item.amount)}</>
                ) : item.kind === "shieldAbsorb" ? (
                  <>{item.label ?? "🛡️"}−{Math.round(item.amount)}</>
                ) : item.kind === "companionAbsorb" ? (
                  <>🐾−{Math.round(item.amount)}</>
                ) : item.kind === "stun" ? (
                  <>💫 Betäubt!</>
                ) : item.kind === "timeFreeze" ? (
                  <>⏳ Zeitstopp!</>
                ) : item.kind === "inkMiss" ? (
                  <>💨 Tinte!</>
                ) : item.kind === "moorJump" ? (
                  <>🐸 Hüpf!</>
                ) : item.kind === "vulkanWave" ? (
                  <>🌋 {Math.round(item.amount)}</>
                ) : item.kind === "burn" ? (
                  <>🔥 {Math.round(item.amount)}</>
                ) : item.kind === "spiegelBash" ? (
                  <>🪞 {Math.round(item.amount)}</>
                ) : item.kind === "glutherzHeal" ? (
                  <>❤️‍🔥 +{Math.round(item.amount)}</>
                ) : item.kind === "thorns" ? (
                  <>
                    <ThornsTwig />
                    {Math.round(item.amount)}
                  </>
                ) : item.kind === "acid" ? (
                  <>🧪 −{Math.round(item.amount)}</>
                ) : item.kind === "teamHelp" ? (
                  <>⭐ Team +{Math.round(item.amount)}</>
                ) : item.kind === "companionSpell" ? (
                  <>✨ {item.label ?? `+${Math.round(item.amount)}`}</>
                ) : item.kind === "crit" ? (
                  <>
                    <CritStar />
                    {Math.round(item.amount)}
                  </>
                ) : item.kind === "bossHeal" ? (
                  `+${Math.round(item.amount)}`
                ) : (
                  Math.round(item.amount)
                )}
              </b>
            ))
          : null}
      </div>
      <div class="mission-controls">
        <div class="mission-skills">
          {props.slots.map((id, index) => {
                if (id === null) {
                  return (
                    <button
                      key={`locked-${index}`}
                      type="button"
                      class="mission-skill is-locked"
                      data-testid={`skill-${index + 1}`}
                      data-locked="1"
                      aria-label={`Fähigkeitsplatz ${index + 1} frei`}
                      disabled
                    >
                      <span class="mission-skill-face" />
                      <span class="mission-skill-label" />
                    </button>
                  );
                }
                const cooling = (state.kit?.cd[index] ?? 0) > 0;
                const sneakUsed = id === "schleichen" && state.kit?.sneakUsed === true;
                const sneakBossLock = id === "schleichen" && state.index === totalWaves;
                const disabled = cooling || sneakUsed || sneakBossLock;
                const effLv = Math.max(1, props.effSkillLevels[id] ?? 1);
                return (
                  <button
                    key={`${id}-${index}`}
                    type="button"
                    class={`mission-skill${cooling ? " is-cooling" : ""}${sneakUsed ? " is-spent" : ""}${sneakBossLock ? " is-locked" : ""}`}
                    data-testid={`skill-${index + 1}`}
                    data-skill={id}
                    aria-label={skillById(id)?.name ?? id}
                    disabled={disabled}
                    onClick={() => props.onSkill(index)}
                  >
                    <span class="mission-skill-face">
                      <span dangerouslySetInnerHTML={{ __html: skillSvg(id) }} />
                      {id === "schleichen" ? (
                        <span class="mission-passive-badge" data-testid="sneak-badge">
                          {sneakUsed ? "Aus" : sneakBossLock ? "Boss" : "1×"}
                        </span>
                      ) : (
                        <>
                          <i class="mission-ring" style={{ "--cool": `${ringPercent(state, id, index, effLv, passiveCdr)}%` }} />
                          <CoolCount ticks={state.kit?.cd[index] ?? 0} testId={`cd-${id}`} />
                        </>
                      )}
                    </span>
                    <span class="mission-skill-label" data-testid={`label-${id}`}>
                      {id === "schleichen" ? "Schleichen" : skillById(id)?.name}
                    </span>
                  </button>
                );
              })}
        </div>
      </div>
      {props.pendingWin !== null && props.result === null ? (
        <div class="mission-result is-key-choice" data-testid="mission-key-choice">
          <div class="mission-banner" data-testid="mission-banner">
            GESCHAFFT!
          </div>
          <div class="mission-plus" data-testid="mission-plus">
            <Coin />+{formatCompact(props.pendingWin.winOnlyGold)}
          </div>
          <button
            type="button"
            class="mission-chest is-waiting"
            data-testid="mission-chest"
            data-open="0"
            aria-label="Truhe mit 1 Schlüssel öffnen"
            onClick={props.onOpenWithKey}
          >
            <Chest open={false} />
            <span class="mission-chest-hint">
              {props.pendingWin.chestItemCount === 1 ? "1 Teil in der Truhe" : `${props.pendingWin.chestItemCount} Teile in der Truhe`}
            </span>
          </button>
          <div class="mission-choice-actions">
            <button type="button" class="mission-choice-open" data-testid="mission-open-key" onClick={props.onOpenWithKey}>
              <KeyIcon />
              <span>Mit 1 Schlüssel öffnen (+{formatCompact(props.pendingWin.chestGold)} Gold)</span>
            </button>
            <button type="button" class="mission-choice-skip" data-testid="mission-skip-key" onClick={props.onSkipKey}>
              Schlüssel sparen (nur Gold)
            </button>
          </div>
        </div>
      ) : null}
      {props.result !== null ? (
        <div class={props.result.trophy !== null ? "mission-result is-unique" : "mission-result"}>
          <div
            class={
              props.result.raidSummary !== undefined
                ? props.result.raidSummary.ko && !props.result.raidSummary.defeated
                  ? "mission-banner is-raid is-raid-ko"
                  : "mission-banner is-raid"
                : "mission-banner"
            }
            data-testid="mission-banner"
          >
            {props.result.raidSummary !== undefined
              ? props.result.raidSummary.defeated
                ? "BOSS BESIEGT!"
                : props.result.raidSummary.ko
                  ? "TAPFER GEKÄMPFT!"
                  : "DURCHGEHALTEN!"
              : props.result.won
                ? "GESCHAFFT!"
                : "FAST!"}
          </div>
          <div class="mission-plus" data-testid="mission-plus">
            <Coin />+{formatCompact(goldText)}
          </div>
          {!props.result.won && props.result.raidSummary === undefined ? (
            (() => {
              const diag = diagnoseMissionDefeat({
                heroLevel: state.heroLevel,
                stage: state.stage,
                waveIndex: state.index,
                totalWaves,
                foeHp: state.foeHp,
                foeMax: state.foeMax,
                durationS: durationSeconds(elapsedS(state)),
              });
              return (
                <div class="mission-defeat-diag" data-testid="mission-defeat-diag">
                  <strong>{diag.summary}</strong>
                  <span>{diag.tip}</span>
                </div>
              );
            })()
          ) : null}
          {props.result.trophy === null ? null : (
            <div
              class={props.chestOpen ? "mission-unique is-burst" : "mission-unique"}
              data-testid="unique-found"
              data-open={props.chestOpen ? "1" : "0"}
            >
              <div class="mission-unique-stage">
                <svg class="mission-unique-rays" viewBox="0 0 200 200" aria-hidden="true" dangerouslySetInnerHTML={{ __html: rayCrown() }} />
                <div class="mission-unique-sparks" aria-hidden="true">
                  <SparkStar className="s1" />
                  <SparkStar className="s2" />
                  <SparkStar className="s3" />
                  <SparkStar className="s4" />
                  <SparkStar className="s5" />
                  <SparkStar className="s6" />
                </div>
                <UniqueCrown />
                <span
                  class="mission-unique-frame"
                  dangerouslySetInnerHTML={{
                    __html: itemArt(
                      { slot: props.result.trophy.slot, ilvl: props.result.trophy.ilvl, quality: 5, uniqueId: props.result.trophy.uniqueId },
                      props.sex,
                    ).kachel,
                  }}
                />
              </div>
              <span class="mission-unique-ribbon">★ EINZIGARTIG ★</span>
              <b class="mission-unique-name">{props.result.trophy.name}</b>
              {props.result.trophy.legendaryPower ? (
                <span class="mission-unique-power">
                  {props.result.trophy.legendaryPower.icon} {props.result.trophy.legendaryPower.summary}
                </span>
              ) : null}
            </div>
          )}
          {props.result.raidSummary !== undefined ? (
            <div class="fboss-result-card" data-testid="fboss-result">
              <b>{props.result.raidSummary.bossName}</b>
              <span class="fboss-result-dmg" data-testid="fboss-result-dmg">
                ⚔️ {formatCompact(props.result.raidSummary.damage)} Schaden zugefügt!
              </span>
              <span class="fboss-result-meta" data-testid="fboss-result-meta">
                ⏱️ {props.result.raidSummary.survivedS}s durchgehalten
                {props.result.raidSummary.enrageStacks > 0 ? ` · 🔥 Wut ×${props.result.raidSummary.enrageStacks}` : ""}
              </span>
              <span class="fboss-result-hp">
                {props.result.raidSummary.defeated
                  ? "🏆 Gemeinsam besiegt!"
                  : `Noch ${props.result.raidSummary.newHpPercent}% Boss-LP übrig`}
              </span>
            </div>
          ) : isWinter ? (
            <div class="winter-result-card" data-testid="winter-result-card">
              <div class="winter-result-row">
                <span class="winter-result-pill">
                  🎁 ×{props.result.winterSummary?.caught ?? 0}
                  {(props.result.winterSummary?.caught ?? 0) > 0 && props.result.won ? (
                    <>
                      {" "}
                      · +{(props.result.winterSummary?.caught ?? 0) * WINTER_GIFT_GOLD_PCT}% <Coin />
                    </>
                  ) : null}
                </span>
                {props.result.won ? (
                  <span class="winter-result-pill is-star" data-testid="winter-result-stars">
                    <MiniWinterTreeIcon /> ★ +{props.result.winterSummary?.stars ?? WINTER_WIN_STARS}
                  </span>
                ) : null}
              </div>
              {props.result.winterSummary?.bonusKey ? (
                <span class="winter-result-badge is-key" data-testid="winter-result-key">
                  <KeyIcon /> +1
                </span>
              ) : props.result.winterSummary?.goldJackpot ? (
                <span class="winter-result-badge is-gold" data-testid="winter-result-jackpot">
                  🎁≥10 ✨ +{WINTER_BONUS_GOLD_PCT}% <Coin />
                </span>
              ) : null}
              {props.result.winterSummary?.goldenSnowman ? (
                <span class="winter-result-badge is-gold" data-testid="winter-result-snowman">
                  <MiniGoldSnowmanIcon /> +{WINTER_BONUS_GOLD_PCT}% <Coin />
                </span>
              ) : null}
            </div>
          ) : props.result.chest > 0 ? (
            <button
              type="button"
              class={
                props.chestOpen
                  ? "mission-chest"
                  : props.result.trophy !== null
                    ? "mission-chest is-waiting is-unique-chest"
                    : "mission-chest is-waiting"
              }
              data-testid="mission-chest"
              data-open={props.chestOpen ? "1" : "0"}
              aria-label={props.chestOpen ? "Truhe offen" : "Truhe öffnen"}
              onClick={props.onChest}
            >
              <Chest open={props.chestOpen} />
            </button>
          ) : props.result.won ? (
            <div class="mission-no-chest" data-testid="mission-chest-off">
              <span class="mission-chest-off" role="img" aria-label="keine Truhe">
                <Chest open={false} />
              </span>
              <span class="mission-no-chest-hint">Ohne Schlüssel</span>
            </div>
          ) : null}
          {!isWinter && props.result.chest > 0 ? <FoundRow open={props.chestOpen} items={props.found} sex={props.sex} /> : null}
          {props.ringDrops.length > 0 ? (
            <div class="ring-result-drops" data-testid="ring-result-drops">
              <span class="ring-result-label">🔮 Seelenfinder-Fund</span>
              <div class="ring-result-items">
                {props.ringDrops.map((item) => (
                  <span
                    key={item.itemId}
                    class="mission-found-item"
                    role="img"
                    aria-label={itemWord(item)}
                    data-quality={item.quality}
                    dangerouslySetInnerHTML={{
                      __html: itemArt(
                        { id: item.itemId, slot: item.slot, ilvl: item.ilvl, quality: item.quality, uniqueId: item.uniqueId },
                        props.sex,
                      ).kachel,
                    }}
                  />
                ))}
              </div>
            </div>
          ) : null}
          {props.result.won ? (
            <button type="button" class="mission-done" data-testid="mission-done" aria-label="fertig" onClick={props.onDone}>
              <Check />
            </button>
          ) : (
            <div class="mission-row">
              {!isWinter || props.winterRunsLeft > 0 ? (
                <button type="button" class="mission-again" data-testid="mission-again" aria-label="Nochmal" onClick={props.onAgain}>
                  <Again />
                </button>
              ) : null}
              <button type="button" class="mission-back" data-testid="mission-back" aria-label="Zurück" onClick={props.onDone}>
                <Back />
              </button>
            </div>
          )}
        </div>
      ) : null}
      {props.rainPrompt !== null ? (
        <WinterGiftRain
          seed={props.rainPrompt.seed}
          durationMs={props.rainPrompt.durationMs}
          keyAvailable={props.rainPrompt.keyAvailable}
          reduced={props.reduced}
          onFinish={props.onFinishRain}
        />
      ) : null}
    </section>
  );
}

type Shown = FloatText & { id: string; at: "hero" | "foe"; dx: number; dy: number; delayMs: number; burst: boolean };
type FightFx = {
  foeHit: number;
  foeCrit: number;
  lastFoeCrit: boolean;
  foeStrike: number;
  heroHurt: number;
  heroDodge: number;
  heroBlock: number;
  heroHeal: number;
  heroSkill: SkillCast | null;
  foeSkill: SkillCast | null;
  bossHeroFx: BossSkillCast | null;
  bossFoeFx: BossSkillCast | null;
  bossShake: number;
  leapShake: number;
  leapLand: number;
  leapLandUntilTick: number;
  lastShake: "boss" | "crit" | "leap" | "leapNow" | null;
  shakeUntilTick: number;
  sturmLightning: number;
  frostBreak: number;
  timeFreeze: number;
  moorJump: number;
  vulkanWave: number;
  spiegelBash: number;
  glutherzHeal: number;
  companionSpark: number;
  familyBossFx: BossSkillCast | null;
  lootDrop: number;
  multiStrike: { skill: SkillId; count: number; seq: number } | null;
  heroWhirl: number;
  heroLeap: number;
  heroSmash: number;
  heroDash: number;
  heroGuard: number;
  heroChannel: number;
  bollwerkBlast: number;
  dollAnim: HeroDollAnim | null;
  dollAnimUntilTick: number;
};
type LootWave = {
  readonly seq: number;
  readonly items: readonly MobDropPreview[];
  readonly foeGap: number;
};
type LootDropFlight = {
  readonly id: string;
  readonly slot: LootSlot;
  readonly ilvl: number;
  readonly x0: number;
  readonly y0: number;
  readonly yArc: number;
  readonly x1: number;
  readonly y1: number;
  readonly durationMs: number;
  readonly delayMs: number;
};
const EMPTY_MOB_DROPS: readonly (readonly MobDropPreview[])[] = [[], [], [], [], [], [], [], [], []];
type PendingWin = {
  readonly stage: number;
  readonly defeated: number;
  readonly durationS: number;
  readonly seed: number;
  readonly winOnlyGold: number;
  readonly chestGold: number;
  readonly chestItemCount: number;
  readonly missionId?: string;
};
type Result = {
  won: boolean;
  winGold: number;
  chest: number;
  keyUsed: boolean;
  trophy: AnyUniqueItem | EventItemDef | null;
  winterSummary?: WinterRunSummary;
  raidSummary?: {
    bossId: string;
    bossName: string;
    damage: number;
    defeated: boolean;
    ko: boolean;
    newHpPercent: number;
    survivedS: number;
    enrageStacks: number;
  };
};

function SlashArc(props: { crit: boolean }) {
  return (
    <svg class={props.crit ? "mission-slash is-crit" : "mission-slash"} viewBox="0 0 64 64" aria-hidden="true">
      <path
        d="M12 10 Q52 16 48 54 Q40 28 12 10 Z"
        fill={props.crit ? "#ffe066" : "#fff9e6"}
        stroke="#2a2118"
        stroke-width="2.5"
        stroke-linejoin="round"
      />
      <path d="M22 6 L28 14 M52 38 L60 44" stroke={props.crit ? "#ff9f1c" : "#fff9e6"} stroke-width="3" stroke-linecap="round" />
    </svg>
  );
}

function HitBurst(props: { crit: boolean; charmSparks?: boolean }) {
  return (
    <svg
      class={`mission-hit-burst${props.crit ? " is-crit" : ""}${props.charmSparks ? " is-charm-spark" : ""}`}
      viewBox="0 0 64 64"
      aria-hidden="true"
    >
      {props.crit ? <circle cx="32" cy="32" r="28" fill="none" stroke="#ff9f1c" stroke-width="3.5" opacity="0.85" /> : null}
      <polygon
        points="32,2 39,20 59,15 44,32 58,49 38,43 32,62 26,43 6,49 20,32 5,15 25,20"
        fill={props.crit ? "#ffd84d" : "#fff7d6"}
        stroke="#2a2118"
        stroke-width="2.5"
        stroke-linejoin="round"
      />
      {props.crit ? (
        <polygon
          points="32,14 36,26 48,26 38,34 42,46 32,38 22,46 26,34 16,26 28,26"
          fill="#fffef2"
        />
      ) : null}
    </svg>
  );
}

function HealHearts() {
  return (
    <div class="mission-heal-fx" aria-hidden="true">
      <span class="mission-heal-glow" />
      <svg class="h1" viewBox="0 0 28 28">
        <path d="M14 25C5 18 3.5 11.5 7.5 7.5c3-2.5 6.5 0 6.5 3.2 0-3.2 3.5-5.7 6.5-3.2 4 4 2.5 10.5-6.5 17.5z" fill="#2ecc59" stroke="#2a2118" stroke-width="2.4" stroke-linejoin="round" />
        <ellipse cx="9.6" cy="10.8" rx="2.1" ry="1.3" transform="rotate(-25 9.6 10.8)" fill="#d8ffdf" opacity="0.85" />
      </svg>
      <svg class="h2" viewBox="0 0 28 28">
        <path d="M14 25C5 18 3.5 11.5 7.5 7.5c3-2.5 6.5 0 6.5 3.2 0-3.2 3.5-5.7 6.5-3.2 4 4 2.5 10.5-6.5 17.5z" fill="#6ef07a" stroke="#2a2118" stroke-width="2.4" stroke-linejoin="round" />
        <ellipse cx="9.6" cy="10.8" rx="2.1" ry="1.3" transform="rotate(-25 9.6 10.8)" fill="#ffffff" opacity="0.85" />
      </svg>
      <svg class="h3" viewBox="0 0 28 28">
        <path d="M14 25C5 18 3.5 11.5 7.5 7.5c3-2.5 6.5 0 6.5 3.2 0-3.2 3.5-5.7 6.5-3.2 4 4 2.5 10.5-6.5 17.5z" fill="#ffe066" stroke="#2a2118" stroke-width="2.4" stroke-linejoin="round" />
        <ellipse cx="9.6" cy="10.8" rx="2.1" ry="1.3" transform="rotate(-25 9.6 10.8)" fill="#fffdf0" opacity="0.9" />
      </svg>
      <svg class="h4" viewBox="0 0 28 28">
        <path d="M14 25C5 18 3.5 11.5 7.5 7.5c3-2.5 6.5 0 6.5 3.2 0-3.2 3.5-5.7 6.5-3.2 4 4 2.5 10.5-6.5 17.5z" fill="#38d968" stroke="#2a2118" stroke-width="2.4" stroke-linejoin="round" />
        <ellipse cx="9.6" cy="10.8" rx="2.1" ry="1.3" transform="rotate(-25 9.6 10.8)" fill="#d8ffdf" opacity="0.85" />
      </svg>
    </div>
  );
}

function BlockFlash() {
  return (
    <svg class="mission-block-fx" viewBox="0 0 64 76" aria-hidden="true">
      <path d="M22 10 C42 18 48 34 46 52 C44 60 36 66 24 70" fill="none" stroke="#82c4ff" stroke-width="7" stroke-linecap="round" opacity="0.9" />
      <path d="M24 14 C39 21 44 35 42 50 C40 57 34 62 25 65" fill="none" stroke="#eef8ff" stroke-width="3" stroke-linecap="round" />
      <path d="M46 22 L58 14 M50 38 L62 38 M46 54 L57 62" stroke="#ffe066" stroke-width="3.5" stroke-linecap="round" />
    </svg>
  );
}

function ShieldBlock() {
  return (
    <svg class="mission-block-icon" viewBox="0 0 36 38" aria-hidden="true">
      <path
        d="M18 3 L31 8 V18 C31 26 25 32 18 35 C11 32 5 26 5 18 V8 Z"
        fill="#70b5f0"
        stroke="#2a2118"
        stroke-width="3"
        stroke-linejoin="round"
      />
      <path d="M18 9 V28 M11 17 H25" fill="none" stroke="#fff8e8" stroke-width="3" stroke-linecap="round" />
      <polygon points="27,5 29,9 33,10 29,11 27,15 25,11 21,10 25,9" fill="#ffe066" stroke="#2a2118" stroke-width="1.2" />
    </svg>
  );
}

function CritStar() {
  return (
    <svg class="mission-crit-star" viewBox="0 0 24 24" aria-hidden="true">
      <polygon
        points="12,1 15,8.5 23,9.5 17,15 18.8,23 12,18.8 5.2,23 7,15 1,9.5 9,8.5"
        fill="#ffe066"
        stroke="#2a2118"
        stroke-width="2"
        stroke-linejoin="round"
      />
    </svg>
  );
}

function ThornsTwig() {
  return (
    <svg class="mission-thorns-icon" viewBox="0 0 32 32" aria-hidden="true">
      <path d="M6 26 C11 21 18 15 26 7" fill="none" stroke="#2a2118" stroke-width="6.5" stroke-linecap="round" />
      <path d="M6 26 C11 21 18 15 26 7" fill="none" stroke="#2f6a38" stroke-width="3.5" stroke-linecap="round" />
      <path d="M10 19 L6 10 L15 14 Z" fill="#9ef048" stroke="#2a2118" stroke-width="2.5" stroke-linejoin="round" />
      <path d="M17 13 L15 4 L22 9 Z" fill="#9ef048" stroke="#2a2118" stroke-width="2.5" stroke-linejoin="round" />
      <path d="M19 20 L27 16 L23 25 Z" fill="#9ef048" stroke="#2a2118" stroke-width="2.5" stroke-linejoin="round" />
    </svg>
  );
}

function DodgeWind() {
  return (
    <svg class="mission-dodge-fx" viewBox="0 0 60 36" aria-hidden="true">
      <path d="M6 12 H42 Q50 12 46 6 M2 22 H50 Q56 22 52 28 M12 31 H36" fill="none" stroke="#fff9e6" stroke-width="4" stroke-linecap="round" />
    </svg>
  );
}

function KoPuff() {
  return (
    <div class="mission-ko-puff" aria-hidden="true">
      <svg class="p1" viewBox="0 0 24 24"><polygon points="12,2 15,9 22,12 15,15 12,22 9,15 2,12 9,9" fill="#ffe066" stroke="#2a2118" stroke-width="2" /></svg>
      <svg class="p2" viewBox="0 0 24 24"><polygon points="12,2 15,9 22,12 15,15 12,22 9,15 2,12 9,9" fill="#fff7d6" stroke="#2a2118" stroke-width="2" /></svg>
      <svg class="p3" viewBox="0 0 24 24"><polygon points="12,2 15,9 22,12 15,15 12,22 9,15 2,12 9,9" fill="#ff9f1c" stroke="#2a2118" stroke-width="2" /></svg>
    </div>
  );
}

function ringPercent(state: FightState, id: SkillId, index: number, effLevel = 1, passiveCdr = 0): number {
  const seconds = skillById(id)?.cdS ?? null;
  if (seconds === null || seconds <= 0) {
    return 0;
  }
  const cdFactor = Math.max(0.5, skillCdMult(effLevel) * (1 - Math.min(0.35, state.cdr ?? 0)) * (1 - passiveCdr));
  const effSeconds = Math.max(1, Math.round(seconds * cdFactor * 10) / 10);
  return Math.min(100, Math.max(0, ((state.kit?.cd[index] ?? 0) / (effSeconds / STEP)) * 100));
}

function remainSeconds(ticks: number): number {
  if (ticks <= 0) {
    return 0;
  }
  return Math.ceil(ticks * STEP);
}

function CoolCount(props: { ticks: number; testId: string }) {
  const seconds = remainSeconds(props.ticks);
  if (seconds <= 0) {
    return null;
  }
  return (
    <b class="mission-cd" data-testid={props.testId}>
      {seconds}
    </b>
  );
}

type FightHooks = { seed: number | null; scale: number | null; stage: number | null; rainMs: number | null; hold: boolean; manual: boolean; paused: () => boolean };

const NO_HOOKS: FightHooks = { seed: null, scale: null, stage: null, rainMs: null, hold: false, manual: true, paused: () => false };

function currentHooks(): Promise<FightHooks> {
  if (import.meta.env.MODE !== "probe") {
    return Promise.resolve(NO_HOOKS);
  }
  return import("./mission-hooks").then((mod) => {
    const read = () => mod.readFightHooks(window as unknown as Record<string, unknown>);
    return { ...read(), paused: () => read().hold };
  });
}

function UniqueCrown() {
  return (
    <svg class="mission-unique-crown" viewBox="0 0 64 40" aria-hidden="true">
      <path
        d="M8 34 L4 12 L20 22 L32 6 L44 22 L60 12 L56 34 Z"
        fill="#ffd84d"
        stroke="#2a2118"
        stroke-width="3.5"
        stroke-linejoin="round"
      />
      <circle cx="32" cy="24" r="3.5" fill="#e23b3b" stroke="#2a2118" stroke-width="2" />
      <circle cx="18" cy="26" r="2.6" fill="#2d9cdb" stroke="#2a2118" stroke-width="1.8" />
      <circle cx="46" cy="26" r="2.6" fill="#2d9cdb" stroke="#2a2118" stroke-width="1.8" />
    </svg>
  );
}

function SparkStar(props: { className: string }) {
  return (
    <svg class={`mission-unique-star ${props.className}`} viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M12 1 L14.8 9.2 L23 12 L14.8 14.8 L12 23 L9.2 14.8 L1 12 L9.2 9.2 Z"
        fill="#fff6b8"
        stroke="#c47f17"
        stroke-width="1.6"
        stroke-linejoin="round"
      />
    </svg>
  );
}

function KeyIcon() {
  return (
    <svg viewBox="0 0 36 36" aria-hidden="true">
      <circle cx="14" cy="16" r="8" fill="var(--xp-gold)" stroke="var(--dark)" stroke-width="3" />
      <path d="M20 16h12v6h-4v4h-5v-4" fill="var(--xp-gold)" stroke="var(--dark)" stroke-width="3" />
    </svg>
  );
}

function MiniWinterTreeIcon() {
  return (
    <svg class="winter-mini-result-icon" viewBox="0 0 28 28" aria-hidden="true">
      <rect x="12" y="21" width="4" height="5" fill="#784e2f" />
      <polygon points="14,3 6,15 22,15" fill="#2b6b47" stroke="#3a2416" stroke-width="1.8" stroke-linejoin="round" />
      <polygon points="14,10 4,22 24,22" fill="#255c3e" stroke="#3a2416" stroke-width="1.8" stroke-linejoin="round" />
      <circle cx="14" cy="4" r="2.4" fill="#ffd859" />
    </svg>
  );
}

function MiniGoldSnowmanIcon() {
  return (
    <svg class="winter-mini-result-icon" viewBox="0 0 28 28" aria-hidden="true">
      <circle cx="14" cy="19" r="7" fill="#ffd54f" stroke="#3a2416" stroke-width="2" />
      <circle cx="14" cy="11" r="5" fill="#ffe066" stroke="#3a2416" stroke-width="2" />
      <rect x="9" y="5" width="10" height="2.4" rx="1" fill="#f5b027" stroke="#3a2416" stroke-width="1.4" />
      <rect x="11" y="2" width="6" height="3.5" fill="#ffd84d" stroke="#3a2416" stroke-width="1.4" />
    </svg>
  );
}

function MiniChest(props: { on: boolean }) {
  return (
    <svg class="mini-chest" data-on={props.on ? "1" : "0"} viewBox="14 30 112 66" aria-hidden="true">
      <rect x="18" y="36" width="104" height="52" rx="8" fill="var(--gold)" stroke="var(--dark)" stroke-width="4" />
      <path d="M18 52h104" fill="none" stroke="var(--dark)" stroke-width="4" />
      <circle cx="70" cy="62" r="7" fill="var(--xp-gold)" stroke="var(--dark)" stroke-width="3" />
    </svg>
  );
}

function Play() {
  return (
    <svg viewBox="0 0 42 42" aria-hidden="true">
      <path d="M12 8l22 13L12 34Z" fill="#2a2118" />
    </svg>
  );
}

function Minus() {
  return (
    <svg viewBox="0 0 36 36" aria-hidden="true">
      <path d="M6 16h24v6H6z" fill="#2a2118" />
    </svg>
  );
}

function Plus() {
  return (
    <svg viewBox="0 0 36 36" aria-hidden="true">
      <path d="M15 6h6v24h-6zM6 15h24v6H6z" fill="#2a2118" />
    </svg>
  );
}

function Lock() {
  return (
    <svg viewBox="0 0 36 36" aria-hidden="true">
      <rect x="9" y="16" width="18" height="14" rx="3" fill="#efe6d4" stroke="#2a2118" stroke-width="3" />
      <path d="M13 16v-4a5 5 0 0 1 10 0v4" fill="none" stroke="#2a2118" stroke-width="3" />
    </svg>
  );
}

function NextMark() {
  return (
    <svg viewBox="0 0 36 36" aria-hidden="true">
      <circle cx="18" cy="18" r="10" fill="#f2c14e" stroke="#2a2118" stroke-width="3" />
    </svg>
  );
}

function Check() {
  return (
    <svg viewBox="0 0 42 42" aria-hidden="true">
      <path d="M8 22l9 9 17-18" fill="none" stroke="currentColor" stroke-width="6" />
    </svg>
  );
}

function Again() {
  return (
    <svg viewBox="0 0 42 42" aria-hidden="true">
      <path d="M32 14a14 14 0 1 1-4-6" fill="none" stroke="#2a2118" stroke-width="4" />
      <path d="M30 4v10h-10" fill="none" stroke="#2a2118" stroke-width="4" />
    </svg>
  );
}

function Back() {
  return (
    <svg viewBox="0 0 42 42" aria-hidden="true">
      <path d="M26 8L12 21l14 13" fill="none" stroke="#2a2118" stroke-width="5" />
    </svg>
  );
}

function Swoosh() {
  return (
    <svg viewBox="0 0 36 20" aria-hidden="true">
      <path d="M2 14c8-12 16-12 32-2" fill="none" stroke="#2a2118" stroke-width="4" />
    </svg>
  );
}

function Strip(props: { className: string; offset: number; svg: string }) {
  const tiles = useMemo(
    () => [0, 1, 2].map((key) => <div key={key} class="mission-tile" dangerouslySetInnerHTML={{ __html: props.svg }} />),
    [props.svg],
  );
  return (
    <div class={props.className} style={{ transform: `translateX(${props.offset}px)` }}>
      {tiles}
    </div>
  );
}

function Pouch() {
  return (
    <svg class="sack" viewBox="0 0 80 72" aria-hidden="true">
      <path d="M22 28c-8 4-12 16-10 28 2 10 12 14 28 14s26-4 28-14c2-12-2-24-10-28" fill="#e7b15a" stroke="#2a2118" stroke-width="4" />
      <path d="M28 28c2-10 6-16 12-16s10 6 12 16" fill="none" stroke="#2a2118" stroke-width="4" />
      <path d="M30 24h20" fill="none" stroke="#2a2118" stroke-width="4" />
      <circle cx="40" cy="46" r="8" fill="#f2c14e" stroke="#2a2118" stroke-width="3" />
    </svg>
  );
}

function PouchLock() {
  return (
    <svg class="mission-pouch-lock" data-testid="mission-pouch-lock" viewBox="0 0 32 32" aria-hidden="true">
      <path d="M10 14v-4a6 6 0 0 1 12 0v4" fill="none" stroke="#2a2118" stroke-width="3.2" stroke-linecap="round" />
      <rect x="6" y="13" width="20" height="15" rx="4" fill="#f2c14e" stroke="#2a2118" stroke-width="3" />
      <circle cx="16" cy="20.5" r="2.2" fill="#2a2118" />
    </svg>
  );
}

function SleepFlag() {
  return (
    <svg viewBox="0 0 48 56" aria-hidden="true">
      <path d="M10 52V6" stroke="#2a2118" stroke-width="4" />
      <path d="M12 8h26l-8 8h12" fill="#7aa7d6" stroke="#2a2118" stroke-width="3" />
      <path d="M18 22h10M18 28h14M22 22l-4 6h10" fill="none" stroke="#2a2118" stroke-width="2" />
    </svg>
  );
}

function HeroFlag() {
  return (
    <svg viewBox="0 0 48 56" aria-hidden="true">
      <path d="M10 52V6" stroke="#2a2118" stroke-width="4" />
      <path d="M12 8h28v18H12z" fill="#f2c14e" stroke="#2a2118" stroke-width="3" />
      <circle cx="26" cy="14" r="3" fill="#2a2118" />
      <path d="M22 22c2 3 8 3 10 0" fill="none" stroke="#2a2118" stroke-width="2" />
    </svg>
  );
}

function FoundRow(props: { open: boolean; items: readonly LootItem[]; sex: "m" | "w" }) {
  const grid = foundGrid(props.items.length);
  return (
    <div
      class="mission-found"
      data-testid="mission-found"
      data-open={props.open ? "1" : "0"}
      role="group"
      aria-label={foundGroupWord(props.items.length)}
      style={{ "--tile": `${grid.tile}px`, "--per": String(grid.per) }}
    >
      {props.items.map((item, index) => (
        <span
          key={item.itemId}
          class="mission-found-item"
          role="img"
          aria-label={itemWord(item)}
          data-quality={item.quality}
          data-testid="mission-found-item"
          style={{ animationDelay: `${index * 60}ms` }}
        >
          <span
            class="mission-found-art"
            dangerouslySetInnerHTML={{
              __html: itemArt(
                { id: item.itemId, slot: item.slot, ilvl: item.ilvl, quality: item.quality, uniqueId: item.uniqueId },
                props.sex,
              ).kachel,
            }}
          />
          {item.slot === "zweihand" ? (
            <span class="mission-found-2h" data-testid="mission-found-2h" aria-label="Zweihand">
              2H
            </span>
          ) : null}
        </span>
      ))}
    </div>
  );
}

function Chest(props: { open: boolean }) {
  return (
    <svg viewBox="0 0 140 110" aria-hidden="true">
      <rect x="18" y={props.open ? 48 : 36} width="104" height="52" rx="8" fill="#c9843a" stroke="#2a2118" stroke-width="4" />
      <path d={props.open ? "M18 48l12-24h80l12 24" : "M18 52h104"} fill={props.open ? "#e7b15a" : "none"} stroke="#2a2118" stroke-width="4" />
      <circle cx="70" cy="62" r="7" fill="#f2c14e" stroke="#2a2118" stroke-width="3" />
    </svg>
  );
}

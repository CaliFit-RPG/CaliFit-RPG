import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  DEFAULT_ROSTER,
  ENGINE_ID,
  activeMembers,
  canonicalEventJson,
  cleanMemberName,
  displayXp,
  isAdminMember,
  leveledUp,
  livingEntries,
  newUlid,
  parseExtraMemberNames,
  project,
  projectMember,
  projectPerson,
  rosterOf,
  today,
  type Attribute as AttributeId,
  type CharmId,
  type Exercise as ExerciseId,
  type GameEvent,
  type Member,
  type PersonId,
} from "../engine";
import {
  DB_NAME,
  META_DRIVE_FOLDER_ID,
  META_EPOCH,
  META_PIN_HASH,
  META_PIN_LOCKOUT,
  META_RESET_NOTICE,
  META_SYNC_MODE,
  StaleResetWriteError,
  TOKEN_ADMIN,
  TOKEN_DEVICE_KEY,
  TOKEN_FAMILY,
  deleteLocalDatabase,
  openFamilyStore,
  type BackupSummary,
  type BootBundle,
  type FamilyStore,
  type Snapshot,
} from "../store";
import { queryHeldLockNames } from "../store/lock";
import { take, takeFromHash } from "../boot/fragment";
import { ADMIN_STALE_HINT, KEY_UNBOUND_HINT, completeAdminSetup, enrollJoin, ensureDeviceKey, healAdminKey, renewFamilyCode, resetFamilyData } from "../sync/enroll";
import { familyRoute } from "../sync/join-link";
import { installFamilySync, STATUS_APP_UPDATE, STATUS_NEW_CODE, STATUS_NOT_SYNCED, STATUS_SIGN_IN, STATUS_SYNCHRON, type FamilySyncHandle } from "../sync";
import {
  changeCloudPasscode,
  cloudJoinUrl,
  downloadCloudExportJsonl,
  getCloudInvite,
  listCloudBackups,
  loginCloudFamily,
  logoutCloudFamily,
  parseJsonlForImport,
  readCloudBackupJsonl,
  resetCloudGroup,
  restoreCloudBackupSnapshot,
  rotateCloudInvite,
  setupCloudFamily,
  syncCloudBackup,
  syncCloudFamily,
} from "../sync/cloud-sync";
import { CloudOnboarding } from "./cloud-onboarding";
import {
  GROUP_FILE_NAME,
  createOrConnectDriveGroup,
  disconnectGoogleDrive,
  joinDriveGroupFile,
  listDriveCloudBackups,
  listDriveGroupShares,
  readDriveBackupJsonl,
  readDriveState,
  driveStateFromMetaAndTokens,
  readLocalResetState,
  resetDriveGroup,
  restoreBackupSnapshot,
  revokeDriveGroupShare,
  shareDriveGroupFile,
  syncDriveCloudBackup,
  syncGoogleDrive,
  type DriveConnectionState,
  type DriveShare,
} from "../sync/google-drive";
import { advancedPersons, maxPersonCreatedMs, safeEventNowMs } from "../sync/reset-state";
import { readSyncMemo, writeSyncMemo } from "../sync/idb";
import { lastSyncSentence } from "../sync/memo";
import { readShellRevision, requestServiceWorkerUpdate } from "../sw-register";
import { freePoints, interpretCapture, parseAmount } from "./capture";
import { CaptureModal } from "./capture-modal";
import { lastAmountText } from "./sport-sheet";
import {
  clearWalkLocalStorage,
  formatWalk,
  readLastWalkAmount,
  readRunMode,
  readWalkIntroSeen,
  writeLastWalkAmount,
  writeRunMode,
  writeWalkIntroSeen,
  type RunMode,
} from "./run-mode";
import { BoardScreen } from "./board-screen";
import { CorrectScreen } from "./correct";
import { formatCompact } from "./format";
import { Pill } from "./stil/pill";
import { Modal } from "./stil/modal";
import { OrangeButton } from "./stil/orange-button";
import { areaEvent, bossAttackedEvent, charmAwardedEvent, charmEquippedEvent, chestBoughtEvent, companionChosenEvent, companionSkillSelectedEvent, companionSkillUpgradedEvent, correctEvent, exerciseEvent, goalClaimedEvent, idleEvent, itemEvent, itemSoldEvent, itemUnequipEvent, itemUpgradedEvent, lookEvent, marketBoughtEvent, marketListedEvent, marketUnlistedEvent, memberAddedEvent, memberUpdatedEvent, missionEvent, passiveLoadoutEvent, pointEvent, pointsResetEvent, skillLoadoutEvent, skillUnlockEvent, skillUpgradeEvent, voidEvent, welcomeEvent } from "./journal";
import { MembersScreen } from "./members-screen";
import { decodePinLockout, encodePinLockout, hashPin, needsPinUpgrade, pinLockoutMs, verifyPin } from "./pin";
import { HeroScreen } from "./hero-screen";
import { heroCatchUp, resetAffectsSelf } from "./hero-screen-model";
import { CharacterSheet } from "./sheet";
import { openPoints, rewardSummary, type RewardSummary } from "./reward-sheet-model";
import { RewardSheet } from "./reward-sheet";
import { MissionScreen, type MissionCommitResult } from "./mission-screen";
import { offeredStage } from "./mission-choice";
import { readSkillSeen, writeSkillSeen } from "./skill-seen";
import { readGearSeen, unseenGearIds, writeGearSeen } from "./gear-seen";
import { GearScreen } from "./gear-screen";
import { SkillBoard } from "./skill-board";
import { CompanionIntroModal } from "./companion-intro-modal";
import { WalkUpdateModal } from "./walk-update-modal";
import {
  COMPANION_ROW_UNLOCK_LEVELS,
  MAX_COMPANION_SKILL_LEVEL,
  activeCompanionCombat,
  companionProgress,
  companionSkillById,
  companionSkillCost,
  cumulativeSportTotals,
  hasPersonActivity,
  settleCompanions,
  type CompanionId,
} from "../game/companions";
import { activeCharmCombat, pickNewYearCharm, settleCharms } from "../game/charms";
import {
  SILVESTER_FIREWORKS_GOAL_ID,
  SILVESTER_ORACLE_GOAL_ID,
  SILVESTER_ROCKET_MISSION_ID,
  SILVESTER_ROCKET_RUN_SPARKS,
  silvesterNewYearFor,
  silvesterPeriodKeyFor,
  silvesterProgress,
  silvesterRocketGold,
  silvesterSourceFor,
} from "../game/silvester-event";
import {
  WINTER_GIFT_MISSION_ID,
  WINTER_MISSION_ID,
  WINTER_RAIN_KEY_GOAL_ID,
  WINTER_RAIN_KEY_THRESHOLD,
  WINTER_TREE_GOAL_ID,
  WINTER_WIN_STARS,
  activeEvents,
  ownsNordsternCap,
  winterPeriodKeyFor,
  winterRainGold,
  winterRainKeyClaimedToday,
  winterRunsLeftToday,
  winterTreeProgress,
} from "../game/events";
import { rollFamilyBossLoot, rollRingBonusItem } from "../game/drops";
import { cryptoSeed } from "../game/random-seed";
import {
  FAMILY_BOSS_GOAL_50,
  FAMILY_BOSS_GOAL_WIN,
  FAMILY_BOSS_LOOT_MISSION_ID,
  familyBossStatus,
  type FamilyBossStatus,
} from "../game/family-boss";
import { RING_DROP_MISSION_ID, effectiveRingCharges, formatRingChargesMeta, lastRingDropId, parseRingChargesMeta, ringChargesMetaKey } from "../game/ring-charges";
import { activeBonus, activeEffectiveSkillLevels, activeMarketListings, activeSkillBonus, activeUniqueIds, bossTrophy, buyChestLoot, chestPrice, hasWelcome, inventory, missionLoot, nordsternLootItem, planLevelStepUpgrade, planLevelUpgrade, planMarketBuy, planMarketList, planMarketUnlist, settlementEventsForBuyerReset, wornItems, type MarketListing, type UpgradePlan } from "../game/worn";
import { goldOf, keysOf, dayKeyProgress, planSkillUpgrade, planUnlock, pointsResetCost, skillNudge, stageOf } from "../game/project-game";
import { planGoalClaim, projectWeeklyGoals, type GoalId } from "../game/goals";
import { isSoundEnabled, playGoalChime, playUniqueFanfare, setSoundEnabled } from "./sound";
import { heroStats, payout } from "../game/hero";
import { monsterLevel } from "../game/areas";
import { wonStage } from "../game/idle";
import { PASSIVE_SLOT_COUNT, SKILLS, loadoutOf, ownedSkillIds, paidGold, passiveLoadoutOf, skillById, skillUpgradeCost, unlockedPassiveSlots, type SkillId } from "../game/skills";
import type { EquipSlot, LootItem } from "../engine/types";
import { decideReload, queueSnapshot, reloadHintVisible, syncNeedsAttention, writeReloadMark } from "./sync-warn";
import { canManageFamily, familyJoinLink, shareJoinLink, shareText } from "./family-menu";
import {
  HINT_PERSON_TAKEN,
  POLL_MS,
  REQUEST_PERSONS,
  REQUEST_SEND,
  WAIT_TITLE,
  decideBody,
  getJson,
  joinRequestBody,
  planJoinRequest,
  planPoll,
  pollHeaders,
  pollHint,
  pollPath,
  postJson,
  readOpenRequests,
  requestMenuLabel,
  type OpenRequest,
} from "./join-request";
import { GoogleButton } from "./google-button";
import {
  HINT_DENIED,
  HINT_SESSION_LIMIT,
  HINT_LINK,
  MENU_LINK,
  MENU_LINKED,
  SIGN_IN_AGAIN,
  menuGoogle,
  linkBody,
  linkedMetaKey,
  loadHealthFlags,
  planLink,
  planSignIn,
  postIdentity,
  postSignOut,
  signInBody,
  signInGate,
  type HealthFlags,
} from "../google-login";
import { APP_VERSION } from "./theme";
import {
  ATTRIBUTES,
  SPORT_EVENT_TYPES,
  bandCurrent,
  bootOptions,
  bootStepLabel,
  formatBootFailure,
  openHero,
  phaseFor,
  readPersisted,
  readReloadMark,
  sameEventList,
  sameIds,
  type Access,
  type Destination,
  type InstallPrompt,
  type Phase,
} from "./app-types";
import { Band, DiscardCard, InstallHint, PersonButton, ScreenCard, SignInAgain } from "./app-chrome";
import {
  PIN_AUTOLOCK_MS,
  isProtectedDestination,
  mergeBackupLists,
  recomputeIdleBooking,
  safeEventLocalDate,
} from "./app-helpers";
import { SyncScreen } from "./sync-screen";
import { AboutScreen, ExportScreen, ProfileScreen, RequestsScreen, ResetScreen } from "./admin-screens";

export function App() {
  const storeRef = useRef<FamilyStore | null>(null);
  if (storeRef.current === null) {
    storeRef.current = openFamilyStore(bootOptions());
  }
  const store = storeRef.current;
  const busy = useRef(false);
  const resetting = useRef(false);
  const writeChain = useRef<Promise<unknown>>(Promise.resolve());
  const pendingWrites = useRef(0);
  const missedStoreUpdate = useRef(false);
  const submittingRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const prevPageRef = useRef<"character" | "gear" | "quests">("quests");
  const ringDropInFlight = useRef(false);
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const [bootStep, setBootStep] = useState("open-db");
  const bootStepRef = useRef("open-db");
  const [slowBoot, setSlowBoot] = useState(false);
  const [repairConfirm, setRepairConfirm] = useState(false);
  const [repairBusy, setRepairBusy] = useState(false);
  const [repairHint, setRepairHint] = useState<string | null>(null);
  const [fighting, setFighting] = useState(false);
  const heroTimer = useRef<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const nowRef = useRef(now);
  nowRef.current = now;
  const [updateHint, setUpdateHint] = useState(false);
  const [updateRevision, setUpdateRevision] = useState("");
  const reloading = useRef(false);
  const bootHeld = useRef(true);
  const opening = useRef(false);
  const suppressedRevision = useRef("");
  const capturing = phase.kind === "home" && phase.capture;
  const [menu, setMenu] = useState(false);
  const [exercise, setExercise] = useState<ExerciseId | null>(null);
  const exerciseRef = useRef(exercise);
  exerciseRef.current = exercise;
  const [amount, setAmount] = useState("");
  const [runMode, setRunMode] = useState<RunMode>("jog");
  const activeHomePerson = phase.kind === "home" ? phase.person : null;
  useEffect(() => {
    if (activeHomePerson !== null) {
      setRunMode(readRunMode(activeHomePerson));
    }
  }, [activeHomePerson]);
  const [problem, setProblem] = useState<string | null>(null);
  const [really, setReally] = useState(false);
  const [syncLabel, setSyncLabel] = useState(STATUS_NOT_SYNCED);
  const [lastSync, setLastSync] = useState("");
  const [syncDelay, setSyncDelay] = useState<number | null>(null);
  const [queue, setQueue] = useState<{ count: number; oldestMs: number | null }>({ count: 0, oldestMs: null });
  const [clock, setClock] = useState(() => Date.now());
  const [access, setAccess] = useState<Access>({ family: "", pending: "", admin: false });
  const [renewing, setRenewing] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<InstallPrompt | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [unsent, setUnsent] = useState(0);
  const [resetScope, setResetScope] = useState<string | null>(null);
  const [resetWord, setResetWord] = useState("");
  const [cleanBackupsOnReset, setCleanBackupsOnReset] = useState(true);
  const [revokePerson, setRevokePerson] = useState<PersonId | null>(null);
  const [persisted, setPersisted] = useState(false);
  const syncRef = useRef<FamilySyncHandle | null>(null);
  const adminStale = useRef(false);
  const [staleHint, setStaleHint] = useState(false);
  const joinOffer = useRef<string | null>(null);
  const healthBlocked = useRef(false);
  const setupTokens = useRef<{ family: string; admin: string } | null>(null);
  const [flags, setFlags] = useState<HealthFlags>({ familyJoin: true, googleClientId: null, driveSync: false });
  const [flagsReady, setFlagsReady] = useState(false);
  const [driveState, setDriveState] = useState<DriveConnectionState>({
    connected: false,
    folderId: "",
    folderName: "CaliFit",
    fileId: "",
    fileName: GROUP_FILE_NAME,
  });
  const [driveBusy, setDriveBusy] = useState(false);
  const [driveProblem, setDriveProblem] = useState<string | null>(null);
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudProblem, setCloudProblem] = useState<string | null>(null);
  const [cloudInviteToken, setCloudInviteToken] = useState<string | null>(null);
  const [cloudSignedIn, setCloudSignedIn] = useState<boolean | null>(null);
  const [cloudSetupState, setCloudSetupState] = useState<boolean | null>(null);
  const [storedSyncMode, setStoredSyncMode] = useState<string>("");
  const storedSyncModeRef = useRef("");
  storedSyncModeRef.current = storedSyncMode;
  const flagsRef = useRef<HealthFlags>(flags);
  flagsRef.current = flags;
  const [adminDraft, setAdminDraft] = useState("");
  const [extraMembersDraft, setExtraMembersDraft] = useState("");
  const [localEventCount, setLocalEventCount] = useState(0);
  const [onboardConfirm, setOnboardConfirm] = useState<"sync-own" | "join" | "create" | null>(null);
  const pendingDriveFolder = useRef<string>("");
  const [whoMembers, setWhoMembers] = useState<readonly Member[]>(DEFAULT_ROSTER);
  const [pinHash, setPinHash] = useState("");
  const pinHashRef = useRef(pinHash);
  pinHashRef.current = pinHash;
  const [pinUnlocked, setPinUnlocked] = useState(false);
  const [pinDialog, setPinDialog] = useState<{ open: boolean; value: string; wrong: boolean; lockedUntil: number }>({ open: false, value: "", wrong: false, lockedUntil: 0 });
  const pinFails = useRef(0);
  const pinBusy = useRef(false);
  const pendingPinAction = useRef<(() => void) | null>(null);
  const [backups, setBackups] = useState<readonly BackupSummary[]>([]);
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const [googleHint, setGoogleHint] = useState<string | null>(null);
  const [discard, setDiscard] = useState<string | null>(null);
  const [exportCopied, setExportCopied] = useState(false);
  const exportTimer = useRef<number | null>(null);
  const catchUp = useRef(false);
  const blockedHero = useRef(false);
  blockedHero.current = capturing || discard !== null;
  const [linked, setLinked] = useState(false);
  const [ringChargesMeta, setRingChargesMeta] = useState<string | null>(null);
  const ringChargesRef = useRef<{ person: PersonId | null; charges: number }>({ person: null, charges: 0 });
  const homePersonRef = useRef<PersonId | null>(null);
  const [fbossWinLoot, setFbossWinLoot] = useState<{ readonly weekKey: string; readonly item: LootItem } | null>(null);
  const [signInAgain, setSignInAgain] = useState(false);
  const linkedNow = useRef(false);
  linkedNow.current = linked;
  const [linkHint, setLinkHint] = useState<string | null>(null);
  const [reward, setReward] = useState<RewardSummary | null>(null);
  const [openRequests, setOpenRequests] = useState<OpenRequest[]>([]);
  const [requestProblem, setRequestProblem] = useState<string | null>(null);

  const show = (snap: Snapshot) => {
    const nowMs = Date.now();
    setNow(nowMs);
    setLocalEventCount(snap.events.length);
    setWhoMembers(activeMembers(snap.events));
    setPhase((current) => {
      if (healthBlocked.current && snap.personId === null && joinOffer.current === null) {
        return { kind: "failed" };
      }
      if (opening.current) {
        return snap.personId === null ? current : openHero(snap, nowMs);
      }
      const day = today({ now: () => nowMs });
      if (catchUp.current && heroCatchUp(snap.personId, snap.events, day, blockedHero.current)) {
        catchUp.current = false;
        return openHero(snap, nowMs);
      }
      const roster = rosterOf(snap.events);
      if (snap.personId !== null && roster.length > 0 && !roster.some((member) => member.id === snap.personId)) {
        return { kind: "who" };
      }
      return phaseFor(snap, current, nowMs);
    });
  };

  const loadBootBundleWithRetry = async (cancelledCheck: () => boolean): Promise<{
    bundle: BootBundle;
    driveState: DriveConnectionState;
    syncAtMs: number | null;
    syncResult: string | null;
  }> => {
    const trackStep = (step: string) => {
      bootStepRef.current = step;
      if (!cancelledCheck()) {
        setBootStep(step);
      }
    };
    const once = (timeoutMs: number) => {
      let timer = 0;
      const guard = new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error("boot_timeout")), timeoutMs);
      });
      const task = store.loadBoot
        ? store.loadBoot((step) => trackStep(step)).then((bundle) => ({
            bundle,
            driveState: driveStateFromMetaAndTokens(bundle.driveMeta, bundle.driveTokens),
            syncAtMs: bundle.syncAtMs,
            syncResult: bundle.syncResult,
          }))
        : (async () => {
            trackStep("open-db");
            const [snapshot, tokens, pinHashVal, pinLockoutVal, resetNoticeVal, drive, memo] = await Promise.all([
              store.load(),
              store.readTokens(),
              store.readMetaText(META_PIN_HASH),
              store.readMetaText(META_PIN_LOCKOUT),
              store.readMetaText(META_RESET_NOTICE),
              readDriveState(store),
              readSyncMemo(store),
            ]);
            trackStep("ready");
            return {
              bundle: {
                snapshot,
                tokens,
                pinHash: pinHashVal,
                pinLockout: pinLockoutVal,
                resetNotice: resetNoticeVal,
                syncAtMs: memo?.atMs ?? null,
                syncResult: memo?.result ?? null,
                driveMeta: {},
                driveTokens: {},
              },
              driveState: drive,
              syncAtMs: memo?.atMs ?? null,
              syncResult: memo?.result ?? null,
            };
          })();
      return Promise.race([task.finally(() => window.clearTimeout(timer)), guard]);
    };
    try {
      return await once(9_000);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      const retryable =
        msg === "boot_timeout" ||
        msg === "open-timeout" ||
        msg === "idb_req_timeout" ||
        msg === "idb_tx_timeout" ||
        msg === "db_released" ||
        (err instanceof DOMException && err.name === "InvalidStateError");
      if (retryable && !cancelledCheck()) {
        store.releaseDb?.();
        trackStep("retry");
        return await once(6_000);
      }
      throw err;
    }
  };

  useEffect(() => {
    if (phase.kind !== "loading") {
      setSlowBoot(false);
      return;
    }
    const timer = window.setTimeout(() => setSlowBoot(true), 2_000);
    return () => window.clearTimeout(timer);
  }, [phase.kind]);

  useEffect(() => {
    const onUpdate = (event: Event) => {
      const detail = (event as CustomEvent<{ revision?: string | null }>).detail;
      const given = detail && typeof detail.revision === "string" ? detail.revision : "";
      if (given.length > 0) {
        setUpdateRevision(given);
        setUpdateHint(true);
        return;
      }
      void readShellRevision().then((revision) => {
        if (revision) {
          setUpdateRevision((current) => (current.length > 0 ? current : revision));
        }
        setUpdateHint(true);
      });
    };
    window.addEventListener("califit:update-available", onUpdate);
    let cancelled = false;
    let bootSettled = false;
    let plainFirstStart = false;
    let healthBroken = false;
    void loadHealthFlags(fetch).then((result) => {
      if (cancelled) {
        return;
      }
      if (!result.ok) {
        healthBroken = true;
        setFlagsReady(true);
        if (bootSettled && plainFirstStart) {
          healthBlocked.current = true;
          setPhase({ kind: "failed" });
        }
        return;
      }
      setFlags(result.flags);
      setFlagsReady(true);
      if (result.flags.cloudSync && result.flags.cloudAuthenticated) {
        void store.readMetaText(META_SYNC_MODE).then(async (mode) => {
          if (cancelled) {
            return;
          }
          if (mode !== "cloud") {
            await store.writeMeta([[META_SYNC_MODE, "cloud"]]);
            setStoredSyncMode("cloud");
            await store.runSync(() => syncCloudFamily(store, { skipUploadReset: true, onlyOutbound: true })).catch(() => undefined);
            const healed = await store.load();
            if (!cancelled) {
              setWhoMembers(activeMembers(healed.events));
              show(healed);
            }
          }
        });
      }
    });
    const onOnlineRetryHealth = () => {
      if (cancelled || !healthBroken) {
        return;
      }
      void loadHealthFlags(fetch).then(async (res) => {
        if (cancelled || !res.ok) {
          return;
        }
        healthBroken = false;
        setFlags(res.flags);
        setFlagsReady(true);
        if (healthBlocked.current) {
          healthBlocked.current = false;
          const snap = await store.load().catch(() => null);
          if (!cancelled && snap) {
            setWhoMembers(activeMembers(snap.events));
            show(snap);
          }
        }
        if (res.flags.cloudSync && res.flags.cloudAuthenticated) {
          const mode = await store.readMetaText(META_SYNC_MODE).catch(() => null);
          if (!cancelled && mode !== "cloud") {
            await store.writeMeta([[META_SYNC_MODE, "cloud"]]);
            setStoredSyncMode("cloud");
            await store.runSync(() => syncCloudFamily(store, { skipUploadReset: true, onlyOutbound: true })).catch(() => undefined);
            const healed = await store.load().catch(() => null);
            if (!cancelled && healed) {
              setWhoMembers(activeMembers(healed.events));
              show(healed);
            }
          }
        }
      });
    };
    window.addEventListener("online", onOnlineRetryHealth);
    let sync: FamilySyncHandle | null = null;
    let queueTimer = 0;
    let clockTimer = 0;
    const pullQueue = () => {
      void store.outboundBodies().then(
        (bodies) => {
          if (!cancelled) {
            setQueue(queueSnapshot(bodies));
          }
        },
        () => undefined,
      );
    };
    const rememberAccess = (tokens: { family: string; pending: string; admin: string }) => {
      setAccess({ family: tokens.family, pending: tokens.pending, admin: tokens.admin.length > 0 });
    };
    let bootChain = Promise.resolve();
    const enqueueBootFragment = (path: string, fragment: string): Promise<void> => {
      bootChain = bootChain.then(() => handleBootFragment(path, fragment));
      return bootChain;
    };
    const handleBootFragment = async (path: string, fragment: string): Promise<void> => {
      const startedAt = Date.now();
      try {
        const route = familyRoute(path, fragment);
        const { bundle, driveState: storedDrive, syncAtMs, syncResult } = await loadBootBundleWithRetry(
          () => cancelled,
        );
        const { snapshot: snap, tokens, pinHash: storedPinRaw, pinLockout: storedLockRaw, resetNotice } = bundle;
        const storedPin = storedPinRaw ?? "";
        if (cancelled) {
          return;
        }
        setNotice(resetNotice !== null && resetNotice.length > 0 ? resetNotice : null);
        setPinHash(storedPin);
        const parsedLock = decodePinLockout(storedLockRaw);
        pinFails.current = parsedLock.fails;
        if (parsedLock.until > Date.now()) {
          setPinDialog((current) => ({ ...current, lockedUntil: parsedLock.until }));
        }
        setDriveState(storedDrive);
        const modeVal = typeof bundle.driveMeta[META_SYNC_MODE] === "string" ? bundle.driveMeta[META_SYNC_MODE] : "";
        if (modeVal.length > 0) {
          setStoredSyncMode(modeVal);
        }
        setWhoMembers(activeMembers(snap.events));
        if (route.kind === "cloud") {
          setCloudInviteToken(route.inviteToken);
          setCloudSignedIn(false);
        }
        if (route.kind === "drive") {
          const applyFolder = () => {
            pendingDriveFolder.current = route.folderId;
            void store.writeMeta([[META_DRIVE_FOLDER_ID, route.folderId]]);
            setDriveState((current) => ({ ...current, folderId: route.folderId }));
          };
          if (snap.personId !== null && storedPin.length > 0) {
            pendingPinAction.current = applyFolder;
            setPinDialog((current) => ({ open: true, value: "", wrong: false, lockedUntil: current.lockedUntil }));
          } else {
            applyFolder();
          }
        }
        rememberAccess(tokens);
        if (
          tokens.family.length === 0 &&
          !storedDrive.connected &&
          storedDrive.fileId.length === 0 &&
          syncAtMs !== null &&
          syncResult === STATUS_SIGN_IN
        ) {
          if (!cancelled) {
            setSignInAgain(true);
          }
        }
        if (cancelled) {
          return;
        }
        plainFirstStart =
          snap.personId === null &&
          tokens.family.length === 0 &&
          !storedDrive.connected &&
          modeVal !== "cloud" &&
          route.kind !== "join" &&
          route.kind !== "setup" &&
          route.kind !== "cloud";
        bootSettled = true;
        if (healthBroken && plainFirstStart) {
          healthBlocked.current = true;
          setPhase({
            kind: "failed",
            detail: formatBootFailure({
              version: APP_VERSION,
              step: "health",
              error: "health_failed",
              elapsedMs: Date.now() - startedAt,
            }),
          });
          return;
        }
        if (route.kind === "setup" && snap.personId === null) {
          opening.current = true;
          setupTokens.current = { family: route.familyToken, admin: route.adminToken };
          const result = await completeAdminSetup(store, route.familyToken, route.adminToken);
          if (cancelled) {
            opening.current = false;
            return;
          }
          if (result.ok) {
            setupTokens.current = null;
            rememberAccess(await store.readTokens());
            const ready = await store.load();
            const nowMs = Date.now();
            setNow(nowMs);
            setPhase(openHero(ready, nowMs));
          } else {
            await store.putToken(TOKEN_FAMILY, route.familyToken);
            await store.putToken(TOKEN_ADMIN, route.adminToken);
            setPhase({ kind: "setup-failed", message: result.message });
          }
          opening.current = false;
        } else if (tokens.family.length > 0 && tokens.admin.length > 0 && snap.personId === null) {
          setupTokens.current = { family: tokens.family, admin: tokens.admin };
          setPhase({ kind: "setup-failed", message: "Einrichtung noch nicht abgeschlossen." });
        } else if (route.kind === "join" && (tokens.family.length === 0 || tokens.family !== route.familyToken)) {
          if (snap.personId !== null && storedPin.length > 0) {
            pendingPinAction.current = () => {
              joinOffer.current = route.familyToken;
              setPhase({ kind: "who" });
            };
            setPinDialog((current) => ({ open: true, value: "", wrong: false, lockedUntil: current.lockedUntil }));
            const nowMs = Date.now();
            setNow(nowMs);
            setPhase(openHero(snap, nowMs));
          } else {
            joinOffer.current = route.familyToken;
            setPhase({ kind: "who" });
          }
        } else {
          const nowMs = Date.now();
          setNow(nowMs);
          setPhase(openHero(snap, nowMs));
        }
      } catch (err) {
        opening.current = false;
        console.error("[califit] Laden fehlgeschlagen:", err);
        const heldLocks = await queryHeldLockNames(200);
        const detail = formatBootFailure({
          version: APP_VERSION,
          step: bootStepRef.current,
          error: err,
          elapsedMs: Date.now() - startedAt,
          heldLocks,
        });
        if (!cancelled) {
          setPhase({ kind: "failed", detail });
        }
      } finally {
        bootHeld.current = false;
      }
    };
    const onHashChange = () => {
      const next = takeFromHash();
      if (next === null) {
        return;
      }
      void enqueueBootFragment(next.path, next.fragment);
    };
    window.addEventListener("hashchange", onHashChange);
    const onPageHide = () => {
      store.releaseDb?.();
    };
    window.addEventListener("pagehide", onPageHide);
    const refreshNoticeAndPin = () => {
      void store.readMetaText(META_RESET_NOTICE).then((text) => {
        if (!cancelled) {
          setNotice(text !== null && text.length > 0 ? text : null);
        }
      });
      void Promise.all([store.readMetaText(META_PIN_HASH), store.readMetaText(META_PIN_LOCKOUT), readDriveState(store)]).then(
        ([hashRaw, lockRaw, nextDrive]) => {
          if (cancelled) {
            return;
          }
          setPinHash(hashRaw ?? "");
          const parsedLock = decodePinLockout(lockRaw);
          pinFails.current = parsedLock.fails;
          setPinDialog((current) =>
            current.lockedUntil === parsedLock.until ? current : { ...current, lockedUntil: parsedLock.until },
          );
          setDriveState(nextDrive);
        },
        () => undefined,
      );
    };
    void (async () => {
      const boot = take();
      await enqueueBootFragment(boot?.path ?? location.pathname, boot?.fragment ?? "");
      if (cancelled) {
        return;
      }
      const healed = await healAdminKey(store);
      if (cancelled) {
        return;
      }
      if (healed === "stale") {
        adminStale.current = true;
        setStaleHint(true);
        setSyncLabel(ADMIN_STALE_HINT);
      }
      if (import.meta.env.MODE === "probe") {
        void import("../sync/probe").then(({ attachProbe }) => {
          attachProbe(store);
        });
      }
      sync = installFamilySync(store, {
        appVersion: APP_VERSION,
        onStatus: (view) => {
          if (adminStale.current && view.label === STATUS_SYNCHRON) {
            setSyncLabel(ADMIN_STALE_HINT);
            setLastSync("");
            pullQueue();
            return;
          }
          if (view.label === STATUS_NEW_CODE && linkedNow.current) {
            setSyncLabel(STATUS_SIGN_IN);
            setLastSync("");
            setSyncDelay(view.delayMs);
            void writeSyncMemo(store, { atMs: Date.now(), result: STATUS_SIGN_IN });
            return;
          }
          if (view.label === STATUS_SIGN_IN) {
            setSyncLabel(STATUS_SIGN_IN);
            setLastSync(view.sentence);
            setSyncDelay(view.delayMs);
            if (flagsRef.current.cloudSync || storedSyncModeRef.current === "cloud") {
              setCloudSignedIn(false);
              return;
            }
            void (async () => {
              const nextDrive = await readDriveState(store);
              if (!cancelled) {
                setDriveState(nextDrive);
              }
              const retired = await store.getToken(TOKEN_FAMILY);
              if (retired.length > 0 && (await store.getToken(TOKEN_FAMILY)) === retired) {
                await store.putToken(TOKEN_FAMILY, "");
                setAccess((current) => ({ ...current, family: "" }));
              }
              const nowToken = await store.getToken(TOKEN_FAMILY);
              if (nowToken.length === 0 && !nextDrive.connected && nextDrive.fileId.length === 0) {
                setSignInAgain(true);
              }
            })();
            return;
          }
          if (view.label === STATUS_NEW_CODE) {
            // Der Code ist ungültig. Der Dialog gibt den Start frei, ohne ein Aussehen zu schreiben.
            setPhase((current) => {
              if (current.kind !== "hero" || current.moment) {
                return current;
              }
              return phaseFor(
                { personId: current.person, deviceId: current.deviceId, events: current.events },
                { kind: "loading" },
                Date.now(),
              );
            });
          }
          setSyncLabel(view.label);
          setLastSync(view.sentence);
          setSyncDelay(view.delayMs);
          if (view.label === STATUS_APP_UPDATE) {
            setUpdateHint(true);
            void requestServiceWorkerUpdate();
          }
          pullQueue();
        },
      });
      syncRef.current = sync;
      pullQueue();
      queueTimer = window.setInterval(pullQueue, 60_000);
      clockTimer = window.setInterval(() => {
        if (!cancelled) {
          const tickMs = Date.now();
          setClock(tickMs);
          if (today({ now: () => tickMs }) !== today({ now: () => nowRef.current })) {
            setNow(tickMs);
          }
        }
      }, 60_000);
    })();
    const relockPin = () => {
      setPinUnlocked(false);
      if (pinHashRef.current.length > 0) {
        setPhase((current) =>
          current.kind === "home" && isProtectedDestination(current.page)
            ? { ...current, page: current.anchor, capture: false }
            : current,
        );
      }
    };
    const onWindowVisibility = () => {
      if (document.visibilityState === "hidden") {
        relockPin();
        return;
      }
      const tickMs = Date.now();
      setClock(tickMs);
      if (today({ now: () => tickMs }) !== today({ now: () => nowRef.current })) {
        setNow(tickMs);
      }
    };
    const onWindowFocus = () => {
      const tickMs = Date.now();
      setClock(tickMs);
      if (today({ now: () => tickMs }) !== today({ now: () => nowRef.current })) {
        setNow(tickMs);
      }
    };
    document.addEventListener("visibilitychange", onWindowVisibility);
    window.addEventListener("focus", onWindowFocus);
    window.addEventListener("pageshow", onWindowFocus);
    const unsubscribe = store.subscribe(() => {
      refreshNoticeAndPin();
      if (bootHeld.current) {
        return;
      }
      if (pendingWrites.current > 0) {
        missedStoreUpdate.current = true;
        return;
      }
      void store.load().then(
        (snap) => {
          if (!cancelled) {
            show(snap);
          }
        },
        (err) => {
          console.warn("[califit] Store-Reload fehlgeschlagen:", err);
        },
      );
    });
    return () => {
      cancelled = true;
      window.clearInterval(queueTimer);
      window.clearInterval(clockTimer);
      document.removeEventListener("visibilitychange", onWindowVisibility);
      window.removeEventListener("focus", onWindowFocus);
      window.removeEventListener("pageshow", onWindowFocus);
      window.removeEventListener("pagehide", onPageHide);
      if (exportTimer.current !== null) {
        window.clearTimeout(exportTimer.current);
        exportTimer.current = null;
      }
      if (heroTimer.current !== null) {
        window.clearTimeout(heroTimer.current);
        heroTimer.current = null;
      }
      sync?.stop();
      syncRef.current = null;
      unsubscribe();
      window.removeEventListener("califit:update-available", onUpdate);
      window.removeEventListener("online", onOnlineRetryHealth);
      window.removeEventListener("hashchange", onHashChange);
      store.close();
    };
  }, [store]);

  useEffect(() => {
    if (!pinUnlocked) {
      return;
    }
    const timer = window.setTimeout(() => {
      setPinUnlocked(false);
      if (pinHashRef.current.length > 0) {
        setPhase((current) =>
          current.kind === "home" && isProtectedDestination(current.page)
            ? { ...current, page: current.anchor, capture: false }
            : current,
        );
      }
    }, PIN_AUTOLOCK_MS);
    return () => window.clearTimeout(timer);
  }, [pinUnlocked]);

  useEffect(() => {
    const busyNow = busy.current || pendingWrites.current > 0 || resetting.current || backupBusy;
    if (busyNow && updateHint && updateRevision.length > 0) {
      suppressedRevision.current = updateRevision;
    }
    const sensitivePhase =
      phase.kind === "hero" ||
      phase.kind === "who" ||
      phase.kind === "request" ||
      phase.kind === "waiting" ||
      pinDialog.open ||
      discard !== null ||
      reward !== null ||
      (phase.kind === "home" &&
        (phase.page === "members" || phase.page === "reset" || phase.page === "correct" || phase.page === "sync"));
    const action = decideReload({
      ready: updateHint,
      blocked: capturing || really || fighting || sensitivePhase,
      busy: busyNow,
      suppressed: suppressedRevision.current === updateRevision && updateRevision.length > 0,
      revision: updateRevision,
      seenRevision: readReloadMark(),
    });
    if (action !== "reload" || reloading.current) {
      return;
    }
    if (!writeReloadMark(updateRevision, () => sessionStorage)) {
      return;
    }
    reloading.current = true;
    location.reload();
  }, [updateHint, updateRevision, capturing, really, fighting, phase, pinDialog.open, discard, reward, backupBusy]);

  useEffect(() => {
    const onPrompt = (event: Event) => {
      const candidate = event as InstallPrompt;
      if (typeof candidate.prompt !== "function") {
        return;
      }
      event.preventDefault();
      setInstallPrompt(candidate);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  const retry = () => {
    const startedAt = Date.now();
    bootStepRef.current = "open-db";
    setBootStep("open-db");
    setRepairConfirm(false);
    setRepairHint(null);
    setPhase({ kind: "loading" });
    healthBlocked.current = false;
    setFlagsReady(false);
    store.releaseDb?.();
    void (async () => {
      try {
        const [health, loaded] = await Promise.all([
          loadHealthFlags(fetch),
          loadBootBundleWithRetry(() => false),
        ]);
        const { bundle, driveState: storedDrive } = loaded;
        const { snapshot: snap, tokens, pinHash: storedPinRaw, pinLockout: storedLockRaw, resetNotice } = bundle;
        setNotice(resetNotice !== null && resetNotice.length > 0 ? resetNotice : null);
        setPinHash(storedPinRaw ?? "");
        const parsedLock = decodePinLockout(storedLockRaw);
        pinFails.current = parsedLock.fails;
        if (parsedLock.until > Date.now()) {
          setPinDialog((current) => ({ ...current, lockedUntil: parsedLock.until }));
        }
        setDriveState(storedDrive);
        const retryMode = typeof bundle.driveMeta[META_SYNC_MODE] === "string" ? bundle.driveMeta[META_SYNC_MODE] : "";
        if (retryMode.length > 0) {
          setStoredSyncMode(retryMode);
        }
        setAccess({ family: tokens.family, pending: tokens.pending, admin: tokens.admin.length > 0 });
        if (health.ok) {
          setFlags(health.flags);
          setFlagsReady(true);
          show(snap);
          return;
        }
        setFlagsReady(true);
        if (snap.personId === null && tokens.family.length === 0 && !storedDrive.connected && retryMode !== "cloud" && joinOffer.current === null) {
          healthBlocked.current = true;
          setPhase({
            kind: "failed",
            detail: formatBootFailure({
              version: APP_VERSION,
              step: "health",
              error: "health_failed",
              elapsedMs: Date.now() - startedAt,
            }),
          });
          return;
        }
        show(snap);
      } catch (err) {
        console.error("[califit] Laden fehlgeschlagen:", err);
        const heldLocks = await queryHeldLockNames(200);
        const detail = formatBootFailure({
          version: APP_VERSION,
          step: bootStepRef.current,
          error: err,
          elapsedMs: Date.now() - startedAt,
          heldLocks,
        });
        setFlagsReady(true);
        setPhase({ kind: "failed", detail });
      }
    })();
  };

  const repairLocalStorage = () => {
    if (repairBusy) {
      return;
    }
    setRepairBusy(true);
    setRepairHint(null);
    void (async () => {
      try {
        store.close();
        if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations().catch(() => []);
          await Promise.all(regs.map((r) => r.unregister().catch(() => false)));
        }
        const storage = (globalThis as unknown as { caches?: CacheStorage }).caches;
        if (storage) {
          const keys = await storage.keys().catch(() => []);
          await Promise.all(keys.filter((k) => k.startsWith("califit-shell-")).map((k) => storage.delete(k).catch(() => false)));
        }
        const outcome = await deleteLocalDatabase(DB_NAME, 4_000);
        if (outcome === "blocked" || outcome === "timeout") {
          setRepairBusy(false);
          setRepairHint(
            "Ein anderes CaliFit-Fenster blockiert noch den Speicher. Bitte alle Chrome-Tabs und die CaliFit-App komplett schließen und neu öffnen.",
          );
          return;
        }
        window.location.replace(`/?repaired=${Date.now()}`);
      } catch {
        setRepairBusy(false);
        setRepairHint("Speicher konnte nicht zurückgesetzt werden. Bitte Chrome-Website-Daten für diese Seite löschen.");
      }
    })();
  };

  const retrySetup = () => {
    setPhase({ kind: "loading" });
    void (async () => {
      try {
        const tokens = await store.readTokens();
        const pending = setupTokens.current ?? { family: tokens.family, admin: tokens.admin };
        if (pending.family.length === 0 || pending.admin.length === 0) {
          setPhase({ kind: "failed" });
          return;
        }
        opening.current = true;
        const result = await completeAdminSetup(store, pending.family, pending.admin);
        if (result.ok) {
          setupTokens.current = null;
          setAccess({ family: pending.family, pending: "", admin: true });
          const ready = await store.load();
          const nowMs = Date.now();
          setNow(nowMs);
          setPhase(openHero(ready, nowMs));
          opening.current = false;
          return;
        }
        opening.current = false;
        await store.putToken(TOKEN_FAMILY, pending.family);
        await store.putToken(TOKEN_ADMIN, pending.admin);
        setPhase({ kind: "setup-failed", message: result.message });
      } catch {
        opening.current = false;
        setPhase({ kind: "failed" });
      }
    })();
  };

  const pick = (person: PersonId) => {
    const offer = joinOffer.current;
    if (offer === null) {
      choose(person);
      return;
    }
    if (busy.current) {
      return;
    }
    busy.current = true;
    void enrollJoin(store, person, offer).then(
      async (result) => {
        busy.current = false;
        if (result === "unbound") {
          setProblem(KEY_UNBOUND_HINT);
          return;
        }
        if (result !== "ok") {
          setProblem("Das geht gerade nicht.");
          return;
        }
        joinOffer.current = null;
        setProblem(null);
        const tokens = await store.readTokens();
        setAccess({ family: tokens.family, pending: tokens.pending, admin: tokens.admin.length > 0 });
        show(await store.load());
        syncRef.current?.requestSync();
      },
      () => {
        busy.current = false;
        setProblem("Das Beitreten hat nicht geklappt.");
      },
    );
  };

  const renew = () => {
    if (renewing || access.pending.length > 0 || phase.kind !== "home" || !isAdminMember(phase.events, phase.person) || !access.admin) {
      return;
    }
    setRenewing(true);
    void renewFamilyCode(store).then(
      (memory) => {
        setAccess({
          family: memory.familyToken,
          pending: memory.pendingFamilyToken,
          admin: memory.adminToken.length > 0,
        });
        setRenewing(false);
        syncRef.current?.requestSync();
      },
      () => {
        setRenewing(false);
        void store.readTokens().then((tokens) => {
          setAccess({ family: tokens.family, pending: tokens.pending, admin: tokens.admin.length > 0 });
        });
      },
    );
  };

  const choose = (person: PersonId) => {
    if (busy.current || resetting.current) {
      return;
    }
    busy.current = true;
    opening.current = true;
    const task = writeChain.current
      .then(() => store.choosePerson(person))
      .then(() => store.load())
      .catch(() => null);
    writeChain.current = task.then(
      () => undefined,
      () => undefined,
    );
    void task.then(
      (snap) => {
        busy.current = false;
        if (!snap || snap.personId === null) {
          opening.current = false;
          setProblem("Profilwechsel fehlgeschlagen. Bitte nochmal tippen.");
          return;
        }
        setMenu(false);
        setPinUnlocked(false);
        setExercise(null);
        setAmount("");
        setRunMode(readRunMode(person));
        setProblem(null);
        setReally(false);
        setReward(null);
        setResetScope(null);
        setResetWord("");
        setRevokePerson(null);
        setFbossWinLoot(null);
        const nowMs = Date.now();
        setNow(nowMs);
        setPhase(openHero(snap, nowMs));
        opening.current = false;
      },
      () => {
        busy.current = false;
        opening.current = false;
        setProblem("Profilwechsel fehlgeschlagen. Bitte nochmal tippen.");
      },
    );
  };

  const requirePin = (action: () => void) => {
    if (pinHash.length === 0 || pinUnlocked) {
      action();
      return;
    }
    pendingPinAction.current = action;
    setMenu(false);
    setPinDialog((current) => ({ open: true, value: "", wrong: false, lockedUntil: current.lockedUntil }));
  };

  const submitPin = () => {
    if (pinBusy.current) {
      return;
    }
    pinBusy.current = true;
    const candidate = pinDialog.value;
    void (async () => {
      try {
        const [storedHashRaw, storedLockRaw] = await Promise.all([
          store.readMetaText(META_PIN_HASH),
          store.readMetaText(META_PIN_LOCKOUT),
        ]);
        const freshHash = storedHashRaw ?? pinHash;
        const freshLock = decodePinLockout(storedLockRaw);
        const nowMs = Date.now();
        const effectiveLockedUntil = Math.max(pinDialog.lockedUntil, freshLock.until);
        pinFails.current = Math.max(pinFails.current, freshLock.fails);
        if (effectiveLockedUntil > nowMs) {
          setPinDialog((current) => ({ ...current, value: "", wrong: true, lockedUntil: effectiveLockedUntil }));
          return;
        }
        if (freshHash.length === 0) {
          setPinHash("");
          setPinUnlocked(true);
          setPinDialog({ open: false, value: "", wrong: false, lockedUntil: 0 });
          const next = pendingPinAction.current;
          pendingPinAction.current = null;
          next?.();
          return;
        }
        const ok = await verifyPin(candidate, freshHash);
        if (!ok) {
          pinFails.current += 1;
          const lockMs = pinLockoutMs(pinFails.current);
          const nextUntil = lockMs > 0 ? Date.now() + lockMs : effectiveLockedUntil;
          await store
            .writeMeta([[META_PIN_LOCKOUT, encodePinLockout(pinFails.current, nextUntil)]])
            .catch(() => undefined);
          setPinDialog((current) => ({
            ...current,
            value: "",
            wrong: true,
            lockedUntil: nextUntil,
          }));
          return;
        }
        pinFails.current = 0;
        const metaUpdates: [string, string][] = [[META_PIN_LOCKOUT, ""]];
        if (needsPinUpgrade(freshHash)) {
          const upgraded = await hashPin(candidate);
          metaUpdates.push([META_PIN_HASH, upgraded]);
          setPinHash(upgraded);
        } else {
          setPinHash(freshHash);
        }
        await store.writeMeta(metaUpdates).catch(() => undefined);
        setPinUnlocked(true);
        setPinDialog({ open: false, value: "", wrong: false, lockedUntil: 0 });
        const next = pendingPinAction.current;
        pendingPinAction.current = null;
        next?.();
      } finally {
        pinBusy.current = false;
      }
    })();
  };

  const savePin = (pin: string) => {
    if (phase.kind === "home" && !canAdministerGroup(phase.events, phase.person, pinUnlocked)) {
      return;
    }
    void hashPin(pin)
      .then(async (hashed) => {
        await store.writeMeta([[META_PIN_HASH, hashed]]);
        setPinHash(hashed);
        setPinUnlocked(true);
        store.touch();
      })
      .catch(() => {
        setProblem("PIN konnte nicht gespeichert werden.");
      });
  };

  const clearPin = () => {
    if (phase.kind === "home" && !canAdministerGroup(phase.events, phase.person, pinUnlocked)) {
      return;
    }
    pinFails.current = 0;
    void store
      .writeMeta([
        [META_PIN_HASH, ""],
        [META_PIN_LOCKOUT, ""],
      ])
      .then(() => {
        setPinHash("");
        setPinUnlocked(false);
        setPinDialog((current) => ({ ...current, wrong: false, lockedUntil: 0 }));
        store.touch();
      })
      .catch(() => {
        setProblem("PIN konnte nicht gelöscht werden.");
      });
  };

  const ensureMaterializedRoster = async (
    person: PersonId,
    deviceId: string,
    events: readonly GameEvent[],
    baseMs: number,
    expectedResets: Awaited<ReturnType<typeof readLocalResetState>>,
  ) => {
    const hasExplicit = events.some((event) => event.payload.type === "MemberAdded");
    if (hasExplicit) {
      return;
    }
    const currentRoster = rosterOf(events);
    for (let i = 0; i < currentRoster.length; i++) {
      const legacy = currentRoster[i];
      if (!legacy) {
        continue;
      }
      await store.append(
        memberAddedEvent({
          personId: person,
          deviceId,
          memberId: legacy.id,
          name: legacy.name,
          role: legacy.role,
          nowMs: baseMs + i,
        }),
        { expectedResets },
      );
    }
  };

  const addMember = (name: string) => {
    if (busy.current || resetting.current || phase.kind !== "home") {
      return;
    }
    if (!canAdministerGroup(phase.events, phase.person, pinUnlocked)) {
      return;
    }
    busy.current = true;
    const expectedPerson = phase.person;
    const nowMs = Date.now();
    const task = writeChain.current.then(async () => {
      try {
        const [freshSnap, resetState] = await Promise.all([store.load(), readLocalResetState(store)]);
        if (freshSnap.personId !== expectedPerson) {
          return;
        }
        const safeBase = safeEventNowMs(nowMs, resetState, expectedPerson, maxPersonCreatedMs(freshSnap.events, expectedPerson));
        await ensureMaterializedRoster(expectedPerson, freshSnap.deviceId, freshSnap.events, safeBase, resetState);
        const memberId = `m_${newUlid().slice(-8).toLowerCase()}`;
        await store.append(
          memberAddedEvent({
            personId: expectedPerson,
            deviceId: freshSnap.deviceId,
            memberId,
            name,
            role: "member",
            nowMs: safeBase + 10,
          }),
          { expectedResets: resetState },
        );
        show(await store.load());
        syncRef.current?.requestSync();
      } catch {
        setProblem("Mitglied konnte nicht gespeichert werden.");
      } finally {
        busy.current = false;
      }
    });
    writeChain.current = task.then(
      () => undefined,
      () => undefined,
    );
  };

  const updateMember = (memberId: PersonId, patch: { name?: string; archived?: boolean }) => {
    if (busy.current || resetting.current || phase.kind !== "home") {
      return;
    }
    if (!canAdministerGroup(phase.events, phase.person, pinUnlocked)) {
      return;
    }
    const expectedPerson = phase.person;
    if (patch.archived === true && memberId === expectedPerson) {
      return;
    }
    const current = rosterOf(phase.events).find((member) => member.id === memberId);
    if (!current || (patch.archived === true && current.role === "admin")) {
      return;
    }
    busy.current = true;
    const nowMs = Date.now();
    const task = writeChain.current.then(async () => {
      try {
        const [freshSnap, resetState] = await Promise.all([store.load(), readLocalResetState(store)]);
        if (freshSnap.personId !== expectedPerson) {
          return;
        }
        const latest = rosterOf(freshSnap.events).find((member) => member.id === memberId);
        if (!latest || (patch.archived === true && (latest.role === "admin" || memberId === freshSnap.personId))) {
          return;
        }
        const safeBase = safeEventNowMs(nowMs, resetState, expectedPerson, maxPersonCreatedMs(freshSnap.events, expectedPerson));
        await ensureMaterializedRoster(expectedPerson, freshSnap.deviceId, freshSnap.events, safeBase, resetState);
        await store.append(
          memberUpdatedEvent({
            personId: expectedPerson,
            deviceId: freshSnap.deviceId,
            memberId,
            name: patch.name ?? latest.name,
            archived: patch.archived ?? latest.archived,
            nowMs: safeBase + 10,
          }),
          { expectedResets: resetState },
        );
        show(await store.load());
        syncRef.current?.requestSync();
      } catch {
        setProblem("Änderung konnte nicht gespeichert werden.");
      } finally {
        busy.current = false;
      }
    });
    writeChain.current = task.then(
      () => undefined,
      () => undefined,
    );
  };

  const connectDrive = (pickFolder = false, purgeUnlinkedLocal = false) => {
    if (driveBusy || !flags.googleClientId) {
      return;
    }
    setOnboardConfirm(null);
    setDriveBusy(true);
    setDriveProblem(null);
    const clientId = flags.googleClientId;
    const directFileId = !pickFolder && pendingDriveFolder.current.length === 0 && driveState.fileId.length > 0 ? driveState.fileId : undefined;
    const preferred = directFileId ? undefined : pendingDriveFolder.current || (pickFolder ? "" : driveState.folderId);
    void createOrConnectDriveGroup(store, {
      clientId,
      pickerApiKey: flags.googlePickerApiKey,
      pickFolder: Boolean(pickFolder && flags.googlePickerApiKey),
      preferredFolderId: preferred,
      preferredFileId: directFileId,
      purgeUnlinkedLocal,
    })
      .then(async (result) => {
        if (result.cancelled) {
          return;
        }
        pendingDriveFolder.current = "";
        setDriveState({
          connected: true,
          folderId: result.folderId,
          folderName: result.folderName,
          fileId: result.fileId,
          fileName: result.fileName,
        });
        setSignInAgain(false);
        const atMs = Date.now();
        await writeSyncMemo(store, { atMs, result: STATUS_SYNCHRON });
        setSyncLabel(STATUS_SYNCHRON);
        setLastSync(lastSyncSentence({ atMs, result: STATUS_SYNCHRON }));
        setSyncDelay(null);
        const [snap, outBodies] = await Promise.all([store.load(), store.outboundBodies()]);
        const active = activeMembers(snap.events);
        setWhoMembers(active);
        show(snap);
        setQueue(queueSnapshot(outBodies));
        if (snap.personId !== null) {
          const ownEvents = snap.events.filter((e) => e.personId === snap.personId && e.payload.type === "ExerciseLogged").length;
          const othersHaveData = snap.events.some((e) => e.personId !== snap.personId && e.payload.type === "ExerciseLogged");
          if (!active.some((m) => m.id === snap.personId) || (ownEvents === 0 && othersHaveData)) {
            setPhase((current) => (current.kind === "home" ? { ...current, page: "profile", capture: false } : current));
          }
        }
        void loadBackups();
        syncRef.current?.requestSync();
      })
      .catch(() => {
        setDriveProblem("Google Drive konnte nicht verbunden werden.");
      })
      .finally(() => {
        setDriveBusy(false);
      });
  };

  const joinDriveFile = (purgeUnlinkedLocal = false) => {
    if (driveBusy || !flags.googleClientId || !flags.googlePickerApiKey) {
      return;
    }
    setOnboardConfirm(null);
    setDriveBusy(true);
    setDriveProblem(null);
    void joinDriveGroupFile(store, {
      clientId: flags.googleClientId,
      pickerApiKey: flags.googlePickerApiKey,
      purgeUnlinkedLocal,
    })
      .then(async (result) => {
        if (result.cancelled) {
          return;
        }
        pendingDriveFolder.current = "";
        setDriveState({
          connected: true,
          folderId: result.folderId,
          folderName: result.folderName,
          fileId: result.fileId,
          fileName: result.fileName,
        });
        setSignInAgain(false);
        const atMs = Date.now();
        await writeSyncMemo(store, { atMs, result: STATUS_SYNCHRON });
        setSyncLabel(STATUS_SYNCHRON);
        setLastSync(lastSyncSentence({ atMs, result: STATUS_SYNCHRON }));
        setSyncDelay(null);
        const [snap, outBodies] = await Promise.all([store.load(), store.outboundBodies()]);
        const active = activeMembers(snap.events);
        setWhoMembers(active);
        show(snap);
        setQueue(queueSnapshot(outBodies));
        if (snap.personId !== null) {
          const ownEvents = snap.events.filter((e) => e.personId === snap.personId && e.payload.type === "ExerciseLogged").length;
          const othersHaveData = snap.events.some((e) => e.personId !== snap.personId && e.payload.type === "ExerciseLogged");
          if (!active.some((m) => m.id === snap.personId) || (ownEvents === 0 && othersHaveData)) {
            setPhase((current) => (current.kind === "home" ? { ...current, page: "profile", capture: false } : current));
          }
        }
        void loadBackups();
        syncRef.current?.requestSync();
      })
      .catch(() => {
        setDriveProblem("Gruppen-Datei konnte nicht geladen werden.");
      })
      .finally(() => {
        setDriveBusy(false);
      });
  };

  const startNewDriveGroup = (purgeUnlinkedLocal = true) => {
    const clean = cleanMemberName(adminDraft);
    if (driveBusy || !flags.googleClientId || clean.length === 0) {
      return;
    }
    setOnboardConfirm(null);
    setDriveBusy(true);
    setDriveProblem(null);
    const clientId = flags.googleClientId;
    void createOrConnectDriveGroup(store, {
      clientId,
      pickerApiKey: flags.googlePickerApiKey,
      pickFolder: false,
      purgeUnlinkedLocal,
    })
      .then(async (result) => {
        if (result.cancelled) {
          return;
        }
        pendingDriveFolder.current = "";
        setDriveState({
          connected: true,
          folderId: result.folderId,
          folderName: result.folderName,
          fileId: result.fileId,
          fileName: result.fileName,
        });
        const snap = await store.load();
        if (snap.events.length > 0) {
          // Konto enthält bereits eine bestehende califit-gruppe.jsonl -> bestehende Gruppe übernehmen, kein Duplikat anlegen
          setWhoMembers(activeMembers(snap.events));
          setAdminDraft("");
          setExtraMembersDraft("");
          show(snap);
          return;
        }
        const memberId = `m_${newUlid().slice(-8).toLowerCase()}`;
        const nowMs = Date.now();
        await store.append(
          memberAddedEvent({
            personId: memberId,
            deviceId: snap.deviceId,
            memberId,
            name: clean,
            role: "admin",
            nowMs,
          }),
        );
        const usedIds = new Set<string>([memberId]);
        const extraNames = parseExtraMemberNames(extraMembersDraft, clean);
        for (let idx = 0; idx < extraNames.length; idx += 1) {
          const extraName = extraNames[idx];
          if (!extraName) {
            continue;
          }
          let extraId = `m_${newUlid().slice(-8).toLowerCase()}`;
          while (usedIds.has(extraId)) {
            extraId = `m_${newUlid().slice(-8).toLowerCase()}`;
          }
          usedIds.add(extraId);
          await store.append(
            memberAddedEvent({
              personId: memberId,
              deviceId: snap.deviceId,
              memberId: extraId,
              name: extraName,
              role: "member",
              nowMs: nowMs + idx + 1,
            }),
          );
        }
        try {
          await store.runSync((signal) => syncGoogleDrive(store, { forcePush: true, signal }));
        } catch {
          setDriveProblem("Gruppe lokal erstellt, Upload zu Google Drive fehlgeschlagen. Bitte unter Google Drive erneut abgleichen.");
        }
        setAdminDraft("");
        setExtraMembersDraft("");
        choose(memberId);
      })
      .catch(() => {
        setDriveProblem("Google Drive konnte nicht verbunden werden.");
      })
      .finally(() => {
        setDriveBusy(false);
      });
  };

  const resetLocalDevice = () => {
    if (busy.current || resetting.current) {
      return;
    }
    busy.current = true;
    resetting.current = true;
    const task = writeChain.current.then(async () => {
      try {
        await disconnectGoogleDrive(store).catch(() => undefined);
        await store.wipeDevice();
        setMenu(false);
        setAccess({ family: "", pending: "", admin: false });
        setLinked(false);
        setPinHash("");
        setPinUnlocked(false);
        setDriveState({ connected: false, folderId: "", folderName: "CaliFit", fileId: "", fileName: GROUP_FILE_NAME });
        setWhoMembers(DEFAULT_ROSTER);
        setDriveProblem(null);
        setProblem(null);
        setPhase({ kind: "who" });
      } finally {
        busy.current = false;
        resetting.current = false;
      }
    });
    writeChain.current = task.then(
      () => undefined,
      () => undefined,
    );
  };

  const disconnectDrive = () => {
    if (driveBusy) {
      return;
    }
    resetLocalDevice();
  };

  const handleCloudSetup = (input: { adminName: string; extraNames: string; passcode: string; importJsonl: string | null }) => {
    if (cloudBusy) {
      return;
    }
    setCloudBusy(true);
    setCloudProblem(null);
    void (async () => {
      try {
        const snap = await store.load();
        const nowMs = Date.now();
        let initialEvents: string[] = [];
        let resetState = undefined;
        let firstMemberId = "";
        if (input.importJsonl !== null) {
          const parsed = parseJsonlForImport(input.importJsonl);
          initialEvents = parsed.lines;
          resetState = parsed.resetState;
        } else {
          const cleanAdmin = cleanMemberName(input.adminName);
          if (cleanAdmin.length === 0) {
            setCloudProblem("Bitte gib deinen Namen ein.");
            return;
          }
          const adminId = `m_${newUlid().slice(-8).toLowerCase()}`;
          firstMemberId = adminId;
          const used = new Set<string>([adminId]);
          const created = [
            memberAddedEvent({
              personId: adminId,
              deviceId: snap.deviceId,
              memberId: adminId,
              name: cleanAdmin,
              role: "admin",
              nowMs,
            }),
          ];
          const extras = parseExtraMemberNames(input.extraNames, cleanAdmin);
          for (let i = 0; i < extras.length; i += 1) {
            const name = extras[i];
            if (!name) {
              continue;
            }
            let extraId = `m_${newUlid().slice(-8).toLowerCase()}`;
            while (used.has(extraId)) {
              extraId = `m_${newUlid().slice(-8).toLowerCase()}`;
            }
            used.add(extraId);
            created.push(
              memberAddedEvent({
                personId: adminId,
                deviceId: snap.deviceId,
                memberId: extraId,
                name,
                role: "member",
                nowMs: nowMs + i + 1,
              }),
            );
          }
          initialEvents = created.map((ev) => canonicalEventJson(ev));
        }
        await setupCloudFamily(store, { passcode: input.passcode, initialEvents, resetState, nowMs });
        await store.runSync(() => syncCloudFamily(store, { nowMs, skipUploadReset: true, onlyOutbound: true }));
        const fresh = await store.load();
        setStoredSyncMode("cloud");
        setCloudSetupState(true);
        setCloudSignedIn(true);
        setWhoMembers(activeMembers(fresh.events));
        if (firstMemberId) {
          choose(firstMemberId);
        } else {
          show(fresh);
        }
        syncRef.current?.requestSync();
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "";
        if (msg === "invalid_passcode") {
          setCloudProblem("Bitte ein Passwort mit mindestens 6 Zeichen wählen.");
        } else if (msg === "already_initialized") {
          setCloudSetupState(true);
          setCloudProblem("Diese Familiengruppe ist bereits eingerichtet. Bitte melde dich mit dem Passwort an.");
        } else {
          setCloudProblem("Einrichtung hat nicht geklappt. Bitte Verbindung prüfen.");
        }
      } finally {
        setCloudBusy(false);
      }
    })();
  };

  const handleCloudLogin = (passcode: string, inviteToken?: string) => {
    if (cloudBusy) {
      return;
    }
    setCloudBusy(true);
    setCloudProblem(null);
    void (async () => {
      try {
        await loginCloudFamily(store, {
          ...(inviteToken ? { inviteToken } : { passcode }),
          purgeLocal: false,
        });
        const fresh = await store.load();
        setStoredSyncMode("cloud");
        setCloudInviteToken(null);
        setCloudSetupState(true);
        setCloudSignedIn(true);
        setWhoMembers(activeMembers(fresh.events));
        show(fresh);
        syncRef.current?.requestSync();
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "";
        if (msg === "rate_limited") {
          setCloudProblem("Zu viele Fehlversuche. Bitte später erneut probieren.");
        } else {
          setCloudProblem(inviteToken ? "Dieser Einladungslink ist nicht mehr gültig." : "Passwort stimmt nicht.");
        }
      } finally {
        setCloudBusy(false);
      }
    })();
  };

  const handleCloudExport = async () => {
    try {
      const jsonl = await downloadCloudExportJsonl();
      const blob = new Blob([jsonl], { type: "application/x-ndjson;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = GROUP_FILE_NAME;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setCloudProblem("Sicherung konnte nicht heruntergeladen werden.");
    }
  };

  const handleCloudLogout = () => {
    if (cloudBusy) {
      return;
    }
    setCloudBusy(true);
    setCloudProblem(null);
    void logoutCloudFamily(store).finally(() => {
      setCloudBusy(false);
      setCloudInviteToken(null);
      setCloudSignedIn(false);
      setStoredSyncMode("");
      resetLocalDevice();
    });
  };

  const loadBackups = async () => {
    try {
      const localPromise = store.listBackups ? store.listBackups() : Promise.resolve([]);
      let cloudError = false;
      let cloudPromise: Promise<BackupSummary[]>;
      if (flags.cloudSync || storedSyncMode === "cloud") {
        cloudPromise = listCloudBackups().catch(() => {
          cloudError = true;
          return [] as BackupSummary[];
        });
      } else {
        const currentDrive = await readDriveState(store);
        cloudPromise = currentDrive.connected
          ? listDriveCloudBackups(store).catch(() => {
              cloudError = true;
              return [] as BackupSummary[];
            })
          : Promise.resolve([] as BackupSummary[]);
      }
      const [local, cloud] = await Promise.all([localPromise, cloudPromise]);
      setBackups(mergeBackupLists(local, cloud));
      if (cloudError) {
        setBackupNotice("Cloud-Sicherungen gerade nicht erreichbar.");
      }
    } catch {
      setBackupNotice("Sicherungen konnten nicht geladen werden.");
    }
  };

  const createManualBackup = () => {
    if (backupBusy || phase.kind !== "home") {
      return;
    }
    if (!canAdministerGroup(phase.events, phase.person, pinUnlocked)) {
      return;
    }
    setBackupBusy(true);
    setBackupNotice(null);
    void (async () => {
      try {
        await writeChain.current;
        const nowMs = Date.now();
        await store.createBackup?.("manual", nowMs);
        if (flags.cloudSync || storedSyncMode === "cloud") {
          await store.runSync(() => syncCloudBackup(store, { force: true, nowMs })).catch(() => null);
        } else {
          const currentDrive = await readDriveState(store);
          if (currentDrive.connected) {
            await store.runSync(() => syncDriveCloudBackup(store, { force: true, nowMs })).catch(() => null);
          }
        }
        await loadBackups();
        setBackupNotice("Sicherung gespeichert.");
      } catch {
        setProblem("Sicherung konnte nicht erstellt werden.");
      } finally {
        setBackupBusy(false);
      }
    })();
  };

  const canAdministerGroup = (events: readonly GameEvent[], person: PersonId, unlocked: boolean): boolean =>
    unlocked || (pinHashRef.current.length === 0 && isAdminMember(events, person));

  const restoreBackup = (backup: BackupSummary) => {
    if (backupBusy || busy.current || resetting.current || phase.kind !== "home") {
      return;
    }
    if (!canAdministerGroup(phase.events, phase.person, pinUnlocked)) {
      return;
    }
    setBackupBusy(true);
    busy.current = true;
    resetting.current = true;
    setBackupNotice(null);
    const run = async (): Promise<boolean> => {
      await writeChain.current;
      const jsonl =
        backup.source === "cloud"
          ? await readCloudBackupJsonl(backup.id)
          : backup.source === "drive"
            ? await readDriveBackupJsonl(store, backup.id)
            : (await store.readBackupJsonl?.(backup.id)) ?? null;
      if (!jsonl || jsonl.trim().length === 0) {
        return false;
      }
      if (flags.cloudSync || storedSyncMode === "cloud") {
        return restoreCloudBackupSnapshot(store, jsonl);
      }
      return restoreBackupSnapshot(store, jsonl);
    };
    const task = run();
    writeChain.current = task.then(
      () => undefined,
      () => undefined,
    );
    void task.then(
      async (ok) => {
        busy.current = false;
        resetting.current = false;
        setBackupBusy(false);
        if (!ok) {
          setProblem("Wiederherstellung hat nicht geklappt. Bitte nochmal versuchen.");
          return;
        }
        setProblem(null);
        setBackupNotice("Stand wiederhergestellt.");
        const fresh = await store.load();
        show(fresh);
        await loadBackups();
        syncRef.current?.requestSync();
      },
      () => {
        busy.current = false;
        resetting.current = false;
        setBackupBusy(false);
        setProblem("Wiederherstellung hat nicht geklappt. Bitte nochmal versuchen.");
      },
    );
  };

  const go = (destination: Destination, bypassPin = false) => {
    if (phase.kind !== "home") {
      return;
    }
    const protectedDest = isProtectedDestination(destination);
    if (protectedDest && !bypassPin && pinHash.length > 0 && !pinUnlocked) {
      requirePin(() => go(destination, true));
      return;
    }
    if (
      (destination === "reset" || destination === "requests") &&
      !canAdministerGroup(phase.events, phase.person, bypassPin || pinUnlocked)
    ) {
      return;
    }
    if (!protectedDest && pinUnlocked) {
      setPinUnlocked(false);
    }
    if (destination === "capture") {
      setPhase({ ...phase, capture: true });
      setMenu(false);
      return;
    }
    if (destination === "export") {
      openExport();
      return;
    }
    if (destination === "reset") {
      setResetScope(null);
      setResetWord("");
      setCleanBackupsOnReset(true);
      setBackupNotice(null);
      void store.outboundCount().then(setUnsent);
      void loadBackups();
    }
    if (destination === "about") {
      void readPersisted().then(setPersisted);
    }
    if (destination === "requests") {
      refreshRequests();
    }
    if (destination === "skills" && (phase.page === "character" || phase.page === "gear" || phase.page === "quests")) {
      prevPageRef.current = phase.page;
    }
    setReward(null);
    setPhase((current) => {
      if (current.kind !== "home") {
        return current;
      }
      const anchor = destination === "character" || destination === "gear" || destination === "skills" || destination === "quests" ? destination : current.anchor;
      return { ...current, page: destination, capture: false, anchor };
    });
    setMenu(false);
  };

  const back = () => {
    if (phase.kind !== "home") {
      return;
    }
    if (pinUnlocked) {
      setPinUnlocked(false);
    }
    setPhase({ ...phase, page: phase.anchor, capture: false });
    setMenu(false);
  };

  const dismissNotice = () => {
    void store.writeMeta([[META_RESET_NOTICE, ""]]).then(() => setNotice(null));
  };

  const confirmReset = () => {
    if (busy.current || resetting.current || phase.kind !== "home" || resetScope === null || resetWord.trim() !== "ZURÜCKSETZEN") {
      return;
    }
    if (!canAdministerGroup(phase.events, phase.person, pinUnlocked)) {
      return;
    }
    busy.current = true;
    resetting.current = true;
    const scope = resetScope;
    const person = phase.person;
    const wipeAllBackups = scope === "all" && cleanBackupsOnReset;
    const useDriveReset = driveState.connected || Boolean(flags.driveSync);
    const run = async (): Promise<boolean> => {
      // Erst alle laufenden lokalen Schreibvorgänge abwarten, damit kein Event nach dem Reset nachrutscht.
      await writeChain.current;
      if (flags.cloudSync || storedSyncMode === "cloud") {
        return resetCloudGroup(store, scope, {
          cleanBackups: wipeAllBackups,
          settleBeforeReset: settlementEventsForBuyerReset,
        });
      }
      if (useDriveReset) {
        return resetDriveGroup(store, scope, {
          cleanBackups: wipeAllBackups,
          clearPerson: wipeAllBackups,
          requireDrive: Boolean(flags.driveSync),
          settleBeforeReset: settlementEventsForBuyerReset,
        });
      }
      const ok = await resetFamilyData(store, scope, { settleBeforeReset: settlementEventsForBuyerReset });
      if (ok && wipeAllBackups) {
        await store.clearLocalBackups?.();
      }
      return ok;
    };
    const task = run();
    writeChain.current = task.then(
      () => undefined,
      () => undefined,
    );
    void task.then(
      async (ok) => {
        busy.current = false;
        resetting.current = false;
        if (!ok) {
          setProblem(
            flags.driveSync && !driveState.connected
              ? "Bitte erst mit Google Drive verbinden, damit der Reset auf allen Geräten greift."
              : "Zurücksetzen hat nicht geklappt. Bitte später nochmal.",
          );
          return;
        }
        setProblem(null);
        setResetWord("");
        setResetScope(null);
        if (resetAffectsSelf(scope, person)) {
          catchUp.current = true;
        }
        clearWalkLocalStorage(scope === "all" ? null : scope);
        setDriveState(await readDriveState(store));
        await loadBackups();
        const fresh = await store.load();
        show(fresh);
        setPhase((current) => (current.kind === "home" ? { ...current, page: "character", capture: false } : current));
        syncRef.current?.requestSync();
      },
      () => {
        busy.current = false;
        resetting.current = false;
        setProblem("Zurücksetzen hat nicht geklappt. Bitte später nochmal.");
      },
    );
  };

  const readAdminBearer = async (): Promise<string> => {
    const tokens = await store.readTokens();
    if (tokens.admin.length > 0) {
      return tokens.admin;
    }
    const snap = await store.load();
    return snap.personId !== null && isAdminMember(snap.events, snap.personId) ? tokens.family : "";
  };

  const confirmRevoke = () => {
    if (busy.current || revokePerson === null) {
      return;
    }
    busy.current = true;
    const person = revokePerson;
    void readAdminBearer()
      .then(async (bearer) => {
        const posted = await postJson("/v1/admin/sessions/revoke", { personId: person }, bearer, fetch);
        if (posted.status !== 200) {
          setProblem("Anmeldungen beenden hat nicht geklappt.");
          return;
        }
        setRevokePerson(null);
        setProblem(null);
      })
      .catch(() => {
        setProblem("Anmeldungen beenden hat nicht geklappt.");
      })
      .finally(() => {
        busy.current = false;
      });
  };

  const askStorage = () => {
    const storage = navigator.storage;
    if (typeof storage?.persist !== "function") {
      return;
    }
    void storage.persist().then(() => readPersisted()).then(setPersisted);
  };

  const maxRelevantPersonMs = (events: readonly GameEvent[], personId: string): number => {
    let maxMs = maxPersonCreatedMs(events, personId);
    for (const ev of events) {
      if (ev.payload.type === "MarketBought" && ev.payload.sellerId === personId) {
        const ms = Date.parse(ev.createdAt);
        if (Number.isFinite(ms) && ms > maxMs) {
          maxMs = ms;
        }
      }
    }
    return maxMs;
  };

  const book = (
    nowMs: number,
    build: (home: Extract<Phase, { kind: "home" }>, safeNowMs: number) => GameEvent | null,
  ): Promise<boolean> => {
    if (phaseRef.current.kind !== "home" || resetting.current) {
      return Promise.resolve(false);
    }
    const expectedPerson = phaseRef.current.person;
    pendingWrites.current += 1;
    const task = writeChain.current.then(async (): Promise<boolean> => {
      try {
        if (resetting.current) {
          return false;
        }
        const currentPhase = phaseRef.current;
        if (currentPhase.kind !== "home" || currentPhase.person !== expectedPerson) {
          return false;
        }
        const person = currentPhase.person;
        let freshSnap: Snapshot;
        let resetState: Awaited<ReturnType<typeof readLocalResetState>>;
        let effectiveNowMs = nowMs;
        try {
          const [loadedSnap, loadedResets] = await Promise.all([store.load(), readLocalResetState(store)]);
          if (loadedSnap.personId !== person) {
            return false;
          }
          freshSnap = loadedSnap;
          resetState = loadedResets;
          effectiveNowMs = safeEventNowMs(nowMs, resetState, person, maxRelevantPersonMs(freshSnap.events, person));
        } catch {
          setProblem("Speichern hat nicht geklappt. Bitte nochmal tippen.");
          return false;
        }
        for (let attempt = 0; attempt < 2; attempt += 1) {
          if (attempt > 0) {
            try {
              const [reloadedSnap, reloadedResets] = await Promise.all([store.load(), readLocalResetState(store)]);
              if (reloadedSnap.personId !== person) {
                return false;
              }
              freshSnap = reloadedSnap;
              resetState = reloadedResets;
              effectiveNowMs = safeEventNowMs(nowMs, resetState, person, maxRelevantPersonMs(freshSnap.events, person));
            } catch {
              setProblem("Speichern hat nicht geklappt. Bitte nochmal tippen.");
              return false;
            }
          }
          const day = safeEventLocalDate(nowMs, effectiveNowMs);
          const latestHome: Extract<Phase, { kind: "home" }> = {
            ...currentPhase,
            events: freshSnap.events,
            deviceId: freshSnap.deviceId,
          };
          let before: ReturnType<typeof projectPerson>;
          let event: GameEvent | null;
          try {
            before = projectPerson(person, latestHome.events, day);
            event = build(latestHome, effectiveNowMs);
          } catch {
            setProblem("Speichern hat nicht geklappt. Bitte nochmal tippen.");
            return false;
          }
          if (event === null) {
            return false;
          }
          try {
            await store.append(event, { expectedResets: resetState });
          } catch (err) {
            if (err instanceof StaleResetWriteError && attempt === 0) {
              const latestResets = await readLocalResetState(store).catch(() => null);
              const adv = latestResets ? advancedPersons(resetState, latestResets) : "all";
              if (adv !== "all" && !adv.includes(person)) {
                continue;
              }
              return false;
            }
            throw err;
          }
          const snap = await store.load();
          if (!snap || snap.personId !== person) {
            return false;
          }
          const after = projectPerson(person, snap.events, day);
          setNow(Date.now());
          setPhase((current) => {
            if (current.kind !== "home" || current.person !== person) {
              return current;
            }
            return {
              ...current,
              events: snap.events,
              deviceId: snap.deviceId,
              reward: null,
              levelUp: leveledUp(before, after),
            };
          });
          setReally(false);
          const summary = rewardSummary(before, after);
          const keysBefore = dayKeyProgress(latestHome.events, person, day).earnedToday;
          const keysAfter = dayKeyProgress(snap.events, person, day).earnedToday;
          const keysEarned = Math.max(0, keysAfter - keysBefore);
          const stillThere = event.payload.type === "ExerciseLogged" && exerciseRef.current === event.payload.exercise;
          if (stillThere && (summary.xp > 0 || keysEarned > 0)) {
            setProblem(null);
            setExercise(null);
            setAmount("");
            setReward(keysEarned > 0 ? { ...summary, keysEarned } : summary);
          } else if (stillThere) {
            setAmount("");
            setProblem("Eintrag gespeichert (Tageslimit 1.000 XP erreicht).");
          } else if (event.payload.type !== "ExerciseLogged") {
            setProblem(null);
            setAmount("");
          }
          const payloadType = event.payload.type;
          const syncDebounce =
            payloadType === "ItemEquipped" ||
            payloadType === "ItemUnequipped" ||
            payloadType === "ItemSold" ||
            payloadType === "SkillLoadoutChosen" ||
            payloadType === "PassiveLoadoutChosen"
              ? 1_500
              : undefined;
          syncRef.current?.requestSync(syncDebounce);
          return true;
        }
        return false;
      } catch (err) {
        if (err instanceof StaleResetWriteError) {
          return false;
        }
        setProblem("Speichern hat nicht geklappt. Bitte nochmal tippen.");
        return false;
      } finally {
        pendingWrites.current = Math.max(0, pendingWrites.current - 1);
        if (pendingWrites.current === 0 && missedStoreUpdate.current && !bootHeld.current) {
          missedStoreUpdate.current = false;
          void store
            .load()
            .then((snap) => {
              if (!resetting.current) {
                show(snap);
              }
            })
            .catch(() => undefined);
        }
      }
    });
    writeChain.current = task.then(
      () => undefined,
      () => undefined,
    );
    return task;
  };

  const bookBatch = (
    nowMs: number,
    build: (home: Extract<Phase, { kind: "home" }>, safeNowMs: number) => readonly GameEvent[],
  ): Promise<boolean> => {
    if (phaseRef.current.kind !== "home" || resetting.current) {
      return Promise.resolve(false);
    }
    const expectedPerson = phaseRef.current.person;
    pendingWrites.current += 1;
    const task = writeChain.current.then(async (): Promise<boolean> => {
      try {
        if (resetting.current) {
          return false;
        }
        const currentPhase = phaseRef.current;
        if (currentPhase.kind !== "home" || currentPhase.person !== expectedPerson) {
          return false;
        }
        const person = currentPhase.person;
        const [freshSnap, resetState] = await Promise.all([store.load(), readLocalResetState(store)]);
        if (freshSnap.personId !== person) {
          return false;
        }
        const effectiveNowMs = safeEventNowMs(nowMs, resetState, person, maxRelevantPersonMs(freshSnap.events, person));
        const latestHome: Extract<Phase, { kind: "home" }> = {
          ...currentPhase,
          events: freshSnap.events,
          deviceId: freshSnap.deviceId,
        };
        const list = build(latestHome, effectiveNowMs);
        if (list.length === 0) {
          return false;
        }
        if (store.appendBatch) {
          await store.appendBatch(list, { expectedResets: resetState });
        } else {
          for (const ev of list) {
            await store.append(ev, { expectedResets: resetState });
          }
        }
        const snap = await store.load();
        if (!snap || snap.personId !== person) {
          return false;
        }
        setNow(Date.now());
        setPhase((current) => {
          if (current.kind !== "home" || current.person !== person) {
            return current;
          }
          return { ...current, events: snap.events, deviceId: snap.deviceId };
        });
        syncRef.current?.requestSync();
        return true;
      } catch (err) {
        if (err instanceof StaleResetWriteError) {
          return false;
        }
        setProblem("Speichern hat nicht geklappt. Bitte nochmal tippen.");
        return false;
      } finally {
        pendingWrites.current = Math.max(0, pendingWrites.current - 1);
        if (pendingWrites.current === 0 && missedStoreUpdate.current && !bootHeld.current) {
          missedStoreUpdate.current = false;
          void store
            .load()
            .then((snap) => {
              if (!resetting.current) {
                show(snap);
              }
            })
            .catch(() => undefined);
        }
      }
    });
    writeChain.current = task.then(
      () => undefined,
      () => undefined,
    );
    return task;
  };

  const submit = (confirmed: boolean) => {
    if (phase.kind !== "home" || submittingRef.current) {
      return;
    }
    const nowMs = Date.now();
    const plan = interpretCapture(exercise, amount, false, confirmed, nowMs, runMode);
    if (!plan.ok) {
      setProblem(plan.message);
      setReally(plan.really);
      return;
    }
    const logged = exercise;
    if (logged === null) {
      return;
    }
    if (logged === "JOG" && runMode === "walk") {
      const walkMin = parseAmount("JOG", amount);
      if (walkMin !== null) {
        writeLastWalkAmount(phase.person, formatWalk(walkMin));
      }
    }
    submittingRef.current = true;
    setSubmitting(true);
    void book(nowMs, (home, safeNow) =>
      exerciseEvent({
        personId: home.person,
        deviceId: home.deviceId,
        exercise: logged,
        amount: plan.amount,
        localDate: safeEventLocalDate(nowMs, safeNow),
        nowMs: safeNow,
      }),
    ).finally(() => {
      submittingRef.current = false;
      setSubmitting(false);
    });
  };

  const undo = (targetId: string) => {
    const nowMs = Date.now();
    void book(nowMs, (home, safeNow) => {
      const dayNow = safeEventLocalDate(nowMs, safeNow);
      if (!livingEntries(home.events, home.person, dayNow).some((entry) => entry.id === targetId)) {
        return null;
      }
      return {
        ...voidEvent({ personId: home.person, deviceId: home.deviceId, targetId, nowMs: safeNow }),
        localDate: dayNow,
      };
    });
  };

  const correct = (targetId: string, nextAmount: number, exerciseKind?: ExerciseId) => {
    const nowMs = Date.now();
    void book(nowMs, (home, safeNow) => {
      const dayNow = safeEventLocalDate(nowMs, safeNow);
      const live = livingEntries(home.events, home.person, dayNow).find((entry) => entry.id === targetId);
      if (!live) {
        return null;
      }
      return {
        ...correctEvent({
          personId: home.person,
          deviceId: home.deviceId,
          targetId,
          amount: nextAmount,
          exercise: exerciseKind ?? live.exercise,
          nowMs: safeNow,
        }),
        localDate: dayNow,
      };
    });
  };

  const allocate = (attribute: AttributeId) => {
    const nowMs = Date.now();
    void book(nowMs, (home, safeNow) => {
      const dayNow = safeEventLocalDate(nowMs, safeNow);
      const view = projectPerson(home.person, home.events, dayNow);
      const spent = ATTRIBUTES.reduce((sum, id) => sum + view.attributes[id].points, 0);
      if (freePoints(view.level, spent) <= 0) {
        return null;
      }
      return {
        ...pointEvent({ personId: home.person, deviceId: home.deviceId, attribute, nowMs: safeNow }),
        localDate: dayNow,
      };
    });
  };

  const resetPoints = () => {
    const nowMs = Date.now();
    void book(nowMs, (home, safeNow) => {
      const dayNow = safeEventLocalDate(nowMs, safeNow);
      const view = projectPerson(home.person, home.events, dayNow);
      const spent = ATTRIBUTES.reduce((sum, id) => sum + view.attributes[id].points, 0);
      if (spent <= 0) {
        return null;
      }
      const cost = pointsResetCost(spent, stageOf(home.events, home.person));
      if (goldOf(home.events, home.person) < cost) {
        return null;
      }
      return {
        ...pointsResetEvent({ personId: home.person, deviceId: home.deviceId, nowMs: safeNow, goldSpent: cost }),
        localDate: dayNow,
      };
    });
  };

  const openExport = () => {
    if (phase.kind !== "home") {
      return;
    }
    void store.exportJson().then((text) => {
      setPhase({ ...phase, page: "export", capture: false, exportText: text });
      setMenu(false);
    });
  };

  const homePerson = phase.kind === "home" ? phase.person : null;
  homePersonRef.current = homePerson;
  useEffect(() => {
    setFbossWinLoot(null);
    if (homePerson === null) {
      setRingChargesMeta(null);
      ringChargesRef.current = { person: null, charges: 0 };
      return;
    }
    let current = true;
    setRingChargesMeta(null);
    void Promise.all([store.readMetaText(linkedMetaKey(homePerson)), store.readMetaText(ringChargesMetaKey(homePerson))]).then(
      ([linkedVal, chargesVal]) => {
        if (current) {
          setLinked(linkedVal === "1");
          setRingChargesMeta(chargesVal);
          ringChargesRef.current = { person: homePerson, charges: parseRingChargesMeta(chargesVal) ?? 0 };
        }
      },
    );
    return () => {
      current = false;
    };
  }, [homePerson, store]);

  const finishSignIn = async (credential: string, dropLocal: boolean) => {
    const snap = await store.load();
    let posted: { status: number; json: unknown; epoch: number | null };
    try {
      posted = await postIdentity("/v1/identity/signin", signInBody(snap.deviceId, credential), "", fetch);
    } catch {
      setGoogleHint(HINT_DENIED);
      return;
    }
    const plan = planSignIn(posted.status, posted.json);
    if (!dropLocal && signInAgain && snap.events.length > 0 && plan.action === "store" && plan.personId !== snap.personId) {
      setDiscard(credential);
      setGoogleHint(null);
      return;
    }
    if (plan.action === "request") {
      setGoogleHint(null);
      setDiscard(null);
      setMenu(false);
      setPhase({ kind: "request", credential, person: null, hint: null, dropLocal });
      return;
    }
    if (plan.action !== "store") {
      setGoogleHint(plan.message);
      return;
    }
    await applySession(plan.personId, plan.sessionToken, plan.deviceId, dropLocal, posted.epoch);
  };

  const applySession = async (personId: PersonId, sessionToken: string, deviceId: string, dropLocal: boolean, epoch: number | null) => {
    const snap = await store.load();
    if (dropLocal) {
      await store.forgetEvents(null);
    }
    await store.putToken(TOKEN_FAMILY, sessionToken);
    if (epoch !== null && (await store.readMetaNumber(META_EPOCH)) === null) {
      await store.writeMeta([[META_EPOCH, epoch]]);
    }
    setSignInAgain(false);
    if (deviceId !== snap.deviceId) {
      await store.setDeviceId(deviceId);
    }
    await store.writeMeta([[linkedMetaKey(personId), "1"]]);
    await store.choosePerson(personId);
    const tokens = await store.readTokens();
    setAccess({ family: tokens.family, pending: tokens.pending, admin: tokens.admin.length > 0 });
    setLinked(true);
    setGoogleHint(null);
    setDiscard(null);
    const fresh = await store.load();
    const nowMs = Date.now();
    setNow(nowMs);
    setPhase(openHero(fresh, nowMs));
    syncRef.current?.requestSync();
  };

  const leaveAsk = () => {
    void store.load().then((snap) => {
      const nowMs = Date.now();
      setNow(nowMs);
      setPhase(phaseFor(snap, { kind: "loading" }, nowMs));
    });
  };

  const sendRequest = async () => {
    if (phase.kind !== "request" || phase.person === null || busy.current) {
      return;
    }
    busy.current = true;
    const asking = phase;
    const person = asking.person;
    if (person === null) {
      busy.current = false;
      return;
    }
    try {
      const snap = await store.load();
      const deviceKey = await ensureDeviceKey(store, false);
      const posted = await postJson(
        "/v1/identity/request",
        joinRequestBody(snap.deviceId, asking.credential, deviceKey, person),
        "",
        fetch,
      );
      const plan = planJoinRequest(posted.status, posted.json);
      if (plan.action === "known") {
        await finishSignIn(asking.credential, asking.dropLocal);
        return;
      }
      if (plan.action === "hint") {
        setPhase({ ...asking, hint: plan.message });
        return;
      }
      setPhase({
        kind: "waiting",
        credential: asking.credential,
        requestId: plan.requestId,
        person,
        deviceId: snap.deviceId,
        dropLocal: asking.dropLocal,
      });
    } catch {
      setPhase({ ...asking, hint: HINT_DENIED });
    } finally {
      busy.current = false;
    }
  };

  const refreshRequests = () => {
    void readAdminBearer().then(async (bearer) => {
      if (bearer.length === 0) {
        setOpenRequests([]);
        return;
      }
      try {
        const posted = await getJson("/v1/admin/requests", bearer, fetch);
        setOpenRequests(readOpenRequests(posted.json));
      } catch {
        setOpenRequests([]);
      }
    });
  };

  const decideRequest = (id: string, decision: "approve" | "decline") => {
    setRequestProblem(null);
    void readAdminBearer().then(async (bearer) => {
      try {
        const posted = await postJson("/v1/admin/requests/decide", decideBody(id, decision), bearer, fetch);
        const code = posted.json !== null && typeof posted.json === "object" && "code" in posted.json ? posted.json.code : null;
        if (posted.status === 409 && code === "person_taken") {
          setRequestProblem(HINT_PERSON_TAKEN);
        } else if (posted.status === 429 && code === "session_limit") {
          setRequestProblem(HINT_SESSION_LIMIT);
        } else if (posted.status !== 200) {
          setRequestProblem(HINT_DENIED);
        }
      } catch {
        setRequestProblem(HINT_DENIED);
      }
      refreshRequests();
    });
  };

  const signOut = () => {
    if (busy.current || resetting.current) {
      return;
    }
    busy.current = true;
    resetting.current = true;
    const task = writeChain.current.then(async () => {
      try {
        const tokens = await store.readTokens();
        if (tokens.family.length > 0) {
          await postSignOut(tokens.family, fetch);
        }
        await disconnectGoogleDrive(store).catch(() => undefined);
        await store.wipeDevice();
        setMenu(false);
        setAccess({ family: "", pending: "", admin: false });
        setLinked(false);
        setPinHash("");
        setPinUnlocked(false);
        setDriveState({ connected: false, folderId: "", folderName: "CaliFit", fileId: "", fileName: GROUP_FILE_NAME });
        setOpenRequests([]);
        setSignInAgain(false);
        setGoogleHint(null);
        setLinkHint(null);
        setDiscard(null);
        setReward(null);
        setExercise(null);
        setAmount("");
        setRunMode("jog");
        setProblem(null);
        setReally(false);
        setPhase({ kind: "who" });
      } finally {
        busy.current = false;
        resetting.current = false;
      }
    });
    writeChain.current = task.then(
      () => undefined,
      () => undefined,
    );
  };

  const beginSignIn = async (credential: string) => {
    if (!signInAgain) {
      const snap = await store.load();
      const tokens = await store.readTokens();
      if (signInGate(snap.events.length, tokens.family.length > 0) === "ask") {
        setDiscard(credential);
        setGoogleHint(null);
        return;
      }
    }
    await finishSignIn(credential, false);
  };

  const confirmDiscard = async () => {
    const credential = discard;
    if (credential === null) {
      return;
    }
    setDiscard(null);
    await finishSignIn(credential, true);
  };

  const saveEntries = () => {
    void store.exportJson().then(async (text) => {
      try {
        const outcome = await shareText(text, {
          share: typeof navigator.share === "function" ? (data) => navigator.share(data) : undefined,
          writeText: (value) => navigator.clipboard.writeText(value),
        });
        if (outcome !== "copied") {
          return;
        }
        setExportCopied(true);
        if (exportTimer.current !== null) {
          window.clearTimeout(exportTimer.current);
        }
        exportTimer.current = window.setTimeout(() => {
          exportTimer.current = null;
          setExportCopied(false);
        }, 1600);
      } catch {
        // Teilen abgebrochen.
      }
    });
  };

  const beginLink = async (credential: string) => {
    if (phase.kind !== "home") {
      return;
    }
    const tokens = await store.readTokens();
    if (tokens.family.length === 0) {
      return;
    }
    const deviceKey = await store.getToken(TOKEN_DEVICE_KEY);
    let posted: { status: number; json: unknown };
    try {
      posted = await postIdentity("/v1/identity/link", linkBody(phase.deviceId, credential, deviceKey), tokens.family, fetch);
    } catch {
      setLinkHint(HINT_LINK);
      return;
    }
    const plan = planLink(posted.status, posted.json);
    if (plan.action === "hint") {
      setLinkHint(plan.message);
      return;
    }
    await store.writeMeta([[linkedMetaKey(phase.person), "1"]]);
    setLinked(true);
    setLinkHint(null);
  };

  const finishHero = () => {
    if (phase.kind !== "hero" || phase.moment || busy.current || resetting.current) {
      return;
    }
    busy.current = true;
    const hero = phase;
    const wallNow = Date.now();
    const task = writeChain.current
      .then(() => Promise.all([store.load(), readLocalResetState(store)]))
      .then(([freshSnap, resetState]) => {
        if (freshSnap.personId !== hero.person) {
          return null;
        }
        const safeNow = safeEventNowMs(wallNow, resetState, hero.person, maxPersonCreatedMs(freshSnap.events, hero.person));
        const baseEv = lookEvent({ personId: hero.person, deviceId: freshSnap.deviceId, choice: hero.draft, nowMs: safeNow });
        const event: GameEvent = { ...baseEv, localDate: safeEventLocalDate(wallNow, safeNow) };
        return store.append(event, { expectedResets: resetState }).then(() => store.load());
      });
    writeChain.current = task.then(
      () => undefined,
      () => undefined,
    );
    void task.then(
      (snap) => {
        busy.current = false;
        if (!snap || snap.personId !== hero.person) {
          return;
        }
        setNow(Date.now());
        setPhase({
          kind: "hero",
          person: hero.person,
            events: snap.events,
            deviceId: snap.deviceId,
            draft: hero.draft,
            tab: hero.tab,
            moment: true,
          });
          syncRef.current?.requestSync();
          if (heroTimer.current !== null) {
            window.clearTimeout(heroTimer.current);
          }
          heroTimer.current = window.setTimeout(() => {
            heroTimer.current = null;
            void store
              .load()
              .then((fresh) => {
                setPhase((current) => {
                  if (current.kind !== "hero" || current.person !== hero.person) {
                    return current;
                  }
                  return openHero(fresh, Date.now());
                });
              })
              .catch((err) => {
                console.warn("[califit] Held-Reload fehlgeschlagen:", err);
              });
          }, 1600);
        },
        () => {
          busy.current = false;
          setProblem("Speichern hat nicht geklappt. Bitte nochmal tippen.");
        },
      );
  };

  const waitingId = phase.kind === "waiting" ? phase.requestId : null;
  const waitingDevice = phase.kind === "waiting" ? phase.deviceId : null;
  const waitingPerson = phase.kind === "waiting" ? phase.person : null;
  const waitingCred = phase.kind === "waiting" ? phase.credential : null;
  const waitingDrop = phase.kind === "waiting" ? phase.dropLocal : false;
  useEffect(() => {
    if (waitingId === null || waitingDevice === null || waitingPerson === null || waitingCred === null) {
      return;
    }
    const waiting = { requestId: waitingId, deviceId: waitingDevice, person: waitingPerson, credential: waitingCred, dropLocal: waitingDrop };
    let stop = false;
    let inFlight = false;
    const tick = async () => {
      if (inFlight || stop || document.visibilityState === "hidden") {
        return;
      }
      inFlight = true;
      try {
        const key = await store.getToken(TOKEN_DEVICE_KEY);
        let posted: { status: number; json: unknown; epoch: number | null };
        try {
          posted = await getJson(pollPath(waiting.requestId, waiting.deviceId), "", fetch, pollHeaders(key));
        } catch {
          return;
        }
        if (stop) {
          return;
        }
        const plan = planPoll(posted.status, posted.json);
        if (plan.action === "approved") {
          stop = true;
          await applySession(plan.personId, plan.sessionToken, waiting.deviceId, waiting.dropLocal, posted.epoch);
          return;
        }
        const hint = pollHint(plan);
        if (hint !== null) {
          stop = true;
          setPhase({
            kind: "request",
            credential: waiting.credential,
            person: waiting.person,
            hint,
            dropLocal: waiting.dropLocal,
          });
        }
      } finally {
        inFlight = false;
      }
    };
    void tick();
    const timer = window.setInterval(() => void tick(), POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void tick();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stop = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [waitingId, waitingDevice, waitingPerson, waitingCred, waitingDrop, store]);

  const isCloudMode = Boolean(flags.cloudSync) || storedSyncMode === "cloud";
  const effectiveCloudSetup = cloudSetupState ?? Boolean(flags.cloudSetupDone);
  const effectiveCloudAuth = cloudSignedIn ?? Boolean(flags.cloudAuthenticated);
  const cloudSyncGate =
    flagsReady &&
    Boolean(flags.cloudSync) &&
    !effectiveCloudAuth &&
    phase.kind !== "loading" &&
    phase.kind !== "failed" &&
    phase.kind !== "setup-failed";
  const driveSyncGate =
    !isCloudMode &&
    flagsReady &&
    Boolean(flags.driveSync) &&
    !driveState.connected &&
    driveState.fileId.length === 0 &&
    (phase.kind !== "home" || phase.events.length === 0) &&
    joinOffer.current === null &&
    phase.kind !== "loading" &&
    phase.kind !== "failed" &&
    phase.kind !== "setup-failed";
  const anySyncGate = cloudSyncGate || driveSyncGate;
  const ready = phase.kind === "who" || phase.kind === "home" || phase.kind === "hero" || phase.kind === "request" || phase.kind === "waiting";
  const scenic = anySyncGate || phase.kind === "who" || phase.kind === "request" || phase.kind === "waiting" || phase.kind === "setup-failed" || phase.kind === "failed";
  const day = today({ now: () => now });

  return (
    <main class={scenic ? "shell who-shell" : "shell"} data-engine={ENGINE_ID} data-ready={ready ? "1" : "0"} data-google={flagsReady ? (flags.googleClientId ? "on" : "off") : "pending"}>
      {anySyncGate || (phase.kind !== "home" && phase.kind !== "hero") ? <h1 class="brand">CaliFit RPG</h1> : null}
      {reloadHintVisible(updateHint) ? (
        <p class="update-banner" role="status">
          <button type="button" onClick={() => location.reload()}>
            Neue Version – neu laden
          </button>
        </p>
      ) : null}
      {phase.kind === "loading" ? (
        <>
          <div class="loading-wrap">
            <p class="loading" data-testid="loading">
              Wird geladen …
            </p>
            {slowBoot ? (
              <p class="loading-hint" data-testid="loading-hint">
                v{APP_VERSION} · {bootStepLabel(bootStep)}
              </p>
            ) : null}
          </div>
          <Band disabled current={null} onNavigate={() => undefined} />
        </>
      ) : null}
      {phase.kind === "failed" ? (
        <>
          <ScreenCard title="Laden">
            <p class="problem pill-line" data-testid="load-error">
              Das Laden hat nicht geklappt.
            </p>
            <p class="load-error-detail" data-testid="load-error-detail">
              {phase.detail ?? `v${APP_VERSION}`}
            </p>
            <OrangeButton label="Nochmal versuchen" testId="retry" onClick={retry} />
            {!repairConfirm ? (
              <button
                type="button"
                class="wood-btn"
                data-testid="repair-storage"
                onClick={() => {
                  setRepairConfirm(true);
                  setRepairHint(null);
                }}
              >
                Speicher reparieren
              </button>
            ) : (
              <div class="repair-box" data-testid="repair-box">
                <p class="repair-note">
                  {flags.driveSync
                    ? "Setzt nur den lokalen Browser-Speicher zurück. Euer Familienstand auf Google Drive bleibt vollständig erhalten."
                    : "Setzt nur den lokalen Browser-Speicher zurück. Euer Familienspeicher bleibt vollständig erhalten."}
                </p>
                {repairHint ? (
                  <p class="problem pill-line" data-testid="repair-hint" role="status">
                    {repairHint}
                  </p>
                ) : null}
                <div class="repair-actions">
                  <button
                    type="button"
                    class="wood-btn"
                    data-testid="repair-storage-confirm"
                    disabled={repairBusy}
                    onClick={repairLocalStorage}
                  >
                    {repairBusy ? "Repariere …" : "Lokalen Speicher neu starten"}
                  </button>
                  <button
                    type="button"
                    class="wood-btn"
                    data-testid="repair-storage-cancel"
                    disabled={repairBusy}
                    onClick={() => {
                      setRepairConfirm(false);
                      setRepairHint(null);
                    }}
                  >
                    Abbrechen
                  </button>
                </div>
              </div>
            )}
          </ScreenCard>
          <Band disabled current={null} onNavigate={() => undefined} />
        </>
      ) : null}
      {phase.kind === "setup-failed" ? (
        <>
          <ScreenCard title="Einrichtung">
            <p class="problem pill-line" data-testid="setup-error">
              {phase.message}
            </p>
            <OrangeButton label="Nochmal versuchen" testId="setup-retry" onClick={retrySetup} />
          </ScreenCard>
          <Band disabled current={null} onNavigate={() => undefined} />
        </>
      ) : null}
      {phase.kind === "who" && flagsReady && !flags.cloudSync && !flags.driveSync && flags.googleClientId && signInAgain ? (
        <SignInAgain
          clientId={flags.googleClientId}
          onCredential={(credential) => void beginSignIn(credential)}
          onUnavailable={() => setGoogleHint(HINT_DENIED)}
        />
      ) : null}
      {phase.kind === "who" && flagsReady && !flags.cloudSync && !flags.driveSync && flags.googleClientId && !signInAgain ? (
        <div data-testid="google-slot">
          <GoogleButton
            clientId={flags.googleClientId}
            onCredential={(credential) => void beginSignIn(credential)}
            onUnavailable={() => setGoogleHint(HINT_DENIED)}
          />
        </div>
      ) : null}
      {cloudSyncGate ? (
        <CloudOnboarding
          setupDone={effectiveCloudSetup}
          busy={cloudBusy}
          problem={cloudProblem}
          invitePending={cloudInviteToken !== null}
          localEventCount={localEventCount}
          onSetup={handleCloudSetup}
          onLogin={(pw) => handleCloudLogin(pw)}
          onUseInvite={() => {
            if (cloudInviteToken) {
              handleCloudLogin("", cloudInviteToken);
            }
          }}
        />
      ) : null}
      {driveSyncGate && driveState.fileId.length === 0 ? (
        <ScreenCard title="Willkommen" testId="screen-drive-onboarding">
          {driveProblem ? (
            <p class="problem pill-line" data-testid="drive-problem" role="status">
              {driveProblem}
            </p>
          ) : null}
          {onboardConfirm !== null && localEventCount > 0 ? (
            <div class="onboard-block" data-testid="onboard-confirm">
              <p class="problem pill-line">
                Auf diesem Gerät sind {localEventCount} lokale Einträge ohne Google-Drive-Verknüpfung gespeichert.
              </p>
              <button type="button" class="wood-btn" data-testid="onboard-confirm-backup" disabled={driveBusy} onClick={saveEntries}>
                {exportCopied ? "Lokal gesichert" : "Lokal sichern"}
              </button>
              {onboardConfirm === "create" ? (
                <>
                  <OrangeButton
                    label={driveBusy ? "Verbinde …" : "Mit lokalen Daten starten"}
                    testId="onboard-confirm-keep"
                    disabled={driveBusy}
                    onClick={() => startNewDriveGroup(false)}
                  />
                  <button
                    type="button"
                    class="wood-btn"
                    data-testid="onboard-confirm-purge"
                    disabled={driveBusy}
                    onClick={() => startNewDriveGroup(true)}
                  >
                    {driveBusy ? "Verbinde …" : "Leer starten (lokale ersetzen)"}
                  </button>
                </>
              ) : (
                <OrangeButton
                  label={driveBusy ? "Verbinde …" : "Verbinden & lokal ersetzen"}
                  testId="onboard-confirm-purge"
                  disabled={driveBusy}
                  onClick={() => (onboardConfirm === "sync-own" ? connectDrive(false, true) : joinDriveFile(true))}
                />
              )}
              <button
                type="button"
                class="wood-btn"
                data-testid="onboard-confirm-cancel"
                disabled={driveBusy}
                onClick={() => setOnboardConfirm(null)}
              >
                Abbrechen
              </button>
            </div>
          ) : (
            <>
              <div class="onboard-block">
                <p class="members-section-label">Bestehende Gruppe (gleiches Google-Konto)</p>
                <OrangeButton
                  label={driveBusy ? "Verbinde …" : "Mit Google Drive anmelden & laden"}
                  testId="onboard-sync-own"
                  disabled={driveBusy}
                  onClick={() => (localEventCount > 0 ? setOnboardConfirm("sync-own") : connectDrive(false, true))}
                />
              </div>
              {flags.googlePickerApiKey ? (
                <>
                  <div class="onboard-divider" aria-hidden="true">
                    <span>oder</span>
                  </div>
                  <div class="onboard-block">
                    <p class="members-section-label">Eingeladenes Familienmitglied</p>
                    <button
                      type="button"
                      class="wood-btn"
                      data-testid="onboard-join"
                      disabled={driveBusy}
                      onClick={() => (localEventCount > 0 ? setOnboardConfirm("join") : joinDriveFile(true))}
                    >
                      {driveBusy ? "Verbinde …" : "Geteilte califit-gruppe.jsonl wählen"}
                    </button>
                  </div>
                </>
              ) : null}
              <div class="onboard-divider" aria-hidden="true">
                <span>oder</span>
              </div>
              <div class="onboard-block">
                <p class="members-section-label">Neue Gruppe gründen</p>
                <input
                  type="text"
                  maxLength={24}
                  placeholder="Dein Name (Admin) …"
                  aria-label="Dein Name"
                  data-testid="onboard-admin-name"
                  value={adminDraft}
                  onInput={(event) => setAdminDraft(event.currentTarget.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && cleanMemberName(adminDraft).length > 0) {
                      if (localEventCount > 0) {
                        setOnboardConfirm("create");
                      } else {
                        startNewDriveGroup(true);
                      }
                    }
                  }}
                />
                <input
                  type="text"
                  maxLength={180}
                  placeholder="Weitere Namen (Komma, optional)"
                  aria-label="Weitere Familienmitglieder (optional, mit Komma getrennt)"
                  data-testid="onboard-extra-members"
                  value={extraMembersDraft}
                  onInput={(event) => setExtraMembersDraft(event.currentTarget.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && cleanMemberName(adminDraft).length > 0) {
                      if (localEventCount > 0) {
                        setOnboardConfirm("create");
                      } else {
                        startNewDriveGroup(true);
                      }
                    }
                  }}
                />
                <button
                  type="button"
                  class="wood-btn"
                  data-testid="onboard-create"
                  disabled={driveBusy || cleanMemberName(adminDraft).length === 0}
                  onClick={() => (localEventCount > 0 ? setOnboardConfirm("create") : startNewDriveGroup(true))}
                >
                  {driveBusy ? "Verbinde …" : "Neue Familiengruppe starten"}
                </button>
              </div>
            </>
          )}
          <InstallHint prompt={installPrompt} />
        </ScreenCard>
      ) : null}
      {phase.kind === "who" && googleHint ? (
        <p class="problem pill-line" data-testid="google-hint" role="status" aria-live="polite">
          {googleHint}
        </p>
      ) : null}
      {phase.kind === "who" && discard !== null ? (
        <DiscardCard copied={exportCopied} onSave={saveEntries} onYes={() => void confirmDiscard()} onNo={() => setDiscard(null)} />
      ) : null}
      {phase.kind === "request" ? (
        <ScreenCard title="Wer bist du?" testId="request-screen">
          {phase.hint ? (
            <p class="problem pill-line" data-testid="request-hint" role="status" aria-live="polite">
              {phase.hint}
            </p>
          ) : null}
          <div class="people">
            {REQUEST_PERSONS.map((person) => (
              <PersonButton
                key={person}
                person={person}
                testId={`request-person-${person}`}
                selected={phase.person === person}
                onClick={() => setPhase({ ...phase, person, hint: null })}
              />
            ))}
          </div>
          <OrangeButton label={REQUEST_SEND} testId="request-send" disabled={phase.person === null} onClick={() => void sendRequest()} />
          <button type="button" class="wood-btn" data-testid="request-cancel" onClick={leaveAsk}>
            Abbrechen
          </button>
        </ScreenCard>
      ) : null}
      {phase.kind === "waiting" ? (
        <ScreenCard title={WAIT_TITLE} testId="wait-screen">
          <button type="button" class="wood-btn" data-testid="wait-cancel" onClick={leaveAsk}>
            Abbrechen
          </button>
        </ScreenCard>
      ) : null}
      {!anySyncGate && phase.kind === "who" && discard === null && flagsReady && (flags.cloudSync || joinOffer.current !== null || driveState.connected || driveState.fileId.length > 0 || (!flags.driveSync && flags.googleClientId === null && flags.familyJoin)) ? (
        <ScreenCard title="Wer bist du?">
          {problem ? <p class="problem pill-line">{problem}</p> : null}
          {driveProblem ? <p class="problem pill-line">{driveProblem}</p> : null}
          {flags.driveSync && driveState.fileId.length > 0 && !driveState.connected ? (
            <div class="onboard-block" data-testid="who-drive-reauth">
              <OrangeButton
                label={driveBusy ? "Verbinde …" : "Google Drive wieder verbinden"}
                testId="who-drive-reauth-btn"
                disabled={driveBusy}
                onClick={() => connectDrive(false, false)}
              />
            </div>
          ) : null}
          <div class="people">
            {whoMembers.map((member) => (
              <PersonButton key={member.id} person={member.id} label={member.name} onClick={() => pick(member.id)} />
            ))}
          </div>
          <InstallHint prompt={installPrompt} />
        </ScreenCard>
      ) : null}
      {pinDialog.open ? (
        <Modal
          banner="PIN"
          title="Geräte-PIN"
          label="Geräte-PIN"
          onClose={() => {
            pendingPinAction.current = null;
            setPinDialog((current) => ({ open: false, value: "", wrong: false, lockedUntil: current.lockedUntil }));
          }}
        >
          <div class="pin-modal" data-testid="pin-modal">
            <input
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={4}
              placeholder="4 Ziffern"
              aria-label="Geräte-PIN"
              data-testid="pin-modal-input"
              value={pinDialog.value}
              onInput={(event) =>
                setPinDialog((current) => ({
                  ...current,
                  value: event.currentTarget.value.replace(/\D/g, "").slice(0, 4),
                  wrong: false,
                }))
              }
              onKeyDown={(event) => {
                if (event.key === "Enter" && pinDialog.value.length === 4) {
                  submitPin();
                }
              }}
            />
            {pinDialog.wrong ? (
              <p class="problem pill-line" data-testid="pin-wrong">
                {pinDialog.lockedUntil > Date.now()
                  ? `Zu viele Versuche. Bitte ${Math.max(1, Math.ceil((pinDialog.lockedUntil - Date.now()) / 1000))} s warten.`
                  : "Falsche PIN."}
              </p>
            ) : null}
            <OrangeButton label="Entsperren" testId="pin-modal-submit" disabled={pinDialog.value.length !== 4} onClick={submitPin} />
          </div>
        </Modal>
      ) : null}
      {!anySyncGate && phase.kind === "hero" && signInAgain && flags.googleClientId ? (
        <SignInAgain
          clientId={flags.googleClientId}
          onCredential={(credential) => void beginSignIn(credential)}
          onUnavailable={() => setGoogleHint(HINT_DENIED)}
        />
      ) : null}
      {!anySyncGate && phase.kind === "hero" && notice ? (
        <p class="notice" role="status" data-testid="reset-notice">
          {notice}
          <button type="button" data-testid="reset-notice-ok" onClick={dismissNotice}>
            Verstanden
          </button>
        </p>
      ) : null}
      {!anySyncGate && phase.kind === "hero" ? (
        <HeroScreen
          person={phase.person}
          events={phase.events}
          day={day}
          choice={phase.draft}
          tab={phase.tab}
          moment={phase.moment}
          onChange={(draft) => {
            setPhase((current) => (current.kind === "hero" && current.person === phase.person ? { ...current, draft } : current));
          }}
          onTab={(tab) => {
            setPhase((current) => (current.kind === "hero" && current.person === phase.person ? { ...current, tab } : current));
          }}
          onDone={finishHero}
        />
      ) : null}
      {!anySyncGate && phase.kind === "home" ? (
        <Home
          phase={phase}
          day={day}
          fighting={fighting}
          menu={menu}
          exercise={exercise}
          amount={amount}
          problem={problem}
          really={really}
          onMenu={() => {
            setMenu((open) => {
              if (!open) {
                refreshRequests();
              }
              return !open;
            });
          }}
          onNavigate={go}
          onExport={() => go("export")}
          onRequirePin={requirePin}
          onDismissProblem={() => setProblem(null)}
          onChoose={choose}
          onExercise={(id) => {
            setExercise(id);
            setReally(false);
            setProblem(null);
          }}
          onAmount={(value) => {
            setAmount(value);
            setReally(false);
            setProblem(null);
          }}
          runMode={runMode}
          onRunMode={(nextMode) => {
            setRunMode(nextMode);
            writeRunMode(phase.person, nextMode);
            setReally(false);
            setProblem(null);
            setAmount(
              nextMode === "walk"
                ? (readLastWalkAmount(phase.person) ?? "")
                : (lastAmountText(phase.events, phase.person, "JOG") ?? ""),
            );
          }}
          onOpenWalkCapture={() => {
            setRunMode("walk");
            writeRunMode(phase.person, "walk");
            setExercise("JOG");
            setAmount(readLastWalkAmount(phase.person) ?? "20m");
            setReally(false);
            setProblem(null);
            setPhase({ ...phase, capture: true, page: "character" });
          }}
          submitting={submitting}
          onSubmit={() => submit(false)}
          onConfirm={() => submit(true)}
          onUndo={undo}
          onCorrect={correct}
          reward={reward}
          onCloseReward={() => setReward(null)}
          ringCharges={effectiveRingCharges(phase.events, phase.person, ringChargesMeta)}
          onRingChargesSave={(charges) => {
            const targetPerson = phase.person;
            const clamped = Math.max(0, Math.min(100, Math.floor(charges)));
            const ownedRingId =
              inventory(phase.events, targetPerson).find((item) => item.uniqueId === "seelenfinder")?.itemId ?? null;
            const encoded = formatRingChargesMeta(clamped, lastRingDropId(phase.events, targetPerson), ownedRingId);
            ringChargesRef.current = { person: targetPerson, charges: clamped };
            setRingChargesMeta(encoded);
            void store.writeMeta([[ringChargesMetaKey(targetPerson), encoded]]);
          }}
          onRingDrop={async ({ stage, boss, seed, magicFindPercent, ilvl }): Promise<LootItem | null> => {
            if (ringDropInFlight.current) {
              return null;
            }
            ringDropInFlight.current = true;
            const targetPerson = phase.person;
            const beforeDropCharges = ringChargesRef.current.person === targetPerson ? ringChargesRef.current.charges : 0;
            let rolled: LootItem | null = null;
            let createdDropId: string | null = null;
            let droppedForRingId: string | null = null;
            try {
              const saved = await book(Date.now(), (home, safeNow) => {
                const viewNow = projectPerson(home.person, home.events, today({ now: () => safeNow }));
                const uniquesNow = activeUniqueIds({ events: home.events, personId: home.person, level: viewNow.level });
                if (!uniquesNow.includes("seelenfinder")) {
                  return null;
                }
                const chargesNow =
                  ringChargesRef.current.person === home.person ? ringChargesRef.current.charges : 0;
                if (chargesNow < 100 && beforeDropCharges < 100) {
                  return null;
                }
                const item = rollRingBonusItem({ boss, magicFindPercent, level: viewNow.level, ilvl, seed, nowMs: safeNow });
                rolled = item;
                const wornNow = wornItems(home.events, home.person, viewNow.level);
                droppedForRingId =
                  wornNow.ring1?.uniqueId === "seelenfinder"
                    ? wornNow.ring1.itemId
                    : wornNow.ring2?.uniqueId === "seelenfinder"
                      ? wornNow.ring2.itemId
                      : null;
                const ev = missionEvent({
                  personId: home.person,
                  deviceId: home.deviceId,
                  nowMs: safeNow,
                  stage,
                  won: true,
                  durationS: 1,
                  goldDelta: 0,
                  keyUsed: false,
                  missionId: RING_DROP_MISSION_ID,
                  loot: [item],
                });
                createdDropId = ev.id;
                return ev;
              });
              if (saved && rolled !== null && createdDropId !== null) {
                // Post-Drop-Kills während `await book(...)` erhalten statt blind auf 0 zu überschreiben.
                const postDropCharges =
                  ringChargesRef.current.person === targetPerson && ringChargesRef.current.charges !== beforeDropCharges
                    ? ringChargesRef.current.charges
                    : 0;
                const encoded = formatRingChargesMeta(postDropCharges, createdDropId, droppedForRingId);
                ringChargesRef.current = { person: targetPerson, charges: postDropCharges };
                if (homePersonRef.current === targetPerson) {
                  setRingChargesMeta(encoded);
                }
                void store.writeMeta([[ringChargesMetaKey(targetPerson), encoded]]);
                return rolled;
              }
              return null;
            } finally {
              ringDropInFlight.current = false;
            }
          }}
          prevPage={prevPageRef.current}
          onMission={async (result): Promise<MissionCommitResult | null> => {
            const nowMs = Date.now();
            let committed: MissionCommitResult | null = null;
            if (result.missionId === WINTER_MISSION_ID) {
              const saved = await bookBatch(nowMs, (home, safeNow) => {
                const freshDay = today({ now: () => safeNow });
                if (winterRunsLeftToday(home.events, home.person, freshDay) <= 0) {
                  return [];
                }
                const viewNow = projectPerson(home.person, home.events, freshDay);
                const levelNow = viewNow.level;
                const passiveNow = passiveLoadoutOf(home.events, home.person, levelNow);
                const bonusNow = activeBonus({ events: home.events, personId: home.person, level: levelNow });
                const effSkillNow = activeEffectiveSkillLevels({ events: home.events, personId: home.person, level: levelNow });
                const compGold = activeCompanionCombat(home.events, home.person, freshDay, levelNow)?.aura.gold ?? 0;
                const charmGold = activeCharmCombat(home.events, home.person)?.aura.gold ?? 0;
                const pay = payout(result.stage, result.won, result.defeated, false, true);
                const paid = paidGold(result.stage, pay, passiveNow, bonusNow.gold + compGold + charmGold, effSkillNow, heroStats(viewNow));
                const caught = Math.max(0, result.winterRainCaught ?? 0);
                const alreadyKey = winterRainKeyClaimedToday(home.events, home.person, freshDay);
                const bonusKey = result.won && caught >= WINTER_RAIN_KEY_THRESHOLD && !alreadyKey;
                const goldJackpot = result.won && caught >= WINTER_RAIN_KEY_THRESHOLD && alreadyKey;
                const goldenSnowman = result.won && result.winterGoldenSnowman === true;
                const finalGold = result.won
                  ? winterRainGold({
                      stage: result.stage,
                      baseWinGold: paid.gold,
                      tappedGifts: caught,
                      goldJackpot,
                      goldenSnowman,
                    })
                  : paid.gold;
                committed = {
                  won: result.won,
                  winGold: finalGold,
                  chest: 0,
                  keyUsed: false,
                  trophy: null,
                  winterSummary: {
                    caught,
                    bonusKey,
                    goldJackpot,
                    goldenSnowman,
                    stars: result.won ? WINTER_WIN_STARS : 0,
                  },
                };
                const batch: GameEvent[] = [
                  missionEvent({
                    personId: home.person,
                    deviceId: home.deviceId,
                    nowMs: safeNow,
                    stage: result.stage,
                    won: result.won,
                    durationS: result.durationS,
                    goldDelta: finalGold,
                    keyUsed: false,
                    missionId: WINTER_MISSION_ID,
                    loot: [],
                  }),
                ];
                if (bonusKey) {
                  batch.push(
                    goalClaimedEvent({
                      personId: home.person,
                      deviceId: home.deviceId,
                      goalId: WINTER_RAIN_KEY_GOAL_ID,
                      periodKey: freshDay,
                      goldDelta: 0,
                      keyDelta: 1,
                      nowMs: safeNow + 1,
                    }),
                  );
                }
                return batch;
              });
              return saved ? committed : null;
            }
            const saved = await book(nowMs, (home, safeNow) => {
              const freshDay = today({ now: () => safeNow });
              const freshKeys = keysOf(home.events, home.person);
              const keyUsed = result.won && result.keyUsed && freshKeys > 0;
              const firstClear = result.stage > wonStage(home.events, home.person);
              const viewNow = projectPerson(home.person, home.events, freshDay);
              const levelNow = viewNow.level;
              const passiveNow = passiveLoadoutOf(home.events, home.person, levelNow);
              const bonusNow = activeBonus({ events: home.events, personId: home.person, level: levelNow });
              const effSkillNow = activeEffectiveSkillLevels({ events: home.events, personId: home.person, level: levelNow });
              const compGold = activeCompanionCombat(home.events, home.person, freshDay, levelNow)?.aura.gold ?? 0;
              const charmGold = activeCharmCombat(home.events, home.person)?.aura.gold ?? 0;
              const pay = payout(result.stage, result.won, result.defeated, keyUsed, firstClear);
              const paid = paidGold(result.stage, pay, passiveNow, bonusNow.gold + compGold + charmGold, effSkillNow, heroStats(viewNow));
              const trophy = bossTrophy({ events: home.events, personId: home.person, stage: result.stage, won: result.won, keyed: keyUsed, seed: result.seed, missionId: result.missionId });
              committed = { won: result.won, winGold: paid.gold - paid.chest, chest: paid.chest, keyUsed, trophy };
              return missionEvent({
                personId: home.person,
                deviceId: home.deviceId,
                nowMs: safeNow,
                stage: result.stage,
                won: result.won,
                durationS: result.durationS,
                goldDelta: paid.gold,
                keyUsed,
                ...(result.missionId !== undefined ? { missionId: result.missionId } : {}),
                loot: missionLoot({
                  events: home.events,
                  personId: home.person,
                  day: freshDay,
                  stage: result.stage,
                  won: result.won,
                  keyed: keyUsed,
                  seed: result.seed,
                  nowMs: safeNow,
                  missionId: result.missionId,
                }),
              });
            });
            return saved ? committed : null;
          }}
          onIdle={async (): Promise<readonly LootItem[] | null> => {
            let bookedLoot: readonly LootItem[] | null = null;
            const wallNow = Date.now();
            const ok = await book(wallNow, (home, safeNow) => {
              const idleNow = Math.min(safeNow, wallNow);
              const fresh = recomputeIdleBooking(home.events, home.person, idleNow);
              if (fresh === null) {
                return null;
              }
              bookedLoot = fresh.loot;
              return {
                ...idleEvent({
                  personId: home.person,
                  deviceId: home.deviceId,
                  nowMs: safeNow,
                  toMs: fresh.toMs,
                  fromMs: fresh.fromMs,
                  goldDelta: fresh.goldDelta,
                  loot: fresh.loot,
                }),
                localDate: safeEventLocalDate(wallNow, safeNow),
              };
            });
            return ok ? bookedLoot : null;
          }}
          onFightingChange={setFighting}
          onEquip={(itemId, slot) => {
            const nowMs = Date.now();
            return book(nowMs, (home, safeNow) => itemEvent({ personId: home.person, deviceId: home.deviceId, nowMs: safeNow, itemId, slot }));
          }}
          onUnequip={(slot) => {
            const nowMs = Date.now();
            return book(nowMs, (home, safeNow) => itemUnequipEvent({ personId: home.person, deviceId: home.deviceId, nowMs: safeNow, slot }));
          }}
          onSell={async (itemId, tier, stage) => {
            const nowMs = Date.now();
            const targetPerson = phase.person;
            let clearedSeelenfinder = false;
            const saved = await book(nowMs, (home, safeNow) => {
              const bagNow = inventory(home.events, home.person, Number.POSITIVE_INFINITY);
              const wornNow = wornItems(home.events, home.person, Number.POSITIVE_INFINITY);
              const isWorn = Object.values(wornNow).some((item) => item?.itemId === itemId);
              const existing = bagNow.find((item) => item.itemId === itemId);
              if (isWorn || existing === undefined) {
                return null;
              }
              clearedSeelenfinder = existing.uniqueId === "seelenfinder";
              return itemSoldEvent({ personId: home.person, deviceId: home.deviceId, nowMs: safeNow, itemId, tier, stage });
            });
            if (saved && clearedSeelenfinder) {
              ringChargesRef.current = { person: targetPerson, charges: 0 };
              if (homePersonRef.current === targetPerson) {
                setRingChargesMeta(null);
              }
              void store.writeMeta([[ringChargesMetaKey(targetPerson), ""]]);
            }
            return saved;
          }}
          onSellMany={async (items) => {
            const baseMs = Date.now();
            const targetPerson = phase.person;
            let clearedSeelenfinder = false;
            const saved = await bookBatch(baseMs, (home, safeNow) => {
              const bagNow = inventory(home.events, home.person, Number.POSITIVE_INFINITY);
              const bagById = new Map(bagNow.map((item) => [item.itemId, item]));
              const wornNow = wornItems(home.events, home.person, Number.POSITIVE_INFINITY);
              const wornIds = new Set(Object.values(wornNow).flatMap((item) => (item ? [item.itemId] : [])));
              const seen = new Set<string>();
              const valid = items.filter((item) => {
                if (seen.has(item.itemId) || wornIds.has(item.itemId) || !bagById.has(item.itemId)) {
                  return false;
                }
                seen.add(item.itemId);
                return true;
              });
              clearedSeelenfinder = valid.some((entry) => bagById.get(entry.itemId)?.uniqueId === "seelenfinder");
              return valid.map((item, idx) =>
                itemSoldEvent({
                  personId: home.person,
                  deviceId: home.deviceId,
                  nowMs: safeNow + idx,
                  itemId: item.itemId,
                  tier: item.tier,
                  stage: item.stage,
                }),
              );
            });
            if (saved && clearedSeelenfinder) {
              ringChargesRef.current = { person: targetPerson, charges: 0 };
              if (homePersonRef.current === targetPerson) {
                setRingChargesMeta(null);
              }
              void store.writeMeta([[ringChargesMetaKey(targetPerson), ""]]);
            }
            return saved;
          }}
          onUpgrade={(plan) => {
            const nowMs = Date.now();
            return book(nowMs, (home, safeNow) => {
              const freshDay = today({ now: () => safeNow });
              const heroLevel = projectPerson(home.person, home.events, freshDay).level;
              const existing = inventory(home.events, home.person, Number.POSITIVE_INFINITY).find((item) => item.itemId === plan.itemId);
              if (!existing || plan.kind !== "level") {
                return null;
              }
              const stageNow = Math.max(1, stageOf(home.events, home.person));
              const freshPlan =
                plan.ilvl < heroLevel
                  ? planLevelStepUpgrade(existing, heroLevel, stageNow)
                  : planLevelUpgrade(existing, heroLevel, stageNow);
              if (
                freshPlan === null ||
                freshPlan.goldSpent <= 0 ||
                goldOf(home.events, home.person) < freshPlan.goldSpent ||
                freshPlan.ilvl !== plan.ilvl ||
                existing.quality !== plan.quality
              ) {
                return null;
              }
              return itemUpgradedEvent({
                personId: home.person,
                deviceId: home.deviceId,
                nowMs: safeNow,
                itemId: freshPlan.itemId,
                kind: freshPlan.kind,
                ilvl: freshPlan.ilvl,
                quality: freshPlan.quality,
                bonus: freshPlan.bonus,
                goldSpent: freshPlan.goldSpent,
              });
            });
          }}
          onWelcome={() => {
            const nowMs = Date.now();
            return book(nowMs, (home, safeNow) => (hasWelcome(home.events, home.person) ? null : welcomeEvent({ personId: home.person, deviceId: home.deviceId, nowMs: safeNow })));
          }}
          onBuyChest={() => {
            const nowMs = Date.now();
            return book(nowMs, (home, safeNow) => {
              const stageNow = offeredStage(Math.max(1, wonStage(home.events, home.person)));
              const cost = chestPrice(stageNow);
              if (goldOf(home.events, home.person) < cost) {
                return null;
              }
              const freshDay = today({ now: () => safeNow });
              const loot = buyChestLoot({
                events: home.events,
                personId: home.person,
                day: freshDay,
                stage: stageNow,
                seed: cryptoSeed(),
                nowMs: safeNow,
              });
              if (loot.length === 0) {
                return null;
              }
              return chestBoughtEvent({
                personId: home.person,
                deviceId: home.deviceId,
                nowMs: safeNow,
                stage: stageNow,
                goldSpent: cost,
                loot,
              });
            });
          }}
          onEquipCharm={(charmId) => {
            const nowMs = Date.now();
            return book(nowMs, (home, safeNow) => {
              const settled = settleCharms(home.events, home.person);
              if (settled.activeId === charmId) {
                return null;
              }
              if (charmId !== null && !settled.ownedIds.has(charmId)) {
                return null;
              }
              return charmEquippedEvent({
                personId: home.person,
                deviceId: home.deviceId,
                charmId,
                nowMs: safeNow,
              });
            });
          }}
          onListMarket={async (item) => {
            const nowMs = Date.now();
            const targetPerson = phase.person;
            let clearedSeelenfinder = false;
            const saved = await book(nowMs, (home, safeNow) => {
              const plan = planMarketList({
                bag: inventory(home.events, home.person, Number.POSITIVE_INFINITY),
                worn: wornItems(home.events, home.person, Number.POSITIVE_INFINITY),
                activeListings: activeMarketListings(home.events),
                personId: home.person,
                itemId: item.itemId,
              });
              if (plan === null) {
                return null;
              }
              clearedSeelenfinder = plan.item.uniqueId === "seelenfinder";
              return marketListedEvent({
                personId: home.person,
                deviceId: home.deviceId,
                nowMs: safeNow,
                listingId: newUlid(safeNow + 1),
                item: plan.item,
                price: plan.price,
              });
            });
            if (saved && clearedSeelenfinder) {
              ringChargesRef.current = { person: targetPerson, charges: 0 };
              if (homePersonRef.current === targetPerson) {
                setRingChargesMeta(null);
              }
              void store.writeMeta([[ringChargesMetaKey(targetPerson), ""]]);
            }
            return saved;
          }}
          onUnlistMarket={(listingId) => {
            const nowMs = Date.now();
            return book(nowMs, (home, safeNow) => {
              const plan = planMarketUnlist({
                activeListings: activeMarketListings(home.events),
                personId: home.person,
                listingId,
              });
              if (plan === null) {
                return null;
              }
              return marketUnlistedEvent({
                personId: home.person,
                deviceId: home.deviceId,
                nowMs: safeNow,
                listingId: plan.listingId,
              });
            });
          }}
          onBuyMarket={(listing) => {
            const nowMs = Date.now();
            return book(nowMs, (home, safeNow) => {
              const plan = planMarketBuy({
                activeListings: activeMarketListings(home.events),
                personId: home.person,
                gold: goldOf(home.events, home.person),
                listingId: listing.listingId,
              });
              if (plan === null) {
                return null;
              }
              const buyNowMs = Math.max(safeNow, plan.listedAtMs > 0 ? plan.listedAtMs + 1 : safeNow);
              return marketBoughtEvent({
                personId: home.person,
                deviceId: home.deviceId,
                nowMs: buyNowMs,
                listingId: plan.listingId,
                sellerId: plan.sellerId,
                item: plan.item,
                price: plan.price,
              });
            });
          }}
          onArea={(areaId) => {
            void book(Date.now(), (home, safeNow) =>
              areaEvent({
                personId: home.person,
                deviceId: home.deviceId,
                nowMs: safeNow,
                areaId,
              }),
            );
          }}
          onUnlock={(skillId, autoSlot) => {
            const nowMs = Date.now();
            void bookBatch(nowMs, (home, safeNow) => {
              const freshDay = today({ now: () => safeNow });
              const heroLevelNow = projectPerson(home.person, home.events, freshDay).level;
              const plan = planUnlock(home.events, home.person, skillId, heroLevelNow);
              if (plan === null) {
                return [];
              }
              const unlockEv = skillUnlockEvent({ personId: home.person, deviceId: home.deviceId, nowMs: safeNow, skillId: plan.skillId, goldSpent: plan.goldSpent });
              if (!autoSlot) {
                return [unlockEv];
              }
              if (skillById(plan.skillId)?.kind === "passive") {
                const cap = unlockedPassiveSlots(heroLevelNow);
                const pSlots = passiveLoadoutOf(home.events, home.person, heroLevelNow);
                const freeIdx = pSlots.slice(0, cap).indexOf(null);
                if (freeIdx < 0 || pSlots.includes(plan.skillId)) {
                  return [unlockEv];
                }
                const nextSlots = [...pSlots];
                nextSlots[freeIdx] = plan.skillId;
                return [unlockEv, passiveLoadoutEvent({ personId: home.person, deviceId: home.deviceId, nowMs: safeNow + 1, slots: nextSlots })];
              }
              const slots = loadoutOf(home.events, home.person);
              const freeIdx = slots.indexOf(null);
              if (freeIdx < 0 || slots.includes(plan.skillId)) {
                return [unlockEv];
              }
              const nextSlots = [...slots];
              nextSlots[freeIdx] = plan.skillId;
              return [unlockEv, skillLoadoutEvent({ personId: home.person, deviceId: home.deviceId, nowMs: safeNow + 1, slots: nextSlots })];
            });
          }}
          onUpgradeSkill={(skillId, expectedToLevel) => {
            const nowMs = Date.now();
            return book(nowMs, (home, safeNow) => {
              const plan = planSkillUpgrade(home.events, home.person, skillId);
              if (plan === null || (expectedToLevel !== undefined && plan.toLevel !== expectedToLevel)) {
                return null;
              }
              return skillUpgradeEvent({
                personId: home.person,
                deviceId: home.deviceId,
                nowMs: safeNow,
                skillId: plan.skillId,
                toLevel: plan.toLevel,
                goldSpent: plan.goldSpent,
              });
            });
          }}
          onUpgradeSkillBatch={(skillId, expectedFromLevel, targetLevel) => {
            const nowMs = Date.now();
            return bookBatch(nowMs, (home, safeNow) => {
              const plan = planSkillUpgrade(home.events, home.person, skillId);
              if (plan === null) {
                return [];
              }
              const fromLevel = plan.toLevel - 1;
              if (fromLevel !== expectedFromLevel || targetLevel <= fromLevel) {
                return [];
              }
              let availGold = goldOf(home.events, home.person);
              const batch: GameEvent[] = [];
              let lv = fromLevel;
              while (lv < targetLevel) {
                const stepCost = skillUpgradeCost(skillId, lv);
                if (stepCost === null || availGold < stepCost) {
                  break;
                }
                availGold -= stepCost;
                lv += 1;
                batch.push(
                  skillUpgradeEvent({
                    personId: home.person,
                    deviceId: home.deviceId,
                    nowMs: safeNow + batch.length,
                    skillId,
                    toLevel: lv,
                    goldSpent: stepCost,
                  }),
                );
              }
              return batch;
            });
          }}
          onLoadout={(slots) => {
            const nowMs = Date.now();
            void book(nowMs, (home, safeNow) => {
              const owned = ownedSkillIds(home.events, home.person);
              const ids = slots.filter((id) => id !== null);
              if (slots.length !== 4 || new Set(ids).size !== ids.length || ids.some((id) => !owned.has(id) || skillById(id)?.kind !== "active")) {
                return null;
              }
              const current = loadoutOf(home.events, home.person);
              if (current.every((id, index) => id === slots[index])) {
                return null;
              }
              return skillLoadoutEvent({ personId: home.person, deviceId: home.deviceId, nowMs: safeNow, slots });
            });
          }}
          onPassiveLoadout={(slots) => {
            const nowMs = Date.now();
            void book(nowMs, (home, safeNow) => {
              const freshDay = today({ now: () => safeNow });
              const heroLevelNow = projectPerson(home.person, home.events, freshDay).level;
              const cap = unlockedPassiveSlots(heroLevelNow);
              const owned = ownedSkillIds(home.events, home.person);
              const normalized: (SkillId | null)[] = [slots[0] ?? null, cap >= 2 ? (slots[1] ?? null) : null];
              const ids = normalized.filter((id): id is SkillId => id !== null);
              if (slots.length !== PASSIVE_SLOT_COUNT || new Set(ids).size !== ids.length || ids.some((id) => !owned.has(id) || skillById(id)?.kind !== "passive")) {
                return null;
              }
              const current = passiveLoadoutOf(home.events, home.person, heroLevelNow);
              if (current.every((id, index) => id === normalized[index])) {
                return null;
              }
              return passiveLoadoutEvent({ personId: home.person, deviceId: home.deviceId, nowMs: safeNow, slots: normalized });
            });
          }}
          onChooseCompanion={(companionId) => {
            const nowMs = Date.now();
            return book(nowMs, (home, safeNow) => {
              const freshDay = today({ now: () => safeNow });
              const heroLv = projectPerson(home.person, home.events, freshDay).level;
              const settled = settleCompanions(home.events, home.person, freshDay, heroLv);
              if (settled.activeId === companionId) {
                return null;
              }
              return companionChosenEvent({
                personId: home.person,
                deviceId: home.deviceId,
                nowMs: safeNow,
                companionId,
              });
            });
          }}
          onUpgradeCompanionSkill={(companionId, skillId, toLevel) => {
            const nowMs = Date.now();
            return book(nowMs, (home, safeNow) => {
              const freshDay = today({ now: () => safeNow });
              const heroLv = projectPerson(home.person, home.events, freshDay).level;
              const skill = companionSkillById(skillId);
              if (skill === undefined || skill.companionId !== companionId) {
                return null;
              }
              const totals = cumulativeSportTotals(home.events, home.person, freshDay);
              const prog = companionProgress(companionId, totals, heroLv);
              if (prog.level < COMPANION_ROW_UNLOCK_LEVELS[skill.row]) {
                return null;
              }
              const settled = settleCompanions(home.events, home.person, freshDay, heroLv);
              const cur = settled.skillLevels[skillId] ?? 0;
              if (toLevel !== cur + 1 || toLevel < 1 || toLevel > MAX_COMPANION_SKILL_LEVEL) {
                return null;
              }
              const cost = companionSkillCost(skill.row, toLevel);
              if (cost === null || goldOf(home.events, home.person) < cost) {
                return null;
              }
              return companionSkillUpgradedEvent({
                personId: home.person,
                deviceId: home.deviceId,
                nowMs: safeNow,
                companionId,
                skillId,
                toLevel,
                goldSpent: cost,
              });
            });
          }}
          onSelectCompanionSkill={(companionId, row, skillId) => {
            const nowMs = Date.now();
            return book(nowMs, (home, safeNow) => {
              const freshDay = today({ now: () => safeNow });
              const heroLv = projectPerson(home.person, home.events, freshDay).level;
              const totals = cumulativeSportTotals(home.events, home.person, freshDay);
              const prog = companionProgress(companionId, totals, heroLv);
              if (prog.level < COMPANION_ROW_UNLOCK_LEVELS[row]) {
                return null;
              }
              const settled = settleCompanions(home.events, home.person, freshDay, heroLv);
              if (settled.selectedByCompanion[companionId][row] === skillId) {
                return null;
              }
              if (skillId !== null) {
                const skill = companionSkillById(skillId);
                if (skill === undefined || skill.companionId !== companionId || skill.row !== row) {
                  return null;
                }
                if ((settled.skillLevels[skillId] ?? 0) < 1) {
                  return null;
                }
              }
              return companionSkillSelectedEvent({
                personId: home.person,
                deviceId: home.deviceId,
                nowMs: safeNow,
                companionId,
                row,
                skillId,
              });
            });
          }}
          onAllocate={allocate}
          onResetPoints={resetPoints}
          onClaimGoal={(goalId) => {
            const nowMs = Date.now();
            void book(nowMs, (home, safeNow) => {
              const claimDay = today({ now: () => safeNow });
              const plan = planGoalClaim(home.events, home.person, claimDay, goalId);
              if (plan === null) {
                return null;
              }
              return goalClaimedEvent({
                personId: home.person,
                deviceId: home.deviceId,
                goalId: plan.id,
                periodKey: plan.periodKey,
                goldDelta: plan.goldReward,
                keyDelta: plan.keyReward,
                nowMs: safeNow,
              });
            }).then((saved) => {
              if (saved) {
                playGoalChime();
              }
            });
          }}
          onClaimWinterTree={() => {
            const nowMs = Date.now();
            void bookBatch(nowMs, (home, safeNow) => {
              const claimDay = today({ now: () => safeNow });
              const tree = winterTreeProgress(home.events, home.person, claimDay);
              if (!tree.canClaim) {
                return [];
              }
              const viewNow = projectPerson(home.person, home.events, claimDay);
              const batch: GameEvent[] = [
                goalClaimedEvent({
                  personId: home.person,
                  deviceId: home.deviceId,
                  goalId: WINTER_TREE_GOAL_ID,
                  periodKey: winterPeriodKeyFor(claimDay),
                  goldDelta: tree.goldReward,
                  keyDelta: tree.keyReward,
                  nowMs: safeNow,
                }),
              ];
              if (!ownsNordsternCap(home.events, home.person)) {
                batch.push(
                  missionEvent({
                    personId: home.person,
                    deviceId: home.deviceId,
                    nowMs: safeNow + 1,
                    stage: 1,
                    won: true,
                    durationS: 1,
                    goldDelta: 0,
                    keyUsed: false,
                    missionId: WINTER_GIFT_MISSION_ID,
                    loot: [nordsternLootItem(viewNow.level, safeNow + 1)],
                  }),
                );
              }
              return batch;
            }).then((saved) => {
              if (saved) {
                playUniqueFanfare();
              }
            });
          }}
          onCompleteSilvesterRockets={async (summary) => {
            const nowMs = Date.now();
            let result: { goldDelta: number; sparks: number } | null = null;
            const saved = await book(nowMs, (home, safeNow) => {
              const freshDay = today({ now: () => safeNow });
              const prog = silvesterProgress(home.events, home.person, freshDay);
              if (!prog.active || prog.runsLeft <= 0) {
                return null;
              }
              const viewNow = projectPerson(home.person, home.events, freshDay);
              const levelNow = viewNow.level;
              const passiveNow = passiveLoadoutOf(home.events, home.person, levelNow);
              const bonusNow = activeBonus({ events: home.events, personId: home.person, level: levelNow });
              const effSkillNow = activeEffectiveSkillLevels({ events: home.events, personId: home.person, level: levelNow });
              const compGold = activeCompanionCombat(home.events, home.person, freshDay, levelNow)?.aura.gold ?? 0;
              const charmGold = activeCharmCombat(home.events, home.person)?.aura.gold ?? 0;
              const pay = payout(summary.stage, true, 9, false, true);
              const paid = paidGold(summary.stage, pay, passiveNow, bonusNow.gold + compGold + charmGold, effSkillNow, heroStats(viewNow));
              const finalGold = silvesterRocketGold({
                stage: summary.stage,
                baseWinGold: paid.gold,
                perfectCount: summary.perfectCount,
                goodCount: summary.goodCount,
                puffCount: summary.puffCount,
                goldBonusHit: summary.goldBonusHit,
              });
              result = { goldDelta: finalGold, sparks: SILVESTER_ROCKET_RUN_SPARKS };
              return missionEvent({
                personId: home.person,
                deviceId: home.deviceId,
                nowMs: safeNow,
                stage: summary.stage,
                won: true,
                durationS: summary.durationS,
                goldDelta: finalGold,
                keyUsed: false,
                missionId: SILVESTER_ROCKET_MISSION_ID,
                loot: [],
              });
            });
            if (saved) {
              playGoalChime();
            }
            return saved ? result : null;
          }}
          onClaimSilvesterFireworks={async () => {
            const nowMs = Date.now();
            const saved = await book(nowMs, (home, safeNow) => {
              const claimDay = today({ now: () => safeNow });
              const prog = silvesterProgress(home.events, home.person, claimDay);
              if (!prog.canClaimFireworks) {
                return null;
              }
              return goalClaimedEvent({
                personId: home.person,
                deviceId: home.deviceId,
                goalId: SILVESTER_FIREWORKS_GOAL_ID,
                periodKey: silvesterPeriodKeyFor(claimDay),
                goldDelta: prog.fireworksGoldReward,
                keyDelta: prog.fireworksKeyReward,
                nowMs: safeNow,
              });
            });
            if (saved) {
              playUniqueFanfare();
            }
            return saved;
          }}
          onPourSilvesterOracle={async () => {
            const nowMs = Date.now();
            let poured: { charmId: CharmId; goldDelta: number; keyDelta: 1 } | null = null;
            const saved = await bookBatch(nowMs, (home, safeNow) => {
              const claimDay = today({ now: () => safeNow });
              const prog = silvesterProgress(home.events, home.person, claimDay);
              if (!prog.canPourOracle) {
                return [];
              }
              const settled = settleCharms(home.events, home.person);
              const charmId = pickNewYearCharm(settled.ownedIds, cryptoSeed());
              poured = { charmId, goldDelta: prog.oracleGoldReward, keyDelta: prog.oracleKeyReward };
              return [
                goalClaimedEvent({
                  personId: home.person,
                  deviceId: home.deviceId,
                  goalId: SILVESTER_ORACLE_GOAL_ID,
                  periodKey: silvesterPeriodKeyFor(claimDay),
                  goldDelta: prog.oracleGoldReward,
                  keyDelta: prog.oracleKeyReward,
                  nowMs: safeNow,
                }),
                charmAwardedEvent({
                  personId: home.person,
                  deviceId: home.deviceId,
                  charmId,
                  source: silvesterSourceFor(claimDay),
                  year: silvesterNewYearFor(claimDay),
                  nowMs: safeNow + 1,
                }),
                charmEquippedEvent({
                  personId: home.person,
                  deviceId: home.deviceId,
                  charmId,
                  nowMs: safeNow + 2,
                }),
              ];
            });
            if (saved) {
              playUniqueFanfare();
            }
            return saved ? poured : null;
          }}
          familyBossWinLoot={fbossWinLoot}
          onDismissFamilyBossWinLoot={() => setFbossWinLoot(null)}
          onFamilyBossAttack={(result) => {
            const nowMs = Date.now();
            return book(nowMs, (home, safeNow) => {
              const attackDay = today({ now: () => safeNow });
              const roster = rosterOf(home.events);
              const members = activeMembers(home.events);
              const memberIds = members.map((member) => member.id);
              const nameById = Object.fromEntries(roster.map((member) => [member.id, member.name])) as Record<PersonId, string>;
              const status = familyBossStatus({
                events: home.events,
                personId: home.person,
                day: attackDay,
                memberIds,
                nameById,
              });
              if (status.attemptsLeft <= 0 || result.weekKey !== status.weekKey || result.bossId !== status.boss.id) {
                return null;
              }
              return bossAttackedEvent({
                personId: home.person,
                deviceId: home.deviceId,
                bossId: status.boss.id,
                weekKey: status.weekKey,
                damage: result.damage,
                durationS: result.durationS,
                goldDelta: Math.min(result.goldDelta, status.participationGold),
                nowMs: safeNow,
              });
            });
          }}
          onClaimFamilyBoss50={() => {
            const nowMs = Date.now();
            void book(nowMs, (home, safeNow) => {
              const claimDay = today({ now: () => safeNow });
              const roster = rosterOf(home.events);
              const members = activeMembers(home.events);
              const memberIds = members.map((member) => member.id);
              const nameById = Object.fromEntries(roster.map((member) => [member.id, member.name])) as Record<PersonId, string>;
              const status = familyBossStatus({
                events: home.events,
                personId: home.person,
                day: claimDay,
                memberIds,
                nameById,
              });
              if (!status.canClaim50) {
                return null;
              }
              return goalClaimedEvent({
                personId: home.person,
                deviceId: home.deviceId,
                goalId: FAMILY_BOSS_GOAL_50,
                periodKey: status.weekKey,
                goldDelta: status.milestone50Gold,
                keyDelta: 0,
                nowMs: safeNow,
              });
            }).then((saved) => {
              if (saved) {
                playGoalChime();
              }
            });
          }}
          onClaimFamilyBossWin={() => {
            const nowMs = Date.now();
            let pendingLoot: LootItem | null = null;
            let pendingWeekKey = "";
            void bookBatch(nowMs, (home, safeNow) => {
              const claimDay = today({ now: () => safeNow });
              const roster = rosterOf(home.events);
              const members = activeMembers(home.events);
              const memberIds = members.map((member) => member.id);
              const nameById = Object.fromEntries(roster.map((member) => [member.id, member.name])) as Record<PersonId, string>;
              const status = familyBossStatus({
                events: home.events,
                personId: home.person,
                day: claimDay,
                memberIds,
                nameById,
              });
              if (!status.canClaimWin) {
                return [];
              }
              const viewNow = projectPerson(home.person, home.events, claimDay);
              const wonNow = wonStage(home.events, home.person);
              const rolled = rollFamilyBossLoot({
                ilvl: Math.max(1, viewNow.level, wonNow >= 1 ? monsterLevel(wonNow) : 1),
                level: viewNow.level,
                seed: cryptoSeed(),
                nowMs: safeNow + 1,
              });
              pendingLoot = rolled;
              pendingWeekKey = status.weekKey;
              return [
                {
                  ...goalClaimedEvent({
                    personId: home.person,
                    deviceId: home.deviceId,
                    goalId: FAMILY_BOSS_GOAL_WIN,
                    periodKey: status.weekKey,
                    goldDelta: status.winGold,
                    keyDelta: status.winKeys,
                    nowMs: safeNow,
                  }),
                  localDate: claimDay,
                },
                {
                  ...missionEvent({
                    personId: home.person,
                    deviceId: home.deviceId,
                    nowMs: safeNow + 1,
                    stage: Math.max(1, stageOf(home.events, home.person)),
                    won: true,
                    durationS: 1,
                    goldDelta: 0,
                    keyUsed: false,
                    missionId: FAMILY_BOSS_LOOT_MISSION_ID,
                    loot: [rolled],
                  }),
                  localDate: claimDay,
                },
              ];
            }).then((saved) => {
              if (saved && pendingLoot) {
                setFbossWinLoot({ weekKey: pendingWeekKey, item: pendingLoot });
                playUniqueFanfare();
              }
            });
          }}
          onCloseCapture={() => {
            setReward(null);
            setExercise(null);
            setAmount("");
            setProblem(null);
            setReally(false);
            setPhase({ ...phase, capture: false, page: "character" });
          }}
          onCloseSport={() => {
            setExercise(null);
            setAmount("");
            setReally(false);
            setProblem(null);
          }}
          syncLabel={syncLabel}
          lastSync={lastSync}
          syncDelay={syncDelay}
          notice={notice}
          suppressCompanionIntro={pinDialog.open || notice !== null || signInAgain}
          unsentCount={unsent}
          queueCount={queue.count}
          resetScope={resetScope}
          resetWord={resetWord}
          cleanBackups={cleanBackupsOnReset}
          persisted={persisted}
          revokePerson={revokePerson}
          onDismissNotice={dismissNotice}
          onToggleCleanBackups={setCleanBackupsOnReset}
          onResetScope={setResetScope}
          onResetWord={setResetWord}
          onConfirmReset={confirmReset}
          onPickRevoke={setRevokePerson}
          onConfirmRevoke={confirmRevoke}
          onAskStorage={askStorage}
          warn={
            staleHint ||
            syncNeedsAttention(
              syncLabel,
              Boolean(flags.cloudSync) || driveState.connected || driveState.fileId.length > 0 || access.family.length > 0 || signInAgain
                ? queue.oldestMs
                : null,
              clock,
            )
          }
          syncWarn={syncNeedsAttention(
            syncLabel,
            Boolean(flags.cloudSync) || driveState.connected || driveState.fileId.length > 0 || access.family.length > 0 || signInAgain
              ? queue.oldestMs
              : null,
            clock,
          )}
          adminStale={staleHint}
          onSyncNow={() => {
            if (!driveState.connected && driveState.fileId.length > 0 && flags.googleClientId && flags.driveSync) {
              connectDrive(false, false);
              return;
            }
            syncRef.current?.requestSync();
          }}
          onBack={back}
          admin={access.admin}
          family={access.family}
          renewDisabled={renewing || access.pending.length > 0}
          onRenew={renew}
          installPrompt={installPrompt}
          googleClientId={flags.googleClientId}
          linked={linked}
          linkHint={linkHint}
          onLink={(credential) => void beginLink(credential)}
          onLinkUnavailable={() => setLinkHint(HINT_LINK)}
          signInHint={googleHint}
          onSignIn={(credential) => void beginSignIn(credential)}
          onSignOut={signOut}
          signInAgain={signInAgain}
          onSignInUnavailable={() => setGoogleHint(HINT_LINK)}
          askingDiscard={discard !== null}
          discardCopied={exportCopied}
          onDiscardSave={saveEntries}
          onDiscardYes={() => void confirmDiscard()}
          onDiscardNo={() => setDiscard(null)}
          familyJoin={flags.familyJoin}
          driveSyncAvailable={Boolean(!flags.cloudSync && flags.googleClientId && flags.driveSync)}
          drivePickerAvailable={Boolean(flags.googlePickerApiKey)}
          driveState={driveState}
          driveBusy={driveBusy}
          driveProblem={driveProblem}
          cloudSyncAvailable={isCloudMode}
          cloudBusy={cloudBusy}
          cloudProblem={cloudProblem}
          onCloudGetInvite={async () => cloudJoinUrl(window.location.origin, await getCloudInvite())}
          onCloudRotateInvite={async () => cloudJoinUrl(window.location.origin, await rotateCloudInvite())}
          onCloudExport={handleCloudExport}
          onCloudChangePasscode={(curr, next) => changeCloudPasscode(curr, next)}
          onCloudLogout={handleCloudLogout}
          onConnectDrive={(pickFolder) => connectDrive(pickFolder, false)}
          onJoinDriveFile={() => joinDriveFile(false)}
          onDisconnectDrive={disconnectDrive}
          onLoadDriveShares={() => listDriveGroupShares(store)}
          onShareDriveEmail={(email) => shareDriveGroupFile(store, email)}
          onRevokeDriveShare={(permissionId) => revokeDriveGroupShare(store, permissionId)}
          onResetLocalDevice={resetLocalDevice}
          hasPin={pinHash.length > 0}
          pinUnlocked={pinUnlocked}
          onAddMember={addMember}
          onRenameMember={(memberId, name) => updateMember(memberId, { name })}
          onArchiveMember={(memberId, archived) => updateMember(memberId, { archived })}
          onSetPin={savePin}
          onClearPin={clearPin}
          backups={backups}
          backupBusy={backupBusy}
          backupNotice={backupNotice}
          onCreateBackup={createManualBackup}
          onRestoreBackup={restoreBackup}
          openRequests={openRequests}
          requestProblem={requestProblem}
          onDecide={decideRequest}
        />
      ) : null}
    </main>
  );
}

function Home(props: {
  phase: Extract<Phase, { kind: "home" }>;
  day: string;
  fighting?: boolean;
  menu: boolean;
  exercise: ExerciseId | null;
  amount: string;
  problem: string | null;
  really: boolean;
  onMenu: () => void;
  onNavigate: (page: Destination) => void;
  onExport: () => void;
  onRequirePin: (action: () => void) => void;
  onDismissProblem: () => void;
  onChoose: (person: PersonId) => void;
  onExercise: (exercise: ExerciseId) => void;
  onAmount: (value: string) => void;
  runMode: RunMode;
  onRunMode: (mode: RunMode) => void;
  onOpenWalkCapture: () => void;
  onSubmit: () => void;
  onConfirm: () => void;
  onUndo: (id: string) => void;
  onCorrect: (id: string, amount: number, exercise?: ExerciseId) => void;
  submitting?: boolean;
  reward: RewardSummary | null;
  onCloseReward: () => void;
  ringCharges: number;
  onRingChargesSave: (charges: number) => void;
  onRingDrop: (result: { stage: number; boss: boolean; seed: number; magicFindPercent: number; ilvl: number }) => Promise<LootItem | null>;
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
  }) => Promise<MissionCommitResult | null>;
  onIdle: (result: { fromMs: number; toMs: number; goldDelta: number; stage: number }) => Promise<readonly LootItem[] | null>;
  onFightingChange: (active: boolean) => void;
  onEquip: (itemId: string, slot: EquipSlot) => Promise<boolean>;
  onUnequip: (slot: EquipSlot) => Promise<boolean>;
  onSell: (itemId: string, tier: 1 | 2 | 3 | 4 | 5, stage: number) => Promise<boolean>;
  onSellMany: (items: readonly { itemId: string; tier: 1 | 2 | 3 | 4 | 5; stage: number }[]) => Promise<boolean>;
  onUpgrade: (plan: UpgradePlan) => Promise<boolean>;
  suppressCompanionIntro?: boolean;
  onWelcome: () => Promise<boolean>;
  onBuyChest: () => Promise<boolean>;
  onEquipCharm: (charmId: CharmId | null) => Promise<boolean>;
  onListMarket: (item: LootItem) => Promise<boolean>;
  onUnlistMarket: (listingId: string) => Promise<boolean>;
  onBuyMarket: (listing: MarketListing) => Promise<boolean>;
  onArea: (areaId: number) => void;
  onUnlock: (skillId: SkillId, autoSlot?: boolean) => void;
  onUpgradeSkill: (skillId: SkillId, expectedToLevel?: number) => Promise<boolean>;
  onUpgradeSkillBatch?: (skillId: SkillId, expectedFromLevel: number, targetLevel: number) => Promise<boolean>;
  onLoadout: (slots: readonly (SkillId | null)[]) => void;
  onPassiveLoadout: (slots: readonly (SkillId | null)[]) => void;
  onChooseCompanion: (companionId: CompanionId | null) => Promise<boolean>;
  onUpgradeCompanionSkill: (companionId: CompanionId, skillId: string, toLevel: number) => Promise<boolean>;
  onSelectCompanionSkill: (companionId: CompanionId, row: 1 | 2 | 3 | 4, skillId: string | null) => Promise<boolean>;
  prevPage?: "character" | "gear" | "quests";
  onAllocate: (attribute: AttributeId) => void;
  onResetPoints: () => void;
  onClaimGoal: (goalId: GoalId) => void;
  onClaimWinterTree: () => void;
  onCompleteSilvesterRockets: (result: {
    stage: number;
    durationS: number;
    perfectCount: number;
    goodCount: number;
    puffCount: number;
    goldBonusHit: boolean;
  }) => Promise<{ goldDelta: number; sparks: number } | null>;
  onClaimSilvesterFireworks: () => Promise<boolean>;
  onPourSilvesterOracle: () => Promise<{ charmId: CharmId; goldDelta: number; keyDelta: 1 } | null>;
  familyBossWinLoot: { readonly weekKey: string; readonly item: LootItem } | null;
  onDismissFamilyBossWinLoot?: () => void;
  onFamilyBossAttack: (result: { bossId: string; weekKey: string; damage: number; durationS: number; goldDelta: number }) => Promise<boolean>;
  onClaimFamilyBoss50: () => void;
  onClaimFamilyBossWin: () => void;
  onCloseCapture: () => void;
  onCloseSport: () => void;
  syncLabel: string;
  lastSync: string;
  syncDelay: number | null;
  notice: string | null;
  unsentCount: number;
  queueCount: number;
  resetScope: string | null;
  resetWord: string;
  cleanBackups: boolean;
  persisted: boolean;
  revokePerson: PersonId | null;
  onDismissNotice: () => void;
  onToggleCleanBackups: (checked: boolean) => void;
  onResetScope: (scope: string) => void;
  onResetWord: (value: string) => void;
  onConfirmReset: () => void;
  onPickRevoke: (person: PersonId) => void;
  onConfirmRevoke: () => void;
  onAskStorage: () => void;
  warn: boolean;
  syncWarn: boolean;
  adminStale: boolean;
  onSyncNow: () => void;
  onBack: () => void;
  admin: boolean;
  family: string;
  renewDisabled: boolean;
  onRenew: () => void;
  installPrompt: InstallPrompt | null;
  googleClientId: string | null;
  linked: boolean;
  linkHint: string | null;
  onLink: (credential: string) => void;
  onLinkUnavailable: () => void;
  signInHint: string | null;
  onSignIn: (credential: string) => void;
  onSignOut: () => void;
  onSignInUnavailable: () => void;
  signInAgain: boolean;
  askingDiscard: boolean;
  discardCopied: boolean;
  onDiscardSave: () => void;
  onDiscardYes: () => void;
  onDiscardNo: () => void;
  familyJoin: boolean;
  driveSyncAvailable: boolean;
  drivePickerAvailable: boolean;
  driveState: DriveConnectionState;
  driveBusy: boolean;
  driveProblem: string | null;
  cloudSyncAvailable: boolean;
  cloudBusy: boolean;
  cloudProblem: string | null;
  onCloudGetInvite: () => Promise<string>;
  onCloudRotateInvite: () => Promise<string>;
  onCloudExport: () => Promise<void>;
  onCloudChangePasscode: (currentPw: string, nextPw: string) => Promise<void>;
  onCloudLogout: () => void;
  onConnectDrive: (pickFolder: boolean) => void;
  onJoinDriveFile: () => void;
  onDisconnectDrive: () => void;
  onLoadDriveShares: () => Promise<DriveShare[]>;
  onShareDriveEmail: (email: string) => Promise<DriveShare>;
  onRevokeDriveShare: (permissionId: string) => Promise<boolean>;
  onResetLocalDevice: () => void;
  hasPin: boolean;
  pinUnlocked: boolean;
  onAddMember: (name: string) => void;
  onRenameMember: (memberId: PersonId, name: string) => void;
  onArchiveMember: (memberId: PersonId, archived: boolean) => void;
  onSetPin: (pin: string) => void;
  onClearPin: () => void;
  backups: readonly BackupSummary[];
  backupBusy: boolean;
  backupNotice: string | null;
  onCreateBackup: () => void;
  onRestoreBackup: (backup: BackupSummary) => void;
  openRequests: OpenRequest[];
  requestProblem: string | null;
  onDecide: (id: string, decision: "approve" | "decline") => void;
}) {
  const { phase } = props;
  const menuButton = useRef<HTMLButtonElement>(null);
  const menuWasOpen = useRef(false);
  const [copied, setCopied] = useState(false);
  const [soundOn, setSoundOn] = useState(() => isSoundEnabled());
  const toggleSound = () => {
    setSoundOn((prev) => {
      const next = !prev;
      setSoundEnabled(next);
      return next;
    });
  };
  const copyTimer = useRef<number | null>(null);
  const allMembers = useMemo(() => rosterOf(phase.events), [phase.events]);
  const members = useMemo(() => activeMembers(phase.events), [phase.events]);
  const nameById = useMemo(
    () => Object.fromEntries(allMembers.map((member) => [member.id, member.name])) as Record<PersonId, string>,
    [allMembers],
  );
  const isAdmin = isAdminMember(phase.events, phase.person);
  const pinAllows = !props.hasPin || props.pinUnlocked;
  const manageFamily = pinAllows && canManageFamily(phase.person, props.admin, props.family, props.linked, isAdmin);
  const joinLink = familyJoinLink(phase.person, props.admin, props.family, window.location.origin, isAdmin);
  useEffect(() => {
    return () => {
      if (copyTimer.current !== null) {
        window.clearTimeout(copyTimer.current);
      }
    };
  }, []);
  const [skillSeen, setSkillSeen] = useState<ReadonlySet<string>>(() => new Set());
  const [skillsTab, setSkillsTab] = useState<"hero" | "passive" | "companion">("hero");
  const [companionIntroDismissedMap, setCompanionIntroDismissedMap] = useState<Readonly<Record<string, boolean>>>({});
  const companionIntroDismissed = companionIntroDismissedMap[phase.person] === true;
  const [walkIntroSeen, setWalkIntroSeen] = useState<boolean>(() => readWalkIntroSeen(phase.person));
  const [openFamilyBossNonce, setOpenFamilyBossNonce] = useState(0);
  const [gearOverlayOpen, setGearOverlayOpen] = useState(false);
  const [gearSeen, setGearSeen] = useState<ReadonlySet<string>>(() => readGearSeen(phase.person));
  useEffect(() => {
    setGearSeen(readGearSeen(phase.person));
    setWalkIntroSeen(readWalkIntroSeen(phase.person));
    setOpenFamilyBossNonce(0);
    setGearOverlayOpen(false);
    setSkillsTab("hero");
  }, [phase.person]);
  const markWalkIntroSeen = () => {
    writeWalkIntroSeen(phase.person);
    setWalkIntroSeen(true);
  };
  const markCompanionIntroSeen = () => {
    const person = phase.person;
    setCompanionIntroDismissedMap((prev) => ({ ...prev, [person]: true }));
  };
  const markGearSeen = (itemId: string) => {
    setGearSeen((current) => {
      if (current.has(itemId)) {
        return current;
      }
      const next = new Set(current);
      next.add(itemId);
      writeGearSeen(phase.person, next);
      return next;
    });
  };
  useEffect(() => {
    const stored = readSkillSeen(phase.person);
    if (!phase.capture && phase.page === "skills") {
      let grew = false;
      for (const skill of SKILLS) {
        if (planUnlock(phase.events, phase.person, skill.id, view.level) !== null && !stored.has(skill.id)) {
          stored.add(skill.id);
          grew = true;
        }
      }
      if (grew) {
        writeSkillSeen(phase.person, stored);
      }
    }
    setSkillSeen((current) => (sameIds(current, stored) ? current : stored));
  }, [phase.capture, phase.events, phase.page, phase.person]);
  useEffect(() => {
    if (!props.menu) {
      setCopied(false);
    }
    if (menuWasOpen.current && !props.menu) {
      menuButton.current?.focus();
    }
    menuWasOpen.current = props.menu;
  }, [props.menu]);
  useEffect(() => {
    if (!props.menu) {
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || document.querySelector(".capture-layer")) {
        return;
      }
      event.preventDefault();
      props.onMenu();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [props.menu, props.onMenu]);
  async function shareLink() {
    try {
      const outcome = await shareJoinLink(joinLink, {
        share: typeof navigator.share === "function" ? (data) => navigator.share(data) : undefined,
        writeText: (value) => navigator.clipboard.writeText(value),
      });
      if (outcome === "copied") {
        setCopied(true);
        if (copyTimer.current !== null) {
          window.clearTimeout(copyTimer.current);
        }
        copyTimer.current = window.setTimeout(() => {
          copyTimer.current = null;
          setCopied(false);
        }, 1600);
      }
    } catch {
      setCopied(false);
    }
  }
  const sportEventsRef = useRef<readonly GameEvent[]>([]);
  const sportEvents = useMemo(() => {
    const filtered = Object.freeze(phase.events.filter((ev) => SPORT_EVENT_TYPES.has(ev.payload.type)));
    if (sameEventList(sportEventsRef.current, filtered)) {
      return sportEventsRef.current;
    }
    sportEventsRef.current = filtered;
    return filtered;
  }, [phase.events]);
  const family = useMemo(() => project(sportEvents, props.day), [sportEvents, props.day]);
  const selfProjection = useMemo(
    () => family[phase.person] ?? projectMember(phase.person, sportEvents, props.day),
    [family, phase.person, sportEvents, props.day],
  );
  const view = selfProjection.view;
  const gearSkillBonus = useMemo(
    () => activeSkillBonus({ events: phase.events, personId: phase.person, level: view.level }),
    [phase.events, phase.person, view.level],
  );
  const weeklyGoals = useMemo(
    () =>
      projectWeeklyGoals(phase.events, phase.person, props.day, {
        level: view.level,
      }),
    [phase.events, phase.person, props.day, view.level],
  );
  const unseenGear = useMemo(
    () => unseenGearIds(phase.events, phase.person, view.level, gearSeen),
    [phase.events, phase.person, view.level, gearSeen],
  );
  const memberIds = useMemo(() => members.map((member) => member.id), [members]);
  const familyRecords = useMemo(() => {
    const map: Record<PersonId, typeof selfProjection.board.records> = {};
    for (const id of memberIds) {
      const entry = family[id];
      if (entry) {
        map[id] = entry.board.records;
      }
    }
    return map;
  }, [family, memberIds]);
  const familySeries = useMemo(() => {
    const map: Record<PersonId, { weeksInRow: number; longestWeeks: number }> = {};
    for (const id of memberIds) {
      const entry = family[id];
      if (entry) {
        map[id] = { weeksInRow: entry.board.weeksInRow, longestWeeks: entry.board.longestWeeks };
      }
    }
    return map;
  }, [family, memberIds]);
  const gold = useMemo(() => goldOf(phase.events, phase.person), [phase.events, phase.person]);
  const keys = useMemo(() => keysOf(phase.events, phase.person), [phase.events, phase.person]);
  const familyBoss = useMemo<FamilyBossStatus>(
    () =>
      familyBossStatus({
        events: phase.events,
        personId: phase.person,
        day: props.day,
        memberIds,
        nameById,
      }),
    [phase.events, phase.person, props.day, memberIds, nameById],
  );
  const companionState = useMemo(
    () => settleCompanions(phase.events, phase.person, props.day, view.level),
    [phase.events, phase.person, props.day, view.level],
  );
  const personHasActivity = useMemo(
    () => hasPersonActivity(phase.events, phase.person),
    [phase.events, phase.person],
  );
  const showCompanionIntro =
    !props.menu &&
    !phase.capture &&
    !props.reward &&
    !phase.levelUp &&
    !props.fighting &&
    !props.suppressCompanionIntro &&
    !gearOverlayOpen &&
    !companionIntroDismissed &&
    personHasActivity &&
    !companionState.hasAnyEvent &&
    companionState.activeId === null &&
    (phase.page === "character" || phase.page === "quests" || phase.page === "gear");
  const showWalkIntro =
    !props.menu &&
    !phase.capture &&
    !props.reward &&
    !phase.levelUp &&
    !props.fighting &&
    !props.suppressCompanionIntro &&
    !gearOverlayOpen &&
    !showCompanionIntro &&
    personHasActivity &&
    !walkIntroSeen &&
    (phase.page === "character" || phase.page === "quests" || phase.page === "gear");
  const nudge = useMemo(() => skillNudge(phase.events, phase.person, skillSeen, view.level), [phase.events, phase.person, skillSeen, view.level]);
  const marketMembers = useMemo(
    () => allMembers.map((member) => ({ id: member.id, name: member.name, look: family[member.id]?.look ?? null })),
    [allMembers, family],
  );
  const xpTotal = displayXp(view.lifetimeTenths);
  return (
    <>
      <header class="header">
        <button type="button" class="menu-button" data-testid="top-menu" aria-label="Menü" ref={menuButton} onClick={props.onMenu}>
          {props.warn ? <span class="warn-dot" data-testid="sync-warn" aria-hidden="true" /> : null}
        </button>
        <div class="header-res">
          <Pill
            icon={
              <svg viewBox="0 0 36 36" aria-hidden="true">
                <circle cx="14" cy="16" r="8" fill="var(--xp-gold)" stroke="var(--dark)" stroke-width="3" />
                <path d="M20 16h12v6h-4v4h-5v-4" fill="var(--xp-gold)" stroke="var(--dark)" stroke-width="3" />
              </svg>
            }
            value={formatCompact(keys)}
            label={`${keys} Schlüssel`}
            testId="header-keys"
            className="is-keys"
          />
          <Pill image="/art/stil/muenze.webp" value={formatCompact(gold)} label={`${gold} Gold`} testId="header-gold" />
          <Pill image="/art/stil/xp.webp" value={formatCompact(xpTotal)} label={`${xpTotal} XP`} />
        </div>
        {props.notice ? (
          <p class="notice" role="status" data-testid="reset-notice">
            {props.notice}
            <button type="button" data-testid="reset-notice-ok" onClick={props.onDismissNotice}>
              Verstanden
            </button>
          </p>
        ) : null}
        {props.signInAgain && props.googleClientId && !props.driveSyncAvailable && !props.driveState.connected && props.driveState.fileId.length === 0 ? (
          <SignInAgain
            clientId={props.googleClientId}
            onCredential={props.onSignIn}
            onUnavailable={props.onSignInUnavailable}
          />
        ) : null}
        {props.menu ? (
          <>
            <div class="menu-dim" onClick={() => props.onMenu()} />
            <div class="menu" role="dialog" aria-label="Menü">
              {props.askingDiscard ? (
                <DiscardCard copied={props.discardCopied} onSave={props.onDiscardSave} onYes={props.onDiscardYes} onNo={props.onDiscardNo} />
              ) : null}
              <div class="menu-account" data-testid="menu-account">
                <strong>{nameById[phase.person] ?? phase.person}</strong>
                {props.cloudSyncAvailable || props.driveState.connected || props.linked ? <span class="menu-account-dot" aria-label={MENU_LINKED} /> : null}
              </div>
              {props.adminStale ? (
                <p class="menu-hint" data-testid="admin-stale-hint">
                  {ADMIN_STALE_HINT}
                </p>
              ) : null}
              <button type="button" class="wood-btn menu-row-btn" data-testid="menu-sound" aria-pressed={soundOn} onClick={toggleSound}>
                <span class="menu-sound-label">
                  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M4 9.5h4.5L14 5v14l-5.5-4.5H4z" fill="currentColor" />
                    {soundOn ? (
                      <path d="M17.5 8.5a5 5 0 0 1 0 7M20 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
                    ) : (
                      <path d="m17 9 5 6m0-6-5 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" />
                    )}
                  </svg>
                  Ton
                </span>
                <span class={soundOn ? "menu-pill" : "menu-pill is-off"}>{soundOn ? "An" : "Aus"}</span>
              </button>
              <button type="button" class="wood-btn" data-testid="menu-correct" onClick={() => props.onNavigate("correct")}>
                Eintrag korrigieren
              </button>
              <button type="button" class="wood-btn" data-testid="menu-profile" onClick={() => props.onNavigate("profile")}>
                Profil wechseln
              </button>
              <button type="button" class="wood-btn menu-row-btn" data-testid="menu-members" onClick={() => props.onNavigate("members")}>
                <span>Gruppe</span>
                <span class="menu-pill">{members.length}</span>
              </button>
              <button type="button" class="wood-btn menu-row-btn" data-testid="menu-sync" onClick={() => props.onNavigate("sync")}>
                <span>{props.cloudSyncAvailable ? "Familien-Sync" : props.driveState.connected || props.driveSyncAvailable ? "Google Drive" : "Abgleich"}</span>
                {props.syncWarn ? (
                  <span class="menu-warn-dot" data-testid="menu-sync-warn" aria-hidden="true" />
                ) : props.cloudSyncAvailable || props.driveState.connected ? (
                  <span class="menu-account-dot" aria-hidden="true" />
                ) : null}
              </button>
              {!props.driveState.connected && !props.driveSyncAvailable && menuGoogle(props.googleClientId, props.linked, props.family, props.signInAgain) === "link" && props.googleClientId ? (
                <div data-testid="menu-google-link">
                  <p>{MENU_LINK}</p>
                  <GoogleButton clientId={props.googleClientId} onCredential={props.onLink} onUnavailable={props.onLinkUnavailable} />
                  {props.linkHint ? (
                    <p class="problem" data-testid="link-hint" role="status" aria-live="polite">
                      {props.linkHint}
                    </p>
                  ) : null}
                </div>
              ) : null}
              {!props.driveState.connected && !props.driveSyncAvailable && menuGoogle(props.googleClientId, props.linked, props.family, props.signInAgain) === "signin" && props.googleClientId ? (
                <div data-testid="menu-google-signin">
                  {props.signInAgain ? (
                    <>
                      <p data-testid="signin-status">{STATUS_SIGN_IN}</p>
                      <p data-testid="signin-again-label">{SIGN_IN_AGAIN}</p>
                    </>
                  ) : null}
                  <GoogleButton
                    clientId={props.googleClientId}
                    autoSelect={props.signInAgain}
                    onCredential={props.onSignIn}
                    onUnavailable={props.onSignInUnavailable}
                  />
                  {props.signInHint ? (
                    <p class="problem" data-testid="google-hint" role="status" aria-live="polite">
                      {props.signInHint}
                    </p>
                  ) : null}
                </div>
              ) : null}
              {!props.driveState.connected && manageFamily && props.googleClientId && props.openRequests.length > 0 ? (
                <button type="button" class="wood-btn" data-testid="menu-requests" onClick={() => props.onNavigate("requests")}>
                  {requestMenuLabel(props.openRequests.length)}
                </button>
              ) : null}
              {!props.driveState.connected && manageFamily && props.familyJoin ? (
                <button type="button" class="wood-btn" data-testid="menu-share" onClick={() => props.onRequirePin(() => void shareLink())}>
                  {copied ? "Kopiert" : "Link teilen"}
                </button>
              ) : null}
              <div class="menu-foot">
                <button type="button" class="menu-foot-btn" data-testid="menu-export" onClick={props.onExport}>
                  Export
                </button>
                <button type="button" class="menu-foot-btn" data-testid="menu-about" onClick={() => props.onNavigate("about")}>
                  v{APP_VERSION}
                </button>
              </div>
              {!props.driveState.connected && !props.driveSyncAvailable && manageFamily ? (
                <button type="button" class="wood-btn menu-danger" data-testid="menu-reset" onClick={() => props.onNavigate("reset")}>
                  Daten zurücksetzen
                </button>
              ) : null}
              {!props.driveState.connected && props.googleClientId && (props.linked || props.family.length > 0) ? (
                <button type="button" class="wood-btn" data-testid="menu-signout" onClick={() => props.onRequirePin(props.onSignOut)}>
                  Abmelden
                </button>
              ) : null}
            </div>
          </>
        ) : null}
      </header>
      {props.problem && !phase.capture ? (
        <div class="app-problem-bar" role="alert" data-testid="app-problem">
          <span>{props.problem}</span>
          <button
            type="button"
            class="app-problem-close"
            data-testid="app-problem-close"
            aria-label="Meldung schließen"
            onClick={props.onDismissProblem}
          >
            ×
          </button>
        </div>
      ) : null}
      {!phase.capture &&
      phase.page !== "sync" &&
      !props.driveState.connected &&
      props.driveState.fileId.length > 0 &&
      props.driveSyncAvailable &&
      props.syncLabel === STATUS_SIGN_IN ? (
        <div class="drive-reauth-bar" role="status" data-testid="drive-reauth-bar">
          <span>
            {props.queueCount > 0 ? `Google Drive neu verbinden (${props.queueCount} ungesendet)` : "Google Drive neu verbinden"}
          </span>
          <button
            type="button"
            class="drive-reauth-btn"
            data-testid="drive-reauth-btn"
            disabled={props.driveBusy}
            onClick={() => props.onConnectDrive(false)}
          >
            {props.driveBusy ? "Verbinde …" : "Neu verbinden"}
          </button>
        </div>
      ) : null}
      {phase.page === "character" || phase.capture ? (
        <div class="sheet-slot">
          <CharacterSheet
            key={phase.person}
            person={phase.person}
            personName={nameById[phase.person] ?? phase.person}
            memberNames={nameById}
            view={view}
            board={selfProjection.board}
            familyRecords={familyRecords}
            familySeries={familySeries}
            family={family}
            events={phase.events}
            day={props.day}
            look={selfProjection.look}
            levelUp={phase.levelUp}
            winter={activeEvents(props.day).some((ev) => ev.theme === "winter")}
            reward={phase.reward}
            onAllocate={props.onAllocate}
            onResetPoints={props.onResetPoints}
            onCapture={() => props.onNavigate("capture")}
            onOpenCompanion={() => {
              setSkillsTab("companion");
              props.onNavigate("skills");
            }}
          />
          {phase.capture ? (
            <CaptureModal
              person={phase.person}
              events={phase.events}
              day={props.day}
              poolTenths={view.poolTenths}
              goals={weeklyGoals}
              family={family}
              exercise={props.exercise}
              amount={props.amount}
              problem={props.problem}
              really={props.really}
              submitting={props.submitting}
              runMode={props.runMode}
              onRunMode={props.onRunMode}
              onExercise={props.onExercise}
              onAmount={props.onAmount}
              onSubmit={props.onSubmit}
              onConfirm={props.onConfirm}
              onClaimGoal={props.onClaimGoal}
              onCloseSport={props.onCloseSport}
              onClose={props.onCloseCapture}
            />
          ) : null}
        </div>
      ) : null}
      {!phase.capture && phase.page === "correct" ? (
        <CorrectScreen
          key={phase.person}
          events={phase.events}
          person={phase.person}
          day={props.day}
          onChange={props.onCorrect}
          onRemove={props.onUndo}
          onBack={props.onBack}
        />
      ) : null}
      {!phase.capture && phase.page === "gear" ? (
        <GearScreen
          key={phase.person}
          person={phase.person}
          look={selfProjection.look}
          events={phase.events}
          day={props.day}
          level={view.level}
          view={view}
          ringCharges={props.ringCharges}
          unseenIds={unseenGear}
          onMarkSeen={markGearSeen}
          onEquip={props.onEquip}
          onUnequip={props.onUnequip}
          onSell={props.onSell}
          onSellMany={props.onSellMany}
          onUpgrade={props.onUpgrade}
          onWelcome={props.onWelcome}
          onBuyChest={props.onBuyChest}
          onEquipCharm={props.onEquipCharm}
          members={marketMembers}
          onListMarket={props.onListMarket}
          onUnlistMarket={props.onUnlistMarket}
          onBuyMarket={props.onBuyMarket}
          onOverlayChange={setGearOverlayOpen}
        />
      ) : null}
      {!phase.capture && phase.page === "skills" ? (
        <SkillBoard
          key={phase.person}
          events={phase.events}
          person={phase.person}
          day={props.day}
          initialTab={skillsTab}
          heroLevel={view.level}
          attrs={{
            str: view.attributes.STR.total,
            dex: view.attributes.DEX.total,
            def: view.attributes.DEF.total,
            end: view.attributes.END.total,
          }}
          gearSkillBonus={gearSkillBonus}
          onUnlock={props.onUnlock}
          onUpgradeSkill={props.onUpgradeSkill}
          onUpgradeSkillBatch={props.onUpgradeSkillBatch}
          onLoadout={props.onLoadout}
          onPassiveLoadout={props.onPassiveLoadout}
          onChooseCompanion={async (companionId) => {
            const ok = await props.onChooseCompanion(companionId);
            if (ok) {
              markCompanionIntroSeen();
            }
            return ok;
          }}
          onUpgradeCompanionSkill={props.onUpgradeCompanionSkill}
          onSelectCompanionSkill={props.onSelectCompanionSkill}
          onBack={() => {
            setSkillsTab("hero");
            props.onNavigate(props.prevPage ?? "quests");
          }}
        />
      ) : null}
      {!phase.capture && phase.page === "quests" ? (
        <MissionScreen
          key={phase.person}
          person={phase.person}
          look={selfProjection.look}
          events={phase.events}
          day={props.day}
          view={view}
          ringCharges={props.ringCharges}
          onMission={props.onMission}
          onIdle={props.onIdle}
          onArea={props.onArea}
          onRingDrop={props.onRingDrop}
          onRingChargesSave={props.onRingChargesSave}
          onClaimWinterTree={props.onClaimWinterTree}
          onEquipCharm={props.onEquipCharm}
          onCompleteSilvesterRockets={props.onCompleteSilvesterRockets}
          onClaimSilvesterFireworks={props.onClaimSilvesterFireworks}
          onPourSilvesterOracle={props.onPourSilvesterOracle}
          familyBoss={familyBoss}
          familyBossWinLoot={props.familyBossWinLoot?.weekKey === familyBoss.weekKey ? props.familyBossWinLoot.item : null}
          onDismissFamilyBossWinLoot={props.onDismissFamilyBossWinLoot}
          openFamilyBossNonce={openFamilyBossNonce}
          onFamilyBossAttack={props.onFamilyBossAttack}
          onClaimFamilyBoss50={props.onClaimFamilyBoss50}
          onClaimFamilyBossWin={props.onClaimFamilyBossWin}
          onFightingChange={props.onFightingChange}
        />
      ) : null}
      {!phase.capture && phase.page === "board" ? (
        <BoardScreen
          person={phase.person}
          events={phase.events}
          day={props.day}
          family={family}
          memberIds={memberIds}
          nameById={nameById}
          familyGoal={weeklyGoals.family}
          onClaimGoal={props.onClaimGoal}
        />
      ) : null}
      {!phase.capture && phase.page === "sync" ? (
        <SyncScreen
          eventCount={phase.events.length}
          syncLabel={props.syncLabel}
          lastSync={props.lastSync}
          syncDelay={props.syncDelay}
          queueCount={props.queueCount}
          driveSyncAvailable={props.driveSyncAvailable}
          drivePickerAvailable={props.drivePickerAvailable}
          driveState={props.driveState}
          driveBusy={props.driveBusy}
          driveProblem={props.driveProblem}
          cloudSyncAvailable={props.cloudSyncAvailable}
          cloudBusy={props.cloudBusy}
          cloudProblem={props.cloudProblem}
          onCloudGetInvite={props.onCloudGetInvite}
          onCloudRotateInvite={pinAllows && (isAdmin || props.pinUnlocked) ? props.onCloudRotateInvite : undefined}
          onCloudExport={props.onCloudExport}
          onCloudChangePasscode={pinAllows && (isAdmin || props.pinUnlocked) ? props.onCloudChangePasscode : undefined}
          onCloudLogout={pinAllows && (isAdmin || props.pinUnlocked) ? props.onCloudLogout : undefined}
          onSyncNow={props.onSyncNow}
          onConnectDrive={props.onConnectDrive}
          onJoinDriveFile={props.onJoinDriveFile}
          onDisconnectDrive={props.onDisconnectDrive}
          onLoadDriveShares={props.onLoadDriveShares}
          onShareDriveEmail={props.onShareDriveEmail}
          onRevokeDriveShare={props.onRevokeDriveShare}
          onOpenBackups={pinAllows && (isAdmin || props.pinUnlocked) ? () => props.onNavigate("reset") : undefined}
          onBack={props.onBack}
        />
      ) : null}
      {!phase.capture && phase.page === "members" ? (
        <MembersScreen
          members={allMembers}
          currentPerson={phase.person}
          canEdit={pinAllows && (isAdmin || props.pinUnlocked)}
          hasPin={props.hasPin}
          onAdd={props.onAddMember}
          onRename={props.onRenameMember}
          onArchive={props.onArchiveMember}
          onSwitch={props.onChoose}
          onSetPin={props.onSetPin}
          onClearPin={props.onClearPin}
          onReset={() => props.onNavigate("reset")}
          onBack={props.onBack}
        />
      ) : null}
      {!phase.capture && phase.page === "requests" ? (
        <RequestsScreen
          openRequests={props.openRequests}
          requestProblem={props.requestProblem}
          onDecide={props.onDecide}
          onBack={props.onBack}
        />
      ) : null}
      {!phase.capture && phase.page === "profile" ? (
        <ProfileScreen
          person={phase.person}
          level={view.level}
          members={members}
          nameById={nameById}
          googleClientId={props.googleClientId}
          linked={props.linked}
          driveState={props.driveState}
          driveSyncAvailable={props.driveSyncAvailable}
          cloudSync={props.cloudSyncAvailable}
          manageFamily={manageFamily}
          familyJoin={props.familyJoin}
          renewDisabled={props.renewDisabled}
          installPrompt={props.installPrompt}
          onChoose={props.onChoose}
          onSignOut={props.onSignOut}
          onResetLocalDevice={props.onResetLocalDevice}
          onRenew={props.onRenew}
          onBack={props.onBack}
        />
      ) : null}
      {!phase.capture && phase.page === "about" ? (
        <AboutScreen persisted={props.persisted} cloudSync={props.cloudSyncAvailable} onAskStorage={props.onAskStorage} onBack={props.onBack} />
      ) : null}
      {!phase.capture && phase.page === "reset" ? (
        <ResetScreen
          allMembers={allMembers}
          nameById={nameById}
          unsentCount={props.unsentCount}
          resetScope={props.resetScope}
          resetWord={props.resetWord}
          cleanBackups={props.cleanBackups}
          revokePerson={props.revokePerson}
          driveState={props.driveState}
          driveSyncAvailable={props.driveSyncAvailable}
          cloudSync={props.cloudSyncAvailable}
          manageFamily={manageFamily}
          backups={props.backups}
          backupBusy={props.backupBusy}
          backupNotice={props.backupNotice}
          onCreateBackup={props.onCreateBackup}
          onRestoreBackup={props.onRestoreBackup}
          onToggleCleanBackups={props.onToggleCleanBackups}
          onResetScope={props.onResetScope}
          onResetWord={props.onResetWord}
          onConfirmReset={props.onConfirmReset}
          onPickRevoke={props.onPickRevoke}
          onConfirmRevoke={props.onConfirmRevoke}
          onBack={props.onBack}
        />
      ) : null}
      {!phase.capture && phase.page === "export" ? (
        <ExportScreen exportText={phase.exportText} onBack={props.onBack} />
      ) : null}
      <Band
        disabled={false}
        current={bandCurrent(phase.capture, phase.page)}
        points={openPoints(view)}
        nudge={nudge}
        gearBadge={unseenGear.size}
        goalBadge={weeklyGoals.claimableCount}
        onNavigate={(dest) => {
          if (dest === "skills" && phase.page !== "skills") {
            setSkillsTab("hero");
          }
          props.onNavigate(dest);
        }}
      />
      {showCompanionIntro ? (
        <CompanionIntroModal
          onDismiss={markCompanionIntroSeen}
          onChoose={() => {
            markCompanionIntroSeen();
            setSkillsTab("companion");
            props.onNavigate("skills");
          }}
        />
      ) : null}
      {showWalkIntro ? (
        <WalkUpdateModal
          onConfirm={markWalkIntroSeen}
          onTry={() => {
            markWalkIntroSeen();
            props.onOpenWalkCapture();
          }}
        />
      ) : null}
      {props.reward ? (
        <RewardSheet person={phase.person} look={selfProjection.look} summary={props.reward} events={phase.events} day={props.day} onClose={props.onCloseReward} />
      ) : null}
    </>
  );
}


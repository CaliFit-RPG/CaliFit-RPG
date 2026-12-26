import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { lazy, Suspense } from "preact/compat";
import { dollVars } from "../bilderbuch/colors";
import { itemArt, rarityInk, type GearClass } from "../bilderbuch/gear/art";
import { equippedDoll } from "../bilderbuch/gear/wear";
import type { CharacterView, CharmId, GameEvent, LookChoice, PersonId } from "../engine";
import type { EquipSlot, LootItem } from "../engine/types";
import { projectPerson } from "../engine";
import { charmSilhouetteSvg, charmSvg } from "../bilderbuch/charms";
import { BONUS_KEYS, bonusSaturation, skillIdFromBonusKey, type BonusName } from "../game/bonus-keys";
import { boostHero, heroDps, heroStats, type HeroStats } from "../game/hero";
import { passiveEisenhautDrPercent, passiveLoadoutOf, passiveZweiterAtemLifePercent, skillById, totalGoldBonus, totalMagicFindBonus, type SkillId } from "../game/skills";
import { isWinterMonth, uniqueById } from "../game/uniques";
import { NORDSTERN_UNIQUE_ID } from "../game/events";
import { NORDSTERN_OFFSEASON_SHIELD_FRAC, NORDSTERN_SHIELD_FRAC, nordsternShieldAmount } from "../game/fight";
import { formatDamageRange, weaponArchetypeOf, weaponDamageRange } from "../game/weapons";
import { goldOf, stageOf } from "../game/project-game";
import { wonStage } from "../game/idle";
import { bonusFromGear, bonusRawFromGear, chestPrice, effectiveSkillLevelsFromWorn, hasWelcome, inventory, itemLevelScale, activeMarketListings, isMarketEligible, itemNpcSaleGold, marketPrice, marketSalesForSeller, MAX_LISTINGS_PER_PERSON, piecesFromWorn, planLevelStepUpgrade, planLevelUpgrade, sellTier, skillBonusFromWorn, weaponSpeedProfile, wornItems, type MarketListing, type MarketSale, type UpgradePlan, type Worn } from "../game/worn";
import { activeCompanionCombat, mergeCompanionAura, type CompanionAuraBonus } from "../game/companions";
import { activeCharmCombat, combineCompanionAndCharmAura, settleCharms } from "../game/charms";
const CharmBoxModal = lazy(() => import("./charm-box-modal").then((m) => ({ default: m.CharmBoxModal })));
const MarketPanel = lazy(() => import("./market-panel").then((m) => ({ default: m.MarketPanel })));
import type { MarketMember } from "./market-panel-model";
import { advanceSeenMarketSales, hasMarketNotice as computeMarketNotice, readSeenMarketListings, readSeenMarketSales, writeSeenMarketListings, writeSeenMarketSales, type MarketSalesWatermark } from "./market-seen";
import { offeredStage } from "./mission-choice";
import { DerivedIcon } from "./stat-icon";
import { CombatStatsPanel } from "./werte-origin";
import { Modal } from "./stil/modal";
import { Coin, CoinFlight, flightBetween, prefersStill, type Flight } from "./coin-flight";
import { affixLines, compareArrow, compareSlot, compareStats, computeWornDeltas, effectiveBonus, equipChoices, equipTarget, hasShieldAfterEquip, sellableJunk, simulateEquipWorn, simulateUnequipWorn, slotLabel, sortBackpack, statSpoken, wornSlotOf, type CompareStat, type EquipStatDelta } from "./gear-screen-model";
import { bonusIcon, skillStarIcon } from "./gear-bonus-icons";
import { DetailCard } from "./detail-card";
import { formatCompact, formatMissingGold } from "./format";
import { sheetDoll } from "./sheet-model";
import "./gear-screen.css";

const LEFT = ["waffe", "umhang", "ruestung"] as const satisfies readonly EquipSlot[];
const RIGHT = ["nebenhand", "handschuhe", "beine"] as const satisfies readonly EquipSlot[];
const BELOW = ["schuhe", "ring1", "ring2", "amulett"] as const satisfies readonly EquipSlot[];
const SILHOUETTE: Record<EquipSlot, GearClass> = {
  waffe: "waffe",
  nebenhand: "schild",
  umhang: "umhang",
  ruestung: "ruestung",
  beine: "beine",
  schuhe: "schuhe",
  handschuhe: "handschuhe",
  ring1: "ring",
  ring2: "ring",
  amulett: "amulett",
};

type PendingGearOp =
  | { readonly id: number; readonly kind: "equip"; readonly item: LootItem; readonly slot: EquipSlot }
  | { readonly id: number; readonly kind: "unequip"; readonly slot: EquipSlot };

export function GearScreen(props: {
  person: PersonId;
  look: LookChoice | null;
  events: readonly GameEvent[];
  day: string;
  level?: number;
  view?: CharacterView;
  ringCharges?: number;
  unseenIds?: ReadonlySet<string>;
  onMarkSeen?: (itemId: string) => void;
  onEquip: (itemId: string, slot: EquipSlot) => Promise<boolean> | void;
  onUnequip: (slot: EquipSlot) => Promise<boolean> | void;
  onSell: (itemId: string, tier: 1 | 2 | 3 | 4 | 5, stage: number) => Promise<boolean> | void;
  onSellMany?: (items: readonly { itemId: string; tier: 1 | 2 | 3 | 4 | 5; stage: number }[]) => Promise<boolean> | void;
  onUpgrade?: (plan: UpgradePlan) => Promise<boolean> | void;
  onWelcome: () => Promise<boolean> | void;
  onBuyChest?: () => Promise<boolean> | void;
  onEquipCharm?: (charmId: CharmId | null) => Promise<boolean> | void;
  members?: readonly MarketMember[];
  onListMarket?: (item: LootItem) => Promise<boolean> | void;
  onUnlistMarket?: (listingId: string) => Promise<boolean> | void;
  onBuyMarket?: (listing: MarketListing) => Promise<boolean> | void;
  onOverlayChange?: (open: boolean) => void;
}) {
  const doll = useMemo(() => sheetDoll(props.person, props.look), [props.person, props.look]);
  const view = useMemo(
    () => props.view ?? projectPerson(props.person, props.events, props.day),
    [props.view, props.events, props.day, props.person],
  );
  const level = props.level ?? view.level;
  const [pendingOps, setPendingOps] = useState<readonly PendingGearOp[]>([]);
  const [equipError, setEquipError] = useState<string | null>(null);
  const nextOpId = useRef(1);
  const personRef = useRef(props.person);
  personRef.current = props.person;
  const upgradeBusyRef = useRef(false);
  const listBusyRef = useRef(false);
  const sellBusyRef = useRef(false);
  const [bagTab, setBagTab] = useState<"bag" | "market">("bag");
  const [confirmListId, setConfirmListId] = useState<string | null>(null);
  const [marketDetailOpen, setMarketDetailOpen] = useState(false);
  const [seenMarketSales, setSeenMarketSales] = useState<MarketSalesWatermark>(() => readSeenMarketSales(props.person));
  const [seenMarketListings, setSeenMarketListings] = useState<ReadonlySet<string>>(() => readSeenMarketListings(props.person));
  useEffect(() => {
    setPendingOps([]);
    setEquipError(null);
    setOpenId(null);
    setChosenSlot(null);
    setJunkCardOpen(false);
    setLootChestOpen(false);
    setConfirmSellId(null);
    setConfirmListId(null);
    setMarketDetailOpen(false);
    setPendingUpgrade(null);
    setFreshBonusKey(null);
    setChestBeforeIds(null);
    setStatsOpen(false);
    setCharmBoxOpen(false);
    setStatTicker(null);
    setBagTab("bag");
    setSeenMarketSales(readSeenMarketSales(props.person));
    setSeenMarketListings(readSeenMarketListings(props.person));
  }, [props.person]);
  const settledWorn = useMemo(() => wornItems(props.events, props.person, level), [props.events, props.person, level]);
  const worn = useMemo(() => {
    if (pendingOps.length === 0) {
      return settledWorn;
    }
    let next = settledWorn;
    for (const op of pendingOps) {
      next = op.kind === "equip" ? simulateEquipWorn(op.item, next, op.slot) : simulateUnequipWorn(next, op.slot);
    }
    return next;
  }, [settledWorn, pendingOps]);
  const equippedList = useMemo(
    () => Object.values(worn).filter((item): item is LootItem => item !== null),
    [worn],
  );
  const pieces = useMemo(() => piecesFromWorn(worn), [worn]);
  const bag = useMemo(() => inventory(props.events, props.person, level), [props.events, props.person, level]);
  const bonus = useMemo(() => bonusFromGear(equippedList, level), [equippedList, level]);
  const rawBonus = useMemo(() => bonusRawFromGear(equippedList, level), [equippedList, level]);
  const weaponProfile = useMemo(() => weaponSpeedProfile(worn, level), [worn, level]);
  const gearSkillBonus = useMemo(() => skillBonusFromWorn(worn, level), [worn, level]);
  const effSkillLevels = useMemo(
    () => effectiveSkillLevelsFromWorn(props.events, props.person, worn, level),
    [props.events, props.person, worn, level],
  );
  const baseHero = useMemo(() => heroStats(view), [view]);
  const companion = useMemo(
    () => activeCompanionCombat(props.events, props.person, props.day, level),
    [props.events, props.person, props.day, level],
  );
  const rawCompanionAura = companion?.aura ?? null;
  const charmState = useMemo(() => settleCharms(props.events, props.person), [props.events, props.person]);
  const activeCharm = useMemo(() => activeCharmCombat(props.events, props.person), [props.events, props.person]);
  const companionAura = useMemo(
    () => combineCompanionAndCharmAura(rawCompanionAura, activeCharm?.aura),
    [rawCompanionAura, activeCharm],
  );
  const hasShield = worn.nebenhand?.slot === "schild";
  const effectiveBonus = useMemo(
    () => mergeCompanionAura(bonus, companionAura, hasShield),
    [bonus, companionAura, hasShield],
  );
  const boosted = useMemo(
    () =>
      boostHero(baseHero, {
        ...effectiveBonus,
        weaponSpeed: weaponProfile.speedMult,
        weaponDamage: weaponProfile.damageMult,
        weaponSkillMult: weaponProfile.skillDamageMult,
        weaponFlat: weaponProfile.baseDamage,
        weaponMin: weaponProfile.baseMin,
        weaponMax: weaponProfile.baseMax,
      }),
    [baseHero, effectiveBonus, weaponProfile],
  );
  const currentDps = useMemo(() => heroDps(boosted), [boosted]);
  const dmgRangeText =
    boosted.damageMin !== undefined && boosted.damageMax !== undefined
      ? formatDamageRange(boosted.damageMin, boosted.damageMax)
      : boosted.damage.toFixed(1).replace(".", ",");
  const skillSlots = useMemo(() => passiveLoadoutOf(props.events, props.person, level), [props.events, props.person, level]);
  const goldFund = totalGoldBonus(bonus.gold + (companionAura?.gold ?? 0), skillSlots, effSkillLevels, baseHero);
  const magicFund = totalMagicFindBonus(bonus.magicFind + (companionAura?.magicFind ?? 0), skillSlots, effSkillLevels, baseHero);
  const passiveEisenhautPct = passiveEisenhautDrPercent(skillSlots, effSkillLevels, baseHero);
  const passiveZweiterAtemPct = passiveZweiterAtemLifePercent(skillSlots, effSkillLevels, baseHero);
  const hasNordstern = Object.values(worn).some((item) => item?.uniqueId === NORDSTERN_UNIQUE_ID);
  const nordsternWinter = isWinterMonth(props.day);
  const nordsternShieldPct = hasNordstern
    ? (nordsternWinter ? NORDSTERN_SHIELD_FRAC : NORDSTERN_OFFSEASON_SHIELD_FRAC) * 100
    : 0;
  const lifeWithZweiterAtem =
    Math.round(boosted.life) +
    (passiveZweiterAtemPct > 0
      ? Math.max(1, Math.round(Math.round(boosted.life) * (passiveZweiterAtemPct / 100)))
      : 0);
  const nordsternShieldHp = hasNordstern ? nordsternShieldAmount(lifeWithZweiterAtem, nordsternWinter) : 0;
  const [statsOpen, setStatsOpen] = useState(false);
  const [charmBoxOpen, setCharmBoxOpen] = useState(false);
  const [statTab, setStatTab] = useState<"angriff" | "schutz" | "beute">("angriff");
  const [statTicker, setStatTicker] = useState<{ id: number; items: readonly EquipStatDelta[] } | null>(null);
  const [hop, setHop] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const [chosenSlot, setChosenSlot] = useState<EquipSlot | null>(null);
  const [flight, setFlight] = useState<Flight | null>(null);
  const [junkCardOpen, setJunkCardOpen] = useState(false);
  const [lootChestOpen, setLootChestOpen] = useState(false);
  const [confirmSellId, setConfirmSellId] = useState<string | null>(null);
  const [pendingUpgrade, setPendingUpgrade] = useState<UpgradePlan | null>(null);
  const [freshBonusKey, setFreshBonusKey] = useState<string | null>(null);
  const [chestBeforeIds, setChestBeforeIds] = useState<ReadonlySet<string> | null>(null);
  const junkBtnRef = useRef<HTMLButtonElement | null>(null);
  const lootChestBtnRef = useRef<HTMLButtonElement | null>(null);
  const anchor = useRef<HTMLElement | null>(null);
  const hoverTimer = useRef(0);
  const hoverSuppressUntil = useRef(0);
  const openedByHover = useRef(false);
  const stage = useMemo(() => stageOf(props.events, props.person), [props.events, props.person]);
  const priceOf = (item: LootItem): number | null => itemNpcSaleGold(item);
  const marketListings = useMemo(() => activeMarketListings(props.events), [props.events]);
  const myMarketCount = useMemo(
    () => marketListings.filter((entry) => entry.sellerId === props.person).length,
    [marketListings, props.person],
  );
  const marketSales = useMemo(() => marketSalesForSeller(props.events, props.person), [props.events, props.person]);
  const hasMarketNotice = useMemo(
    () =>
      computeMarketNotice({
        person: props.person,
        listings: marketListings,
        sales: marketSales,
        seenListings: seenMarketListings,
        seenSales: seenMarketSales,
      }),
    [marketSales, seenMarketSales, marketListings, props.person, seenMarketListings],
  );
  useEffect(() => {
    if (bagTab !== "market") {
      return;
    }
    const foreignIds = marketListings.filter((entry) => entry.sellerId !== props.person).map((entry) => entry.listingId);
    const activeForeignSet = new Set(foreignIds);
    const hasStale = [...seenMarketListings].some((id) => !activeForeignSet.has(id));
    if (foreignIds.every((id) => seenMarketListings.has(id)) && !hasStale) {
      return;
    }
    const next = new Set(foreignIds);
    writeSeenMarketListings(props.person, next, activeForeignSet);
    setSeenMarketListings(next);
  }, [bagTab, marketListings, props.person, seenMarketListings]);
  const welcomeClaimed = useMemo(() => hasWelcome(props.events, props.person), [props.events, props.person]);
  const openWelcomeChest = () => {
    if (welcomeClaimed) {
      return;
    }
    const opPerson = props.person;
    setOpenId(null);
    setJunkCardOpen(false);
    setLootChestOpen(false);
    setChestBeforeIds(new Set(bag.map((item) => item.itemId)));
    void Promise.resolve(props.onWelcome()).then((saved) => {
      if (saved === false && opPerson === personRef.current) {
        setChestBeforeIds(null);
        setEquipError("Start-Truhe konnte nicht geöffnet werden.");
      }
    });
  };
  const buyLootChest = () => {
    if (!props.onBuyChest || gold < lootChestCost) {
      return;
    }
    const opPerson = props.person;
    setOpenId(null);
    setJunkCardOpen(false);
    setLootChestOpen(false);
    setChestBeforeIds(new Set(bag.map((item) => item.itemId)));
    void Promise.resolve(props.onBuyChest()).then((saved) => {
      if (saved === false && opPerson === personRef.current) {
        setChestBeforeIds(null);
        setEquipError("Beutetruhe konnte nicht gekauft werden.");
      }
    });
  };
  useEffect(() => {
    if (hop === 0) {
      return;
    }
    const timer = window.setTimeout(() => setHop(0), 420);
    return () => window.clearTimeout(timer);
  }, [hop]);
  useEffect(() => {
    if (statTicker === null) {
      return;
    }
    const timer = window.setTimeout(() => setStatTicker(null), 1600);
    return () => window.clearTimeout(timer);
  }, [statTicker]);
  useEffect(() => {
    setPendingUpgrade(null);
  }, [openId]);
  const figure = useMemo(
    () =>
      equippedDoll({
        look: doll,
        id: `gear-${props.person}`,
        label: props.person,
        pieces,
        height: 200,
      }),
    [doll, props.person, pieces],
  );
  const wornIds = useMemo(
    () => new Set(Object.values(worn).flatMap((item) => (item === null ? [] : [item.itemId]))),
    [worn],
  );
  const bound = useMemo(
    () => new Set(Object.values(wornItems(props.events, props.person, Number.POSITIVE_INFINITY)).flatMap((item) => (item === null ? [] : [item.itemId]))),
    [props.events, props.person],
  );
  const runPendingOp = (op: PendingGearOp, commit: () => Promise<boolean> | void) => {
    const opPerson = props.person;
    setEquipError(null);
    setPendingOps((prev) => [...prev, op]);
    const finish = (failed: boolean) => {
      if (opPerson !== personRef.current) {
        return;
      }
      setPendingOps((prev) => prev.filter((entry) => entry.id !== op.id));
      if (failed) {
        setStatTicker(null);
        setEquipError("Ausrüstung konnte nicht gespeichert werden. Bitte nochmal tippen.");
      }
    };
    Promise.resolve()
      .then((): Promise<boolean> | boolean => commit() ?? true)
      .then(
        (res) => finish(res === false),
        () => finish(true),
      );
  };
  const equip = (item: LootItem, preferred?: EquipSlot | null) => {
    const choices = equipChoices(item, worn, level);
    const slot = preferred && choices.includes(preferred) ? preferred : equipTarget(item, worn, level, baseHero, companionAura);
    if (slot === null) {
      return;
    }
    const opId = nextOpId.current;
    nextOpId.current += 1;
    const deltas = computeWornDeltas({
      baseHero,
      beforeWorn: worn,
      afterWorn: simulateEquipWorn(item, worn, slot),
      level,
      skillSlots,
      effSkillLevels,
      companionAura,
    });
    if (deltas.length > 0) {
      setStatTicker({ id: Date.now(), items: deltas.slice(0, 5) });
    }
    setHop(Date.now());
    setOpenId(null);
    setChosenSlot(null);
    runPendingOp({ id: opId, kind: "equip", item, slot }, () => props.onEquip(item.itemId, slot));
  };
  const unequip = (slot: EquipSlot) => {
    const opId = nextOpId.current;
    nextOpId.current += 1;
    const deltas = computeWornDeltas({
      baseHero,
      beforeWorn: worn,
      afterWorn: simulateUnequipWorn(worn, slot),
      level,
      skillSlots,
      effSkillLevels,
      companionAura,
    });
    if (deltas.length > 0) {
      setStatTicker({ id: Date.now(), items: deltas.slice(0, 5) });
    }
    setHop(Date.now());
    setOpenId(null);
    setChosenSlot(null);
    runPendingOp({ id: opId, kind: "unequip", slot }, () => props.onUnequip(slot));
  };
  const sell = (item: LootItem, pill: HTMLElement) => {
    const tier = sellTier(item);
    if (tier === null || bound.has(item.itemId) || sellBusyRef.current) {
      return;
    }
    if ((item.quality >= 3 || item.uniqueId !== undefined) && confirmSellId !== item.itemId) {
      setConfirmListId(null);
      setConfirmSellId(item.itemId);
      return;
    }
    sellBusyRef.current = true;
    const opPerson = props.person;
    setConfirmSellId(null);
    const from = pill.getBoundingClientRect();
    const to = document.querySelector('[data-testid="header-gold"] img')?.getBoundingClientRect();
    setOpenId(null);
    setChosenSlot(null);
    if (!prefersStill() && to !== undefined) {
      setFlight((now) => flightBetween((now?.id ?? 0) + 1, from, to, 1, 520));
    }
    void Promise.resolve(props.onSell(item.itemId, tier, stage))
      .then((saved) => {
        if (saved === false && opPerson === personRef.current) {
          setEquipError("Gegenstand konnte nicht verkauft werden.");
        }
      })
      .finally(() => {
        sellBusyRef.current = false;
      });
  };
  const listOnMarket = (item: LootItem) => {
    const listPrice = marketPrice(item);
    if (!props.onListMarket || listPrice === null || bound.has(item.itemId) || myMarketCount >= MAX_LISTINGS_PER_PERSON || listBusyRef.current) {
      return;
    }
    if (confirmListId !== item.itemId) {
      setConfirmSellId(null);
      setConfirmListId(item.itemId);
      return;
    }
    listBusyRef.current = true;
    const opPerson = props.person;
    setConfirmListId(null);
    setOpenId(null);
    setChosenSlot(null);
    void Promise.resolve(props.onListMarket(item))
      .then((saved) => {
        if (saved === false && opPerson === personRef.current) {
          setEquipError("Gegenstand konnte nicht auf den Markt gestellt werden.");
        }
      })
      .finally(() => {
        listBusyRef.current = false;
      });
  };
  const dismissMarketSales = (sales: readonly MarketSale[]) => {
    if (sales.length === 0) {
      return;
    }
    const next = advanceSeenMarketSales(seenMarketSales, sales);
    writeSeenMarketSales(props.person, next);
    setSeenMarketSales(next);
  };
  const land = (id: number) => {
    setFlight((now) => (now === null || now.id !== id ? now : null));
  };
  const gold = useMemo(() => goldOf(props.events, props.person), [props.events, props.person]);
  const canHover = () => window.matchMedia("(hover: hover)").matches;
  const reveal = (id: string, node: HTMLElement, fromHover: boolean) => {
    anchor.current = node;
    openedByHover.current = fromHover;
    setJunkCardOpen(false);
    setLootChestOpen(false);
    setConfirmSellId(null);
    setConfirmListId(null);
    setFreshBonusKey(null);
    setOpenId(id);
    setChosenSlot(null);
    props.onMarkSeen?.(id);
  };
  const toggle = (id: string, node: HTMLElement) => {
    window.clearTimeout(hoverTimer.current);
    if (openId === id && !openedByHover.current) {
      hoverSuppressUntil.current = Date.now() + 260;
      setOpenId(null);
      return;
    }
    reveal(id, node, false);
  };
  const preview = (id: string, node: HTMLElement) => {
    if (!canHover() || marketDetailOpen || Date.now() < hoverSuppressUntil.current) {
      return;
    }
    window.clearTimeout(hoverTimer.current);
    hoverTimer.current = window.setTimeout(() => reveal(id, node, true), 150);
  };
  const leave = () => {
    if (!canHover() || !openedByHover.current) {
      return;
    }
    window.clearTimeout(hoverTimer.current);
    hoverTimer.current = window.setTimeout(() => {
      if (openedByHover.current) {
        setOpenId(null);
      }
    }, 150);
  };
  useEffect(
    () => () => {
      window.clearTimeout(hoverTimer.current);
    },
    [],
  );
  const selected =
    openId === null
      ? null
      : (bag.find((item) => item.itemId === openId) ?? Object.values(worn).find((item) => item?.itemId === openId) ?? null);
  const backpack = useMemo(
    () => sortBackpack(bag.filter((item) => !wornIds.has(item.itemId)), worn, level, baseHero, companionAura),
    [bag, wornIds, worn, level, baseHero, companionAura],
  );
  const arrowMap = useMemo(() => {
    const map = new Map<string, "up" | "down" | null>();
    for (const item of backpack) {
      map.set(item.itemId, compareArrow(item, worn, level, undefined, baseHero, companionAura));
    }
    return map;
  }, [backpack, worn, level, baseHero, companionAura]);
  const junkItems = useMemo(
    () => sellableJunk(backpack, worn, level, baseHero, companionAura),
    [backpack, worn, level, baseHero, companionAura],
  );
  const junkGold = useMemo(
    () => junkItems.reduce((sum, item) => sum + (priceOf(item) ?? 0), 0),
    [junkItems],
  );
  const sellAllItems = useMemo(
    () => backpack.filter((item) => item.uniqueId === undefined && sellTier(item) !== null && !bound.has(item.itemId)),
    [backpack, bound],
  );
  const sellAllGold = useMemo(
    () => sellAllItems.reduce((sum, item) => sum + (priceOf(item) ?? 0), 0),
    [sellAllItems],
  );
  const sellAllBetterCount = useMemo(
    () => sellAllItems.filter((item) => arrowMap.get(item.itemId) === "up").length,
    [sellAllItems, arrowMap],
  );
  const sellAllRareCount = useMemo(
    () => sellAllItems.filter((item) => item.quality >= 3).length,
    [sellAllItems],
  );
  const uniquesKeptCount = backpack.length - sellAllItems.length;
  const sellBatch = (items: readonly LootItem[]) => {
    if (sellBusyRef.current) {
      return;
    }
    setJunkCardOpen(false);
    setOpenId(null);
    const batch: { itemId: string; tier: 1 | 2 | 3 | 4 | 5; stage: number }[] = [];
    for (const item of items) {
      const tier = sellTier(item);
      if (tier !== null && !bound.has(item.itemId)) {
        batch.push({ itemId: item.itemId, tier, stage });
      }
    }
    if (batch.length === 0) {
      return;
    }
    sellBusyRef.current = true;
    const opPerson = props.person;
    const opPromise = props.onSellMany
      ? Promise.resolve(props.onSellMany(batch))
      : Promise.all(batch.map((entry) => Promise.resolve(props.onSell(entry.itemId, entry.tier, entry.stage)))).then((res) =>
          res.every((v) => v !== false),
        );
    void opPromise
      .then((saved) => {
        if (saved === false && opPerson === personRef.current) {
          setEquipError("Gegenstände konnten nicht verkauft werden.");
        }
      })
      .finally(() => {
        sellBusyRef.current = false;
      });
  };
  const selectedChoices = selected === null ? [] : equipChoices(selected, worn, level);
  const activeTarget =
    selected === null
      ? null
      : chosenSlot !== null && selectedChoices.includes(chosenSlot)
        ? chosenSlot
        : equipTarget(selected, worn, level, baseHero, companionAura);
  const selectedWornSlot = selected === null ? null : wornSlotOf(selected, worn);
  const selectedArrow =
    selected === null || selectedWornSlot !== null
      ? null
      : compareArrow(selected, worn, level, activeTarget, baseHero, companionAura);
  const chestStage = offeredStage(Math.max(1, wonStage(props.events, props.person)));
  const upgradeStage = offeredStage(stage);
  const lootChestCost = chestPrice(chestStage);
  const lootChestAffordable = gold >= lootChestCost;
  const levelPlan = selected === null ? null : planLevelUpgrade(selected, level, upgradeStage);
  const stepPlan = selected === null ? null : planLevelStepUpgrade(selected, level, upgradeStage);
  const chestDrops = useMemo(
    () => (chestBeforeIds === null ? [] : bag.filter((item) => !chestBeforeIds.has(item.itemId))),
    [chestBeforeIds, bag],
  );
  const hasModalOpen =
    statsOpen ||
    charmBoxOpen ||
    openId !== null ||
    junkCardOpen ||
    lootChestOpen ||
    marketDetailOpen ||
    (chestBeforeIds !== null && chestDrops.length > 0);
  useEffect(() => {
    props.onOverlayChange?.(hasModalOpen);
    return () => props.onOverlayChange?.(false);
  }, [hasModalOpen]);
  const runUpgrade = (plan: UpgradePlan | null) => {
    if (!props.onUpgrade || plan === null || plan.kind !== "level" || gold < plan.goldSpent || upgradeBusyRef.current) {
      return;
    }
    upgradeBusyRef.current = true;
    const opPerson = props.person;
    void Promise.resolve(props.onUpgrade(plan))
      .then((saved) => {
        if (opPerson !== personRef.current) {
          return;
        }
        if (saved === false) {
          setEquipError("Aufwertung konnte nicht gespeichert werden.");
          return;
        }
        setFreshBonusKey(null);
        setHop(Date.now());
      })
      .finally(() => {
        upgradeBusyRef.current = false;
      });
  };
  return (
    <section class="gear-screen" data-testid="gear-screen" aria-label="Ausrüstung">
      <div class="gear-worn" data-testid="gear-worn">
        <div class="gear-worn-head">
          <h2 class="screen-title">Ausrüstung</h2>
          {charmState.owned.length > 0 ? (
            <button
              type="button"
              class={`gear-charm-medallion${activeCharm ? "" : " is-empty"}`}
              data-testid="gear-charm-medallion"
              aria-label={activeCharm ? `Glücksbringer: ${activeCharm.charm.name}` : "Glücksbringer-Schatulle öffnen"}
              title={activeCharm ? `${activeCharm.charm.name} (${activeCharm.charm.shortBonus})` : "Glücksbringer-Schatulle"}
              onClick={() => {
                setOpenId(null);
                setCharmBoxOpen(true);
              }}
            >
              <span
                aria-hidden="true"
                dangerouslySetInnerHTML={{
                  __html: activeCharm
                    ? charmSvg(activeCharm.charm.id)
                    : charmSilhouetteSvg(charmState.owned[0]?.charmId ?? "kleeblatt"),
                }}
              />
            </button>
          ) : null}
        </div>
        {equipError !== null ? (
          <div class="problem pill-line gear-error" data-testid="gear-error" role="status">
            <span>{equipError}</span>
            <button type="button" class="detail-close" aria-label="Hinweis schließen" onClick={() => setEquipError(null)}>
              ×
            </button>
          </div>
        ) : null}
        <div class="gear-stats-ribbon" data-testid="gear-stats-ribbon">
          <div class="gear-stats-bar">
            <div class="gear-stats-tabs" role="tablist" aria-label="Wert-Ansicht">
              <button
                type="button"
                role="tab"
                aria-selected={statTab === "angriff"}
                class={statTab === "angriff" ? "gear-stats-tab on" : "gear-stats-tab"}
                data-testid="gear-tab-angriff"
                onClick={() => setStatTab("angriff")}
              >
                ⚔️ Angriff
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={statTab === "schutz"}
                class={statTab === "schutz" ? "gear-stats-tab on" : "gear-stats-tab"}
                data-testid="gear-tab-schutz"
                onClick={() => setStatTab("schutz")}
              >
                🛡️ Schutz
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={statTab === "beute"}
                class={statTab === "beute" ? "gear-stats-tab on" : "gear-stats-tab"}
                data-testid="gear-tab-beute"
                onClick={() => setStatTab("beute")}
              >
                🍀 Beute
              </button>
            </div>
            <button
              type="button"
              class="gear-stats-all-btn"
              data-testid="gear-stats-all"
              aria-label="Alle Werte öffnen"
              onClick={() => {
                setOpenId(null);
                setStatsOpen(true);
              }}
            >
              Alle
            </button>
          </div>
          <button
            type="button"
            class={statTab === "beute" ? "gear-stats-card is-two-col" : "gear-stats-card"}
            data-testid="gear-combat-stats"
            aria-label={`Kampfwerte: Leben ${Math.round(boosted.life)}, Schaden ${dmgRangeText}, Schutz ${fmtNum(boosted.armor * 100)} Prozent, Ausweichen ${fmtNum(boosted.dodge * 100)} Prozent, Block ${fmtNum(boosted.block * 100)} Prozent, Dornen ${fmtNum((boosted.thorns ?? 0) * 100)} Prozent, Abklingzeit ${fmtNum((boosted.cdr ?? 0) * 100)} Prozent, Krit ${fmtNum(boosted.critChance * 100)} Prozent. Alle Werte öffnen`}
            onClick={() => {
              setOpenId(null);
              setStatsOpen(true);
            }}
          >
            {statTab === "angriff" ? (
              <>
                <span class={weaponProfile.baseDamage > 0 ? "gear-stat-chip" : "gear-stat-chip is-zero"} data-testid="gear-stat-weapon">
                  <DerivedIcon stat="weaponDamage" size={16} />
                  <span class="gear-stat-lbl">Waffe</span>
                  <b class="gear-stat-val">{weaponProfile.baseDamage > 0 ? formatDamageRange(weaponProfile.baseMin, weaponProfile.baseMax) : "–"}</b>
                </span>
                <span class="gear-stat-chip" data-testid="gear-stat-damage">
                  <DerivedIcon stat="damage" size={16} />
                  <span class="gear-stat-lbl">Schaden</span>
                  <b class="gear-stat-val">{dmgRangeText}</b>
                </span>
                <span class="gear-stat-chip" data-testid="gear-stat-rate">
                  <DerivedIcon stat="rate" size={16} />
                  <span class="gear-stat-lbl">Angriffsgeschw.</span>
                  <b class="gear-stat-val">{boosted.rate.toFixed(2).replace(".", ",")}/s</b>
                </span>
                <span class="gear-stat-chip" data-testid="gear-stat-dps">
                  <DerivedIcon stat="dps" size={16} />
                  <span class="gear-stat-lbl">Schaden/s</span>
                  <b class="gear-stat-val">{currentDps.toFixed(1).replace(".", ",")}</b>
                </span>
                <span class="gear-stat-chip" data-testid="gear-stat-crit">
                  <DerivedIcon stat="critChance" size={16} />
                  <span class="gear-stat-lbl">Krit</span>
                  <b class="gear-stat-val">{fmtNum(boosted.critChance * 100)}%</b>
                </span>
                <span class="gear-stat-chip" data-testid="gear-stat-critDmg">
                  <DerivedIcon stat="critDmg" size={16} />
                  <span class="gear-stat-lbl">Krit-Sch.</span>
                  <b class="gear-stat-val">{fmtNum(boosted.critMult * 100)}%</b>
                </span>
              </>
            ) : statTab === "schutz" ? (
              <>
                <span class="gear-stat-chip" data-testid="gear-stat-life">
                  <DerivedIcon stat="life" size={16} />
                  <span class="gear-stat-lbl">Leben</span>
                  <b class="gear-stat-val">
                    {Math.round(boosted.life) >= 10_000 ? formatCompact(Math.round(boosted.life)) : Math.round(boosted.life)}
                    {passiveZweiterAtemPct > 0 ? <small class="gear-stat-kampf">+{fmtNum(passiveZweiterAtemPct)}% Kampf</small> : null}
                    {nordsternShieldHp > 0 ? (
                      <small class="gear-stat-kampf is-frost" data-testid="gear-stat-nordstern-shield">
                        ❄️+{nordsternShieldHp >= 10_000 ? formatCompact(nordsternShieldHp) : nordsternShieldHp}
                      </small>
                    ) : null}
                  </b>
                </span>
                <span class="gear-stat-chip" data-testid="gear-stat-armor">
                  <DerivedIcon stat="armor" size={16} />
                  <span class="gear-stat-lbl">Schutz</span>
                  <b class="gear-stat-val">
                    {fmtNum(boosted.armor * 100)}%
                    {passiveEisenhautPct > 0 ? <small class="gear-stat-kampf">−{fmtNum(passiveEisenhautPct)}% Kampf</small> : null}
                  </b>
                </span>
                <span class="gear-stat-chip" data-testid="gear-stat-dodge">
                  <DerivedIcon stat="dodge" size={16} />
                  <span class="gear-stat-lbl">Ausweichen</span>
                  <b class="gear-stat-val">{fmtNum(boosted.dodge * 100)}%</b>
                </span>
                <span class={boosted.block > 0 ? "gear-stat-chip" : "gear-stat-chip is-zero"} data-testid="gear-stat-block">
                  <DerivedIcon stat="block" size={16} />
                  <span class="gear-stat-lbl">Block</span>
                  <b class="gear-stat-val">{fmtNum(boosted.block * 100)}%</b>
                </span>
                <span class={(boosted.thorns ?? 0) > 0 ? "gear-stat-chip" : "gear-stat-chip is-zero"} data-testid="gear-stat-thorns">
                  <DerivedIcon stat="thorns" size={16} />
                  <span class="gear-stat-lbl">Dornen</span>
                  <b class="gear-stat-val">{fmtNum((boosted.thorns ?? 0) * 100)}%</b>
                </span>
                <span class={(boosted.cdr ?? 0) > 0 ? "gear-stat-chip" : "gear-stat-chip is-zero"} data-testid="gear-stat-cdr">
                  <DerivedIcon stat="cdr" size={16} />
                  <span class="gear-stat-lbl">Abklingzeit</span>
                  <b class="gear-stat-val">{(boosted.cdr ?? 0) > 0 ? `−${fmtNum((boosted.cdr ?? 0) * 100)}%` : "0%"}</b>
                </span>
              </>
            ) : (
              <>
                <span class={magicFund > 0 ? "gear-stat-chip" : "gear-stat-chip is-zero"} data-testid="gear-stat-magicFind">
                  <DerivedIcon stat="magicFind" size={16} />
                  <span class="gear-stat-lbl">Beuteglück</span>
                  <b class="gear-stat-val">+{fmtNum(magicFund)}%</b>
                </span>
                <span class={goldFund > 0 ? "gear-stat-chip" : "gear-stat-chip is-zero"} data-testid="gear-stat-gold">
                  <DerivedIcon stat="gold" size={16} />
                  <span class="gear-stat-lbl">Goldfund</span>
                  <b class="gear-stat-val">+{fmtNum(goldFund)}%</b>
                </span>
              </>
            )}
          </button>
        </div>
        <div class="gear-board">
          {LEFT.map((slot, index) => (
            <Slot key={slot} slot={slot} item={worn[slot]} row={index + 1} column={1} sex={doll.sex} onOpen={toggle} onPreview={preview} onLeave={leave} />
          ))}
          <div class={`gear-figure look-bilderbuch${hop === 0 ? "" : " gear-hop"}`} data-testid="gear-figure">
            <div class="doll-host" style={dollVars(doll)} dangerouslySetInnerHTML={{ __html: figure }} />
            {statTicker !== null ? (
              <div key={statTicker.id} class="gear-stat-ticker" data-testid="gear-stat-ticker" aria-live="polite">
                {statTicker.items.map((d) => (
                  <span key={d.stat} class={`gear-ticker-pill is-${d.tone}`}>
                    <DerivedIcon stat={d.stat} size={13} />
                    <span>{d.label}</span>
                    <b>{d.text}</b>
                  </span>
                ))}
              </div>
            ) : null}
          </div>
          {RIGHT.map((slot, index) => (
            <Slot
              key={slot}
              slot={slot}
              item={worn[slot]}
              occupiedBy={slot === "nebenhand" && worn.nebenhand === null && worn.waffe?.slot === "zweihand" ? worn.waffe : null}
              row={index + 1}
              column={3}
              sex={doll.sex}
              onOpen={toggle}
              onPreview={preview}
              onLeave={leave}
            />
          ))}
        </div>
        <div class="gear-row">
          {BELOW.map((slot) => (
            <Slot key={slot} slot={slot} item={worn[slot]} sex={doll.sex} onOpen={toggle} onPreview={preview} onLeave={leave} />
          ))}
        </div>
      </div>
      <div class="gear-bag" data-testid="gear-bag">
        <div class="gear-bag-head">
          <div class="gear-bag-tabs" role="tablist" aria-label="Ausrüstungsansicht">
            <button
              type="button"
              role="tab"
              aria-selected={bagTab === "bag"}
              class={bagTab === "bag" ? "gear-bag-tab on" : "gear-bag-tab"}
              data-testid="gear-bag-tab-bag"
              onClick={() => {
                window.clearTimeout(hoverTimer.current);
                hoverSuppressUntil.current = Date.now() + 260;
                setOpenId(null);
                setConfirmListId(null);
                setConfirmSellId(null);
                setBagTab("bag");
              }}
            >
              <img src="/art/stil/rucksack.webp" width="22" height="22" alt="" />
              <span>Rucksack</span>
              {backpack.length > 0 ? <b class="gear-bag-count">{backpack.length}</b> : null}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={bagTab === "market"}
              class={bagTab === "market" ? "gear-bag-tab on" : "gear-bag-tab"}
              data-testid="gear-bag-tab-market"
              onClick={() => {
                window.clearTimeout(hoverTimer.current);
                hoverSuppressUntil.current = Date.now() + 260;
                setOpenId(null);
                setJunkCardOpen(false);
                setLootChestOpen(false);
                setConfirmListId(null);
                setConfirmSellId(null);
                setBagTab("market");
              }}
            >
              <Coin />
              <span>Markt</span>
              {marketListings.length > 0 ? <b class="gear-bag-count">{marketListings.length}</b> : null}
              {hasMarketNotice ? <span class="gear-bag-dot" data-testid="market-tab-dot" aria-hidden="true" /> : null}
            </button>
          </div>
          {bagTab === "bag" && sellAllItems.length > 0 ? (
            <button
              ref={junkBtnRef}
              type="button"
              class="gear-junk-btn"
              data-testid="gear-sell-all"
              aria-expanded={junkCardOpen}
              aria-label={`Alle ${sellAllItems.length} Teile im Rucksack verkaufen für +${sellAllGold} Gold`}
              onClick={() => {
                setOpenId(null);
                setLootChestOpen(false);
                setJunkCardOpen((open) => !open);
              }}
            >
              <span>Alle verkaufen</span>
              <Coin />
              <b>+{formatCompact(sellAllGold)}</b>
            </button>
          ) : null}
        </div>
        {bagTab === "market" ? (
          <Suspense fallback={null}>
            <MarketPanel
              person={props.person}
              sex={doll.sex}
              level={level}
              day={props.day}
              gold={gold}
              worn={worn}
              rawBonus={rawBonus}
              baseHero={baseHero}
              currentDps={currentDps}
              companionAura={companionAura}
              skillSlots={skillSlots}
              effSkillLevels={effSkillLevels}
              ringCharges={props.ringCharges}
              listings={marketListings}
              sales={marketSales}
              members={props.members ?? []}
              seenSales={seenMarketSales}
              onDismissSales={dismissMarketSales}
              onBuy={props.onBuyMarket}
              onUnlist={props.onUnlistMarket}
              onDetailOpenChange={setMarketDetailOpen}
              onError={setEquipError}
            />
          </Suspense>
        ) : (
        <div class="gear-bag-grid">
          {!welcomeClaimed ? (
            <button
              type="button"
              class="gear-tile is-chest is-welcome"
              data-testid="gear-welcome-open"
              aria-label="Start-Truhe: 3 Teile gratis auspacken"
              onClick={openWelcomeChest}
            >
              <span class="gear-new gear-chest-badge">GRATIS</span>
              <span class="gear-chest-tile-art">
                <ChestArt />
              </span>
              <span class="gear-chest-foot is-free">Öffnen</span>
            </button>
          ) : null}
          {props.onBuyChest ? (
            <button
              ref={lootChestBtnRef}
              type="button"
              class={`gear-tile is-chest is-loot-chest${lootChestAffordable ? "" : " is-poor"}`}
              data-testid="gear-buy-chest"
              aria-expanded={lootChestOpen}
              aria-label={`Beutetruhe für ${lootChestCost} Gold`}
              onClick={() => {
                setOpenId(null);
                setJunkCardOpen(false);
                setLootChestOpen((open) => !open);
              }}
            >
              <span class="gear-chest-tile-art">
                <ChestArt />
              </span>
              <span class="gear-chest-foot">
                <Coin />
                <b>{formatCompact(lootChestCost)}</b>
              </span>
            </button>
          ) : null}
          {backpack.map((item) => {
            const arrow = arrowMap.get(item.itemId) ?? null;
            const isNew = props.unseenIds?.has(item.itemId) ?? false;
            const isUnique = item.uniqueId !== undefined || item.quality === 5;
            const itemTitle =
              uniqueById(item.uniqueId)?.name ??
              weaponArchetypeOf(item)?.name ??
              (item.slot === "zweihand" ? "Zweihandwaffe" : item.slot === "schild" ? "Schild" : slotLabel(compareSlot(item, worn)));
            const itemAria = `${itemTitle}, Stufe ${item.ilvl}${arrow === "up" ? ", besser" : arrow === "down" ? ", schwächer" : ""}${isNew ? ", neu" : ""}`;
            return (
              <button
                key={item.itemId}
                type="button"
                class={`gear-tile${isUnique ? " is-unique" : ""}${arrow === "up" ? " is-better" : ""}`}
                data-testid={`gear-item-${item.itemId}`}
                aria-label={itemAria}
                style={{ "--selten": rarityInk(item.quality) }}
                onClick={(event) => toggle(item.itemId, event.currentTarget)}
                onPointerEnter={(event) => preview(item.itemId, event.currentTarget)}
                onPointerLeave={leave}
                onFocus={(event) => {
                  if (event.currentTarget.dataset.detailClosed !== "1") {
                    preview(item.itemId, event.currentTarget);
                  }
                }}
                onBlur={leave}
              >
                <Tile item={item} sex={doll.sex} />
                <Marks item={item} level={level} arrow={arrow} />
                {isNew ? (
                  <span class="gear-new" data-testid={`gear-new-${item.itemId}`}>
                    NEU
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
        )}
      </div>
      {selected === null ? null : (
        <DetailCard
          anchor={anchor.current}
          label={uniqueById(selected.uniqueId)?.name ?? weaponArchetypeOf(selected)?.name ?? (selected.slot === "zweihand" ? "Zweihand" : slotLabel(compareSlot(selected, worn, activeTarget)))}
          className={selected.uniqueId !== undefined || selected.quality === 5 ? "is-unique" : undefined}
          onClose={() => {
            window.clearTimeout(hoverTimer.current);
            hoverSuppressUntil.current = Date.now() + 260;
            setOpenId(null);
            setChosenSlot(null);
            setConfirmSellId(null);
            setConfirmListId(null);
          }}
          onEnter={() => window.clearTimeout(hoverTimer.current)}
          onLeave={leave}
          footer={
            confirmListId === selected.itemId ? (
              <>
                <span class="gear-chest-cost">
                  <Coin />
                  <b>{formatCompact(marketPrice(selected) ?? 0)}</b>
                </span>
                <button
                  type="button"
                  class="detail-unequip market-confirm-back"
                  data-testid="gear-market-list-no"
                  onClick={() => setConfirmListId(null)}
                >
                  Zurück
                </button>
                <button
                  type="button"
                  class="detail-check is-upgrade"
                  data-testid="gear-market-list-yes"
                  aria-label={`Für ${marketPrice(selected)} Gold anbieten`}
                  onClick={() => listOnMarket(selected)}
                >
                  ✓
                </button>
              </>
            ) : (
              <>
                {priceOf(selected) !== null && !bound.has(selected.itemId) && bag.some((item) => item.itemId === selected.itemId) ? (
                  <button
                    type="button"
                    class={confirmSellId === selected.itemId ? "detail-sell is-confirm" : "detail-sell"}
                    data-testid="gear-sell"
                    data-len={String(formatCompact(priceOf(selected) ?? 0)).length}
                    aria-label={confirmSellId === selected.itemId ? "Verkauf bestätigen" : `Verkaufen, +${priceOf(selected)}`}
                    onClick={(event) => sell(selected, event.currentTarget)}
                  >
                    {confirmSellId === selected.itemId ? (selected.uniqueId !== undefined ? "Wirklich?" : "Sicher?") : (
                      <>
                        <i />+{formatCompact(priceOf(selected) ?? 0)}
                      </>
                    )}
                  </button>
                ) : null}
                {confirmSellId !== selected.itemId &&
                props.onListMarket &&
                isMarketEligible(selected) &&
                !bound.has(selected.itemId) &&
                bag.some((item) => item.itemId === selected.itemId) ? (
                  myMarketCount >= MAX_LISTINGS_PER_PERSON ? (
                    <span class="detail-market-full" data-testid="gear-market-full">
                      Markt voll (10/10)
                    </span>
                  ) : (
                    <button
                      type="button"
                      class="detail-market-list"
                      data-testid="gear-market-list"
                      aria-label={`Auf den Markt für ${marketPrice(selected)} Gold`}
                      onClick={() => listOnMarket(selected)}
                    >
                      <span>Markt</span>
                      <Coin />
                      <b>{formatCompact(marketPrice(selected) ?? 0)}</b>
                    </button>
                  )
                ) : null}
                {selectedWornSlot !== null ? (
                  <button
                    type="button"
                    class="detail-unequip"
                    data-testid="gear-unequip"
                    aria-label="Ablegen"
                    onClick={() => unequip(selectedWornSlot)}
                  >
                    Ablegen
                  </button>
                ) : null}
                {activeTarget !== null ? (
                  <button
                    type="button"
                    class={selectedArrow === "up" ? "detail-check is-upgrade" : "detail-check"}
                    aria-label="Anlegen"
                    onClick={() => equip(selected, activeTarget)}
                  >
                    ✓
                  </button>
                ) : null}
              </>
            )
          }
        >
          {selectedChoices.length > 1 ? (
            <div class="detail-slot-pick" role="group" aria-label="Zielplatz wählen">
              {selectedChoices.map((slot) => (
                <button
                  key={slot}
                  type="button"
                  class={activeTarget === slot ? "detail-slot-btn on" : "detail-slot-btn"}
                  data-testid={`pick-slot-${slot}`}
                  aria-pressed={activeTarget === slot}
                  onClick={() => setChosenSlot(slot)}
                >
                  {slotLabel(slot)}
                </button>
              ))}
            </div>
          ) : null}
          {confirmSellId === selected.itemId && selected.uniqueId !== undefined ? (
            <p class="gear-unique-sell-warn" data-testid="gear-unique-sell-warn" role="alert">
              ⚠ Einzigartiger Schatz! Nach dem Verkauf an den Händler ist er weg.
            </p>
          ) : null}
          {confirmListId === selected.itemId ? (
            <p class={`gear-market-list-hint${selected.uniqueId !== undefined ? " is-unique" : ""}`} data-testid="gear-market-list-hint" role="status">
              {selected.uniqueId !== undefined
                ? `★ Einzigartiger Schatz – für ${formatCompact(marketPrice(selected) ?? 0)} Gold in den Familienmarkt?`
                : `Für ${formatCompact(marketPrice(selected) ?? 0)} Gold im Familienmarkt anbieten?`}
            </p>
          ) : null}
          <ItemBody
            item={selected}
            worn={worn}
            level={level}
            day={props.day}
            sex={doll.sex}
            preferredSlot={activeTarget}
            ringCharges={props.ringCharges}
            freshBonusKey={freshBonusKey}
            rawBonus={rawBonus}
            baseHero={baseHero}
            currentDps={currentDps}
            companionAura={companionAura}
            skillSlots={skillSlots}
            effSkillLevels={effSkillLevels}
            previewPlan={pendingUpgrade}
          />
          {props.onUpgrade && levelPlan !== null ? (
            <div class="detail-upgrades" data-testid="gear-upgrades">
              {pendingUpgrade !== null ? (
                <div class="detail-upgrade-confirm" data-testid="gear-upgrade-confirm-bar">
                  <div class="detail-upgrade-summary">
                    <b class="detail-upgrade-title">
                      {`St. ${selected.ilvl} → St. ${pendingUpgrade.ilvl}`}
                    </b>
                    <span class="detail-upgrade-cost">
                      <span class="detail-upgrade-price">
                        <Coin />
                        {formatCompact(pendingUpgrade.goldSpent)}
                      </span>
                      {gold >= pendingUpgrade.goldSpent ? (
                        <span class="detail-upgrade-remaining">Danach: {formatCompact(gold - pendingUpgrade.goldSpent)}</span>
                      ) : null}
                      {gold < pendingUpgrade.goldSpent ? (
                        <span class="detail-missing">({formatMissingGold(pendingUpgrade.goldSpent, gold)})</span>
                      ) : null}
                    </span>
                  </div>
                  <div class="detail-upgrade-confirm-actions">
                    <button
                      type="button"
                      class="detail-action detail-equip"
                      data-testid="gear-upgrade-yes"
                      aria-label="Aufwertung bestätigen"
                      disabled={gold < pendingUpgrade.goldSpent}
                      onClick={() => {
                        const chosen = pendingUpgrade;
                        setPendingUpgrade(null);
                        runUpgrade(chosen);
                      }}
                    >
                      ✓
                    </button>
                    <button
                      type="button"
                      class="detail-action detail-cancel"
                      data-testid="gear-upgrade-no"
                      aria-label="Abbrechen"
                      onClick={() => setPendingUpgrade(null)}
                    >
                      ×
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {levelPlan !== null && stepPlan !== null ? (
                    <div class="detail-upgrade-row">
                      <button
                        type="button"
                        class={gold >= stepPlan.goldSpent ? "detail-upgrade-btn is-compact" : "detail-upgrade-btn is-compact is-poor"}
                        data-testid="gear-upgrade-step"
                        onClick={() => setPendingUpgrade(stepPlan)}
                      >
                        <span class="detail-upgrade-head">
                          <span class="detail-upgrade-label">↑ St. {stepPlan.ilvl}</span>
                          {planGainSummary(selected, stepPlan, level, worn, baseHero, activeTarget, companionAura) ? (
                            <span class="detail-upgrade-gain">{planGainSummary(selected, stepPlan, level, worn, baseHero, activeTarget, companionAura)}</span>
                          ) : null}
                        </span>
                        <span class="detail-upgrade-cost">
                          <span class="detail-upgrade-price">
                            <Coin />
                            {formatCompact(stepPlan.goldSpent)}
                          </span>
                          {gold < stepPlan.goldSpent ? <span class="detail-missing">({formatMissingGold(stepPlan.goldSpent, gold)})</span> : null}
                        </span>
                      </button>
                      <button
                        type="button"
                        class={gold >= levelPlan.goldSpent ? "detail-upgrade-btn is-compact" : "detail-upgrade-btn is-compact is-poor"}
                        data-testid="gear-upgrade-level"
                        onClick={() => setPendingUpgrade(levelPlan)}
                      >
                        <span class="detail-upgrade-head">
                          <span class="detail-upgrade-label">↑ Max {levelPlan.ilvl}</span>
                          {planGainSummary(selected, levelPlan, level, worn, baseHero, activeTarget, companionAura) ? (
                            <span class="detail-upgrade-gain">{planGainSummary(selected, levelPlan, level, worn, baseHero, activeTarget, companionAura)}</span>
                          ) : null}
                        </span>
                        <span class="detail-upgrade-cost">
                          <span class="detail-upgrade-price">
                            <Coin />
                            {formatCompact(levelPlan.goldSpent)}
                          </span>
                          {gold < levelPlan.goldSpent ? <span class="detail-missing">({formatMissingGold(levelPlan.goldSpent, gold)})</span> : null}
                        </span>
                      </button>
                    </div>
                  ) : levelPlan !== null ? (
                    <button
                      type="button"
                      class={gold >= levelPlan.goldSpent ? "detail-upgrade-btn" : "detail-upgrade-btn is-poor"}
                      data-testid="gear-upgrade-level"
                      onClick={() => setPendingUpgrade(levelPlan)}
                    >
                      <span class="detail-upgrade-head">
                        <span class="detail-upgrade-label">↑ St. {levelPlan.ilvl}</span>
                        {planGainSummary(selected, levelPlan, level, worn, baseHero, activeTarget, companionAura) ? (
                          <span class="detail-upgrade-gain">{planGainSummary(selected, levelPlan, level, worn, baseHero, activeTarget, companionAura)}</span>
                        ) : null}
                      </span>
                      <span class="detail-upgrade-cost">
                        <span class="detail-upgrade-price">
                          <Coin />
                          {formatCompact(levelPlan.goldSpent)}
                        </span>
                        {gold < levelPlan.goldSpent ? <span class="detail-missing">({formatMissingGold(levelPlan.goldSpent, gold)})</span> : null}
                      </span>
                    </button>
                  ) : null}
                </>
              )}
            </div>
          ) : null}
        </DetailCard>
      )}
      {lootChestOpen && props.onBuyChest ? (
        <DetailCard
          anchor={lootChestBtnRef.current}
          label="Beutetruhe kaufen"
          onClose={() => setLootChestOpen(false)}
          footer={
            <>
              <span class="gear-chest-cost">
                <Coin />
                <b>{formatCompact(lootChestCost)}</b>
              </span>
              <button
                type="button"
                class={lootChestAffordable ? "detail-check is-upgrade" : "detail-check is-poor"}
                data-testid="gear-buy-chest-confirm"
                disabled={!lootChestAffordable}
                aria-label={lootChestAffordable ? `Beutetruhe für ${lootChestCost} Gold kaufen` : `${formatMissingGold(lootChestCost, gold) ?? ""} Gold nötig`}
                onClick={buyLootChest}
              >
                ✓
              </button>
            </>
          }
        >
          <div class="gear-chest-preview" data-testid="gear-buy-chest-preview">
            <b class="detail-name">Beutetruhe (1–3 Teile)</b>
            <p class={lootChestAffordable ? "gear-chest-remaining" : "gear-chest-remaining is-poor"}>
              {lootChestAffordable
                ? `Danach: ${formatCompact(gold - lootChestCost)} Gold`
                : `Noch ${formatCompact(Math.max(0, lootChestCost - gold))} Gold nötig`}
            </p>
          </div>
        </DetailCard>
      ) : null}
      {junkCardOpen && sellAllItems.length > 0 ? (
        <DetailCard
          anchor={junkBtnRef.current}
          label="Rucksack verkaufen"
          onClose={() => setJunkCardOpen(false)}
          footer={
            <>
              <span class="gear-chest-cost">
                <Coin />
                <b>+{formatCompact(sellAllGold)}</b>
              </span>
              <button
                type="button"
                class={sellAllBetterCount > 0 || sellAllRareCount > 0 ? "detail-check is-warn" : "detail-check is-upgrade"}
                data-testid="gear-sell-all-confirm"
                aria-label={`Alle ${sellAllItems.length} Teile verkaufen`}
                onClick={() => sellBatch(sellAllItems)}
              >
                ✓
              </button>
            </>
          }
        >
          <div class="gear-chest-preview gear-sell-all-card" data-testid="gear-sell-all-preview">
            <b class="detail-name">
              {sellAllItems.length === 1 ? "1 Teil im Rucksack verkaufen?" : `Alle ${sellAllItems.length} Teile im Rucksack verkaufen?`}
            </b>
            {sellAllBetterCount > 0 || sellAllRareCount > 0 ? (
              <p class="gear-sell-all-warn" data-testid="gear-sell-all-warning">
                {[
                  sellAllBetterCount > 0
                    ? `⚠️ Enthält ${sellAllBetterCount} ${sellAllBetterCount === 1 ? "besseres Teil" : "bessere Teile"} (↑)`
                    : null,
                  sellAllRareCount > 0
                    ? `⚠️ Enthält ${sellAllRareCount} ${sellAllRareCount === 1 ? "seltenes Teil" : "seltene Teile"}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            ) : null}
            {uniquesKeptCount > 0 ? (
              <p class="gear-sell-all-safe">
                Einzigartige Schätze ({uniquesKeptCount}) bleiben geschützt.
              </p>
            ) : null}
            {junkItems.length > 0 && junkItems.length < sellAllItems.length ? (
              <button
                type="button"
                class="gear-sell-junk-only"
                data-testid="gear-sell-junk-only"
                onClick={() => sellBatch(junkItems)}
              >
                <span>Nur {junkItems.length} schwächere (↓)</span>
                <Coin />
                <b>+{formatCompact(junkGold)}</b>
              </button>
            ) : null}
          </div>
        </DetailCard>
      ) : null}
      {chestBeforeIds !== null && chestDrops.length > 0 ? (
        <Modal banner="BEUTE" title="Neue Ausrüstung!" framed dimClass="gear-chest-layer" onClose={() => setChestBeforeIds(null)}>
          <div class="gear-chest-reveal" data-testid="gear-chest-modal">
            <div class="gear-chest-items">
              {chestDrops.map((item) => (
                <div
                  key={item.itemId}
                  class="gear-chest-card"
                  data-testid="gear-chest-item"
                  style={{ "--selten": rarityInk(item.quality) }}
                >
                  <Kachel item={item} sex={doll.sex} size="gear-chest-kachel" />
                  <span class="gear-chest-lvl">St. {item.ilvl}</span>
                </div>
              ))}
            </div>
            <button type="button" class="wood-btn on gear-chest-ok" data-testid="gear-chest-ok" onClick={() => setChestBeforeIds(null)}>
              Super!
            </button>
          </div>
        </Modal>
      ) : null}
      {statsOpen ? (
        <Modal banner="WERTE" title="Kampfwerte" framed dimClass="werte-layer" onClose={() => setStatsOpen(false)}>
          <CombatStatsPanel
            baseHero={baseHero}
            boosted={boosted}
            bonus={bonus}
            rawBonus={rawBonus}
            weaponProfile={weaponProfile}
            skillBonus={gearSkillBonus}
            companionAura={rawCompanionAura}
            charmBonus={activeCharm ? { name: activeCharm.charm.name, aura: activeCharm.aura } : null}
            passiveEisenhautPct={passiveEisenhautPct}
            passiveZweiterAtemPct={passiveZweiterAtemPct}
            nordsternShieldPct={nordsternShieldPct}
            magicFund={magicFund}
            goldFund={goldFund}
            testId="gear-werte-modal"
          />
        </Modal>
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
      {flight === null ? null : <CoinFlight flight={flight} onLand={land} />}
    </section>
  );
}

function Slot(props: {
  slot: EquipSlot;
  item: LootItem | null;
  occupiedBy?: LootItem | null;
  sex: "m" | "w";
  row?: number;
  column?: number;
  onOpen: (id: string, node: HTMLElement) => void;
  onPreview: (id: string, node: HTMLElement) => void;
  onLeave: () => void;
}) {
  const place = props.row === undefined ? {} : { gridRow: props.row, gridColumn: props.column };
  if (props.item === null && props.occupiedBy) {
    const host = props.occupiedBy;
    return (
      <div
        class="gear-slot is-occupied-2h"
        data-testid={`gear-slot-${props.slot}`}
        style={{ ...place, "--selten": rarityInk(host.quality) }}
        role="button"
        tabIndex={0}
        aria-label="Nebenhand belegt durch Zweihandwaffe"
        onClick={(event) => props.onOpen(host.itemId, event.currentTarget)}
        onPointerEnter={(event) => props.onPreview(host.itemId, event.currentTarget)}
        onPointerLeave={props.onLeave}
        onFocus={(event) => {
          if (event.currentTarget.dataset.detailClosed !== "1") {
            props.onPreview(host.itemId, event.currentTarget);
          }
        }}
        onBlur={props.onLeave}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            props.onOpen(host.itemId, event.currentTarget);
          }
        }}
      >
        <span class="gear-2h-link" aria-hidden="true">
          <svg viewBox="0 0 48 48" width="34" height="34">
            <path d="M22 15 L11 24 L22 33" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" />
            <path d="M13 24 H37" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" />
          </svg>
          <b>2H</b>
        </span>
      </div>
    );
  }
  if (props.item === null) {
    const art = itemArt({ slot: SILHOUETTE[props.slot], ilvl: 1, quality: 0 }, props.sex);
    return (
      <div class="gear-slot" data-testid={`gear-slot-${props.slot}`} style={place} aria-label={slotLabel(props.slot)}>
        <span class="gear-art gear-silhouette" dangerouslySetInnerHTML={{ __html: art.kachel }} />
      </div>
    );
  }
  const item = props.item;
  const isUnique = item.uniqueId !== undefined || item.quality === 5;
  const uniqueMeta = item.uniqueId ? uniqueById(item.uniqueId) : undefined;
  return (
    <div
      class={isUnique ? "gear-slot is-worn is-unique" : "gear-slot is-worn"}
      data-testid={`gear-slot-${props.slot}`}
      style={{ ...place, "--selten": rarityInk(item.quality) }}
      role="button"
      tabIndex={0}
      aria-label={`${uniqueMeta?.name ?? slotLabel(props.slot)}, Stufe ${item.ilvl}`}
      onClick={(event) => props.onOpen(item.itemId, event.currentTarget)}
      onPointerEnter={(event) => props.onPreview(item.itemId, event.currentTarget)}
      onPointerLeave={props.onLeave}
      onFocus={(event) => {
        if (event.currentTarget.dataset.detailClosed !== "1") {
          props.onPreview(item.itemId, event.currentTarget);
        }
      }}
      onBlur={props.onLeave}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          props.onOpen(item.itemId, event.currentTarget);
        }
      }}
    >
      <Tile item={item} sex={props.sex} />
      <Hook />
    </div>
  );
}

function fmtNum(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace(".", ",");
}

function fmtStatPct(value: number): string {
  return `${fmtNum(value)}%`;
}

function bonusShortName(key: string): string {
  const skillId = skillIdFromBonusKey(key);
  if (skillId !== null) {
    return skillById(skillId)?.name ?? key;
  }
  return Object.prototype.hasOwnProperty.call(SHORT_BONUS, key) ? SHORT_BONUS[key as BonusName] : key;
}

function deterministicPreviewItem(item: LootItem, plan: UpgradePlan): LootItem {
  return { ...item, ilvl: plan.ilvl };
}

function hypotheticalWeaponDps(
  item: LootItem,
  worn: Worn,
  level: number,
  baseHero: HeroStats | undefined,
  slot: EquipSlot,
  same: boolean,
  companionAura?: CompanionAuraBonus | null,
): number | null {
  if (!baseHero) {
    return null;
  }
  const nextWorn: Worn = same
    ? { ...worn, [slot]: item }
    : {
        ...worn,
        [slot]: item,
        ...(item.slot === "zweihand" ? { nebenhand: null } : {}),
        ...(slot === "nebenhand" && worn.waffe?.slot === "zweihand" ? { waffe: null } : {}),
      };
  const nextItems = Object.values(nextWorn).filter((entry): entry is LootItem => entry !== null);
  const nextBonus = mergeCompanionAura(bonusFromGear(nextItems, level), companionAura, nextWorn.nebenhand?.slot === "schild");
  const nextProfile = weaponSpeedProfile(nextWorn, level);
  const nextHero = boostHero(baseHero, {
    ...nextBonus,
    weaponSpeed: nextProfile.speedMult,
    weaponDamage: nextProfile.damageMult,
    weaponSkillMult: nextProfile.skillDamageMult,
    weaponFlat: nextProfile.baseDamage,
    weaponMin: nextProfile.baseMin,
    weaponMax: nextProfile.baseMax,
  });
  return heroDps(nextHero);
}

function planGainSummary(
  item: LootItem,
  plan: UpgradePlan,
  level: number,
  worn: Worn,
  baseHero?: HeroStats,
  preferredSlot?: EquipSlot | null,
  companionAura?: CompanionAuraBonus | null,
): string {
  if (weaponArchetypeOf(item) !== null) {
    const slot = compareSlot(item, worn, preferredSlot, level, baseHero, companionAura);
    const same = wornSlotOf(item, worn) !== null;
    const curDps = hypotheticalWeaponDps(item, worn, level, baseHero, slot, same, companionAura);
    const nextDps = hypotheticalWeaponDps(deterministicPreviewItem(item, plan), worn, level, baseHero, slot, same, companionAura);
    if (curDps !== null && nextDps !== null) {
      const rawDiff = nextDps - curDps;
      const diff = Math.round(rawDiff * 10) / 10;
      if (diff >= 0.1) {
        return `+${diff.toFixed(1).replace(".", ",")} Schaden/s`;
      }
      if (rawDiff >= 0.005) {
        return `+${rawDiff.toFixed(2).replace(".", ",")} Schaden/s`;
      }
    }
    const curRange = weaponDamageRange(item, level);
    const nextRange = weaponDamageRange({ ...item, ilvl: plan.ilvl }, level);
    const dmgDiff = Math.round((nextRange.avg - curRange.avg) * 10) / 10;
    if (dmgDiff >= 0.1) {
      return `+${dmgDiff.toFixed(1).replace(".", ",")} Schaden`;
    }
  }
  const curEff = effectiveBonus(item, level);
  const nextEff = effectiveBonus({ ...item, ilvl: plan.ilvl }, level);
  const gains: { key: string; diff: number }[] = [];
  for (const key of Object.keys(item.bonus ?? {})) {
    if (skillIdFromBonusKey(key) !== null) {
      continue;
    }
    const diff = Math.round(((nextEff[key] ?? 0) - (curEff[key] ?? 0)) * 10) / 10;
    if (diff > 0) {
      gains.push({ key, diff });
    }
  }
  if (gains.length === 1) {
    const g = gains[0];
    if (g !== undefined) {
      return `+${fmtNum(g.diff)} % ${bonusShortName(g.key)}`;
    }
  }
  const total = Math.round(gains.reduce((sum, g) => sum + g.diff, 0) * 10) / 10;
  if (total >= 0.1) {
    return `+${fmtNum(total)} % gesamt`;
  }
  return "";
}

export function ItemBody(props: {
  item: LootItem;
  worn: Worn;
  level: number;
  day: string;
  sex: "m" | "w";
  preferredSlot?: EquipSlot | null;
  ringCharges?: number;
  freshBonusKey?: string | null;
  rawBonus?: Readonly<Record<BonusName, number>>;
  baseHero?: HeroStats;
  currentDps?: number;
  companionAura?: CompanionAuraBonus | null;
  skillSlots?: readonly (SkillId | null)[];
  effSkillLevels?: Readonly<Partial<Record<SkillId, number>>>;
  previewPlan?: UpgradePlan | null;
}) {
  const slot = compareSlot(props.item, props.worn, props.preferredSlot, props.level, props.baseHero, props.companionAura);
  const same = wornSlotOf(props.item, props.worn) !== null;
  const replacedItems: LootItem[] = same
    ? []
    : props.item.slot === "zweihand"
      ? [props.worn.waffe, props.worn.nebenhand].filter((entry): entry is LootItem => entry !== null)
      : props.item.slot === "schild" && props.worn.waffe?.slot === "zweihand"
        ? [props.worn.waffe]
        : props.worn[slot] !== null
          ? [props.worn[slot]]
          : [];
  const rows = compareStats(props.item, props.worn, props.level, props.preferredSlot);
  const ownRows = rows.filter((row) => (row.rawMine ?? 0) > 0 || row.mine > 0);
  const scale = itemLevelScale(props.item.ilvl, props.level);
  const uniqueMeta = uniqueById(props.item.uniqueId);
  const uniqueName = uniqueMeta?.name;
  const legendaryPower = uniqueMeta?.legendaryPower;
  const isLegendary = props.item.uniqueId !== undefined || props.item.quality === 5;
  const genre = weaponArchetypeOf(props.item);
  const kindLabel = genre?.name ?? (props.item.slot === "zweihand" ? "Zweihand" : props.item.slot === "waffe" && !same ? "Einhand" : slotLabel(slot));
  const levelTag = scale < 1 || props.item.ilvl > props.level ? `St. ${props.item.ilvl} / ${props.level}` : `St. ${props.item.ilvl}`;
  const name = uniqueName ? `${uniqueName} · ${levelTag}` : `${kindLabel} · ${levelTag}`;
  const arrow = same ? null : compareArrow(props.item, props.worn, props.level, slot, props.baseHero, props.companionAura);
  const shieldActive = same ? props.worn.nebenhand?.slot === "schild" : hasShieldAfterEquip(props.item, props.worn, slot);
  const postRawBonus = useMemo(() => {
    if (same || !props.rawBonus) {
      return props.rawBonus;
    }
    const nextItems = Object.values(simulateEquipWorn(props.item, props.worn, slot)).filter(
      (entry): entry is LootItem => entry !== null,
    );
    return bonusRawFromGear(nextItems, props.level);
  }, [same, props.rawBonus, props.item, props.worn, slot, props.level]);
  const weaponPreview = useMemo(() => {
    if (genre === null) {
      return null;
    }
    const weaponRange = weaponDamageRange(props.item, props.level);
    const nextDps = hypotheticalWeaponDps(props.item, props.worn, props.level, props.baseHero, slot, same, props.companionAura);
    const dpsDelta = !same && nextDps !== null && props.currentDps !== undefined ? Math.round((nextDps - props.currentDps) * 10) / 10 : null;
    return { weaponRange, nextDps, dpsDelta };
  }, [genre, props.item, props.level, props.worn, props.baseHero, props.currentDps, same, slot, props.companionAura]);
  const previewItem = useMemo(
    () => (props.previewPlan ? deterministicPreviewItem(props.item, props.previewPlan) : null),
    [props.item, props.previewPlan],
  );
  const previewWeapon = useMemo(() => {
    if (genre === null || previewItem === null) {
      return null;
    }
    const weaponRange = weaponDamageRange(previewItem, props.level);
    const nextDps = hypotheticalWeaponDps(previewItem, props.worn, props.level, props.baseHero, slot, same, props.companionAura);
    return { weaponRange, nextDps };
  }, [genre, previewItem, props.level, props.worn, props.baseHero, same, slot, props.companionAura]);
  const previewBonuses = useMemo(
    () => (previewItem !== null ? effectiveBonus(previewItem, props.level) : null),
    [previewItem, props.level],
  );
  const equipDeltas = useMemo(() => {
    if (same || props.baseHero === undefined || props.previewPlan) {
      return [];
    }
    return computeWornDeltas({
      baseHero: props.baseHero,
      beforeWorn: props.worn,
      afterWorn: simulateEquipWorn(props.item, props.worn, slot),
      level: props.level,
      skillSlots: props.skillSlots ?? [],
      effSkillLevels: props.effSkillLevels,
      companionAura: props.companionAura,
    });
  }, [same, props.baseHero, props.previewPlan, props.worn, props.item, slot, props.level, props.skillSlots, props.effSkillLevels, props.companionAura]);
  return (
    <>
      <div class="detail-hero-wrap">
        <Kachel item={props.item} sex={props.sex} size={isLegendary ? "detail-hero is-unique" : "detail-hero"} />
        {arrow === "up" ? <ArrowBadge dir="up" size="detail" /> : arrow === "down" ? <ArrowBadge dir="down" size="detail" /> : null}
      </div>
      {uniqueName ? (
        <span class="detail-unique-badge">★ EINZIGARTIG ★</span>
      ) : props.item.quality === 5 ? (
        <span class="detail-unique-badge">★ LEGENDÄR ★</span>
      ) : null}
      <b class="detail-name" aria-label={name}>
        {name}
      </b>
      {props.previewPlan ? (
        <div class="upgrade-preview-banner" data-testid="gear-preview-banner">
          {`Vorschau: St. ${props.item.ilvl} → St. ${props.previewPlan.ilvl}`}
        </div>
      ) : null}
      {genre !== null && weaponPreview !== null ? (
        <div class="detail-weapon-box" data-testid="detail-weapon-profile">
          <p class="detail-weapon-tag">
            {genre.handLabel}
            {props.item.ilvl > props.level ? ` · wirkt bis St. ${props.level}` : ""}
          </p>
          <div class="detail-weapon-grid">
            <span class="detail-weapon-cell">
              <small>Waffenschaden</small>
              {(() => {
                const curRange = formatDamageRange(weaponPreview.weaponRange.min, weaponPreview.weaponRange.max);
                const nextRange = previewWeapon ? formatDamageRange(previewWeapon.weaponRange.min, previewWeapon.weaponRange.max) : null;
                if (nextRange !== null && nextRange !== curRange) {
                  return (
                    <span class="upgrade-preview" data-testid="gear-weapon-dmg-preview">
                      <b class="upgrade-cur">{curRange}</b>
                      <span class="upgrade-arrow" aria-hidden="true">→</span>
                      <b class="upgrade-next">{nextRange}</b>
                    </span>
                  );
                }
                return <b>{curRange}</b>;
              })()}
            </span>
            <span class="detail-weapon-cell">
              <small>Angriffsgeschw.</small>
              <b>×{genre.speedMult.toFixed(2).replace(".", ",")}</b>
            </span>
            <span class="detail-weapon-cell">
              <small>{same ? "Gesamt-Schaden/s" : "Schaden/s"}</small>
              {(() => {
                const curDpsText = weaponPreview.nextDps !== null ? weaponPreview.nextDps.toFixed(1).replace(".", ",") : null;
                const nextDpsText = previewWeapon && previewWeapon.nextDps !== null ? previewWeapon.nextDps.toFixed(1).replace(".", ",") : null;
                if (
                  curDpsText !== null &&
                  nextDpsText !== null &&
                  previewWeapon !== null &&
                  previewWeapon.nextDps !== null &&
                  weaponPreview.nextDps !== null &&
                  Math.abs(previewWeapon.nextDps - weaponPreview.nextDps) >= 0.05 &&
                  curDpsText !== nextDpsText
                ) {
                  return (
                    <span class="upgrade-preview" data-testid="gear-weapon-dps-preview">
                      <b class="upgrade-cur">{curDpsText}</b>
                      <span class="upgrade-arrow" aria-hidden="true">→</span>
                      <b class="upgrade-next">{nextDpsText}</b>
                    </span>
                  );
                }
                return (
                  <>
                    <b>{curDpsText ?? `×${(genre.damageMult * genre.speedMult).toFixed(2).replace(".", ",")}`}</b>
                    {previewWeapon === null && weaponPreview.dpsDelta !== null && Math.abs(weaponPreview.dpsDelta) >= 0.1 ? (
                      <span class={`detail-weapon-delta ${weaponPreview.dpsDelta > 0 ? "is-up" : "is-down"}`}>
                        {weaponPreview.dpsDelta > 0
                          ? `↑ +${weaponPreview.dpsDelta.toFixed(1).replace(".", ",")}`
                          : `↓ −${Math.abs(weaponPreview.dpsDelta).toFixed(1).replace(".", ",")}`}
                      </span>
                    ) : null}
                  </>
                );
              })()}
            </span>
          </div>
        </div>
      ) : null}
      <div class="detail-stats">
        {ownRows.length === 0 ? (
          <div class="detail-stat is-empty-stats" data-testid="detail-no-stats">
            <span class="detail-stat-name">Keine Basiswerte</span>
          </div>
        ) : null}
        {ownRows.map((row) => {
          const key = row.key as BonusName;
          const sat =
            postRawBonus && Object.prototype.hasOwnProperty.call(BONUS_KEYS, key)
              ? bonusSaturation(key, postRawBonus[key])
              : "ok";
          const needsShield = row.key === "block" && !shieldActive;
          const previewVal = previewBonuses ? (previewBonuses[row.key] ?? row.mine) : undefined;
          return (
            <Stat
              key={row.key}
              row={row}
              worn={same}
              scale={scale}
              fresh={props.freshBonusKey === row.key}
              saturation={sat}
              needsShield={needsShield}
              previewVal={previewVal}
              previewActive={props.previewPlan !== null && props.previewPlan !== undefined}
            />
          );
        })}
      </div>
      {equipDeltas.length > 0 ? (
        <div class="detail-equip-diff" data-testid="detail-equip-diff">
          <span class="detail-equip-diff-title">Nach dem Anlegen</span>
          <div class="detail-equip-diff-pills">
            {equipDeltas.map((d) => (
              <span key={d.stat} class={`detail-equip-pill is-${d.tone}`} data-testid={`equip-delta-${d.stat}`}>
                <DerivedIcon stat={d.stat} size={14} />
                <span>{d.label}</span>
                <b>{d.text}</b>
              </span>
            ))}
          </div>
        </div>
      ) : null}
      {legendaryPower !== undefined ? (
        <div class="detail-legendary-box" data-testid="detail-legendary-power">
          <div class="detail-legendary-head">
            <span class="detail-legendary-title">
              <span aria-hidden="true">{legendaryPower.icon}</span> {legendaryPower.title}
            </span>
            <span class="detail-legendary-tag">
              {legendaryPower.id === "nordstern_frost_shield"
                ? isWinterMonth(props.day)
                  ? "Winter 18 % · Fest"
                  : "10 % (Dez–Feb 18 %) · Fest"
                : "Fest"}
            </span>
          </div>
          <p class="detail-legendary-copy">{legendaryPower.summary}</p>
          {legendaryPower.id === "seelenfinder_drop" ? (() => {
            const charges = Math.max(0, Math.min(100, props.ringCharges ?? 0));
            return (
              <div class="detail-charge-wrap" data-testid="seelenfinder-charge-bar">
                <div class="detail-charge-label">
                  <span>🔮 Ladungen</span>
                  <b>{charges >= 100 ? "100 / 100 · Bereit!" : `${charges} / 100`}</b>
                </div>
                <div class="detail-charge-track">
                  <span class="detail-charge-fill" style={{ width: `${charges}%` }} />
                </div>
              </div>
            );
          })() : null}
        </div>
      ) : null}
      {same ? null : replacedItems.length === 0 ? (
        <Silhouette slot={slot} sex={props.sex} />
      ) : replacedItems.length === 1 && replacedItems[0] !== undefined ? (
        <Kachel item={replacedItems[0]} sex={props.sex} size="detail-other" />
      ) : (
        <div class="detail-other-row" data-testid="detail-other-pair">
          {replacedItems.map((entry) => (
            <Kachel key={entry.itemId} item={entry} sex={props.sex} size="detail-other" />
          ))}
        </div>
      )}
    </>
  );
}

function Kachel(props: { item: LootItem; sex: "m" | "w"; size: string }) {
  const art = itemArt(
    { id: props.item.itemId, slot: props.item.slot, ilvl: props.item.ilvl, quality: props.item.quality, uniqueId: props.item.uniqueId },
    props.sex,
  );
  return <span class={props.size} dangerouslySetInnerHTML={{ __html: art.kachel }} />;
}

function Silhouette(props: { slot: EquipSlot; sex: "m" | "w" }) {
  const art = itemArt({ slot: SILHOUETTE[props.slot], ilvl: 1, quality: 0 }, props.sex);
  return <span class="detail-other gear-silhouette" dangerouslySetInnerHTML={{ __html: art.kachel }} />;
}

function ChestArt() {
  return (
    <svg class="gear-chest-hero" viewBox="12 24 116 74" width="76" height="52" aria-hidden="true">
      <rect x="18" y="34" width="104" height="56" rx="10" fill="var(--gold)" stroke="var(--dark)" stroke-width="5" />
      <path d="M18 54h104" fill="none" stroke="var(--dark)" stroke-width="5" />
      <path d="M38 34v56M102 34v56" fill="none" stroke="var(--dark)" stroke-width="4" opacity="0.35" />
      <rect x="61" y="48" width="18" height="20" rx="4" fill="var(--xp-gold)" stroke="var(--dark)" stroke-width="4" />
      <circle cx="70" cy="58" r="3.2" fill="var(--dark)" />
    </svg>
  );
}

const SHORT_BONUS: Record<BonusName, string> = {
  dmg: "Schaden",
  life: "Leben",
  armor: "Schutz",
  block: "Blockchance",
  cdr: "Abklingzeit",
  thorns: "Dornen",
  magicFind: "Beuteglück",
  gold: "Goldfund",
  critChance: "Krit. Chance",
  critDmg: "Krit. Schaden",
  dodge: "Ausweichen",
  hit: "Angriffsgeschw.",
};

function Stat(props: {
  row: CompareStat;
  worn: boolean;
  scale: number;
  fresh?: boolean;
  saturation?: "ok" | "soft" | "high";
  needsShield?: boolean;
  previewVal?: number;
  previewActive?: boolean;
}) {
  const skillId = skillIdFromBonusKey(props.row.key);
  const skillDef = skillId !== null ? skillById(skillId) : undefined;
  const key = props.row.key as BonusName;
  const known = Object.prototype.hasOwnProperty.call(BONUS_KEYS, key);
  const label = skillDef !== undefined ? `+X ${skillDef.name}` : known ? BONUS_KEYS[key].label : props.row.key;
  const shortLabel = skillDef !== undefined ? skillDef.name : known ? SHORT_BONUS[key] : props.row.key;
  const spoken = props.needsShield ? `${statSpoken(label, props.row, props.worn)}, nur mit Schild` : statSpoken(label, props.row, props.worn);
  const activeVal = skillDef !== undefined ? `+${Math.round(props.row.mine)}` : fmtStatPct(props.row.mine);
  const hasPreview = props.previewVal !== undefined && props.previewVal > props.row.mine;
  return (
    <div class={`detail-stat${props.row.asleep ? " is-asleep" : ""}${props.needsShield ? " is-needs-shield" : ""}${props.fresh ? " is-fresh" : ""}`} aria-label={spoken}>
      {skillDef !== undefined ? skillStarIcon(24, skillDef.name) : known ? bonusIcon(key, 24) : null}
      <span class="detail-stat-name">{shortLabel}</span>
      {props.needsShield ? (
        <span class="detail-stat-shield" data-testid="stat-needs-shield">
          Schild
        </span>
      ) : props.saturation === "high" ? (
        <span class="detail-stat-cap is-high" data-testid={`stat-cap-${props.row.key}`}>
          MAX
        </span>
      ) : props.saturation === "soft" ? (
        <span class="detail-stat-cap" data-testid={`stat-cap-${props.row.key}`}>
          Gedämpft
        </span>
      ) : null}
      {hasPreview ? (
        <span class="upgrade-preview" data-testid={`gear-stat-preview-${props.row.key}`}>
          <b class="upgrade-cur">{activeVal}</b>
          <span class="upgrade-arrow" aria-hidden="true">→</span>
          <b class="upgrade-next">{skillDef !== undefined ? `+${Math.round(props.previewVal!)}` : fmtStatPct(props.previewVal!)}</b>
        </span>
      ) : (
        <b class="detail-stat-val">{activeVal}</b>
      )}
      {props.worn || props.row.asleep || props.needsShield || props.previewActive ? null : <Mark row={props.row} />}
    </div>
  );
}

function Mark(props: { row: CompareStat }) {
  if (props.row.tone === "up") {
    return <span class="cmp-up">↑ +{fmtNum(props.row.delta)}</span>;
  }
  if (props.row.tone === "down") {
    return <span class="cmp-down">↓ −{fmtNum(Math.abs(props.row.delta))}</span>;
  }
  return <span class="cmp-same">–</span>;
}

function Hook() {
  return (
    <span class="gear-hook" aria-hidden="true">
      <svg viewBox="0 0 18 18" width="18" height="18">
        <circle cx="9" cy="9" r="8" />
        <path d="M4.8 9.2 L7.6 12 L13.2 6" />
      </svg>
    </span>
  );
}

export function Tile(props: { item: LootItem; sex: "m" | "w" }) {
  const art = itemArt(
    { id: props.item.itemId, slot: props.item.slot, ilvl: props.item.ilvl, quality: props.item.quality, uniqueId: props.item.uniqueId },
    props.sex,
  );
  const name = uniqueById(props.item.uniqueId)?.name;
  return (
    <span class="gear-art">
      <span dangerouslySetInnerHTML={{ __html: art.kachel }} />
      {props.item.slot === "zweihand" ? (
        <span class="gear-2h" data-testid="gear-2h-badge" aria-label="Zweihand">
          2H
        </span>
      ) : null}
      {name === undefined ? null : (
        <b class="gear-name" aria-label={name}>
          {name}
        </b>
      )}
    </span>
  );
}

export function ArrowBadge(props: { dir: "up" | "down"; size: "tile" | "detail" }) {
  const up = props.dir === "up";
  const base = props.size === "detail" ? "detail-verdict" : "gear-arrow";
  return (
    <span class={`${base} ${up ? "is-up" : "is-down"}`} aria-label={up ? "besser" : "schlechter"}>
      <svg viewBox="0 0 20 20" aria-hidden="true">
        {up ? (
          <path d="M10 3.5 L16.5 11 H12.4 V16.5 H7.6 V11 H3.5 Z" fill="currentColor" />
        ) : (
          <path d="M10 16.5 L3.5 9 H7.6 V3.5 H12.4 V9 H16.5 Z" fill="currentColor" />
        )}
      </svg>
    </span>
  );
}

function Marks(props: { item: LootItem; level: number; arrow: "up" | "down" | null }) {
  const scaled = effectiveBonus(props.item, props.level);
  const lines = affixLines(props.item);
  return (
    <>
      <span class={lines.length >= 3 ? "gear-affix is-dense" : "gear-affix"}>
        {lines.map((line) =>
          line.asleep ? (
            <span key={line.key} class="gear-moon" aria-label="schläft noch">
              ☾
            </span>
          ) : (
            <span key={line.key}>
              {skillIdFromBonusKey(line.key) !== null
                ? `+${Math.round(scaled[line.key] ?? line.percent)}`
                : `${fmtNum(scaled[line.key] ?? line.percent)}%`}
            </span>
          ),
        )}
      </span>
      {props.arrow === "up" ? <ArrowBadge dir="up" size="tile" /> : null}
      {props.arrow === "down" ? <ArrowBadge dir="down" size="tile" /> : null}
    </>
  );
}

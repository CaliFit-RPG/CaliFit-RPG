import { canonicalJson } from "./canonical";
import {
  ATTRIBUTES,
  EVENT_TYPES,
  KNOWN_SCHEMA,
  MAX_EVENT_BYTES,
  isPerson,
  isUlid,
} from "./constants";
import { isRecord } from "./http";
import type { FamilyEvent } from "./types";

const CREATED_AT = /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]{1,3})?Z$/;
const LOCAL_DATE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const EVENT_KEYS = ["id", "type", "personId", "deviceId", "createdAt", "localDate", "schemaVersion", "payload"];

export interface Fail {
  status: number;
  body: Record<string, unknown>;
}

export function eventByteLength(value: unknown): number {
  return new TextEncoder().encode(canonicalJson(value)).byteLength;
}

export function checkEvent(raw: unknown, nowMs = Date.now()): { ok: true; event: FamilyEvent; canonical: string } | { ok: false; fail: Fail } {
  if (!isRecord(raw)) {
    return fail(400, { code: "invalid_event" });
  }
  if ("seq" in raw) {
    return fail(400, { code: "seq_not_allowed" });
  }
  if (eventByteLength(raw) > MAX_EVENT_BYTES) {
    return fail(400, { code: "event_too_large" });
  }
  if (typeof raw.schemaVersion === "number" && raw.schemaVersion > KNOWN_SCHEMA) {
    return fail(409, { code: "schema_too_new" });
  }
  if (!sameKeys(raw, EVENT_KEYS)) {
    return fail(400, { code: "invalid_event" });
  }
  if (!isString(raw.id) || !isUlid(raw.id)) {
    return fail(400, { code: "invalid_event" });
  }
  if (!isString(raw.type) || !(EVENT_TYPES as readonly string[]).includes(raw.type)) {
    return fail(400, { code: "invalid_event" });
  }
  if (!isString(raw.personId) || !isPerson(raw.personId)) {
    return fail(400, { code: "invalid_event" });
  }
  if (!isString(raw.deviceId) || !isUlid(raw.deviceId)) {
    return fail(400, { code: "invalid_event" });
  }
  if (!isString(raw.createdAt) || !CREATED_AT.test(raw.createdAt) || !validIsoTimestamp(raw.createdAt)) {
    return fail(400, { code: "invalid_event" });
  }
  if (!isString(raw.localDate) || !LOCAL_DATE.test(raw.localDate) || !validCalendarDate(raw.localDate)) {
    return fail(400, { code: "invalid_event" });
  }
  if (raw.schemaVersion !== KNOWN_SCHEMA) {
    return fail(400, { code: "invalid_event" });
  }
  if (!isRecord(raw.payload) || !payloadOk(raw.type, raw.payload, nowMs, raw.personId)) {
    return fail(400, { code: "invalid_event" });
  }
  const event: FamilyEvent = {
    id: raw.id,
    type: raw.type,
    personId: raw.personId,
    deviceId: raw.deviceId,
    createdAt: raw.createdAt,
    localDate: raw.localDate,
    schemaVersion: KNOWN_SCHEMA,
    payload: raw.payload,
  };
  return { ok: true, event, canonical: canonicalJson(event) };
}

const EXERCISE_HARD_MAX: Record<string, number> = {
  PUSHUP: 300,
  SQUAT: 500,
  SITUP: 500,
  PLANK: 600,
  JOG: 300,
};
const MAX_EXERCISE_AMOUNT = 600;
const IDLE_GOLD_RATE = 3;
const MAX_IDLE_GOLD_BONUS = 150;
const STAGE_CAP = 500;
const MAX_IDLE_GOLD_MULT = IDLE_GOLD_RATE * (1 + MAX_IDLE_GOLD_BONUS / 100);

function payloadOk(type: string, payload: Record<string, unknown>, nowMs: number, personId?: string): boolean {
  if (type === "ExerciseLogged") {
    const exercise = payload.exercise;
    const hardMax = isString(exercise) ? (EXERCISE_HARD_MAX[exercise] ?? 0) : 0;
    if (sameKeys(payload, ["exercise", "amount"])) {
      return hardMax > 0 && isInt(payload.amount) && payload.amount > 0 && payload.amount <= hardMax;
    }
    if (sameKeys(payload, ["exercise", "amount", "unit"])) {
      return (
        exercise === "JOG" &&
        payload.unit === "s" &&
        isInt(payload.amount) &&
        payload.amount > 0 &&
        payload.amount <= EXERCISE_HARD_MAX.JOG * 60
      );
    }
    return false;
  }
  if (type === "EntryVoided") {
    return sameKeys(payload, ["targetId"]) && isString(payload.targetId) && isUlid(payload.targetId);
  }
  if (type === "EntryCorrected") {
    if (sameKeys(payload, ["targetId", "amount"])) {
      return (
        isString(payload.targetId) &&
        isUlid(payload.targetId) &&
        isInt(payload.amount) &&
        payload.amount > 0 &&
        payload.amount <= MAX_EXERCISE_AMOUNT
      );
    }
    if (sameKeys(payload, ["targetId", "amount", "unit"])) {
      return (
        isString(payload.targetId) &&
        isUlid(payload.targetId) &&
        payload.unit === "s" &&
        isInt(payload.amount) &&
        payload.amount > 0 &&
        payload.amount <= EXERCISE_HARD_MAX.JOG * 60
      );
    }
    return false;
  }
  if (type === "LookChosen") {
    return (
      sameKeys(payload, ["sex", "hair", "hairColor", "eyeColor", "top", "pants", "shoes"]) &&
      (payload.sex === "m" || payload.sex === "w") &&
      inRange(payload.hair, 4) &&
      inRange(payload.hairColor, 5) &&
      inRange(payload.eyeColor, 4) &&
      inRange(payload.top, 7) &&
      inRange(payload.pants, 7) &&
      inRange(payload.shoes, 7)
    );
  }
  if (type === "MissionCompleted") {
    return missionOk(payload);
  }
  if (type === "IdleCollected") {
    return idleOk(payload, nowMs);
  }
  if (type === "IdleAreaChosen") {
    return sameKeys(payload, ["areaId"]) && isInt(payload.areaId) && payload.areaId >= 1 && payload.areaId <= 25;
  }
  if (type === "ItemEquipped") {
    return (
      sameKeys(payload, ["itemId", "slot"]) &&
      isString(payload.itemId) &&
      isUlid(payload.itemId) &&
      isString(payload.slot) &&
      EQUIP_SLOTS.has(payload.slot)
    );
  }
  if (type === "ItemUnequipped") {
    return sameKeys(payload, ["slot"]) && isString(payload.slot) && EQUIP_SLOTS.has(payload.slot);
  }
  if (type === "ItemSold") {
    return sameKeys(payload, ["itemId", "stage", "tier"]) && isString(payload.itemId) && isUlid(payload.itemId) && isInt(payload.tier) && payload.tier >= 1 && payload.tier <= 5 && isInt(payload.stage) && payload.stage >= 1 && payload.stage <= 500;
  }
  if (type === "ItemUpgraded") {
    const minUpgradeGold = payload.kind === "rarity" ? 120 : 15;
    return (
      sameKeys(payload, ["bonus", "goldSpent", "ilvl", "itemId", "kind", "quality"]) &&
      isString(payload.itemId) &&
      isUlid(payload.itemId) &&
      (payload.kind === "level" || payload.kind === "rarity") &&
      isInt(payload.ilvl) &&
      payload.ilvl >= 1 &&
      payload.ilvl <= 500 &&
      isInt(payload.quality) &&
      payload.quality >= 0 &&
      payload.quality <= 5 &&
      bonusOk(payload.bonus) &&
      isInt(payload.goldSpent) &&
      payload.goldSpent >= minUpgradeGold &&
      payload.goldSpent <= 10_000_000
    );
  }
  if (type === "ChestBought") {
    const minPrice = isInt(payload.stage) && payload.stage >= 1 ? Math.max(150, Math.round(Math.round(40 * polyGoldScale(payload.stage)) * 3.5)) : 150;
    const maxPrice = Math.min(10_000_000, Math.max(2000, minPrice * 4));
    return (
      sameKeys(payload, ["goldSpent", "loot", "stage"]) &&
      isInt(payload.stage) &&
      payload.stage >= 1 &&
      payload.stage <= 500 &&
      isInt(payload.goldSpent) &&
      payload.goldSpent >= minPrice &&
      payload.goldSpent <= maxPrice &&
      lootOk(payload.loot, 2, 11, 5, false)
    );
  }
  if (type === "MarketListed") {
    return (
      sameKeys(payload, ["item", "listingId", "price"]) &&
      isString(payload.listingId) &&
      isUlid(payload.listingId) &&
      isInt(payload.price) &&
      payload.price >= 10 &&
      payload.price <= 5_000_000 &&
      marketItemOk(payload.item)
    );
  }
  if (type === "MarketUnlisted") {
    return sameKeys(payload, ["listingId"]) && isString(payload.listingId) && isUlid(payload.listingId);
  }
  if (type === "MarketBought") {
    return (
      sameKeys(payload, ["item", "listingId", "price", "sellerId"]) &&
      isString(payload.listingId) &&
      isUlid(payload.listingId) &&
      isString(payload.sellerId) &&
      isPerson(payload.sellerId) &&
      payload.sellerId !== personId &&
      isInt(payload.price) &&
      payload.price >= 10 &&
      payload.price <= 5_000_000 &&
      marketItemOk(payload.item)
    );
  }
  if (type === "MarketSettled") {
    return (
      sameKeys(payload, ["buyerId", "listingId", "price"]) &&
      isString(payload.listingId) &&
      isUlid(payload.listingId) &&
      isString(payload.buyerId) &&
      isPerson(payload.buyerId) &&
      payload.buyerId !== personId &&
      isInt(payload.price) &&
      payload.price >= 10 &&
      payload.price <= 5_000_000
    );
  }
  if (type === "SkillUnlocked") {
    return (
      sameKeys(payload, ["goldSpent", "skillId"]) &&
      isString(payload.skillId) &&
      KNOWN_SKILL_IDS.has(payload.skillId) &&
      isInt(payload.goldSpent) &&
      payload.goldSpent >= 120 &&
      payload.goldSpent <= 200_000
    );
  }
  if (type === "SkillUpgraded") {
    return (
      sameKeys(payload, ["goldSpent", "skillId", "toLevel"]) &&
      isString(payload.skillId) &&
      KNOWN_SKILL_IDS.has(payload.skillId) &&
      isInt(payload.toLevel) &&
      payload.toLevel >= 2 &&
      payload.toLevel <= 10 &&
      isInt(payload.goldSpent) &&
      payload.goldSpent >= 200 &&
      payload.goldSpent <= 100_000
    );
  }
  if (type === "SkillLoadoutChosen") {
    return sameKeys(payload, ["slots"]) && skillSlots(payload.slots, 4, KNOWN_SKILL_IDS);
  }
  if (type === "PassiveLoadoutChosen") {
    return sameKeys(payload, ["slots"]) && skillSlots(payload.slots, 2, KNOWN_PASSIVE_SKILL_IDS);
  }
  if (type === "CompanionChosen") {
    return sameKeys(payload, ["companionId"]) && (payload.companionId === null || (isString(payload.companionId) && KNOWN_COMPANION_IDS.has(payload.companionId)));
  }
  if (type === "CompanionSkillUpgraded") {
    return (
      sameKeys(payload, ["companionId", "goldSpent", "skillId", "toLevel"]) &&
      isString(payload.companionId) &&
      KNOWN_COMPANION_IDS.has(payload.companionId) &&
      isString(payload.skillId) &&
      KNOWN_COMPANION_SKILL_IDS.has(payload.skillId) &&
      isInt(payload.toLevel) &&
      payload.toLevel >= 1 &&
      payload.toLevel <= 5 &&
      isInt(payload.goldSpent) &&
      payload.goldSpent >= 180 &&
      payload.goldSpent <= 50_000
    );
  }
  if (type === "CompanionSkillSelected") {
    return (
      sameKeys(payload, ["companionId", "row", "skillId"]) &&
      isString(payload.companionId) &&
      KNOWN_COMPANION_IDS.has(payload.companionId) &&
      isInt(payload.row) &&
      payload.row >= 1 &&
      payload.row <= 4 &&
      (payload.skillId === null || (isString(payload.skillId) && KNOWN_COMPANION_SKILL_IDS.has(payload.skillId)))
    );
  }
  if (type === "CharmAwarded") {
    return (
      sameKeys(payload, ["charmId", "source", "year"]) &&
      isString(payload.charmId) &&
      KNOWN_CHARM_IDS.has(payload.charmId) &&
      isString(payload.source) &&
      CHARM_SOURCE_RE.test(payload.source) &&
      isInt(payload.year) &&
      payload.year >= 2026 &&
      payload.year <= 2200
    );
  }
  if (type === "CharmEquipped") {
    return (
      sameKeys(payload, ["charmId"]) &&
      (payload.charmId === null || (isString(payload.charmId) && KNOWN_CHARM_IDS.has(payload.charmId)))
    );
  }
  if (type === "PointAllocated") {
    return sameKeys(payload, ["attribute"]) && isString(payload.attribute) && (ATTRIBUTES as readonly string[]).includes(payload.attribute);
  }
  if (type === "PointsReset") {
    if (sameKeys(payload, [])) {
      return true;
    }
    return sameKeys(payload, ["goldSpent"]) && isInt(payload.goldSpent) && payload.goldSpent >= 1 && payload.goldSpent <= 10_000_000;
  }
  if (type === "MemberAdded") {
    return (
      sameKeys(payload, ["memberId", "name", "role"]) &&
      isString(payload.memberId) &&
      isPerson(payload.memberId) &&
      isString(payload.name) &&
      payload.name.trim().length > 0 &&
      payload.name.length <= 32 &&
      (payload.role === "admin" || payload.role === "member")
    );
  }
  if (type === "MemberUpdated") {
    return (
      sameKeys(payload, ["archived", "memberId", "name"]) &&
      isString(payload.memberId) &&
      isPerson(payload.memberId) &&
      isString(payload.name) &&
      payload.name.trim().length > 0 &&
      payload.name.length <= 32 &&
      typeof payload.archived === "boolean"
    );
  }
  if (type === "GoalClaimed") {
    const maxGold = Math.ceil(160 * polyGoldScale(STAGE_CAP));
    const maxDailyGold = Math.ceil(40 * polyGoldScale(STAGE_CAP));
    if (
      !sameKeys(payload, ["goalId", "goldDelta", "keyDelta", "periodKey"]) ||
      !isString(payload.goalId) ||
      !isString(payload.periodKey) ||
      !isInt(payload.goldDelta) ||
      payload.goldDelta < 0 ||
      payload.goldDelta > maxGold ||
      !isInt(payload.keyDelta)
    ) {
      return false;
    }
    if (DAILY_GOAL_IDS.has(payload.goalId)) {
      return payload.goldDelta <= maxDailyGold && LOCAL_DATE.test(payload.periodKey) && validCalendarDate(payload.periodKey) && (payload.keyDelta === 0 || payload.keyDelta === 1);
    }
    if (payload.goalId === "personal-all") {
      return validIsoWeekKey(payload.periodKey) && (payload.keyDelta === 0 || payload.keyDelta === 1);
    }
    if (PERSONAL_GOAL_IDS.has(payload.goalId)) {
      return validIsoWeekKey(payload.periodKey) && payload.keyDelta === 0;
    }
    if (FAMILY_GOAL_IDS.has(payload.goalId)) {
      return validIsoWeekKey(payload.periodKey) && payload.keyDelta >= 0 && payload.keyDelta <= 3;
    }
    if (EVENT_ID_PATTERN.test(payload.goalId)) {
      const validPeriod = (LOCAL_DATE.test(payload.periodKey) && validCalendarDate(payload.periodKey)) || validIsoWeekKey(payload.periodKey);
      return validPeriod && payload.keyDelta >= 0 && payload.keyDelta <= 3;
    }
    return false;
  }
  if (type === "BossAttacked") {
    const maxRaidGold = Math.ceil(160 * polyGoldScale(STAGE_CAP));
    return (
      sameKeys(payload, ["bossId", "damage", "durationS", "goldDelta", "weekKey"]) &&
      isString(payload.bossId) &&
      KNOWN_FAMILY_BOSS_IDS.has(payload.bossId) &&
      isString(payload.weekKey) &&
      validIsoWeekKey(payload.weekKey) &&
      isInt(payload.damage) &&
      payload.damage >= 1 &&
      payload.damage <= 10_000_000 &&
      isInt(payload.durationS) &&
      payload.durationS >= 1 &&
      payload.durationS <= 60 &&
      isInt(payload.goldDelta) &&
      payload.goldDelta >= 0 &&
      payload.goldDelta <= maxRaidGold
    );
  }
  return false;
}

function skillSlots(value: unknown, expectedLen: number, allowed: ReadonlySet<string>): boolean {
  if (!Array.isArray(value) || value.length !== expectedLen) {
    return false;
  }
  const seen = new Set<string>();
  for (const slot of value) {
    if (slot === null) {
      continue;
    }
    if (!isString(slot) || !allowed.has(slot) || seen.has(slot)) {
      return false;
    }
    seen.add(slot);
  }
  return true;
}

const LOOT_SLOTS = new Set(["waffe", "zweihand", "schild", "umhang", "ruestung", "beine", "schuhe", "handschuhe", "ring", "amulett"]);
const EQUIP_SLOTS = new Set(["waffe", "nebenhand", "umhang", "ruestung", "beine", "schuhe", "handschuhe", "ring1", "ring2", "amulett"]);
const BONUS_KEY = /^[a-z][a-zA-Z0-9]{1,23}$/;
const EVENT_ID_PATTERN = /^event-[a-z0-9-]{2,26}$/;
const KNOWN_CHARM_IDS = new Set(["kleeblatt", "rakete", "krone", "schildkroete", "hufeisen", "stern"]);
const CHARM_SOURCE_RE = /^[a-z][a-z0-9-]{1,31}$/;
const KNOWN_FAMILY_BOSS_IDS = new Set(["borkengolem", "flutkrake", "donnergreif", "sumpfhydra", "magmakoloss"]);
const KNOWN_SKILL_IDS = new Set([
  "charge",
  "breath",
  "standfest",
  "wirbel",
  "spurt",
  "mutsprung",
  "felsblick",
  "donnerschlag",
  "ruhepol",
  "notfunke",
  "glueckspfad",
  "lichtfunke",
  "goldregen",
  "scharfblick",
  "kampfrausch",
  "dornenschild",
  "blutdurst",
  "giftklinge",
  "schleichen",
  "sternenkomet",
  "schattenzwilling",
  "titanenbollwerk",
  "phoenixherz",
  "eisenhaut",
  "lebensquell",
  "wuchthieb",
  "flinkstich",
  "zweiteratem",
  "spaltklinge",
  "klingensturm",
  "schildstoss",
  "kraftwelle",
  "erdbeben",
  "schattenhieb",
  "frostpanzer",
  "seelenfeuer",
  "berserkerzorn",
  "zeitklinge",
  "aegislicht",
  "weltenbaum",
  "wachschild",
  "kraftschub",
  "heilnebel",
  "brechhieb",
  "spiegelwall",
  "sonnensturm",
  "kraftader",
  "flinkfuss",
  "lebensfunke",
  "wuchtfluss",
  "adlerauge",
  "schildwacht",
  "schmetterkraft",
  "reflexblick",
  "dornenhaut",
  "windgeist",
  "quellherz",
  "titanenkraft",
  "klingentanz",
  "bollwerkhaut",
]);
const KNOWN_PASSIVE_SKILL_IDS = new Set([
  "kraftader",
  "flinkfuss",
  "eisenhaut",
  "lebensfunke",
  "wuchtfluss",
  "adlerauge",
  "schildwacht",
  "glueckspfad",
  "schmetterkraft",
  "reflexblick",
  "dornenhaut",
  "zweiteratem",
  "goldregen",
  "windgeist",
  "notfunke",
  "quellherz",
  "titanenkraft",
  "klingentanz",
  "bollwerkhaut",
  "phoenixherz",
]);
const KNOWN_COMPANION_IDS = new Set([
  "glutloewe",
  "silberluchs",
  "schildkroete",
  "sterneneule",
  "phoenixkueken",
]);
const KNOWN_COMPANION_SKILL_IDS = new Set([
  "gl_staerke",
  "gl_berserker",
  "gl_bruellen",
  "gl_funken",
  "gl_wucht",
  "gl_blutrausch",
  "gl_koenig",
  "sl_flink",
  "sl_jaeger",
  "sl_sprint",
  "sl_fokus",
  "sl_schatten",
  "sl_klinge",
  "sl_stern",
  "ks_panzer",
  "ks_stachel",
  "ks_schild",
  "ks_schimmer",
  "ks_bollwerk",
  "ks_spiegel",
  "ks_bastion",
  "se_fokus",
  "se_weisheit",
  "se_licht",
  "se_zeit",
  "se_ruhe",
  "se_segen",
  "se_kosmos",
  "pk_gold",
  "pk_glueck",
  "pk_wind",
  "pk_asche",
  "pk_lauf",
  "pk_schatz",
  "pk_sonne",
]);
const DAILY_GOAL_IDS = new Set([
  "daily-all",
  "daily-pushup",
  "daily-squat",
  "daily-situp",
  "daily-plank",
  "daily-jog",
  "daily-sets",
  "daily-variety",
  "daily-all5",
  "daily-xp",
]);
const PERSONAL_GOAL_IDS = new Set([
  "personal-days",
  "personal-variety",
  "personal-sets",
  "personal-strength",
  "personal-combos",
  "personal-xp",
]);
const FAMILY_GOAL_IDS = new Set(["family-days", "family-variety", "family-sets"]);
const WEEK_KEY_RE = /^([0-9]{4})-W([0-9]{2})$/;

function validCalendarDate(dateText: string): boolean {
  const parts = dateText.split("-");
  if (parts.length !== 3) {
    return false;
  }
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  if (!Number.isInteger(year) || year < 1970 || year > 2200 || !Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(day) || day < 1) {
    return false;
  }
  const maxDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return day <= maxDay;
}

function validIsoTimestamp(ts: string): boolean {
  if (!validCalendarDate(ts.slice(0, 10))) {
    return false;
  }
  const parsed = Date.parse(ts);
  return Number.isFinite(parsed);
}

function validIsoWeekKey(key: string): boolean {
  const m = WEEK_KEY_RE.exec(key);
  if (!m) {
    return false;
  }
  const year = Number(m[1]);
  const week = Number(m[2]);
  return Number.isInteger(year) && year >= 1970 && year <= 2200 && Number.isInteger(week) && week >= 1 && week <= 53;
}

function polyGoldScale(stage: number): number {
  const x = Math.max(0, stage - 1);
  return 1 + 0.035 * x + 0.00095 * x * x;
}

function missionOk(payload: Record<string, unknown>): boolean {
  if (typeof payload.won !== "boolean") {
    return false;
  }
  const keys = payload.won
    ? ["durationS", "goldDelta", "keyUsed", "loot", "missionId", "rulesVersion", "stage", "stars", "won"]
    : ["durationS", "goldDelta", "loot", "missionId", "rulesVersion", "stage", "stars", "won"];
  if (!sameKeys(payload, keys) || !isString(payload.missionId) || !isInt(payload.stage) || !isInt(payload.stars)) {
    return false;
  }
  const version = payload.rulesVersion;
  const welcome = payload.missionId === "welcome";
  if (!isInt(payload.durationS) || !isInt(version) || !isInt(payload.goldDelta)) {
    return false;
  }
  if (!lootOk(payload.loot, version, welcome ? 3 : 11, welcome ? 0 : 5, !welcome)) {
    return false;
  }
  if (payload.stars !== 1 || (version !== 1 && version !== 2) || payload.stage < 1 || payload.stage > 500) {
    return false;
  }
  if (payload.durationS < 1 || payload.durationS > 1800 || payload.goldDelta < 0) {
    return false;
  }
  if (welcome) {
    if (payload.stage !== 1 || payload.goldDelta > 300) {
      return false;
    }
  } else {
    const cap = Math.ceil(220 * polyGoldScale(payload.stage));
    if ((payload.missionId !== `w${payload.stage}` && !EVENT_ID_PATTERN.test(payload.missionId) && payload.missionId !== "ring-drop") || payload.goldDelta > cap) {
      return false;
    }
  }
  if (payload.won && typeof payload.keyUsed !== "boolean") {
    return false;
  }
  const keyed = payload.won === true && payload.keyUsed === true;
  const eventKeepsake =
    payload.won === true &&
    payload.keyUsed === false &&
    payload.goldDelta === 0 &&
    payload.durationS === 1 &&
    EVENT_ID_PATTERN.test(payload.missionId) &&
    payload.missionId !== "event-silvester-raketen" &&
    Array.isArray(payload.loot) &&
    payload.loot.length === 1 &&
    isRecord(payload.loot[0]) &&
    typeof payload.loot[0].uniqueId === "string";
  const isKeylessDropMission = payload.missionId === "ring-drop" || payload.missionId === "event-fboss-loot";
  const ringDrop =
    isKeylessDropMission &&
    payload.won === true &&
    payload.keyUsed === false &&
    payload.goldDelta === 0 &&
    payload.durationS === 1 &&
    Array.isArray(payload.loot) &&
    payload.loot.length === 1 &&
    isRecord(payload.loot[0]) &&
    !("uniqueId" in payload.loot[0]);
  if (isKeylessDropMission && !ringDrop) {
    return false;
  }
  return keyed || welcome || eventKeepsake || ringDrop || (Array.isArray(payload.loot) && payload.loot.length === 0);
}

function idleOk(payload: Record<string, unknown>, nowMs: number): boolean {
  const version = payload.rulesVersion;
  if (!isInt(version) || (version !== 1 && version !== 2)) {
    return false;
  }
  const keys = version === 2 ? ["fromTs", "goldDelta", "loot", "materials", "rulesVersion", "toTs"] : ["fromTs", "goldDelta", "materials", "rulesVersion", "toTs"];
  if (!sameKeys(payload, keys)) {
    return false;
  }
  if (!isString(payload.fromTs) || !isString(payload.toTs) || !CREATED_AT.test(payload.fromTs) || !CREATED_AT.test(payload.toTs) || !validIsoTimestamp(payload.fromTs) || !validIsoTimestamp(payload.toTs)) {
    return false;
  }
  if (!isInt(payload.goldDelta) || payload.goldDelta < 0 || !materialsOk(payload.materials)) {
    return false;
  }
  if (version === 2 && !lootOk(payload.loot, 2, 168, 5, false)) {
    return false;
  }
  const from = Date.parse(payload.fromTs);
  const to = Date.parse(payload.toTs);
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from || to - from > 7 * 24 * 60 * 60 * 1000) {
    return false;
  }
  if (to > nowMs + 5 * 60 * 1000) {
    return false;
  }
  const hours = (to - from) / 3_600_000;
  if (version === 2 && Array.isArray(payload.loot) && payload.loot.length > Math.ceil(hours)) {
    return false;
  }
  return payload.goldDelta <= Math.ceil(hours * polyGoldScale(STAGE_CAP) * MAX_IDLE_GOLD_MULT);
}

function marketItemOk(value: unknown): boolean {
  return itemOk(value, 2, 5, true, 99);
}

function lootOk(value: unknown, rulesVersion: number, max: number, qualityMax: number, unique: boolean): boolean {
  if (!Array.isArray(value) || value.length > max) {
    return false;
  }
  return value.every((entry) => itemOk(entry, rulesVersion, qualityMax, unique));
}

function itemOk(entry: unknown, rulesVersion: number, qualityMax: number, unique: boolean, maxIlvl = 500): boolean {
  if (!isRecord(entry)) {
    return false;
  }
  const bonus = "bonus" in entry;
  const marked = "uniqueId" in entry;
  if (rulesVersion === 1) {
    if (bonus || marked || !sameKeys(entry, ["ilvl", "itemId", "quality", "slot"])) {
      return false;
    }
  } else if (!bonus || !sameKeys(entry, marked ? ["bonus", "ilvl", "itemId", "quality", "slot", "uniqueId"] : ["bonus", "ilvl", "itemId", "quality", "slot"])) {
    return false;
  }
  if (!isString(entry.itemId) || !isUlid(entry.itemId) || !isString(entry.slot) || !LOOT_SLOTS.has(entry.slot)) {
    return false;
  }
  if (!isInt(entry.ilvl) || entry.ilvl < 1 || entry.ilvl > maxIlvl || !isInt(entry.quality) || entry.quality < 0 || entry.quality > qualityMax) {
    return false;
  }
  if (bonus && !bonusOk(entry.bonus, marked)) {
    return false;
  }
  if (marked) {
    return unique && (entry.quality === 4 || entry.quality === 5) && isString(entry.uniqueId) && BONUS_KEY.test(entry.uniqueId);
  }
  return true;
}

function bonusOk(value: unknown, allowEmpty = false): boolean {
  if (!isRecord(value)) {
    return false;
  }
  const keys = Object.keys(value);
  if ((!allowEmpty && keys.length < 1) || keys.length > 6) {
    return false;
  }
  return keys.every((key) => BONUS_KEY.test(key) && isInt(value[key]) && (value[key] as number) >= 1 && (value[key] as number) <= 100);
}

function materialsOk(value: unknown): boolean {
  if (!isRecord(value) || Array.isArray(value)) {
    return false;
  }
  return Object.values(value).every((entry) => isInt(entry) && entry >= 0);
}

function inRange(value: unknown, max: number): boolean {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= max;
}

function fail(status: number, body: Record<string, unknown>): { ok: false; fail: Fail } {
  return { ok: false, fail: { status, body } };
}

function sameKeys(record: Record<string, unknown>, keys: string[]): boolean {
  const present = Object.keys(record);
  return present.length === keys.length && keys.every((key) => present.includes(key));
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value);
}

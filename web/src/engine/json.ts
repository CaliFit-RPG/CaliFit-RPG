import { isUlid } from "./ulid";
import { CHARM_IDS, EQUIP_SLOTS, LOOT_SLOTS, PERSON_ID_PATTERN, isAttribute, isExercise, type CharmId, type EquipSlot, type GameEvent, type LootItem, type LootSlot, type Payload } from "./types";

export type IncomingEvent =
  | { readonly kind: "event"; readonly event: GameEvent }
  | { readonly kind: "pending"; readonly id: string }
  | { readonly kind: "reject" };

type Json = null | string | number | boolean | Json[] | { [key: string]: Json };

const ISO_TS = /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]{1,3})?Z$/;
const BONUS_KEY = /^[a-z][a-zA-Z0-9]{1,23}$/;
const LOOT_SLOT_SET = new Set<string>(LOOT_SLOTS);
const EQUIP_SLOT_SET = new Set<string>(EQUIP_SLOTS);
const MAX_EVENT_BYTES = 4 * 1024;
const MAX_IDLE_GOLD_BONUS = 150;
const EXERCISE_HARD_MAX: Record<string, number> = {
  PUSHUP: 300,
  SQUAT: 500,
  SITUP: 500,
  PLANK: 600,
  JOG: 300,
};
const KNOWN_CHARM_IDS = new Set<string>(CHARM_IDS);
const CHARM_SOURCE_RE = /^[a-z][a-z0-9-]{1,31}$/;
const KNOWN_FAMILY_BOSS_IDS = new Set(["borkengolem", "flutkrake", "donnergreif", "sumpfhydra", "magmakoloss"]);
export const KNOWN_SKILL_IDS = new Set([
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
export const KNOWN_PASSIVE_SKILL_IDS = new Set([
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

function utf8ByteLength(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code <= 0x7f) {
      bytes += 1;
    } else if (code <= 0x7ff) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        i += 1;
        continue;
      }
      bytes += 3;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

const EVENT_KEYS = ["createdAt", "deviceId", "id", "localDate", "payload", "personId", "schemaVersion", "type"];

/** Kanonische Ereignis-JSON wie `canonicalJson` im Kotlin-Client: Schlüssel sortiert, keine Leerzeichen. */
export function canonicalEventJson(event: GameEvent): string {
  const body = payloadBody(event.payload);
  const obj: { [key: string]: Json } = {
    createdAt: event.createdAt,
    deviceId: event.deviceId,
    id: event.id,
    localDate: event.localDate,
    payload: body.json,
    personId: event.personId,
    schemaVersion: event.schemaVersion,
    type: body.type,
  };
  return canonical(obj);
}

/** Bekannte Ereignisse, unbekannte Übungen zum Beiseitelegen, sonst Ausschuss. */
export function classifyEventJson(text: string): IncomingEvent {
  const known = parseEventJson(text);
  if (known && known.schemaVersion === 1) {
    return { kind: "event", event: known };
  }
  const pendingId = unknownExerciseId(text);
  if (pendingId) {
    return { kind: "pending", id: pendingId };
  }
  return { kind: "reject" };
}

/** Strikte Ingest-Variante für Cloud-Sync & lokalen Store: erzwingt immer ULID, Familien-ID, Schema 1 & Exercise-Grenzen. */
export function classifyStrictEventJson(text: string, nowMs?: number): IncomingEvent {
  const known = parseStrictEventJson(text, nowMs);
  if (known) {
    return { kind: "event", event: known };
  }
  const pendingId = unknownExerciseId(text);
  if (pendingId) {
    return { kind: "pending", id: pendingId };
  }
  return { kind: "reject" };
}

export function parseEventJson(text: string, nowMs?: number): GameEvent | null {
  return parseEventJsonCore(text, nowMs !== undefined, nowMs);
}

export function parseStrictEventJson(text: string, nowMs?: number): GameEvent | null {
  return parseEventJsonCore(text, true, nowMs);
}

function parseEventJsonCore(text: string, strict: boolean, nowMs?: number): GameEvent | null {
  if (utf8ByteLength(text) > MAX_EVENT_BYTES) {
    return null;
  }
  let value: unknown;
  try {
    value = JSON.parse(text) as unknown;
  } catch {
    return null;
  }
  if (!isRecord(value) || !exactKeys(value, EVENT_KEYS)) {
    return null;
  }
  const id = asString(value.id);
  const personId = asString(value.personId);
  const deviceId = asString(value.deviceId);
  const createdAt = asString(value.createdAt);
  const localDate = asString(value.localDate);
  const schemaVersion = asInt(value.schemaVersion);
  const type = asString(value.type);
  if (
    !id ||
    !personId ||
    !deviceId ||
    deviceId.length > 64 ||
    !createdAt ||
    !ISO_TS.test(createdAt) ||
    !validCalendarDate(createdAt.slice(0, 10)) ||
    !Number.isFinite(Date.parse(createdAt)) ||
    !localDate ||
    !LOCAL_DATE_KEY.test(localDate) ||
    !validCalendarDate(localDate) ||
    schemaVersion === null ||
    !type
  ) {
    return null;
  }
  if (strict) {
    if (!isUlid(id) || !PERSON_ID_PATTERN.test(personId) || deviceId.trim().length === 0 || schemaVersion !== 1) {
      return null;
    }
  }
  if (!isRecord(value.payload)) {
    return null;
  }
  const payload = parsePayload(type, value.payload, strict, nowMs);
  if (
    !payload ||
    (payload.type === "MarketBought" && payload.sellerId === personId) ||
    (payload.type === "MarketSettled" && payload.buyerId === personId)
  ) {
    return null;
  }
  return { id, personId, deviceId, createdAt, localDate, schemaVersion, payload };
}

function payloadBody(payload: Payload): { type: string; json: { [key: string]: Json } } {
  switch (payload.type) {
    case "ExerciseLogged":
      return {
        type: payload.type,
        json:
          payload.unit === "s"
            ? { amount: payload.amount, exercise: payload.exercise, unit: "s" }
            : { amount: payload.amount, exercise: payload.exercise },
      };
    case "EntryVoided":
      return { type: payload.type, json: { targetId: payload.targetId } };
    case "EntryCorrected":
      return {
        type: payload.type,
        json:
          payload.unit === "s"
            ? { amount: payload.amount, targetId: payload.targetId, unit: "s" }
            : { amount: payload.amount, targetId: payload.targetId },
      };
    case "PointAllocated":
      return { type: payload.type, json: { attribute: payload.attribute } };
    case "PointsReset":
      return { type: payload.type, json: payload.goldSpent !== undefined ? { goldSpent: payload.goldSpent } : {} };
    case "LookChosen":
      return {
        type: payload.type,
        json: {
          eyeColor: payload.eyeColor,
          hair: payload.hair,
          hairColor: payload.hairColor,
          pants: payload.pants,
          sex: payload.sex,
          shoes: payload.shoes,
          top: payload.top,
        },
      };
    case "MissionCompleted": {
      const json: { [key: string]: Json } = {
        durationS: payload.durationS,
        goldDelta: payload.goldDelta,
        loot: payload.loot.map((item) => lootBody(item)),
        missionId: payload.missionId,
        rulesVersion: payload.rulesVersion,
        stage: payload.stage,
        stars: payload.stars,
        won: payload.won,
      };
      if (payload.won) {
        json.keyUsed = payload.keyUsed;
      }
      return { type: payload.type, json };
    }
    case "IdleCollected": {
      const json: { [key: string]: Json } = {
        fromTs: payload.fromTs,
        goldDelta: payload.goldDelta,
        materials: { ...payload.materials },
        rulesVersion: payload.rulesVersion,
        toTs: payload.toTs,
      };
      if (payload.rulesVersion === 2) {
        json.loot = payload.loot.map((item) => lootBody(item));
      }
      return { type: payload.type, json };
    }
    case "IdleAreaChosen":
      return { type: payload.type, json: { areaId: payload.areaId } };
    case "ItemEquipped":
      return { type: payload.type, json: { itemId: payload.itemId, slot: payload.slot } };
    case "ItemUnequipped":
      return { type: payload.type, json: { slot: payload.slot } };
    case "ItemSold":
      return { type: payload.type, json: { itemId: payload.itemId, stage: payload.stage, tier: payload.tier } };
    case "ItemUpgraded": {
      const bonus: { [key: string]: Json } = {};
      for (const key of Object.keys(payload.bonus).sort()) {
        bonus[key] = payload.bonus[key] ?? 0;
      }
      return {
        type: payload.type,
        json: {
          bonus,
          goldSpent: payload.goldSpent,
          ilvl: payload.ilvl,
          itemId: payload.itemId,
          kind: payload.kind,
          quality: payload.quality,
        },
      };
    }
    case "ChestBought":
      return {
        type: payload.type,
        json: {
          goldSpent: payload.goldSpent,
          loot: payload.loot.map((item) => lootBody(item)),
          stage: payload.stage,
        },
      };
    case "MarketListed":
      return {
        type: payload.type,
        json: {
          item: lootBody(payload.item, true),
          listingId: payload.listingId,
          price: payload.price,
        },
      };
    case "MarketUnlisted":
      return {
        type: payload.type,
        json: {
          listingId: payload.listingId,
        },
      };
    case "MarketBought":
      return {
        type: payload.type,
        json: {
          item: lootBody(payload.item, true),
          listingId: payload.listingId,
          price: payload.price,
          sellerId: payload.sellerId,
        },
      };
    case "MarketSettled":
      return {
        type: payload.type,
        json: {
          buyerId: payload.buyerId,
          listingId: payload.listingId,
          price: payload.price,
        },
      };
    case "SkillUnlocked":
      return { type: payload.type, json: { goldSpent: payload.goldSpent, skillId: payload.skillId } };
    case "SkillUpgraded":
      return {
        type: payload.type,
        json: { goldSpent: payload.goldSpent, skillId: payload.skillId, toLevel: payload.toLevel },
      };
    case "SkillLoadoutChosen":
      return { type: payload.type, json: { slots: [...payload.slots] } };
    case "PassiveLoadoutChosen":
      return { type: payload.type, json: { slots: [...payload.slots] } };
    case "CompanionChosen":
      return { type: payload.type, json: { companionId: payload.companionId } };
    case "CompanionSkillUpgraded":
      return {
        type: payload.type,
        json: {
          companionId: payload.companionId,
          goldSpent: payload.goldSpent,
          skillId: payload.skillId,
          toLevel: payload.toLevel,
        },
      };
    case "CompanionSkillSelected":
      return {
        type: payload.type,
        json: {
          companionId: payload.companionId,
          row: payload.row,
          skillId: payload.skillId,
        },
      };
    case "CharmAwarded":
      return {
        type: payload.type,
        json: {
          charmId: payload.charmId,
          source: payload.source,
          year: payload.year,
        },
      };
    case "CharmEquipped":
      return {
        type: payload.type,
        json: {
          charmId: payload.charmId,
        },
      };
    case "MemberAdded":
      return { type: payload.type, json: { memberId: payload.memberId, name: payload.name, role: payload.role } };
    case "MemberUpdated":
      return { type: payload.type, json: { archived: payload.archived, memberId: payload.memberId, name: payload.name } };
    case "GoalClaimed":
      return {
        type: payload.type,
        json: {
          goalId: payload.goalId,
          goldDelta: payload.goldDelta,
          keyDelta: payload.keyDelta,
          periodKey: payload.periodKey,
        },
      };
    case "BossAttacked":
      return {
        type: payload.type,
        json: {
          bossId: payload.bossId,
          damage: payload.damage,
          durationS: payload.durationS,
          goldDelta: payload.goldDelta,
          weekKey: payload.weekKey,
        },
      };
  }
}

function lootBody(item: LootItem, ensureBonus = false): Json {
  const body: { [key: string]: Json } = { ilvl: item.ilvl, itemId: item.itemId, quality: item.quality, slot: item.slot };
  if (item.bonus || ensureBonus) {
    const bonus: { [key: string]: Json } = {};
    for (const key of Object.keys(item.bonus ?? {}).sort()) {
      bonus[key] = item.bonus?.[key] ?? 0;
    }
    body.bonus = bonus;
  }
  if (item.uniqueId) {
    body.uniqueId = item.uniqueId;
  }
  return body;
}

function unknownExerciseId(text: string): string | null {
  if (utf8ByteLength(text) > MAX_EVENT_BYTES) {
    return null;
  }
  let value: unknown;
  try {
    value = JSON.parse(text) as unknown;
  } catch {
    return null;
  }
  if (!isRecord(value) || !exactKeys(value, EVENT_KEYS)) {
    return null;
  }
  const id = asString(value.id);
  const personId = asString(value.personId);
  const deviceId = asString(value.deviceId);
  const createdAt = asString(value.createdAt);
  const localDate = asString(value.localDate);
  const schemaVersion = asInt(value.schemaVersion);
  const type = asString(value.type);
  if (
    !id ||
    !isUlid(id) ||
    !personId ||
    !PERSON_ID_PATTERN.test(personId) ||
    !deviceId ||
    deviceId.trim().length === 0 ||
    deviceId.length > 64 ||
    !createdAt ||
    !ISO_TS.test(createdAt) ||
    !validCalendarDate(createdAt.slice(0, 10)) ||
    !Number.isFinite(Date.parse(createdAt)) ||
    !localDate ||
    !LOCAL_DATE_KEY.test(localDate) ||
    !validCalendarDate(localDate) ||
    schemaVersion !== 1 ||
    type !== "ExerciseLogged"
  ) {
    return null;
  }
  if (!isRecord(value.payload) || !exactKeys(value.payload, ["amount", "exercise"])) {
    return null;
  }
  const exercise = asString(value.payload.exercise);
  const amount = asInt(value.payload.amount);
  if (!exercise || !/^[A-Z][A-Z0-9_]{0,15}$/u.test(exercise) || isExercise(exercise) || amount === null || amount <= 0 || amount > 600) {
    return null;
  }
  return id;
}

export function gamePayloadAccepted(type: string, body: Record<string, unknown>): boolean {
  return parsePayload(type, body, false) !== null;
}

function parsePayload(type: string, body: Record<string, unknown>, strict: boolean, nowMs?: number): Payload | null {
  if (type === "ExerciseLogged") {
    if (exactKeys(body, ["amount", "exercise"])) {
      const exercise = asString(body.exercise);
      const amount = asInt(body.amount);
      const hardMax = exercise ? (EXERCISE_HARD_MAX[exercise] ?? 0) : 0;
      if (!exercise || !isExercise(exercise) || amount === null || (strict && (amount <= 0 || amount > hardMax))) {
        return null;
      }
      return { type, exercise, amount };
    }
    if (exactKeys(body, ["amount", "exercise", "unit"])) {
      const exercise = asString(body.exercise);
      const amount = asInt(body.amount);
      if (exercise !== "JOG" || body.unit !== "s" || amount === null || (strict && (amount <= 0 || amount > EXERCISE_HARD_MAX.JOG * 60))) {
        return null;
      }
      return { type, exercise, amount, unit: "s" };
    }
    return null;
  }
  if (type === "EntryVoided" && exactKeys(body, ["targetId"])) {
    const targetId = asString(body.targetId);
    if (!targetId || (strict && !isUlid(targetId))) {
      return null;
    }
    return { type, targetId };
  }
  if (type === "EntryCorrected") {
    if (exactKeys(body, ["amount", "targetId"])) {
      const targetId = asString(body.targetId);
      const amount = asInt(body.amount);
      if (!targetId || amount === null || (strict && (!isUlid(targetId) || amount <= 0 || amount > 600))) {
        return null;
      }
      return { type, targetId, amount };
    }
    if (exactKeys(body, ["amount", "targetId", "unit"])) {
      const targetId = asString(body.targetId);
      const amount = asInt(body.amount);
      if (!targetId || body.unit !== "s" || amount === null || (strict && (!isUlid(targetId) || amount <= 0 || amount > EXERCISE_HARD_MAX.JOG * 60))) {
        return null;
      }
      return { type, targetId, amount, unit: "s" };
    }
    return null;
  }
  if (type === "PointAllocated" && exactKeys(body, ["attribute"])) {
    const attribute = asString(body.attribute);
    if (!attribute || !isAttribute(attribute)) {
      return null;
    }
    return { type, attribute };
  }
  if (type === "PointsReset") {
    if (exactKeys(body, [])) {
      return { type };
    }
    if (exactKeys(body, ["goldSpent"])) {
      const goldSpent = asInt(body.goldSpent);
      if (goldSpent === null || goldSpent < 1 || goldSpent > 10_000_000) {
        return null;
      }
      return { type, goldSpent };
    }
    return null;
  }
  if (type === "LookChosen" && exactKeys(body, ["sex", "hair", "hairColor", "eyeColor", "top", "pants", "shoes"])) {
    const sex = asString(body.sex);
    const hair = asInt(body.hair);
    const hairColor = asInt(body.hairColor);
    const eyeColor = asInt(body.eyeColor);
    const top = asInt(body.top);
    const pants = asInt(body.pants);
    const shoes = asInt(body.shoes);
    if (sex !== "m" && sex !== "w") {
      return null;
    }
    if (!inRange(hair, 4) || !inRange(hairColor, 5) || !inRange(eyeColor, 4) || !inRange(top, 7) || !inRange(pants, 7) || !inRange(shoes, 7)) {
      return null;
    }
    return { type, sex, hair, hairColor, eyeColor, top, pants, shoes };
  }
  if (type === "MissionCompleted") {
    return parseMission(body);
  }
  if (type === "IdleCollected") {
    return parseIdle(body, nowMs);
  }
  if (type === "IdleAreaChosen" && exactKeys(body, ["areaId"])) {
    const areaId = asInt(body.areaId);
    if (areaId === null || areaId < 1 || areaId > 25) {
      return null;
    }
    return { type, areaId };
  }
  if (type === "ItemEquipped" && exactKeys(body, ["itemId", "slot"])) {
    const itemId = asString(body.itemId);
    const slot = asString(body.slot);
    if (itemId === null || !isUlid(itemId) || slot === null || !EQUIP_SLOT_SET.has(slot)) {
      return null;
    }
    return { type, itemId, slot: slot as EquipSlot };
  }
  if (type === "ItemUnequipped" && exactKeys(body, ["slot"])) {
    const slot = asString(body.slot);
    if (slot === null || !EQUIP_SLOT_SET.has(slot)) {
      return null;
    }
    return { type, slot: slot as EquipSlot };
  }
  if (type === "ItemSold" && exactKeys(body, ["itemId", "stage", "tier"])) {
    const itemId = asString(body.itemId);
    const tier = asInt(body.tier);
    const stage = asInt(body.stage);
    if (itemId === null || !isUlid(itemId) || tier === null || tier < 1 || tier > 5 || stage === null || stage < 1 || stage > 500) {
      return null;
    }
    return { type, itemId, tier: tier as 1 | 2 | 3 | 4 | 5, stage };
  }
  if (type === "ItemUpgraded" && exactKeys(body, ["bonus", "goldSpent", "ilvl", "itemId", "kind", "quality"])) {
    const itemId = asString(body.itemId);
    const kind = asString(body.kind);
    const ilvl = asInt(body.ilvl);
    const quality = asInt(body.quality);
    const goldSpent = asInt(body.goldSpent);
    const bonus = parseBonus(body.bonus);
    const minGold = kind === "rarity" ? 120 : 15;
    if (
      itemId === null ||
      !isUlid(itemId) ||
      (kind !== "level" && kind !== "rarity") ||
      ilvl === null ||
      ilvl < 1 ||
      ilvl > 500 ||
      quality === null ||
      quality < 0 ||
      quality > 5 ||
      goldSpent === null ||
      goldSpent < minGold ||
      goldSpent > 10_000_000 ||
      bonus === null
    ) {
      return null;
    }
    return { type, itemId, kind, ilvl, quality: quality as LootItem["quality"], bonus, goldSpent };
  }
  if (type === "ChestBought" && exactKeys(body, ["goldSpent", "loot", "stage"])) {
    const stage = asInt(body.stage);
    const goldSpent = asInt(body.goldSpent);
    const loot = parseLoot(body.loot, 2, 11, 5, false);
    const minPrice = stage !== null && stage >= 1 ? Math.max(150, Math.round(Math.round(40 * polyGoldScale(stage)) * 3.5)) : 150;
    const maxPrice = Math.min(10_000_000, Math.max(2000, minPrice * 4));
    if (stage === null || stage < 1 || stage > 500 || goldSpent === null || goldSpent < minPrice || goldSpent > maxPrice || loot === null) {
      return null;
    }
    return { type, stage, goldSpent, loot };
  }
  if (type === "MarketListed" && exactKeys(body, ["item", "listingId", "price"])) {
    const listingId = asString(body.listingId);
    const price = asInt(body.price);
    const item = parseItem(body.item, 2, 5, true, 99);
    if (
      listingId === null ||
      !isUlid(listingId) ||
      price === null ||
      price < 10 ||
      price > 5_000_000 ||
      item === null
    ) {
      return null;
    }
    return { type, listingId, item, price };
  }
  if (type === "MarketUnlisted" && exactKeys(body, ["listingId"])) {
    const listingId = asString(body.listingId);
    if (listingId === null || !isUlid(listingId)) {
      return null;
    }
    return { type, listingId };
  }
  if (type === "MarketBought" && exactKeys(body, ["item", "listingId", "price", "sellerId"])) {
    const listingId = asString(body.listingId);
    const sellerId = asString(body.sellerId);
    const price = asInt(body.price);
    const item = parseItem(body.item, 2, 5, true, 99);
    if (
      listingId === null ||
      !isUlid(listingId) ||
      sellerId === null ||
      !PERSON_ID_PATTERN.test(sellerId) ||
      price === null ||
      price < 10 ||
      price > 5_000_000 ||
      item === null
    ) {
      return null;
    }
    return { type, listingId, sellerId, item, price };
  }
  if (type === "MarketSettled" && exactKeys(body, ["buyerId", "listingId", "price"])) {
    const listingId = asString(body.listingId);
    const buyerId = asString(body.buyerId);
    const price = asInt(body.price);
    if (
      listingId === null ||
      !isUlid(listingId) ||
      buyerId === null ||
      !PERSON_ID_PATTERN.test(buyerId) ||
      price === null ||
      price < 10 ||
      price > 5_000_000
    ) {
      return null;
    }
    return { type, listingId, buyerId, price };
  }
  if (type === "SkillUnlocked" && exactKeys(body, ["goldSpent", "skillId"])) {
    const skillId = asString(body.skillId);
    const goldSpent = asInt(body.goldSpent);
    if (skillId === null || !KNOWN_SKILL_IDS.has(skillId) || goldSpent === null || goldSpent < 120 || goldSpent > 200_000) {
      return null;
    }
    return { type, skillId, goldSpent };
  }
  if (type === "SkillUpgraded" && exactKeys(body, ["goldSpent", "skillId", "toLevel"])) {
    const skillId = asString(body.skillId);
    const toLevel = asInt(body.toLevel);
    const goldSpent = asInt(body.goldSpent);
    if (
      skillId === null ||
      !KNOWN_SKILL_IDS.has(skillId) ||
      toLevel === null ||
      toLevel < 2 ||
      toLevel > 10 ||
      goldSpent === null ||
      goldSpent < 200 ||
      goldSpent > 100_000
    ) {
      return null;
    }
    return { type, skillId, toLevel, goldSpent };
  }
  if (type === "SkillLoadoutChosen" && exactKeys(body, ["slots"])) {
    const slots = skillSlots(body.slots, 4, KNOWN_SKILL_IDS);
    if (slots === null) {
      return null;
    }
    return { type, slots };
  }
  if (type === "PassiveLoadoutChosen" && exactKeys(body, ["slots"])) {
    const slots = skillSlots(body.slots, 2, KNOWN_PASSIVE_SKILL_IDS);
    if (slots === null) {
      return null;
    }
    return { type, slots };
  }
  if (type === "CompanionChosen" && exactKeys(body, ["companionId"])) {
    const companionId = body.companionId;
    if (companionId !== null && (typeof companionId !== "string" || !KNOWN_COMPANION_IDS.has(companionId))) {
      return null;
    }
    return { type, companionId };
  }
  if (type === "CompanionSkillUpgraded" && exactKeys(body, ["companionId", "goldSpent", "skillId", "toLevel"])) {
    const companionId = asString(body.companionId);
    const skillId = asString(body.skillId);
    const toLevel = asInt(body.toLevel);
    const goldSpent = asInt(body.goldSpent);
    if (
      companionId === null ||
      !KNOWN_COMPANION_IDS.has(companionId) ||
      skillId === null ||
      !KNOWN_COMPANION_SKILL_IDS.has(skillId) ||
      toLevel === null ||
      toLevel < 1 ||
      toLevel > 5 ||
      goldSpent === null ||
      goldSpent < 180 ||
      goldSpent > 50_000
    ) {
      return null;
    }
    return { type, companionId, skillId, toLevel, goldSpent };
  }
  if (type === "CompanionSkillSelected" && exactKeys(body, ["companionId", "row", "skillId"])) {
    const companionId = asString(body.companionId);
    const row = asInt(body.row);
    const skillId = body.skillId;
    if (
      companionId === null ||
      !KNOWN_COMPANION_IDS.has(companionId) ||
      row === null ||
      row < 1 ||
      row > 4 ||
      (skillId !== null && (typeof skillId !== "string" || !KNOWN_COMPANION_SKILL_IDS.has(skillId)))
    ) {
      return null;
    }
    return { type, companionId, row: row as 1 | 2 | 3 | 4, skillId };
  }
  if (type === "CharmAwarded" && exactKeys(body, ["charmId", "source", "year"])) {
    const charmId = asString(body.charmId);
    const source = asString(body.source);
    const year = asInt(body.year);
    if (
      charmId === null ||
      !KNOWN_CHARM_IDS.has(charmId) ||
      source === null ||
      !CHARM_SOURCE_RE.test(source) ||
      year === null ||
      year < 2026 ||
      year > 2200
    ) {
      return null;
    }
    return { type, charmId: charmId as CharmId, source, year };
  }
  if (type === "CharmEquipped" && exactKeys(body, ["charmId"])) {
    const charmId = body.charmId;
    if (charmId !== null && (typeof charmId !== "string" || !KNOWN_CHARM_IDS.has(charmId))) {
      return null;
    }
    return { type, charmId: charmId as CharmId | null };
  }
  if (type === "MemberAdded" && exactKeys(body, ["memberId", "name", "role"])) {
    const memberId = asString(body.memberId);
    const name = asString(body.name);
    const role = asString(body.role);
    if (
      memberId === null ||
      !PERSON_ID_PATTERN.test(memberId) ||
      name === null ||
      name.trim().length === 0 ||
      name.length > 32 ||
      (role !== "admin" && role !== "member")
    ) {
      return null;
    }
    return { type, memberId, name, role };
  }
  if (type === "MemberUpdated" && exactKeys(body, ["archived", "memberId", "name"])) {
    const memberId = asString(body.memberId);
    const name = asString(body.name);
    if (
      memberId === null ||
      !PERSON_ID_PATTERN.test(memberId) ||
      name === null ||
      name.trim().length === 0 ||
      name.length > 32 ||
      typeof body.archived !== "boolean"
    ) {
      return null;
    }
    return { type, memberId, name, archived: body.archived };
  }
  if (type === "GoalClaimed" && exactKeys(body, ["goalId", "goldDelta", "keyDelta", "periodKey"])) {
    const goalId = asString(body.goalId);
    const periodKey = asString(body.periodKey);
    const goldDelta = asInt(body.goldDelta);
    const keyDelta = asInt(body.keyDelta);
    const maxGold = Math.ceil(160 * polyGoldScale(500));
    const maxDailyGold = Math.ceil(40 * polyGoldScale(500));
    if (
      goalId === null ||
      periodKey === null ||
      goldDelta === null ||
      goldDelta < 0 ||
      goldDelta > maxGold ||
      keyDelta === null
    ) {
      return null;
    }
    let scopeOk = false;
    if (DAILY_GOAL_IDS.has(goalId)) {
      scopeOk = goldDelta <= maxDailyGold && LOCAL_DATE_KEY.test(periodKey) && validCalendarDate(periodKey) && (keyDelta === 0 || keyDelta === 1);
    } else if (goalId === "personal-all") {
      scopeOk = validIsoWeekKey(periodKey) && (keyDelta === 0 || keyDelta === 1);
    } else if (PERSONAL_GOAL_IDS.has(goalId)) {
      scopeOk = validIsoWeekKey(periodKey) && keyDelta === 0;
    } else if (FAMILY_GOAL_IDS.has(goalId)) {
      scopeOk = validIsoWeekKey(periodKey) && keyDelta >= 0 && keyDelta <= 3;
    } else if (EVENT_ID_PATTERN.test(goalId)) {
      scopeOk = validPeriodKey(periodKey) && keyDelta >= 0 && keyDelta <= 3;
    }
    if (!scopeOk) {
      return null;
    }
    return { type, goalId, periodKey, goldDelta, keyDelta: keyDelta as 0 | 1 | 2 | 3 };
  }
  if (type === "BossAttacked" && exactKeys(body, ["bossId", "damage", "durationS", "goldDelta", "weekKey"])) {
    const bossId = asString(body.bossId);
    const weekKey = asString(body.weekKey);
    const damage = asInt(body.damage);
    const durationS = asInt(body.durationS);
    const goldDelta = asInt(body.goldDelta);
    const maxRaidGold = Math.ceil(160 * polyGoldScale(500));
    if (
      bossId === null ||
      !KNOWN_FAMILY_BOSS_IDS.has(bossId) ||
      weekKey === null ||
      !validIsoWeekKey(weekKey) ||
      damage === null ||
      damage < 1 ||
      damage > 10_000_000 ||
      durationS === null ||
      durationS < 1 ||
      durationS > 60 ||
      goldDelta === null ||
      goldDelta < 0 ||
      goldDelta > maxRaidGold
    ) {
      return null;
    }
    return { type, bossId, weekKey, damage, durationS, goldDelta };
  }
  return null;
}

const EVENT_ID_PATTERN = /^event-[a-z0-9-]{2,26}$/;
const LOCAL_DATE_KEY = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const WEEK_KEY = /^([0-9]{4})-W([0-9]{2})$/;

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

function validIsoWeekKey(key: string): boolean {
  const m = WEEK_KEY.exec(key);
  if (!m) {
    return false;
  }
  const year = Number(m[1]);
  const week = Number(m[2]);
  return Number.isInteger(year) && year >= 1970 && year <= 2200 && Number.isInteger(week) && week >= 1 && week <= 53;
}

function validPeriodKey(key: string): boolean {
  return validIsoWeekKey(key) || (LOCAL_DATE_KEY.test(key) && validCalendarDate(key));
}

function skillSlots(value: unknown, expectedLen: number, allowed: ReadonlySet<string>): (string | null)[] | null {
  if (!Array.isArray(value) || value.length !== expectedLen) {
    return null;
  }
  const seen = new Set<string>();
  const slots: (string | null)[] = [];
  for (const slot of value) {
    if (slot === null) {
      slots.push(null);
      continue;
    }
    if (typeof slot !== "string" || !allowed.has(slot) || seen.has(slot)) {
      return null;
    }
    seen.add(slot);
    slots.push(slot);
  }
  return slots;
}

function polyGoldScale(stage: number): number {
  const x = Math.max(0, stage - 1);
  return 1 + 0.035 * x + 0.00095 * x * x;
}

function maxMissionGold(stage: number): number {
  return Math.ceil(220 * polyGoldScale(stage));
}

function parseMission(body: Record<string, unknown>): Payload | null {
  if (typeof body.won !== "boolean") {
    return null;
  }
  const keys = body.won
    ? ["durationS", "goldDelta", "keyUsed", "loot", "missionId", "rulesVersion", "stage", "stars", "won"]
    : ["durationS", "goldDelta", "loot", "missionId", "rulesVersion", "stage", "stars", "won"];
  if (!exactKeys(body, keys)) {
    return null;
  }
  const missionId = asString(body.missionId);
  const stage = asInt(body.stage);
  const stars = asInt(body.stars);
  const durationS = asInt(body.durationS);
  const rulesVersion = asInt(body.rulesVersion);
  const goldDelta = asInt(body.goldDelta);
  const welcome = missionId === "welcome";
  const version = rulesVersion === 1 || rulesVersion === 2 ? rulesVersion : null;
  const loot = version === null ? null : parseLoot(body.loot, version, welcome ? 3 : 11, welcome ? 0 : 5, !welcome);
  if (missionId === null || stage === null || stars !== 1 || durationS === null || version === null || goldDelta === null || loot === null) {
    return null;
  }
  if (stage < 1 || stage > 500 || durationS < 1 || durationS > 1800 || goldDelta < 0) {
    return null;
  }
  if (welcome) {
    if (stage !== 1 || goldDelta > 300) {
      return null;
    }
  } else if ((missionId !== `w${stage}` && !EVENT_ID_PATTERN.test(missionId) && missionId !== "ring-drop") || goldDelta > maxMissionGold(stage)) {
    return null;
  }
  const keyed = body.won === true && body.keyUsed === true;
  const eventKeepsake =
    body.won === true &&
    body.keyUsed === false &&
    goldDelta === 0 &&
    durationS === 1 &&
    EVENT_ID_PATTERN.test(missionId) &&
    missionId !== "event-silvester-raketen" &&
    loot.length === 1 &&
    typeof loot[0]?.uniqueId === "string";
  const isKeylessDropMission = missionId === "ring-drop" || missionId === "event-fboss-loot";
  const ringDrop =
    isKeylessDropMission &&
    body.won === true &&
    body.keyUsed === false &&
    goldDelta === 0 &&
    durationS === 1 &&
    loot.length === 1 &&
    loot[0]?.uniqueId === undefined;
  if (isKeylessDropMission && !ringDrop) {
    return null;
  }
  if (!keyed && !welcome && !eventKeepsake && !ringDrop && loot.length > 0) {
    return null;
  }
  if (body.won) {
    if (typeof body.keyUsed !== "boolean") {
      return null;
    }
    return { type: "MissionCompleted", missionId, stage, stars: 1, won: true, durationS, rulesVersion: version, goldDelta, keyUsed: body.keyUsed, loot };
  }
  return { type: "MissionCompleted", missionId, stage, stars: 1, won: false, durationS, rulesVersion: version, goldDelta, loot };
}

function parseIdle(body: Record<string, unknown>, nowMs?: number): Payload | null {
  const rulesVersion = asInt(body.rulesVersion);
  const version = rulesVersion === 1 || rulesVersion === 2 ? rulesVersion : null;
  const keys = version === 2 ? ["fromTs", "goldDelta", "loot", "materials", "rulesVersion", "toTs"] : ["fromTs", "goldDelta", "materials", "rulesVersion", "toTs"];
  if (version === null || !exactKeys(body, keys)) {
    return null;
  }
  const fromTs = asString(body.fromTs);
  const toTs = asString(body.toTs);
  const goldDelta = asInt(body.goldDelta);
  const materials = parseMaterials(body.materials);
  const loot = version === 2 ? parseLoot(body.loot, 2, 168, 5, false) : [];
  if (fromTs === null || toTs === null || goldDelta === null || materials === null || loot === null) {
    return null;
  }
  if (
    !ISO_TS.test(fromTs) ||
    !ISO_TS.test(toTs) ||
    !validCalendarDate(fromTs.slice(0, 10)) ||
    !validCalendarDate(toTs.slice(0, 10)) ||
    goldDelta < 0
  ) {
    return null;
  }
  const from = Date.parse(fromTs);
  const to = Date.parse(toTs);
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from || to - from > 7 * 24 * 60 * 60 * 1000) {
    return null;
  }
  if (nowMs !== undefined && to > nowMs + 5 * 60 * 1000) {
    return null;
  }
  const hours = (to - from) / 3_600_000;
  const maxIdleMult = 3 * (1 + MAX_IDLE_GOLD_BONUS / 100);
  if (goldDelta > Math.ceil(hours * polyGoldScale(500) * maxIdleMult)) {
    return null;
  }
  if (version === 2 && loot.length > Math.ceil(hours)) {
    return null;
  }
  if (version === 1) {
    return { type: "IdleCollected", fromTs, toTs, rulesVersion: 1, goldDelta, materials };
  }
  return { type: "IdleCollected", fromTs, toTs, rulesVersion: 2, goldDelta, materials, loot };
}

function parseLoot(value: unknown, rulesVersion: 1 | 2, max: number, qualityMax: number, unique: boolean): LootItem[] | null {
  if (!Array.isArray(value) || value.length > max) {
    return null;
  }
  const items: LootItem[] = [];
  for (const entry of value) {
    const item = parseItem(entry, rulesVersion, qualityMax, unique);
    if (item === null) {
      return null;
    }
    items.push(item);
  }
  return items;
}

function parseItem(entry: unknown, rulesVersion: 1 | 2, qualityMax: number, unique: boolean, maxIlvl = 500): LootItem | null {
  if (!isRecord(entry)) {
    return null;
  }
  const bonus = "bonus" in entry;
  const marked = "uniqueId" in entry;
  if (rulesVersion === 1) {
    if (bonus || marked || !exactKeys(entry, ["ilvl", "itemId", "quality", "slot"])) {
      return null;
    }
  } else if (!bonus || !exactKeys(entry, marked ? ["bonus", "ilvl", "itemId", "quality", "slot", "uniqueId"] : ["bonus", "ilvl", "itemId", "quality", "slot"])) {
    return null;
  }
  const itemId = asString(entry.itemId);
  const slot = asString(entry.slot);
  const ilvl = asInt(entry.ilvl);
  const quality = asInt(entry.quality);
  if (itemId === null || !isUlid(itemId) || slot === null || !LOOT_SLOT_SET.has(slot)) {
    return null;
  }
  if (ilvl === null || ilvl < 1 || ilvl > maxIlvl || quality === null || quality < 0 || quality > qualityMax) {
    return null;
  }
  const parsedBonus = bonus ? parseBonus(entry.bonus, marked) : undefined;
  if (parsedBonus === null) {
    return null;
  }
  if (marked) {
    if (!unique || (quality !== 4 && quality !== 5)) {
      return null;
    }
    const uniqueId = asString(entry.uniqueId);
    if (uniqueId === null || !BONUS_KEY.test(uniqueId)) {
      return null;
    }
    return { itemId, slot: slot as LootSlot, ilvl, quality: quality as LootItem["quality"], bonus: parsedBonus, uniqueId };
  }
  if (parsedBonus) {
    return { itemId, slot: slot as LootSlot, ilvl, quality: quality as LootItem["quality"], bonus: parsedBonus };
  }
  return { itemId, slot: slot as LootSlot, ilvl, quality: quality as LootItem["quality"] };
}

function parseBonus(value: unknown, allowEmpty = false): Record<string, number> | null {
  if (!isRecord(value)) {
    return null;
  }
  const keys = Object.keys(value);
  if ((!allowEmpty && keys.length < 1) || keys.length > 6) {
    return null;
  }
  const bonus: Record<string, number> = {};
  for (const key of keys) {
    const amount = value[key];
    if (!BONUS_KEY.test(key) || typeof amount !== "number" || !Number.isInteger(amount) || amount < 1 || amount > 100) {
      return null;
    }
    bonus[key] = amount;
  }
  return bonus;
}

function parseMaterials(value: unknown): Record<string, number> | null {
  if (!isRecord(value)) {
    return null;
  }
  const materials: Record<string, number> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry !== "number" || !Number.isInteger(entry) || entry < 0) {
      return null;
    }
    materials[key] = entry;
  }
  return materials;
}

function inRange(value: number | null, max: number): value is number {
  return value !== null && value >= 0 && value <= max;
}

function canonical(value: Json): string {
  if (value === null) {
    return "null";
  }
  if (typeof value === "string") {
    return quote(value);
  }
  if (typeof value === "boolean") {
    return value ? "true" : "false";
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value) || !Number.isInteger(value)) {
      throw new Error("Zahl");
    }
    return String(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonical(item)).join(",")}]`;
  }
  const keys = Object.keys(value).sort();
  return `{${keys.map((key) => `${quote(key)}:${canonical(value[key])}`).join(",")}}`;
}

function quote(value: string): string {
  let out = '"';
  for (const char of value) {
    switch (char) {
      case '"':
        out += '\\"';
        break;
      case "\\":
        out += "\\\\";
        break;
      case "\b":
        out += "\\b";
        break;
      case "\f":
        out += "\\f";
        break;
      case "\n":
        out += "\\n";
        break;
      case "\r":
        out += "\\r";
        break;
      case "\t":
        out += "\\t";
        break;
      default:
        if (char < " ") {
          out += `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`;
        } else {
          out += char;
        }
    }
  }
  return `${out}"`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function exactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const got = Object.keys(value);
  return got.length === keys.length && keys.every((key) => Object.prototype.hasOwnProperty.call(value, key));
}

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function asInt(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) ? value : null;
}

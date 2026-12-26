export const KNOWN_SCHEMA = 1;
export const MIN_APP_VERSION = "0.8.0";
export const MAX_REQUEST_BYTES = 256 * 1024;
export const MAX_EVENT_BYTES = 4 * 1024;
export const MAX_EVENTS = 500;
export const MAX_PAGE = 1000;
export const INSERT_ROWS = 10;
export const MAX_PARAMS = 100;
export const MAX_SQL_BYTES = 100 * 1024;
export const MIN_ROTATE_TOKEN_BYTES = 32;
export const FAMILY_HASH_KEY = "family_token_hash";
export const PAGE_LIMIT = 1000;

export const PERSONS = ["Held1", "Held2", "Held3", "Held4"] as const;
export const EVENT_TYPES = new Set(["ExerciseLogged", "EntryVoided", "EntryCorrected", "PointAllocated", "PointsReset", "LookChosen", "MissionCompleted", "IdleCollected", "IdleAreaChosen", "ItemEquipped", "ItemUnequipped", "ItemSold", "ItemUpgraded", "ChestBought", "MarketListed", "MarketUnlisted", "MarketBought", "MarketSettled", "SkillUnlocked", "SkillUpgraded", "SkillLoadoutChosen", "PassiveLoadoutChosen", "CompanionChosen", "CompanionSkillUpgraded", "CompanionSkillSelected", "CharmAwarded", "CharmEquipped", "MemberAdded", "MemberUpdated", "GoalClaimed", "BossAttacked"]);
export const EXERCISES = new Set(["PUSHUP", "SQUAT", "SITUP", "PLANK", "JOG"]);
export const ATTRIBUTES = new Set(["STR", "DEX", "DEF", "END"]);
export const EVENT_KEYS = ["id", "type", "personId", "deviceId", "createdAt", "localDate", "schemaVersion", "payload"];

export const PERSON_ID_PATTERN = /^[A-Za-z0-9_-]{1,32}$/;

const ULID = /^[0-9A-HJKMNP-TV-Z]{26}$/;
const CREATED_AT = /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]{1,3})?Z$/;
const LOCAL_DATE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

export function isUlid(value: string): boolean {
  return ULID.test(value);
}

export function isPerson(value: string): boolean {
  return PERSON_ID_PATTERN.test(value);
}

export function createdAtOk(value: string): boolean {
  return CREATED_AT.test(value);
}

export function localDateOk(value: string): boolean {
  return LOCAL_DATE.test(value);
}

export function utf8Size(value: string): number {
  return new TextEncoder().encode(value).length;
}

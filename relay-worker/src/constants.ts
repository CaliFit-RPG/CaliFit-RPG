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
export const FAMILY_ROW_ID = "family";
export const EPOCH_KEY = "epoch";
export const SEQ_FLOOR_KEY = "seq_floor";
export const RESET_PERSON_KEY = "reset_person";
export const ADMIN_DEVICE_KEY = "admin_device";
export const ADMIN_PERSON_KEY = "admin_person";
export const DEVICE_KEY_PREFIX = "device_key:";
export const EPOCH_HEADER = "CaliFit-Epoch";

export const PERSONS = ["Held1", "Held2", "Held3", "Held4"] as const;
export const EVENT_TYPES = ["ExerciseLogged", "EntryVoided", "EntryCorrected", "PointAllocated", "PointsReset", "LookChosen", "MissionCompleted", "IdleCollected", "IdleAreaChosen", "ItemEquipped", "ItemUnequipped", "ItemSold", "ItemUpgraded", "ChestBought", "MarketListed", "MarketUnlisted", "MarketBought", "MarketSettled", "SkillUnlocked", "SkillUpgraded", "SkillLoadoutChosen", "PassiveLoadoutChosen", "CompanionChosen", "CompanionSkillUpgraded", "CompanionSkillSelected", "CharmAwarded", "CharmEquipped", "MemberAdded", "MemberUpdated", "GoalClaimed", "BossAttacked"] as const;
export const EXERCISES = ["PUSHUP", "SQUAT", "SITUP", "PLANK", "JOG"] as const;
export const ATTRIBUTES = ["STR", "DEX", "DEF", "END"] as const;

const ULID_PATTERN = /^[0-9A-HJKMNP-TV-Z]{26}$/;

export function isUlid(value: string): boolean {
  return ULID_PATTERN.test(value);
}

const PERSON_ID_PATTERN = /^[A-Za-z0-9_-]{1,32}$/;

export function isPerson(value: string): boolean {
  return PERSON_ID_PATTERN.test(value);
}

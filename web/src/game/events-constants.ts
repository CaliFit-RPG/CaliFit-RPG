import type { GameEvent, LootSlot, PersonId } from "../engine/types";

export type EventTheme = "winter" | "silvester" | "fruehling" | "sommer" | "herbst";

export type LegendaryPowerId =
  | "laubwacht_idle_gold"
  | "wellenschild_puddle"
  | "sturmherz_lightning"
  | "moorlaeufer_jump"
  | "vulkanbrecher_wave"
  | "nordstern_frost_shield"
  | "donnerkeil_stun"
  | "seelenfinder_drop"
  | "zeitgreifer_skill"
  | "spiegelbollwerk_counter"
  | "glutherz_leech";

export type LegendaryPower = {
  readonly id: LegendaryPowerId;
  readonly title: string;
  readonly icon: string;
  readonly summary: string;
};

export function isWinterMonth(berlinDay: string): boolean {
  const month = berlinDay.slice(5, 7);
  return month === "12" || month === "01" || month === "02";
}

export type EventItemDef = {
  readonly uniqueId: string;
  readonly eventId: string;
  readonly name: string;
  readonly slot: LootSlot;
  readonly ilvl: number;
  readonly quality: 4 | 5;
  readonly bonus: Readonly<Record<string, number>>;
  readonly legendaryPower?: LegendaryPower;
};

export type EventGoalDef = {
  /** Muss dem Schema `^event-[a-z0-9-]{2,26}$` entsprechen (`json.ts` / `validate.ts`). */
  readonly id: string;
  readonly eventId: string;
  readonly scope: "daily" | "weekly" | "family";
  readonly title: string;
  readonly target: number;
  readonly gold: number;
  readonly keys: 0 | 1 | 2 | 3;
};

export type EventMissionDef = {
  /** Muss dem Schema `^event-[a-z0-9-]{2,26}$` entsprechen (`json.ts` / `validate.ts`). */
  readonly id: string;
  readonly eventId: string;
  readonly name: string;
  readonly stage: number;
  readonly bossName: string;
};

export type SeasonalEventDef = {
  readonly id: string;
  readonly name: string;
  readonly theme: EventTheme;
  /** Manueller Entwickler-Schalter (`false` deaktiviert das Event sofort, ungeachtet des Datums). */
  readonly enabled: boolean;
  /** Inklusives Startdatum im Format YYYY-MM-DD (Berliner Zeit). */
  readonly startDate: string;
  /** Inklusives Enddatum im Format YYYY-MM-DD (Berliner Zeit). */
  readonly endDate: string;
  readonly missions: readonly EventMissionDef[];
  readonly goals: readonly EventGoalDef[];
  readonly items: readonly EventItemDef[];
};

export const WINTER_EVENT_ID = "winter-2026";
export const WINTER_MISSION_ID = "event-winter-jagd";
export const WINTER_GIFT_MISSION_ID = "event-winter-gabe";
export const WINTER_TREE_GOAL_ID = "event-winter-baum";
export const WINTER_RAIN_KEY_GOAL_ID = "event-winter-regen";
export const WINTER_PERIOD_KEY = "2026-12-01";
export const WINTER_GIFT_OPEN_START = "2026-12-24";
export const WINTER_GIFT_OPEN_END = "2026-12-26";
export const WINTER_DAILY_RUN_LIMIT = 3;
export const WINTER_WIN_STARS = 2;
export const WINTER_RAIN_DURATION_MS = 5_000;
export const WINTER_RAIN_KEY_THRESHOLD = 10;
export const NORDSTERN_UNIQUE_ID = "nordstern";

export const SILVESTER_EVENT_ID = "silvester-2026";
export const SILVESTER_ROCKET_MISSION_ID = "event-silvester-raketen";
export const SILVESTER_FIREWORKS_GOAL_ID = "event-silvester-feuerwerk";
export const SILVESTER_ORACLE_GOAL_ID = "event-silvester-orakel";

/** Liefert das Ankerjahr des Silvester-/Neujahrs-Fensters (31.12. YYYY & 01.01. YYYY+1) ab 2026-12-31, sonst `null`. */
export function silvesterAnchorYearFor(berlinDay: string): number | null {
  const year = Number(berlinDay.slice(0, 4));
  const mmdd = berlinDay.slice(4);
  if (!Number.isInteger(year)) {
    return null;
  }
  if (mmdd === "-12-31" && year >= 2026) {
    return year;
  }
  if (mmdd === "-01-01" && year >= 2027) {
    return year - 1;
  }
  return null;
}

export const NORDSTERN_ITEM: EventItemDef & { readonly legendaryPower: LegendaryPower } = {
  uniqueId: NORDSTERN_UNIQUE_ID,
  eventId: WINTER_EVENT_ID,
  name: "Nordstern-Umhang",
  slot: "umhang",
  ilvl: 20,
  quality: 5,
  bonus: { life: 12, dmg: 9, armor: 5, magicFind: 12 },
  legendaryPower: {
    id: "nordstern_frost_shield",
    title: "Winter-Kälteschild",
    icon: "❄️",
    summary: "Schützt dich ab Missionsstart und erneut im Bosskampf mit einem Kälteschild über 18 % deiner max. LP (Dez–Feb) bzw. 10 % im restlichen Jahr.",
  },
};

export const WINTER_2026: SeasonalEventDef = {
  id: WINTER_EVENT_ID,
  name: "Winterwacht im Tannental",
  theme: "winter",
  enabled: true,
  startDate: "2026-12-01",
  endDate: "2026-12-26",
  missions: [
    {
      id: WINTER_MISSION_ID,
      eventId: WINTER_EVENT_ID,
      name: "Geschenkejagd",
      stage: 1,
      bossName: "Frostbart",
    },
  ],
  goals: [
    {
      id: WINTER_TREE_GOAL_ID,
      eventId: WINTER_EVENT_ID,
      scope: "family",
      title: "Familien-Weihnachtsbaum",
      target: 165,
      gold: 100,
      keys: 2,
    },
  ],
  items: [NORDSTERN_ITEM],
};

export const SILVESTER_2026: SeasonalEventDef = {
  id: SILVESTER_EVENT_ID,
  name: "Funkennacht & Neujahr",
  theme: "silvester",
  enabled: true,
  startDate: "2026-12-31",
  endDate: "2027-01-01",
  missions: [
    {
      id: SILVESTER_ROCKET_MISSION_ID,
      eventId: SILVESTER_EVENT_ID,
      name: "Raketen-Timing",
      stage: 1,
      bossName: "Feuerwerk",
    },
  ],
  goals: [
    {
      id: SILVESTER_FIREWORKS_GOAL_ID,
      eventId: SILVESTER_EVENT_ID,
      scope: "family",
      title: "Familien-Feuerwerk",
      target: 18,
      gold: 80,
      keys: 1,
    },
    {
      id: SILVESTER_ORACLE_GOAL_ID,
      eventId: SILVESTER_EVENT_ID,
      scope: "daily",
      title: "Neujahrs-Bleigießen",
      target: 1,
      gold: 60,
      keys: 1,
    },
  ],
  items: [],
};

/** Aktivierte Events der aktuellen Version. */
export const SEASONAL_EVENTS: readonly SeasonalEventDef[] = [WINTER_2026, SILVESTER_2026];

/**
 * Dauerhaftes Katalog-Archiv aller jemals vergebenen Event-Belohnungen.
 * Stellt sicher, dass erspielte Event-Gegenstände auch nach Event-Ende im Inventar tragbar & sichtbar bleiben.
 */
export const EVENT_ITEM_ARCHIVE: readonly EventItemDef[] = [NORDSTERN_ITEM];

export function winterYearFor(berlinDay: string): number {
  const year = Number(berlinDay.slice(0, 4));
  return Number.isInteger(year) && year >= 2026 ? year : 2026;
}

export function winterPeriodKeyFor(berlinDay: string): string {
  return `${winterYearFor(berlinDay)}-12-01`;
}

export function isEventActive(event: SeasonalEventDef, berlinDay: string): boolean {
  if (!event.enabled) {
    return false;
  }
  if (event.id === WINTER_EVENT_ID) {
    const yearNum = Number(berlinDay.slice(0, 4));
    if (!Number.isInteger(yearNum) || yearNum < 2026) {
      return false;
    }
    const y = berlinDay.slice(0, 4);
    return berlinDay >= `${y}-12-01` && berlinDay <= `${y}-12-26`;
  }
  if (event.id === SILVESTER_EVENT_ID) {
    return silvesterAnchorYearFor(berlinDay) !== null;
  }
  return berlinDay >= event.startDate && berlinDay <= event.endDate;
}

export function activeEvents(
  berlinDay: string,
  catalog: readonly SeasonalEventDef[] = SEASONAL_EVENTS,
): readonly SeasonalEventDef[] {
  return catalog.filter((ev) => isEventActive(ev, berlinDay));
}

export function activeEventMissions(
  berlinDay: string,
  catalog: readonly SeasonalEventDef[] = SEASONAL_EVENTS,
): readonly EventMissionDef[] {
  return activeEvents(berlinDay, catalog).flatMap((ev) => ev.missions);
}

export function activeEventGoals(
  berlinDay: string,
  scope?: EventGoalDef["scope"],
  catalog: readonly SeasonalEventDef[] = SEASONAL_EVENTS,
): readonly EventGoalDef[] {
  const all = activeEvents(berlinDay, catalog).flatMap((ev) => ev.goals);
  return scope === undefined ? all : all.filter((goal) => goal.scope === scope);
}

export function activeEventLootPool(
  berlinDay: string,
  catalog: readonly SeasonalEventDef[] = SEASONAL_EVENTS,
): readonly EventItemDef[] {
  return activeEvents(berlinDay, catalog).flatMap((ev) => ev.items);
}

export function eventItemById(
  eventItemId: string | undefined,
  catalog: readonly SeasonalEventDef[] = SEASONAL_EVENTS,
  archive: readonly EventItemDef[] = EVENT_ITEM_ARCHIVE,
): EventItemDef | undefined {
  if (eventItemId === undefined) {
    return undefined;
  }
  for (const ev of catalog) {
    const found = ev.items.find((item) => item.uniqueId === eventItemId);
    if (found !== undefined) {
      return found;
    }
  }
  return archive.find((item) => item.uniqueId === eventItemId);
}

function compareEventTimeId(left: GameEvent, right: GameEvent): number {
  const lt = Date.parse(left.createdAt);
  const rt = Date.parse(right.createdAt);
  if (Number.isFinite(lt) && Number.isFinite(rt) && lt !== rt) {
    return lt - rt;
  }
  return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
}

/**
 * Akzeptierte Geschenkejagd-Läufe (Multi-Geräte-sicher):
 * dedupliziert nach `event.id`, chronologisch sortiert und je `(personId, localDate)` auf max. 3 Läufe gedeckelt.
 */
export function acceptedWinterRuns(events: readonly GameEvent[], personId?: PersonId): readonly GameEvent[] {
  const seen = new Set<string>();
  const raw: GameEvent[] = [];
  for (const event of events) {
    if (
      event.schemaVersion !== 1 ||
      event.payload.type !== "MissionCompleted" ||
      event.payload.missionId !== WINTER_MISSION_ID ||
      seen.has(event.id)
    ) {
      continue;
    }
    if (personId !== undefined && event.personId !== personId) {
      continue;
    }
    seen.add(event.id);
    raw.push(event);
  }
  raw.sort(compareEventTimeId);
  const perDay = new Map<string, number>();
  const accepted: GameEvent[] = [];
  for (const event of raw) {
    const key = `${event.personId}|${event.localDate}`;
    const used = perDay.get(key) ?? 0;
    if (used >= WINTER_DAILY_RUN_LIMIT) {
      continue;
    }
    perDay.set(key, used + 1);
    accepted.push(event);
  }
  return accepted;
}

import { displayXp, type BoardLine, type Exercise, type GameEvent, type PeriodTenths, type PersonId } from "../engine";
import { wonStage } from "../game/idle";
import { formatBoardJog, formatBoardPlank, formatCount } from "./board-format";
import { UI_STAGE_CAP } from "./mission-choice";

export type PeriodKey = keyof PeriodTenths;

export const PERIODS: readonly { readonly id: PeriodKey; readonly label: string }[] = [
  { id: "day", label: "Tag" },
  { id: "week", label: "Woche" },
  { id: "month", label: "Monat" },
  { id: "year", label: "Jahr" },
  { id: "all", label: "Gesamt" },
];

export type RankedRow = {
  readonly personId: PersonId;
  readonly line: BoardLine;
  readonly rank: number;
  readonly xp: number;
};

/** Gleicher Zeitraum-XP-Stand teilt sich den Rang. Danach entscheidet der Name. */
export function rankBoard(rows: readonly { readonly personId: PersonId; readonly line: BoardLine }[], period: PeriodKey): RankedRow[] {
  const sorted = [...rows].sort((left, right) => {
    const xp = right.line.periods[period] - left.line.periods[period];
    if (xp !== 0) {
      return xp;
    }
    return left.personId < right.personId ? -1 : left.personId > right.personId ? 1 : 0;
  });
  let rank = 0;
  let previous: number | null = null;
  return sorted.map((row, index) => {
    const tenths = row.line.periods[period];
    if (previous === null || tenths !== previous) {
      rank = index + 1;
      previous = tenths;
    }
    return { personId: row.personId, line: row.line, rank, xp: displayXp(tenths) };
  });
}

export type RankedMetric = {
  readonly personId: PersonId;
  readonly value: number;
  readonly rank: number;
};

/** Gleicher exakter Wert teilt sich den Rang. Danach entscheidet der Name, nie der Anzeigetext. */
export function rankMetric(rows: readonly { readonly personId: PersonId; readonly value: number }[]): RankedMetric[] {
  const sorted = [...rows].sort((left, right) => {
    if (right.value !== left.value) {
      return right.value - left.value;
    }
    return left.personId < right.personId ? -1 : left.personId > right.personId ? 1 : 0;
  });
  let rank = 0;
  let previous: number | null = null;
  return sorted.map((row, index) => {
    if (previous === null || row.value !== previous) {
      rank = index + 1;
      previous = row.value;
    }
    return { personId: row.personId, value: row.value, rank };
  });
}

/** Höchstes gewonnenes Level, an der sichtbaren UI-Grenze (`UI_STAGE_CAP`). */
export function missionRankValue(events: readonly GameEvent[], personId: string): number {
  return Math.min(UI_STAGE_CAP, wonStage(events, personId));
}

export type BoardMetric = "days" | "xp" | "mission" | "gold" | Exercise;

export type BoardTab = {
  readonly id: BoardMetric;
  readonly label: string;
  readonly image: string;
  readonly row: 1 | 2;
};

export const BOARD_TABS: readonly BoardTab[] = [
  { id: "days", label: "Aktivtage", image: "/art/stil/hantel.webp", row: 1 },
  { id: "xp", label: "XP", image: "/art/stil/xp.webp", row: 1 },
  { id: "mission", label: "Mission", image: "/art/stil/schriftrolle.webp", row: 1 },
  { id: "gold", label: "Gold", image: "/art/stil/muenze.webp", row: 1 },
  { id: "PUSHUP", label: "Liegestütz", image: "/art/stil/ex-PUSHUP.webp", row: 2 },
  { id: "SQUAT", label: "Kniebeuge", image: "/art/stil/ex-SQUAT.webp", row: 2 },
  { id: "SITUP", label: "Sit-up", image: "/art/stil/ex-SITUP.webp", row: 2 },
  { id: "PLANK", label: "Plank", image: "/art/stil/ex-PLANK.webp", row: 2 },
  { id: "JOG", label: "Laufen", image: "/art/stil/ex-JOG.webp", row: 2 },
];

/** Mission zeigt immer All-Time und lässt den gewählten Zeitraum stehen. */
export function shownPeriod(metric: BoardMetric, period: PeriodKey): PeriodKey {
  return metric === "mission" ? "all" : period;
}

/** Pille ohne XP. XP bleibt die volle Zahl mit „XP“. */
export function formatBoardValue(metric: Exclude<BoardMetric, "xp">, value: number): string {
  if (metric === "days") {
    return value === 1 ? "1 Tag" : `${formatCount(value)} Tage`;
  }
  if (metric === "PLANK") {
    return formatBoardPlank(value);
  }
  if (metric === "JOG") {
    return formatBoardJog(value);
  }
  return formatCount(value);
}

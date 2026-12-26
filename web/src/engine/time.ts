/**
 * Datumslogik über UTC-Epochentage.
 * Europe/Berlin steht nur in `today`: das ist die einzige Stelle mit `Intl`.
 */

export type Clock = { now(): number };

const systemClock: Clock = { now: () => Date.now() };
let cachedFmtCtor: typeof Intl.DateTimeFormat | null = null;
let cachedBerlinFmt: Intl.DateTimeFormat | null = null;

function berlinFormatter(): Intl.DateTimeFormat {
  if (cachedFmtCtor !== Intl.DateTimeFormat || cachedBerlinFmt === null) {
    cachedFmtCtor = Intl.DateTimeFormat;
    cachedBerlinFmt = new Intl.DateTimeFormat("en-US", {
      timeZone: "Europe/Berlin",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
  }
  return cachedBerlinFmt;
}

export function today(clock: Clock = systemClock): string {
  const parts = berlinFormatter().formatToParts(new Date(clock.now()));
  const year = part(parts, "year");
  const month = part(parts, "month");
  const day = part(parts, "day");
  return `${year.padStart(4, "0")}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}

function part(parts: Intl.DateTimeFormatPart[], type: "year" | "month" | "day"): string {
  const found = parts.find((item) => item.type === type);
  if (!found) {
    throw new Error("Berlin-Datum");
  }
  return found.value;
}

/** Berliner Kalendertag eines Zeitpunkts. Nutzt `today` mit festem Taktgeber. */
export function berlinDate(epochMillis: number): string {
  return today({ now: () => epochMillis });
}

/**
 * Dieselbe Schreibweise wie `java.time.Instant.toString` für Millisekunden:
 * keine Nachkommastellen, wenn sie 0 sind, sonst genau drei Stellen.
 */
export function instantString(epochMillis: number): string {
  if (!Number.isFinite(epochMillis)) {
    throw new Error("Zeitpunkt");
  }
  const iso = new Date(epochMillis).toISOString();
  const frac = iso.slice(20, 23);
  if (frac === "000") {
    return `${iso.slice(0, 19)}Z`;
  }
  return `${iso.slice(0, 19)}.${frac}Z`;
}

export function epochDay(iso: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(iso);
  if (!match || match[1] === undefined || match[2] === undefined || match[3] === undefined) {
    throw new Error("Datum");
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = Date.UTC(year, month - 1, day);
  const check = new Date(utc);
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    throw new Error("Datum");
  }
  return Math.trunc(utc / 86_400_000);
}

export function fromEpochDay(day: number): string {
  const utc = new Date(day * 86_400_000);
  const year = String(utc.getUTCFullYear()).padStart(4, "0");
  const month = String(utc.getUTCMonth() + 1).padStart(2, "0");
  const date = String(utc.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${date}`;
}

export function plusDays(iso: string, days: number): string {
  return fromEpochDay(epochDay(iso) + days);
}

/** Montag = 1 … Sonntag = 7, wie `java.time.DayOfWeek`. */
export function dayOfWeekValue(iso: string): number {
  const js = new Date(epochDay(iso) * 86_400_000).getUTCDay();
  return js === 0 ? 7 : js;
}

/** ISO-8601-Wochenschlüssel `YYYY-Www` (Montag–Sonntag) für einen Kalendertag `YYYY-MM-DD`. */
export function isoWeekKey(day: string): string {
  const dow = dayOfWeekValue(day);
  const thu = plusDays(day, 4 - dow);
  const isoYear = thu.slice(0, 4);
  const jan4 = `${isoYear}-01-04`;
  const w1Mon = epochDay(jan4) - (dayOfWeekValue(jan4) - 1);
  const weekMon = epochDay(day) - (dow - 1);
  const weekNum = Math.floor((weekMon - w1Mon) / 7) + 1;
  return `${isoYear}-W${String(weekNum).padStart(2, "0")}`;
}

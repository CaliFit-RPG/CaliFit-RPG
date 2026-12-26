export const STAT_ABBREV = { sta: "STÄ", ges: "GES", ver: "VER", aus: "AUS" } as const;

export type StatTone = keyof typeof STAT_ABBREV;

export type StatPillText = {
  readonly abbrev: string;
  readonly swatch: string;
  readonly valueText: string;
  readonly label: string;
};

/** Kürzel auf der Farbe, Zahl daneben. */
export function statPillText(tone: StatTone, value: number): StatPillText {
  const abbrev = STAT_ABBREV[tone];
  return {
    abbrev,
    swatch: abbrev,
    valueText: String(value),
    label: `${abbrev} ${value}`,
  };
}

import { statPillText, type StatTone } from "./stat-text";

export type { StatTone } from "./stat-text";

/** Farbiges Kürzel und Zahl. */
export function StatPill(props: { tone: StatTone; value: number }) {
  const text = statPillText(props.tone, props.value);
  return (
    <span class={`stil-stat stil-stat-${props.tone}`} data-testid={`stil-stat-${props.tone}`} role="img" aria-label={text.label}>
      <b>{text.swatch}</b>
      <span>{text.valueText}</span>
    </span>
  );
}

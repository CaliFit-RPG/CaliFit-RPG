import { barFillPercent } from "./bar-fill";

/** Balken. Die Füllung geht über die ganze Innenbreite. Die Zahl liegt rechts darauf. */
export function Bar(props: { tone: "lp" | "xp"; percent: number; value: string; label?: string; testId?: string }) {
  const width = barFillPercent(props.percent);
  return (
    <div
      class={`stil-bar stil-bar-${props.tone}`}
      data-testid={props.testId ?? `stil-bar-${props.tone}`}
      role="img"
      aria-label={props.label ?? props.value}
    >
      <svg viewBox="0 0 100 22" preserveAspectRatio="none" aria-hidden="true">
        <rect x="0" y="0" width={width} height="22" />
      </svg>
      <span>{props.value}</span>
    </div>
  );
}

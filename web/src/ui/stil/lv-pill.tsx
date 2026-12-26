/** Level-Pille: goldenes LV, Zahl auf Dunkel. */
export function LvPill(props: { level: number; testId?: string }) {
  return (
    <span class="stil-lv" data-testid="stil-lv" aria-label={`Level ${props.level}`}>
      <b>LV</b>
      <span data-testid={props.testId}>{props.level}</span>
    </span>
  );
}

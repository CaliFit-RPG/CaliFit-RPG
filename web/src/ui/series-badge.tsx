/** Serie nur ab der ersten erfüllten Woche, und nicht als gelber Level-Punkt. */
export function seriesBadgeLabel(weeks: number): string | null {
  return weeks > 0 ? `Serie ${weeks}` : null;
}

export function SeriesBadge(props: { weeks: number; testId: string }) {
  const label = seriesBadgeLabel(props.weeks);
  if (label === null) {
    return null;
  }
  return (
    <span class="series-badge" data-testid={props.testId} role="img" aria-label={label}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 2 C8 8 5 9 6 14 C7 19 12 22 12 22 C12 22 17 19 18 14 C19 9 16 8 12 2 Z" />
      </svg>
      <span>{props.weeks}</span>
    </span>
  );
}

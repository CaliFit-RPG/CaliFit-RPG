/** Kontur und eine Schattenstufe. Die Farbe kommt aus der CSS-Variable. */
export function painted(fill: string): string {
  return `fill="${fill}" stroke="var(--kontur)" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"`;
}

/** Füllbreite 0–100. Die Zahl im Balken bleibt davon unberührt. */
export function barFillPercent(percent: number): number {
  return Math.max(0, Math.min(100, Math.round(percent)));
}

/** Gegner der Leerlauf-Szene: Etappe bestimmt die Figur, nie der Boss. */
export function idleFoeIndex(stage: number): number {
  return 1 + (Math.abs(Math.trunc(stage)) % 8);
}

export const IDLE_PAUSE_MS = 120_000;

export function shouldPause(input: { hidden: boolean; overlay: boolean; fight: boolean; idleMs: number }): boolean {
  return input.hidden || input.overlay || input.fight || input.idleMs >= IDLE_PAUSE_MS;
}

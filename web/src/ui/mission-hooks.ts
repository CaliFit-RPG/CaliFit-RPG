/** Nur im Probe-Build. Das Release-Bundle lädt diese Datei nicht. */

export function readFightHook(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function readFightHooks(host: Record<string, unknown>): {
  seed: number | null;
  scale: number | null;
  stage: number | null;
  rainMs: number | null;
  hold: boolean;
  manual: boolean;
} {
  return {
    seed: readFightHook(host.__califitFightSeed),
    scale: readFightHook(host.__califitFightScale),
    stage: readFightHook(host.__califitStage),
    rainMs: readFightHook(host.__califitRainMs),
    hold: host.__califitFightHold === 1,
    manual: host.__califitManual === 1,
  };
}

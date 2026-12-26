type Logger = (...args: unknown[]) => void;

const METHODS = ["error", "warn", "info", "log"] as const;

/** Leitet GIS-Meldungen weiter und schreibt sie weiter in die Konsole. */
export function watchGisMessages(onMessage: (message: string) => void): () => void {
  const target = globalThis.console;
  const previous = {} as Record<(typeof METHODS)[number], Logger>;
  for (const method of METHODS) {
    previous[method] = target[method].bind(target);
    target[method] = (...args: unknown[]) => {
      onMessage(args.map((part) => (typeof part === "string" ? part : "")).join(" "));
      previous[method](...args);
    };
  }
  return () => {
    for (const method of METHODS) {
      target[method] = previous[method] as typeof target.error;
    }
  };
}

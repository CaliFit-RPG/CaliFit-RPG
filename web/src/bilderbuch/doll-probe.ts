import type { DollSlots } from "./doll";

/** Rechtecke nur für den e2e-Probe-Build. Der Release-Alias lädt die leere Datei. */
export function dollMarks(): DollSlots | undefined {
  const host = globalThis as { __dollMarks?: boolean };
  if (host.__dollMarks !== true) {
    return undefined;
  }
  const rect = (name: string) => `<rect data-mark="${name}" x="8" y="8" width="6" height="6"/>`;
  return {
    umhang: rect("umhang"),
    schuhe: rect("schuhe"),
    beine: rect("beine"),
    ruestung: rect("ruestung"),
    nebenhand: rect("nebenhand"),
    handschuhe: rect("handschuhe"),
    waffe: rect("waffe"),
  };
}

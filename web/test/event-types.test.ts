import { existsSync, readFileSync } from "node:fs";
import { findKotlinProtocolPath } from "./kotlin-protocol-path";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { EVENT_TYPES, isPerson } from "../src/sync/protocol";

const ROOT = resolve(import.meta.dirname, "../..");

function listed(path: string, pattern: RegExp): string[] {
  const body = pattern.exec(readFileSync(resolve(ROOT, path), "utf8"))?.[1];
  expect(body, path).toBeDefined();
  return [...(body ?? "").matchAll(/"([A-Za-z]+)"/g)].map((match) => match[1]).sort();
}

describe("Typlisten Web, Relay und Kotlin sind gleich", () => {
  it("drei Listen, ein Inhalt", () => {
    const web = [...EVENT_TYPES].sort();
    const relay = listed("relay-worker/src/constants.ts", /export const EVENT_TYPES = \[([^\]]*)\]/);
    expect(relay).toEqual(web);
    const ktPath = findKotlinProtocolPath(ROOT);
    if (ktPath && existsSync(ktPath)) {
      const ktSrc = readFileSync(ktPath, "utf8");
      const body = /val EVENT_TYPES =\s*setOf\(([^)]*)\)/.exec(ktSrc)?.[1];
      expect(body, ktPath).toBeDefined();
      const kotlin = [...(body ?? "").matchAll(/"([A-Za-z]+)"/g)].map((match) => match[1]).sort();
      expect(kotlin).toEqual(web);
    }
  });

  it("nutzt EVENT_TYPES direkt in reset-state.ts und akzeptiert dynamische Mitglieder-IDs", () => {
    const resetStateSrc = readFileSync(resolve(ROOT, "web/src/sync/reset-state.ts"), "utf8");
    expect(resetStateSrc).not.toContain("KNOWN_V1_TYPES");
    expect(resetStateSrc).toContain("EVENT_TYPES.has(");
    expect(isPerson("Held1")).toBe(true);
    expect(isPerson("m_1234abcd")).toBe(true);
    expect(isPerson("")).toBe(false);
    expect(isPerson("bad space")).toBe(false);
  });
});

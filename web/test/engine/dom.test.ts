import { readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const engineDir = resolve(dirname(fileURLToPath(import.meta.url)), "../../src/engine");
const banned = /\b(document|window|localStorage|sessionStorage|indexedDB|navigator|HTMLElement)\b/u;

function typescriptFiles(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = resolve(dir, entry.name);
    if (entry.isDirectory()) {
      found.push(...typescriptFiles(path));
    } else if (entry.name.endsWith(".ts")) {
      found.push(path);
    }
  }
  return found;
}

describe("engine-grenze", () => {
  it("importiert kein DOM", () => {
    const files = typescriptFiles(engineDir);
    expect(files.length).toBeGreaterThan(3);
    const hits = files.flatMap((path) => {
      const text = readFileSync(path, "utf8");
      return banned.test(text) ? [path] : [];
    });
    expect(hits).toEqual([]);
  });

  it("prüft die Engine ohne DOM-Bibliothek", () => {
    const configPath = resolve(dirname(fileURLToPath(import.meta.url)), "../../tsconfig.engine.json");
    const config = JSON.parse(readFileSync(configPath, "utf8")) as { compilerOptions: { lib: string[] } };
    expect(config.compilerOptions.lib).toEqual(["ES2022"]);
  });
});
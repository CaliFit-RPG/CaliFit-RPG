import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const MIN_WEB_VITEST_FILES = 20;
const MIN_WEB_VITEST_TESTS = 100;

function collectTestFiles(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      found.push(...collectTestFiles(full));
    } else if (entry.endsWith(".test.ts")) {
      found.push(full);
    }
  }
  return found;
}

describe("verify guard", () => {
  it("prüft die reale Anzahl an Testdateien und Testfällen im Dateisystem", () => {
    const testDir = resolve(import.meta.dirname);
    const files = collectTestFiles(testDir);
    let itCount = 0;
    for (const file of files) {
      const content = readFileSync(file, "utf8");
      itCount += (content.match(/\bit\s*\(/g) ?? []).length;
    }
    expect(files.length).toBeGreaterThanOrEqual(MIN_WEB_VITEST_FILES);
    expect(itCount).toBeGreaterThanOrEqual(MIN_WEB_VITEST_TESTS);
  });
});

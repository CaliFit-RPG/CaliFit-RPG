import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { TSX_E2E } from "../e2e/tsx-map";

const REPO = resolve(import.meta.dirname, "../..");
const map = JSON.parse(readFileSync(resolve(REPO, "web/e2e/tsx-map.json"), "utf8")) as {
  viewports: Array<{ width: number; height: number }>;
  files: Record<string, string[]>;
};

describe("tsx e2e map", () => {
  it("names both phone sizes", () => {
    expect(map.viewports).toEqual([
      { width: 412, height: 915 },
      { width: 412, height: 892 },
    ]);
  });

  it("points every changed tsx file at a spec that opens that screen", () => {
    const changed = changedTsx();
    if (changed.length === 0) {
      return;
    }
    for (const file of changed) {
      const specs = map.files[file];
      expect(specs, file).toBeTruthy();
      expect(specs.length, file).toBeGreaterThan(0);
      for (const spec of specs) {
        const path = resolve(REPO, spec);
        expect(existsSync(path), spec).toBe(true);
        const text = readFileSync(path, "utf8");
        expect(text.includes("412"), spec).toBe(true);
        expect(text.includes("892"), spec).toBe(true);
        expect(text.includes("915"), spec).toBe(true);
      }
    }
  });

  it("assigns every stil screen file to a spec that opens both phone sizes", () => {
    const root = resolve(import.meta.dirname, "..");
    const stil = readdirSync(resolve(root, "src/ui/stil"))
      .filter((name) => name.endsWith(".tsx"))
      .map((name) => `src/ui/stil/${name}`);
    const files = ["src/ui/App.tsx", "src/ui/band-icon.tsx", ...stil];
    const specSource = readFileSync(resolve(root, "e2e/s1-stil.spec.ts"), "utf8");
    expect(specSource).toContain("/bausteine.html");
    for (const id of ["stil-bar-lp", "stil-lv", "stil-stat-sta", "stil-parch", "stil-earth", "stil-modal", "stil-tile", "stil-orange"]) {
      expect(specSource).toContain(id);
    }
    for (const file of files) {
      const spec = TSX_E2E[file as keyof typeof TSX_E2E];
      expect(spec, file).toBeTruthy();
      const source = readFileSync(resolve(root, spec), "utf8");
      expect(source).toContain("412");
      expect(source).toContain("915");
      expect(source).toContain("892");
    }
  });
});

function changedTsx(): string[] {
  if (!existsSync(resolve(REPO, ".git"))) {
    return [];
  }
  try {
    const tracked = execFileSync("git", ["diff", "--name-only", "--diff-filter=ACDMRTUXB", "origin/main", "--", "*.tsx"], {
      cwd: REPO,
      encoding: "utf8",
    });
    const untracked = execFileSync("git", ["ls-files", "--others", "--exclude-standard", "--", "*.tsx"], {
      cwd: REPO,
      encoding: "utf8",
    });
    return [...new Set(`${tracked}\n${untracked}`.split("\n").map((line) => line.trim()).filter(Boolean))].sort();
  } catch {
    return [];
  }
}

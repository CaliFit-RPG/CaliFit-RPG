import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "#doll-probe": join(import.meta.dirname, "src/bilderbuch/doll-probe.ts"),
    },
  },
  test: {
    environment: "node",
    include: ["test/**/*.test.ts"],
    testTimeout: 120_000,
    coverage: {
      provider: "v8",
      reporter: ["text"],
      reportsDirectory: join(tmpdir(), "califit-web-coverage"),
      include: [
        "src/engine/**/*.ts",
        "src/game/**/*.ts",
        "src/sync/**/*.ts",
        "src/store/**/*.ts",
        "src/ui/family-menu.ts",
        "src/ui/band-art.ts",
        "src/ui/stil/bar-fill.ts",
        "src/ui/stil/stat-text.ts",
      ],
      exclude: ["src/engine/vectors/**"],
      thresholds: {
        lines: 82,
        statements: 82,
        functions: 87,
        branches: 81,
        "src/engine/**/*.ts": {
          lines: 95,
          statements: 95,
          functions: 95,
          branches: 95,
        },
        "src/game/**/*.ts": {
          lines: 92,
          statements: 92,
          functions: 95,
          branches: 86,
        },
        "src/sync/**/*.ts": {
          lines: 72,
          statements: 72,
          functions: 80,
          branches: 72,
        },
        "src/store/**/*.ts": {
          lines: 68,
          statements: 68,
          functions: 75,
          branches: 70,
        },
      },
    },
  },
});
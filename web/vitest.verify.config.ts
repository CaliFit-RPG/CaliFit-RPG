import { join } from "node:path";
import { defineConfig } from "vitest/config";

/** Volle src-Abdeckung für verify-report (ohne Engine-95%-Gate). */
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
    exclude: ["test/security-headers.test.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "json"],
      reportsDirectory: "./coverage",
      include: ["src/**/*.ts", "src/**/*.tsx"],
      exclude: ["src/engine/vectors/**", "**/*.d.ts"],
      thresholds: {
        lines: 0,
        statements: 0,
        functions: 0,
        branches: 0,
      },
    },
  },
});
import { defineConfig } from "vitest/config";
import { RELAY_NODE_COVERAGE_GLOB } from "../scripts/verify-relay-coverage-scope.mjs";

/** Reine Module ohne Workers-Pool – v8-Coverage für verify (relay-worker/coverage). */
export default defineConfig({
  test: {
    name: "relay-pure",
    environment: "node",
    pool: "forks",
    include: ["test/pure/**/*.spec.ts"],
    testTimeout: 30_000,
  },
  coverage: {
    provider: "v8",
    reporter: ["json"],
    reportsDirectory: "./coverage",
    include: RELAY_NODE_COVERAGE_GLOB,
  },
});

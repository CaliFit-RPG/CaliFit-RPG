import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-pool-workers";
import { defineConfig } from "vitest/config";

function readText(relative: string): string {
  return readFileSync(fileURLToPath(new URL(relative, import.meta.url).href), "utf8");
}

const contractJson = readText("./contract/cases.json");
const contract = JSON.parse(contractJson) as { fixtures: { familyToken: string; adminToken: string } };
const familyHash = createHash("sha256").update(contract.fixtures.familyToken).digest("hex");
const sources = readdirSync(fileURLToPath(new URL("./src", import.meta.url).href))
  .filter((name) => name.endsWith(".ts"))
  .map((name) => readText(`./src/${name}`))
  .join("\n");

export default defineConfig({
  plugins: [
    cloudflareTest(async () => ({
      wrangler: { configPath: "./wrangler.toml" },
      miniflare: {
        bindings: {
          TEST_MIGRATIONS: await readD1Migrations("./migrations"),
          ADMIN_TOKEN: contract.fixtures.adminToken,
          FAMILY_TOKEN_HASH: familyHash,
          TRACE_BATCH: "1",
          CONTRACT_JSON: contractJson,
          WRANGLER_TOML: readText("./wrangler.toml"),
          AUTH_SOURCE: readText("./src/auth.ts"),
          SRC_BUNDLE: sources,
          MIGRATION_0002: readText("./migrations/0002_google_login.sql"),
          MIGRATION_0003: readText("./migrations/0003_session_expiry.sql"),
          MIGRATION_0004: readText("./migrations/0004_join_requests.sql"),
        },
      },
    })),
  ],
  test: {
    setupFiles: ["./test/apply-migrations.ts"],
    include: ["test/**/*.spec.ts"],
    exclude: ["test/pure/**"],
    testTimeout: 30_000,
  },
});

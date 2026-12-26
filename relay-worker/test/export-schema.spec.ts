import { applyD1Migrations, env } from "cloudflare:test";
import { describe, expect, it } from "vitest";

interface MigEnv {
  DB: D1Database;
  TEST_MIGRATIONS: { name: string; queries: string[] }[];
}

const testEnv = env as unknown as MigEnv;

const TABLES = [
  "cloud_backups",
  "cloud_config",
  "cloud_events",
  "cloud_secrets",
  "devices",
  "events",
  "family",
  "identities",
  "join_requests",
  "meta",
  "profiles",
  "sessions",
];

describe("Export-Schema", () => {
  it("hat nach den Migrationen die zwölf Tabellen und sessions.expires_at", async () => {
    await applyD1Migrations(testEnv.DB, testEnv.TEST_MIGRATIONS);
    const listed = await testEnv.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name",
    ).all<{ name: string }>();
    const names = listed.results.map((row) => row.name).filter((name) => name !== "d1_migrations");
    expect(names).toEqual(TABLES);
    const columns = await testEnv.DB.prepare("PRAGMA table_info(sessions)").all<{ name: string }>();
    expect(columns.results.map((row) => row.name)).toContain("expires_at");
    const join = await testEnv.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'join_requests'",
    ).first<{ name: string }>();
    expect(join?.name).toBe("join_requests");
  });
});

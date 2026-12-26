import { applyD1Migrations, env } from "cloudflare:test";
import { describe, expect, it } from "vitest";

interface MigEnv {
  DB: D1Database;
  TEST_MIGRATIONS: { name: string; queries: string[] }[];
}

const testEnv = env as unknown as MigEnv;

async function tableCount(): Promise<number> {
  const row = await testEnv.DB.prepare(
    "SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'",
  ).first<{ n: number }>();
  return Number(row?.n ?? 0);
}

describe("D1-Migrationen", () => {
  it("lassen Schema-Zählstände beim erneuten Anwenden unverändert", async () => {
    const before = await tableCount();
    await applyD1Migrations(testEnv.DB, testEnv.TEST_MIGRATIONS);
    const after = await tableCount();
    expect(after).toBe(before);
    expect(after).toBeGreaterThan(0);
  });
});
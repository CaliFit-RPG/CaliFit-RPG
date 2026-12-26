import { applyD1Migrations, env } from "cloudflare:test";

interface MigEnv {
  DB: D1Database;
  TEST_MIGRATIONS: { name: string; queries: string[] }[];
}

const testEnv = env as unknown as MigEnv;
await applyD1Migrations(testEnv.DB, testEnv.TEST_MIGRATIONS);

import { spawn, type ChildProcess } from "node:child_process";
import { access } from "node:fs/promises";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { EXPECTED_CSP, EXPECTED_REFERRER } from "../src/security-headers";

const PORT = 8796;
const ROOT = resolve(import.meta.dirname, "../..");
const DIST = resolve(ROOT, "web/dist");
const RELAY = resolve(ROOT, "relay-worker");

async function waitForUrl(url: string, ms = 90_000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < ms) {
    try {
      const res = await fetch(url, { redirect: "manual" });
      if (res.status > 0) {
        return;
      }
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`timeout waiting for ${url}`);
}

describe("security headers via wrangler dev", () => {
  let proc: ChildProcess | null = null;

  beforeAll(async () => {
    await access(DIST);
    proc = spawn(
      "npx",
      ["wrangler", "dev", "--port", String(PORT), "--local", "--ip", "127.0.0.1"],
      {
      cwd: RELAY,
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
    },
    );
    await waitForUrl(`http://127.0.0.1:${PORT}/`);
  }, 120_000);

  afterAll(() => {
    if (proc?.pid === undefined) {
      return;
    }
    try {
      process.kill(-proc.pid, "SIGTERM");
    } catch {
      proc.kill("SIGTERM");
    }
  });

  it("sends CSP and hardening headers on the shell", async () => {
    const res = await fetch(`http://127.0.0.1:${PORT}/`);
    expect(res.status).toBe(200);
    const csp = res.headers.get("content-security-policy");
    expect(csp).toBe(EXPECTED_CSP);
    expect(res.headers.get("referrer-policy")).toBe(EXPECTED_REFERRER);
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("keeps /v1/health on the worker", async () => {
    const res = await fetch(`http://127.0.0.1:${PORT}/v1/health`);
    expect(res.status).toBe(200);
    const json = (await res.json()) as { schemaVersion?: number; familyJoin?: boolean; googleClientId?: string };
    expect(json.schemaVersion).toBe(1);
    expect(json.familyJoin).toBe(true);
    expect(json.googleClientId).toBeUndefined();
  });
});
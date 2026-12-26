import { finishReward } from "./finish-reward";
import { passHero } from "./pass-hero";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { expect, test, pixel8Context } from "./pixel8-fixture";
import { expectHeld1Home } from "./family-helpers";

const contract = JSON.parse(readFileSync(new URL("../../relay-worker/contract/cases.json", import.meta.url), "utf8")) as {
  fixtures: { adminToken: string; familyToken: string };
};

function filesContaining(root: string, needle: string): string[] {
  const hits: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) {
        walk(full);
      } else if (readFileSync(full).includes(needle)) {
        hits.push(full);
      }
    }
  };
  walk(root);
  return hits;
}

test("production dist starts, logs and opens a setup link without the probe hook", async ({ page, browser }) => {
  const dist = resolve(import.meta.dirname, "../dist");
  expect(filesContaining(dist, "__familyBoot")).toEqual([]);
  expect(filesContaining(dist, "__califit")).toEqual([]);
  await page.goto("/?probe=1");
  expect(await page.evaluate(() => "__califit" in window)).toBe(false);
  expect(await page.evaluate(() => "__familyBoot" in window)).toBe(false);
  await expect(page.getByRole("heading", { name: "Wer bist du?" })).toBeVisible();
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await page.getByTestId("nav-capture").click();
  await page.getByTestId("tile-PUSHUP").click();
  await page.getByTestId("amount").fill("10");
  await page.getByTestId("done").click();
  await finishReward(page);

  const context = await browser.newContext(pixel8Context);
  const fresh = await context.newPage();
  const familyToken = contract.fixtures.familyToken;
  const adminToken = contract.fixtures.adminToken;
  await fresh.goto(`http://127.0.0.1:8797/setup#v=1&t=${encodeURIComponent(familyToken)}&a=${encodeURIComponent(adminToken)}`);
  await expectHeld1Home(fresh);
  expect(fresh.url().includes("#")).toBe(false);
  expect(fresh.url().includes(familyToken)).toBe(false);
  expect(fresh.url().includes(adminToken)).toBe(false);
  expect(await fresh.evaluate(() => "__califit" in window)).toBe(false);
  expect(await fresh.evaluate(() => "__familyBoot" in window)).toBe(false);
  const leaks = await fresh.evaluate((needles) => {
    const hits: string[] = [];
    for (const key of Object.getOwnPropertyNames(window)) {
      let text = "";
      try {
        const value = (window as unknown as Record<string, unknown>)[key];
        if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
          text = String(value);
        } else if (value !== null && typeof value === "object") {
          text = JSON.stringify(value);
        }
      } catch {
        text = "";
      }
      if (needles.some((needle) => text.includes(needle))) {
        hits.push(key);
      }
    }
    return hits;
  }, [familyToken, adminToken]);
  expect(leaks).toEqual([]);
  await context.close();
});

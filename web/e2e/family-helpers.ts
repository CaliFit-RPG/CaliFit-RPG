import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, type APIRequestContext, type Page } from "@playwright/test";
import { expectSync } from "./abgleich";

const RELAY = resolve(import.meta.dirname, "../../relay-worker");
const WRANGLER_JS = resolve(import.meta.dirname, "../node_modules/wrangler/bin/wrangler.js");

const contract = JSON.parse(readFileSync(resolve(RELAY, "contract/cases.json"), "utf8")) as {
  fixtures: { adminToken: string; familyToken: string };
};

export const familyToken = contract.fixtures.familyToken;
export const adminToken = contract.fixtures.adminToken;
export const PEOPLE = ["Held1", "Held2", "Held3", "Held4"] as const;
export type FamilyPerson = (typeof PEOPLE)[number];

export function setupUrl(tokens: { family: string; admin: string } = { family: familyToken, admin: adminToken }): string {
  return `/setup#v=1&t=${encodeURIComponent(tokens.family)}&a=${encodeURIComponent(tokens.admin)}`;
}

export function joinUrl(token: string = familyToken): string {
  return `/join#v=1&t=${encodeURIComponent(token)}`;
}

export function authHeader(token: string): { authorization: string } {
  return { authorization: `Bearer ${token}` };
}

export function resetFamilyDb(): void {
  execFileSync(process.execPath, [WRANGLER_JS, "d1", "migrations", "apply", "califit", "--local", "--persist-to", ".wrangler/e2e"], {
    cwd: RELAY,
    stdio: "pipe",
  });
  execFileSync(
    process.execPath,
    [
      WRANGLER_JS,
      "d1",
      "execute",
      "califit",
      "--local",
      "--persist-to",
      ".wrangler/e2e",
      "--json",
      "--command",
      "DELETE FROM events; DELETE FROM devices; DELETE FROM profiles; DELETE FROM family; DELETE FROM meta;",
    ],
    { cwd: RELAY, stdio: "pipe" },
  );
}

export async function readFamilyToken(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("califit", 4);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("idb"));
    });
    const value = await new Promise<string>((resolve, reject) => {
      const tx = db.transaction("tokens", "readonly");
      const request = tx.objectStore("tokens").get("family_token");
      request.onsuccess = () => resolve(String(request.result ?? ""));
      request.onerror = () => reject(request.error ?? new Error("read"));
    });
    db.close();
    return value;
  });
}

export async function expectHeld1Home(page: Page, timeout = 20_000): Promise<void> {
  const { passHero } = await import("./pass-hero");
  await passHero(page);
  await page.getByTestId("top-menu").click({ timeout });
  await expect(page.getByTestId("menu-share")).toBeVisible({ timeout });
  await page.getByTestId("top-menu").click();
  await expect(page.getByTestId("menu-share")).toHaveCount(0);
}

export async function logExercise(page: Page, tile: string, amount: string): Promise<void> {
  const { finishReward } = await import("./finish-reward");
  await page.getByTestId("nav-capture").click();
  await page.getByTestId(tile).click();
  await page.getByTestId("amount").fill(amount);
  await page.getByTestId("done").click();
  await finishReward(page);
}

export async function deviceId(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("califit", 4);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("idb"));
    });
    const value = await new Promise<string>((resolve, reject) => {
      const tx = db.transaction("meta", "readonly");
      const request = tx.objectStore("meta").get("deviceId");
      request.onsuccess = () => resolve(String(request.result));
      request.onerror = () => reject(request.error ?? new Error("read"));
    });
    db.close();
    return value;
  });
}

export async function clearFamilyToken(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("califit", 4);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("idb"));
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("tokens", "readwrite");
      tx.objectStore("tokens").delete("family_token");
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("token"));
    });
    db.close();
  });
}

export async function rejoinWithNewCode(page: Page, person: FamilyPerson, newToken: string): Promise<void> {
  const fragment = `v=1&t=${encodeURIComponent(newToken)}`;
  const deviceBefore = await deviceId(page);
  await page.evaluate((value) => {
    location.hash = value;
  }, fragment);
  await expect
    .poll(async () => page.evaluate(() => location.hash), { timeout: 10_000 })
    .toBe("");
  await expect(page.getByRole("heading", { name: "Wer bist du?" })).toBeVisible({ timeout: 30_000 });
  await page.getByTestId(`person-${person}`).click();
  const { passHero } = await import("./pass-hero");
  await passHero(page);
  await expect(page.locator(".hero")).toHaveAttribute("data-person", person, { timeout: 15_000 });
  await expectSync(page, "synchron", 30_000);
  const deviceAfter = await deviceId(page);
  expect(deviceAfter).not.toBe(deviceBefore);
  expect(deviceAfter.length).toBe(26);
}

export type PersonStats = { readonly xp: string; readonly level: string };
export type BoardTable = Record<FamilyPerson, string>;

export async function readPersonStats(page: Page): Promise<PersonStats> {
  return {
    xp: (await page.getByTestId("xp-next").innerText()).trim(),
    level: (await page.getByTestId("chip-level").innerText()).trim(),
  };
}

export async function readBoardTable(page: Page): Promise<BoardTable> {
  await page.getByTestId("nav-board").click();
  const table = {} as BoardTable;
  for (const person of PEOPLE) {
    table[person] = (await page.getByTestId(`board-${person}`).innerText()).trim();
  }
  return table;
}

export async function readLocalEventIds(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("califit", 4);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("idb"));
    });
    const rows = await new Promise<{ id: string; body: string }[]>((resolve, reject) => {
      const tx = db.transaction("events", "readonly");
      const request = tx.objectStore("events").getAll();
      request.onsuccess = () => resolve(request.result as { id: string; body: string }[]);
      request.onerror = () => reject(request.error ?? new Error("read"));
    });
    db.close();
  const ids: string[] = [];
    for (const row of rows) {
      if (typeof row.id === "string" && row.id.length > 0) {
        ids.push(row.id);
      }
    }
    return ids.sort();
  });
}

export async function serverEventIds(request: APIRequestContext, token: string): Promise<string[]> {
  const response = await request.get("/v1/events?since=0&limit=1000", { headers: authHeader(token) });
  if (response.status() !== 200) {
    throw new Error(`events ${response.status()}`);
  }
  const body = (await response.json()) as { events: { id: string }[] };
  return body.events.map((event) => event.id).sort();
}

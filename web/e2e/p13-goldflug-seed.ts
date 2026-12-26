import type { Page } from "@playwright/test";
import { canonicalEventJson } from "../src/engine";
import { missionEvent } from "../src/ui/journal";
import { passHero } from "./pass-hero";
import { expect } from "./pixel8-fixture";

export const PORTRAIT = [
  { width: 412, height: 915 },
  { width: 412, height: 892 },
  { width: 360, height: 640 },
] as const;

export async function openBag(page: Page, size: { width: number; height: number }): Promise<{ before: number; added: number }> {
  await page.setViewportSize(size);
  await page.goto("/");
  await page.evaluate(async () => {
    await new Promise<void>((done) => {
      const request = indexedDB.deleteDatabase("califit");
      request.onsuccess = () => done();
      request.onerror = () => done();
      request.onblocked = () => done();
    });
    localStorage.clear();
  });
  await page.reload();
  await page.getByTestId("person-Held2").click();
  await passHero(page);
  const start = Date.now() - 168 * 3_600_000;
  const events = Array.from({ length: 12 }, (_, index) =>
    missionEvent({
      personId: "Held2",
      deviceId: "01MEMBMEMBMEMBMEMBMEMBMEMB",
      nowMs: start + index * 1_000,
      stage: index + 1,
      won: true,
      durationS: 20,
      goldDelta: 10,
      keyUsed: false,
    }),
  );
  await page.evaluate(async (stored) => {
    await new Promise<void>((ok, reject) => {
      const request = indexedDB.open("califit", 4);
      request.onerror = () => reject(request.error ?? new Error("open"));
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("events", "readwrite");
        for (const row of stored) {
          tx.objectStore("events").put(row);
        }
        tx.oncomplete = () => {
          db.close();
          ok();
        };
      };
    });
  }, events.map((event) => ({ id: event.id, body: canonicalEventJson(event) })));
  await page.reload();
  await passHero(page);
  await page.getByTestId("nav-quests").click();
  const pouch = page.getByTestId("mission-pouch");
  await expect(pouch).toHaveAttribute("data-state", "ready");
  const added = Number((await pouch.innerText()).replace(/\D/g, ""));
  const before = Number((await page.getByTestId("mission-gold").innerText()).replace(/\D/g, ""));
  return { before, added };
}

export async function countIdle(page: Page): Promise<number> {
  return page.evaluate(() => {
    return new Promise<number>((ok, reject) => {
      const request = indexedDB.open("califit", 4);
      request.onerror = () => reject(request.error ?? new Error("open"));
      request.onsuccess = () => {
        const db = request.result;
        const all = db.transaction("events", "readonly").objectStore("events").getAll();
        all.onsuccess = () => {
          const rows = all.result as { body: string }[];
          db.close();
          ok(rows.filter((row) => row.body.includes("IdleCollected")).length);
        };
      };
    });
  });
}

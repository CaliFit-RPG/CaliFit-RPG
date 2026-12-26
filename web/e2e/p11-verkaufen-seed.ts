import type { Page } from "@playwright/test";
import { canonicalEventJson, newUlid, type GameEvent } from "../src/engine";
import { itemEvent, missionEvent, welcomeEvent } from "../src/ui/journal";
import { deviceId } from "./family-helpers";
import { passHero } from "./pass-hero";
import { expect } from "./pixel8-fixture";

export const NOW = Date.parse("2026-11-21T08:00:00Z");
export const PORTRAIT = [
  { width: 412, height: 915 },
  { width: 412, height: 892 },
  { width: 360, height: 640 },
] as const;

const QUALITIES = [0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3] as const;
export const PIECES = QUALITIES.map((quality, index) => ({ id: newUlid(NOW + 1 + index), quality }));
export const WORN = { id: newUlid(NOW + 50), quality: 0 as const };
export const TROPHY = { id: newUlid(NOW + 51), quality: 4 as const, uniqueId: "laubwacht" };

export async function openGear(page: Page, size: { width: number; height: number }, top = 60): Promise<void> {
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
  const mine = await deviceId(page);
  const stored = rows(mine, top).map((event) => ({ id: event.id, body: canonicalEventJson(event) }));
  await page.evaluate((seed) => {
    return new Promise<void>((ok, reject) => {
      const request = indexedDB.open("califit", 4);
      request.onerror = () => reject(request.error ?? new Error("open"));
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("events", "readwrite");
        for (const row of seed) {
          tx.objectStore("events").put(row);
        }
        tx.oncomplete = () => {
          db.close();
          ok();
        };
        tx.onerror = () => reject(tx.error ?? new Error("seed"));
      };
    });
  }, stored);
  await page.reload();
  await passHero(page);
  await page.getByTestId("nav-gear").click();
  await expect(page.getByTestId("gear-screen")).toBeVisible();
}

export function rows(device: string, top = 60): GameEvent[] {
  const found = [...PIECES, WORN, TROPHY];
  return [
    welcomeEvent({ personId: "Held2", deviceId: device, nowMs: NOW }),
    ...[0, 1].map((half) =>
      missionEvent({
        personId: "Held2",
        deviceId: device,
        nowMs: NOW + 100 + half,
        stage: top - 2 + half,
        won: true,
        durationS: 20,
        goldDelta: 10,
        keyUsed: true,
        loot: found.slice(half * 7, half * 7 + 7).map((piece) => ({
          itemId: piece.id,
          slot: "ring" as const,
          ilvl: 1,
          quality: piece.quality,
          uniqueId: "uniqueId" in piece ? piece.uniqueId : undefined,
          bonus: { life: 4 },
        })),
      }),
    ),
    itemEvent({ personId: "Held2", deviceId: device, nowMs: NOW + 130, itemId: WORN.id, slot: "ring1" }),
  ];
}

export async function countSold(page: Page): Promise<number> {
  return page.evaluate(() => {
    return new Promise<number>((ok, reject) => {
      const request = indexedDB.open("califit", 4);
      request.onerror = () => reject(request.error ?? new Error("open"));
      request.onsuccess = () => {
        const db = request.result;
        const all = db.transaction("events", "readonly").objectStore("events").getAll();
        all.onsuccess = () => {
          const stored = all.result as { body: string }[];
          db.close();
          ok(stored.filter((row) => row.body.includes('"ItemSold"')).length);
        };
      };
    });
  });
}

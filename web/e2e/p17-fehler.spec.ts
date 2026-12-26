import type { Page } from "@playwright/test";
import { canonicalEventJson, newUlid } from "../src/engine";
import { itemEvent, missionEvent } from "../src/ui/journal";
import { deviceId } from "./family-helpers";
import { passHero } from "./pass-hero";
import { expect, test } from "./pixel8-fixture";

/** 412×892 steht in der Karte, gleiche Breite wie 915. */
const GEAR = [
  { width: 412, height: 915 },
  { width: 412, height: 892 },
  { width: 360, height: 640 },
] as const;

const WEAPON_A = newUlid(1_700_000_010_000);
const WEAPON_B = newUlid(1_700_000_010_001);
const RING = newUlid(1_700_000_010_002);

for (const size of GEAR) {
  const label = `${size.width}×${size.height}`;

  test(`getragene Waffe und Ring bleiben ${label}`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize(size);
    await begin(page);
    await seedLoot(page, false);
    await page.reload();
    await passHero(page);
    await page.getByTestId("nav-gear").click();

    await page.getByTestId(`gear-item-${WEAPON_A}`).click();
    await page.getByRole("button", { name: "Anlegen" }).click();
    await expect(page.getByTestId("gear-slot-waffe")).toHaveClass(/is-worn/);
    await page.getByTestId("gear-slot-waffe").click();
    await expect(page.getByRole("button", { name: "Anlegen" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("gear-slot-waffe")).toHaveClass(/is-worn/);

    await page.getByTestId(`gear-item-${WEAPON_B}`).click();
    await page.getByRole("button", { name: "Anlegen" }).click();
    await expect(page.getByTestId("gear-slot-nebenhand")).toHaveClass(/is-worn/);
    await expect(page.getByTestId("gear-slot-waffe")).toHaveClass(/is-worn/);

    await page.getByTestId(`gear-item-${RING}`).click();
    await page.getByRole("button", { name: "Anlegen" }).click();
    await page.getByTestId("gear-slot-ring1").click();
    await expect(page.getByRole("button", { name: "Anlegen" })).toHaveCount(0);
  });

  test(`Waffe aus der Hand zurück in den Waffenplatz ${label}`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize(size);
    await begin(page);
    await seedLoot(page, true);
    await page.reload();
    await passHero(page);
    await page.getByTestId("nav-gear").click();
    const before = await eventIds(page);
    await expect(page.getByTestId("gear-slot-waffe")).not.toHaveClass(/is-worn/);
    await expect(page.getByTestId("gear-slot-nebenhand")).toHaveClass(/is-worn/);
    await page.getByTestId("gear-slot-nebenhand").click();
    await page.getByRole("button", { name: "Anlegen" }).click({ timeout: 15_000 });
    await expect(page.getByTestId("gear-slot-waffe")).toHaveClass(/is-worn/);
    await expect(page.getByTestId("gear-slot-nebenhand")).not.toHaveClass(/is-worn/);
    const added = (await readEvents(page)).filter((event) => !before.has(event.id));
    expect(added.map((event) => event.type)).toEqual(["ItemEquipped"]);
  });
}

test("roter Punkt nur bei einem neuen Grund", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 412, height: 915 });
  await begin(page);
  await seedGoldSteps(page, [150, 150, 150]);
  await page.reload();
  await passHero(page);
  await expect(page.getByTestId("nav-skills-dot")).toBeVisible();
  await page.getByTestId("nav-skills").click();
  await expect(page.getByTestId("nav-skills-dot")).toHaveCount(0);
  await page.getByTestId("skill-back").click();
  await expect(page.getByTestId("nav-skills-dot")).toHaveCount(0);
  await page.reload();
  await passHero(page);
  await expect(page.getByTestId("nav-skills-dot")).toHaveCount(0);

  await seedGoldSteps(page, [100], 4);
  await page.reload();
  await passHero(page);
  await expect(page.getByTestId("nav-skills-dot")).toBeVisible();
  await page.getByTestId("nav-skills").click();
  await page.getByTestId("skill-card-spurt").click();
  await page.getByRole("button", { name: "Kaufen" }).click();
  await expect(page.getByRole("button", { name: "Einlegen" })).toBeVisible();
  await expect(page.getByTestId("nav-skills-dot")).toBeVisible();
});

test("Idle-Szene ab 600 px, darunter kein Schlag", async ({ page }) => {
  test.setTimeout(90_000);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await begin(page);
  await page.getByTestId("nav-quests").click();
  await expect(page.getByTestId("mission-go")).toBeVisible();

  for (const size of [
    { width: 412, height: 639 },
    { width: 360, height: 600 },
  ] as const) {
    await page.setViewportSize(size);
    expect(await boxHeight(page, ".idle-bg"), `${size.width}×${size.height} Hintergrund`).toBeGreaterThan(60);
    expect(await boxHeight(page, ".idle-foe"), `${size.width}×${size.height} Monster`).toBeGreaterThan(60);
  }

  await page.setViewportSize({ width: 412, height: 560 });
  await expect(page.locator(".mission-scene.idle .mission-hero")).toHaveCSS("animation-name", "none");

  for (const size of [
    { width: 412, height: 915 },
    { width: 360, height: 640 },
  ] as const) {
    await page.setViewportSize(size);
    expect(await boxHeight(page, ".idle-bg"), `${size.width}×${size.height}`).toBeGreaterThan(60);
    await expect(page.locator(".mission-scene.idle .mission-hero")).toHaveCSS("animation-name", "idle-hero");
  }
});

async function boxHeight(page: Page, selector: string): Promise<number> {
  const box = await page.locator(selector).boundingBox();
  return box?.height ?? 0;
}

async function begin(page: Page): Promise<void> {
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
  await expect(page.getByRole("heading", { name: "Wer bist du?" })).toBeVisible();
  await page.getByTestId("person-Held1").click();
  await passHero(page);
}

async function seedLoot(page: Page, parked: boolean): Promise<void> {
  const mine = await deviceId(page);
  const now = Date.parse("2026-11-21T08:00:00Z");
  const found = missionEvent({
    personId: "Held1",
    deviceId: mine,
    nowMs: now,
    stage: 1,
    won: true,
    durationS: 1,
    goldDelta: 0,
    keyUsed: false,
    missionId: "welcome",
    loot: [
      { itemId: WEAPON_A, slot: "waffe", ilvl: 1, quality: 0, bonus: { dmg: 20 } },
      { itemId: WEAPON_B, slot: "waffe", ilvl: 1, quality: 0, bonus: { dmg: 11 } },
      { itemId: RING, slot: "ring", ilvl: 1, quality: 0, bonus: { dmg: 8 } },
    ],
  });
  const rows = [{ id: found.id, body: canonicalEventJson(found) }];
  if (parked) {
    const equipped = itemEvent({ personId: "Held1", deviceId: mine, nowMs: now + 1, itemId: WEAPON_A, slot: "nebenhand" });
    rows.push({ id: equipped.id, body: canonicalEventJson(equipped) });
  }
  await writeRows(page, rows);
}

async function seedGoldSteps(page: Page, amounts: readonly number[], firstStage = 1): Promise<void> {
  const mine = await deviceId(page);
  const start = Date.parse("2026-11-21T08:00:00Z");
  const rows = amounts.map((gold, index) => {
    const stage = firstStage + index;
    const event = missionEvent({
      personId: "Held1",
      deviceId: mine,
      nowMs: start + stage * 1000,
      stage,
      won: true,
      durationS: 10,
      goldDelta: gold,
      keyUsed: false,
      loot: [],
    });
    return { id: event.id, body: canonicalEventJson(event) };
  });
  await writeRows(page, rows);
}

async function writeRows(page: Page, rows: { id: string; body: string }[]): Promise<void> {
  await page.evaluate((stored) => {
    return new Promise<void>((ok, reject) => {
      const request = indexedDB.open("califit", 4);
      request.onerror = () => reject(request.error ?? new Error("open"));
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction(["events", "meta"], "readwrite");
        tx.objectStore("meta").put("Held1", "personId");
        for (const row of stored) {
          tx.objectStore("events").put(row);
        }
        tx.oncomplete = () => {
          db.close();
          ok();
        };
        tx.onerror = () => reject(tx.error ?? new Error("seed"));
      };
    });
  }, rows);
}

async function eventIds(page: Page): Promise<Set<string>> {
  const events = await readEvents(page);
  return new Set(events.map((event) => event.id));
}

async function readEvents(page: Page): Promise<{ id: string; type: string }[]> {
  const bodies = await page.evaluate(() => {
    return new Promise<string[]>((ok, reject) => {
      const request = indexedDB.open("califit", 4);
      request.onerror = () => reject(request.error ?? new Error("open"));
      request.onsuccess = () => {
        const db = request.result;
        const all = db.transaction("events").objectStore("events").getAll();
        all.onsuccess = () => {
          db.close();
          ok((all.result as { body: string }[]).map((row) => row.body));
        };
        all.onerror = () => reject(all.error ?? new Error("read"));
      };
    });
  });
  return bodies.map((body) => {
    const event = JSON.parse(body) as { id: string; type?: string; payload?: { type?: string } };
    return { id: event.id, type: event.type ?? event.payload?.type ?? "" };
  });
}

import type { Page } from "@playwright/test";
import { canonicalEventJson } from "../src/engine";
import { charmAwardedEvent, exerciseEvent } from "../src/ui/journal";
import { passHero } from "./pass-hero";
import { expect, test } from "./pixel8-fixture";

const VIEWS = [
  { width: 412, height: 915 },
  { width: 412, height: 892 },
] as const;

test("SilvesterEventModal und CharmBoxModal öffnen sauber auf beiden Portrait-Größen", async ({ page }) => {
  test.setTimeout(120_000);

  for (const view of VIEWS) {
    await page.setViewportSize(view);
    await page.clock.install({ time: new Date("2027-01-01T10:00:00+01:00") });
    await freshWho(page);
    await page.getByTestId("person-Held1").click();
    await passHero(page);

    const mine = await page.evaluate(() => localStorage.getItem("califit.deviceId") ?? "01ARZ3NDEKTSV4RRFFQ69G5FAV");
    const ex = exerciseEvent({
      personId: "Held1",
      deviceId: mine,
      exercise: "PUSHUP",
      amount: 20,
      localDate: "2026-12-31",
      nowMs: Date.parse("2026-12-31T12:00:00Z"),
    });
    const charmEv = charmAwardedEvent({
      personId: "Held1",
      deviceId: mine,
      charmId: "kleeblatt",
      source: "silvester-2026",
      year: 2027,
      nowMs: Date.parse("2027-01-01T08:00:00Z"),
    });
    await seedEvents(page, [ex, charmEv]);
    await page.reload();
    await passHero(page);

    await page.getByTestId("nav-quests").click();
    await expect(page.getByTestId("silvester-event-banner")).toBeVisible();
    await page.getByTestId("silvester-event-banner").click();
    await expect(page.getByTestId("silvester-event-modal")).toBeVisible();
    await page.getByTestId("silv-tab-review").click();
    await expect(page.getByTestId("silv-review-card-0")).toBeVisible();
    await page.getByTestId("silv-tab-fireworks").click();
    await expect(page.getByTestId("silv-pane-fireworks")).toBeVisible();
    await page.getByRole("button", { name: "Schließen" }).click();

    await page.getByTestId("nav-gear").click();
    await expect(page.getByTestId("gear-charm-medallion")).toBeVisible();
    await page.getByTestId("gear-charm-medallion").click();
    await expect(page.getByTestId("charm-box-modal")).toBeVisible();
    await page.getByRole("button", { name: "Schließen" }).click();
  }
});

async function freshWho(page: Page): Promise<void> {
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
}

async function seedEvents(page: Page, events: readonly ReturnType<typeof exerciseEvent>[]): Promise<void> {
  const rows = events.map((e) => ({ id: e.id, body: canonicalEventJson(e) }));
  await page.evaluate((storedRows) => {
    return new Promise<void>((ok, reject) => {
      const request = indexedDB.open("califit", 4);
      request.onerror = () => reject(request.error ?? new Error("open"));
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("events", "readwrite");
        for (const row of storedRows) {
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

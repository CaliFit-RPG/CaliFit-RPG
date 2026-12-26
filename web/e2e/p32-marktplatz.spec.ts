import type { Page } from "@playwright/test";
import { canonicalEventJson, newUlid, type GameEvent } from "../src/engine";
import { itemNpcSaleGold, marketPrice } from "../src/game/market";
import { lookEvent, marketListedEvent, missionEvent } from "../src/ui/journal";
import { passHero } from "./pass-hero";
import { expect, test } from "./pixel8-fixture";

const VIEWS = [
  { width: 412, height: 915 },
  { width: 412, height: 892 },
] as const;

const DEFAULT_LOOK = {
  sex: "m" as const,
  hair: 0,
  hairColor: 0,
  eyeColor: 0,
  top: 0,
  pants: 0,
  shoes: 0,
};

test("Familien-Marktplatz & Unique-NPC-Verkauf funktionieren auf beiden Portrait-Größen", async ({ page }) => {
  test.setTimeout(120_000);

  for (const view of VIEWS) {
    await page.setViewportSize(view);
    await freshWho(page);
    await page.getByTestId("person-Held1").click();
    await passHero(page);

    const mine = await page.evaluate(() => localStorage.getItem("califit.deviceId") ?? "01ARZ3NDEKTSV4RRFFQ69G5FAV");
    const baseMs = Date.parse("2026-12-10T09:00:00Z");
    const blueSword = {
      itemId: newUlid(baseMs + 10),
      slot: "waffe" as const,
      ilvl: 10,
      quality: 2 as const,
      bonus: { dmg: 6, critChance: 3 },
    };
    const donnerkeil = {
      itemId: newUlid(baseMs + 11),
      slot: "waffe" as const,
      ilvl: 10,
      quality: 5 as const,
      uniqueId: "donnerkeil",
      bonus: { dmg: 9, critDmg: 10 },
    };
    const bluePrice = marketPrice(blueSword)!;
    const uniqueNpcGold = itemNpcSaleGold(donnerkeil)!;

    await seedEvents(page, [
      lookEvent({ personId: "Held3", deviceId: mine, nowMs: baseMs, choice: DEFAULT_LOOK }),
      missionEvent({
        personId: "Held1",
        deviceId: mine,
        nowMs: baseMs + 100,
        stage: 1,
        won: true,
        durationS: 20,
        goldDelta: 100,
        keyUsed: true,
        loot: [blueSword, donnerkeil],
      }),
      missionEvent({
        personId: "Held3",
        deviceId: mine,
        nowMs: baseMs + 200,
        stage: 10,
        won: true,
        durationS: 20,
        goldDelta: 250,
        keyUsed: false,
        loot: [],
      }),
    ]);
    await page.reload();
    await passHero(page);

    // 1. Held1 stellt blaues Schwert auf den Markt
    await page.getByTestId("nav-gear").click();
    await expect(page.getByTestId(`gear-item-${blueSword.itemId}`)).toBeVisible();
    await page.getByTestId(`gear-item-${blueSword.itemId}`).click();
    await expect(page.getByTestId("gear-market-list")).toBeVisible();
    await page.getByTestId("gear-market-list").click();
    await expect(page.getByTestId("gear-market-list-hint")).toBeVisible();
    await page.getByTestId("gear-market-list-yes").click();
    await expect(page.getByTestId(`gear-item-${blueSword.itemId}`)).toHaveCount(0);

    await page.getByTestId("gear-bag-tab-market").click();
    await expect(page.getByTestId("market-panel")).toBeVisible();
    await expect(page.getByTestId("market-filter-Held1")).toBeVisible();

    // 2. Wechsel zu Held3 -> Markt filtern -> Kaufen -> Gold 1:1 prüfen
    await page.getByTestId("top-menu").click();
    await page.getByTestId("menu-profile").click();
    await page.getByTestId("person-Held3").click();
    await passHero(page);

    await page.getByTestId("nav-gear").click();
    await expect(page.getByTestId("market-tab-dot")).toBeVisible();
    await page.getByTestId("gear-bag-tab-market").click();
    await page.getByTestId("market-filter-Held1").click();
    const listingTile = page.locator('[data-testid^="market-listing-"]').first();
    await expect(listingTile).toBeVisible();
    await listingTile.click();
    await expect(page.getByTestId("market-detail-seller")).toContainText("Held1");
    await page.getByTestId("market-buy-btn").click();
    await page.getByTestId("market-buy-yes").click();
    await expect(page.getByTestId("header-gold")).toContainText(String(250 - bluePrice));
    await page.getByTestId("gear-bag-tab-bag").click();
    await expect(page.getByTestId(`gear-item-${blueSword.itemId}`)).toBeVisible();

    // 3. Zurück zu Held1 -> Verkaufs-Banner sehen & wegklicken -> Unique mit Warnung an NPC verkaufen
    await page.getByTestId("top-menu").click();
    await page.getByTestId("menu-profile").click();
    await page.getByTestId("person-Held1").click();
    await passHero(page);

    await page.getByTestId("nav-gear").click();
    await expect(page.getByTestId("header-gold")).toContainText(String(100 + bluePrice));
    await page.getByTestId("gear-bag-tab-market").click();
    await expect(page.getByTestId("market-sales-banner")).toContainText("Held3");
    await page.getByTestId("market-sales-dismiss").click();
    await expect(page.getByTestId("market-sales-banner")).toHaveCount(0);
    await expect(page.getByTestId("market-empty")).toBeVisible();

    await page.getByTestId("gear-bag-tab-bag").click();
    await page.getByTestId(`gear-item-${donnerkeil.itemId}`).click();
    await page.getByTestId("gear-sell").click();
    await expect(page.getByTestId("gear-unique-sell-warn")).toBeVisible();
    await expect(page.getByTestId("gear-sell")).toHaveText("Wirklich?");
    await page.getByTestId("gear-sell").click();
    await expect(page.getByTestId(`gear-item-${donnerkeil.itemId}`)).toHaveCount(0);
    await expect(page.getByTestId("header-gold")).toContainText(String(100 + bluePrice + uniqueNpcGold));
  }
});

test("Marktplatz deckt Rücknahme (Unlist), Zu-wenig-Gold und 10/10-Limit sauber ab", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await freshWho(page);
  await page.getByTestId("person-Held1").click();
  await passHero(page);

  const mine = await page.evaluate(() => localStorage.getItem("califit.deviceId") ?? "01ARZ3NDEKTSV4RRFFQ69G5FAV");
  const baseMs = Date.parse("2026-12-11T09:00:00Z");
  const elevenItems = Array.from({ length: 11 }, (_, idx) => {
    const quality: 0 | 1 | 2 = idx === 0 ? 0 : idx === 1 || idx === 10 ? 1 : 2;
    const bonus: Record<string, number> =
      quality === 0 ? { dmg: 3 } : quality === 1 ? { dmg: 4, critChance: 2 } : { dmg: 6, critChance: 3 };
    return {
      itemId: newUlid(baseMs + idx + 1),
      slot: "waffe" as const,
      ilvl: 10,
      quality,
      bonus,
    };
  });
  const greyItem = elevenItems[0];
  const greenExtra = elevenItems[10];
  const listingIds = Array.from({ length: 10 }, (_, idx) => newUlid(baseMs + 500 + idx));
  const listings = elevenItems.slice(0, 10).map((item, idx) =>
    marketListedEvent({
      personId: "Held1",
      deviceId: mine,
      nowMs: baseMs + 200 + idx,
      listingId: listingIds[idx],
      item,
      price: marketPrice(item)!,
    }),
  );

  await seedEvents(page, [
    missionEvent({
      personId: "Held1",
      deviceId: mine,
      nowMs: baseMs + 50,
      stage: 1,
      won: true,
      durationS: 20,
      goldDelta: 50,
      keyUsed: true,
      loot: elevenItems,
    }),
    missionEvent({
      personId: "Held3",
      deviceId: mine,
      nowMs: baseMs + 60,
      stage: 1,
      won: true,
      durationS: 20,
      goldDelta: 10,
      keyUsed: false,
      loot: [],
    }),
    ...listings,
  ]);
  await page.reload();
  await passHero(page);

  // 1. 10/10 Limit zählt auch Grau/Grün + Unlist mit "Zurück" & Bestätigung
  await page.getByTestId("nav-gear").click();
  await page.getByTestId(`gear-item-${greenExtra.itemId}`).click();
  await expect(page.getByTestId("gear-market-full")).toContainText("Markt voll (10/10)");
  await page.getByRole("button", { name: "Schließen" }).click();

  await page.getByTestId("gear-bag-tab-market").click();
  const greyTile = page.getByTestId(`market-listing-${listingIds[0]}`);
  await greyTile.click();
  await page.getByTestId("market-unlist-btn").click();
  await page.getByTestId("market-unlist-no").click();
  await expect(page.getByTestId("market-unlist-btn")).toBeVisible();
  await page.getByTestId("market-unlist-btn").click();
  await page.getByTestId("market-unlist-yes").click();
  await expect(page.locator('[data-testid^="market-listing-"]')).toHaveCount(9);

  // 2. Zurückgenommenes graues Item ist wieder im Rucksack und lässt sich gewohnt ans Spiel verkaufen; danach grünes Item listen
  await page.getByTestId("gear-bag-tab-bag").click();
  await expect(page.getByTestId(`gear-item-${greyItem.itemId}`)).toBeVisible();
  await page.getByTestId(`gear-item-${greyItem.itemId}`).click();
  await page.getByTestId("gear-sell").click();
  await expect(page.getByTestId(`gear-item-${greyItem.itemId}`)).toHaveCount(0);
  await expect(page.getByTestId("header-gold")).toContainText(String(50 + itemNpcSaleGold(greyItem)!));

  await page.getByTestId(`gear-item-${greenExtra.itemId}`).click();
  await expect(page.getByTestId("gear-market-list")).toBeVisible();
  await page.getByTestId("gear-market-list").click();
  await page.getByTestId("gear-market-list-yes").click();
  await expect(page.getByTestId(`gear-item-${greenExtra.itemId}`)).toHaveCount(0);

  // 3. Held3 mit nur 10 Gold sieht deaktivierten Kaufen-Button mit Fehlbetrag
  await page.getByTestId("top-menu").click();
  await page.getByTestId("menu-profile").click();
  await page.getByTestId("person-Held3").click();
  await passHero(page);

  await page.getByTestId("nav-gear").click();
  await page.getByTestId("gear-bag-tab-market").click();
  await page.locator('[data-testid^="market-listing-"]').first().click();
  await expect(page.getByTestId("market-buy-btn")).toBeDisabled();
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

async function seedEvents(page: Page, events: readonly GameEvent[]): Promise<void> {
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

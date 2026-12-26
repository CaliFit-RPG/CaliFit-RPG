import { passHero } from "./pass-hero";
import { expectSync } from "./abgleich";
import { expect, test, pixel8Context } from "./pixel8-fixture";
import { APP_VERSION } from "../src/ui/theme";
import {
  authHeader,
  deviceId,
  familyToken,
  joinUrl,
  logExercise,
  readLocalEventIds,
  resetFamilyDb,
  serverEventIds,
  setupUrl,
  expectHeld1Home,
} from "./family-helpers";

test.beforeEach(() => {
  resetFamilyDb();
});

test("reset for everyone clears the other three phones without a new scan", async ({ page, browser, request }) => {
  test.setTimeout(180_000);
  await page.goto(setupUrl());
  await expectHeld1Home(page);
  await logExercise(page, "tile-PUSHUP", "3");
  await expectSync(page, "synchron", 20_000);

  const peers = [];
  for (const person of ["Held2", "Held3", "Held4"] as const) {
    const context = await browser.newContext(pixel8Context);
    const peer = await context.newPage();
    await peer.goto(joinUrl());
    await peer.getByTestId(`person-${person}`).click();
    await passHero(peer);
    await expect(peer.locator(".hero")).toHaveAttribute("data-person", person);
    await logExercise(peer, "tile-SQUAT", "4");
    await expectSync(peer, "synchron", 20_000);
    peers.push(peer);
  }

  await page.getByTestId("top-menu").click();
  await page.getByTestId("menu-reset").click();
  await page.getByTestId("reset-all").click();
  await page.getByTestId("reset-word").fill("ZURÜCKSETZEN");
  await page.getByTestId("reset-confirm").click();
  await expect(page.getByTestId("reset-notice")).toContainText("Held1 hat die Daten zurückgesetzt", { timeout: 20_000 });
  expect(await readLocalEventIds(page)).toEqual([]);

  for (const peer of peers) {
    await peer.reload();
    await expect(peer.getByTestId("reset-notice")).toContainText("Held1 hat die Daten zurückgesetzt", { timeout: 20_000 });
    await expect(peer.getByTestId("hero-screen")).toBeVisible();
    expect(await readLocalEventIds(peer)).toEqual([]);
  }

  await page.getByTestId("reset-notice-ok").click();
  await passHero(page);
  await logExercise(page, "tile-PUSHUP", "6");
  await expectSync(page, "synchron", 20_000);
  const server = await serverEventIds(request, familyToken);
  for (const peer of peers) {
    await peer.reload();
    await expect.poll(async () => readLocalEventIds(peer), { timeout: 20_000 }).toEqual(server);
  }
  expect(await readLocalEventIds(page)).toEqual(server);
});

test("person reset clears only that person", async ({ page, browser, request }) => {
  test.setTimeout(120_000);
  await page.goto(setupUrl());
  await expectHeld1Home(page);
  await logExercise(page, "tile-PUSHUP", "2");
  await expect.poll(async () => readLocalEventIds(page), { timeout: 20_000 }).toHaveLength(2);
  const held1Ids = await readLocalEventIds(page);

  const context = await browser.newContext(pixel8Context);
  const held3 = await context.newPage();
  await held3.goto(joinUrl());
  await held3.getByTestId("person-Held3").click();
  await passHero(held3);
  await logExercise(held3, "tile-SITUP", "7");
  await expect.poll(async () => serverEventIds(request, familyToken), { timeout: 20_000 }).toHaveLength(3);

  await page.getByTestId("top-menu").click();
  await page.getByTestId("menu-reset").click();
  await page.getByTestId("reset-Held3").click();
  await page.getByTestId("reset-word").fill("ZURÜCKSETZEN");
  await page.getByTestId("reset-confirm").click();
  await expect(page.getByTestId("reset-notice")).toContainText("Held3", { timeout: 20_000 });
  expect(await readLocalEventIds(page)).toEqual(held1Ids);

  await held3.reload();
  await expect(held3.getByTestId("reset-notice")).toContainText("Held3", { timeout: 20_000 });
  expect(await readLocalEventIds(held3)).toEqual(held1Ids);
  await passHero(held3);
  await expect(held3.locator(".hero")).toHaveAttribute("data-person", "Held3");
});

test("offline unsent entries are dropped across a reset", async ({ page, browser }) => {
  test.setTimeout(120_000);
  await page.goto(setupUrl());
  await expectHeld1Home(page);
  await expectSync(page, "synchron", 20_000);
  const context = await browser.newContext(pixel8Context);
  const held2 = await context.newPage();
  await held2.goto(joinUrl());
  await held2.getByTestId("person-Held2").click();
  await passHero(held2);
  await expectSync(held2, "synchron", 20_000);
  await held2.context().setOffline(true);
  await logExercise(held2, "tile-PLANK", "1:00");
  await expectSync(held2, "offline, 1 ungesendet");
  const unsent = await readLocalEventIds(held2);
  expect(unsent).toHaveLength(2);

  await page.getByTestId("top-menu").click();
  await page.getByTestId("menu-reset").click();
  await page.getByTestId("reset-all").click();
  await page.getByTestId("reset-word").fill("ZURÜCKSETZEN");
  await page.getByTestId("reset-confirm").click();
  await expect(page.getByTestId("reset-notice")).toContainText("Held1 hat die Daten zurückgesetzt", { timeout: 20_000 });

  await held2.context().setOffline(false);
  await held2.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(held2.getByTestId("reset-notice")).toContainText("Held1 hat die Daten zurückgesetzt", { timeout: 20_000 });
  expect(await readLocalEventIds(held2)).toEqual([]);
  await held2.getByTestId("nav-character").click();
  await expect(held2.getByTestId("hero-screen")).toHaveCount(0);
  await expect(held2.getByRole("img", { name: "Held2, ruht" })).toBeVisible();
});

test("a fifth family join is allowed and the menu has no device reset", async ({ page, browser, request }) => {
  await page.goto(setupUrl());
  await expectHeld1Home(page);
  const ids = [
    "01MEMBMEMBMEMBMEMBMEMBMEMB",
    "01MEMBMEMBMEMBMEMBMEMBMAMB",
    "01MEMBMEMBMEMBMEMBMEMBMAMC",
    "01MEMBMEMBMEMBMEMBMEMBMAMD",
    "01MEMBMEMBMEMBMEMBMEMBMAME",
  ];
  for (const id of ids) {
    const joined = await request.post("/v1/join", {
      headers: authHeader(familyToken),
      data: { deviceId: id, personId: "Held2" },
    });
    expect(joined.status()).toBe(200);
  }
  const context = await browser.newContext(pixel8Context);
  const held2 = await context.newPage();
  await held2.goto(joinUrl());
  await held2.getByTestId("person-Held2").click();
  await passHero(held2);
  await expect(held2.locator(".hero")).toHaveAttribute("data-person", "Held2", { timeout: 15_000 });
  await held2.getByTestId("top-menu").click();
  await expect(held2.getByTestId("menu-leave")).toHaveCount(0);
  await page.getByTestId("top-menu").click();
  await expect(page.getByTestId("menu-leave")).toHaveCount(0);
  const devices = await request.get("/v1/events?since=0&limit=1", { headers: authHeader(familyToken) });
  expect(devices.status()).toBe(200);
  expect(devices.headers()["califit-epoch"]).toBe("0");
  await context.close();
});

test("reset warns when entries are still unsent", async ({ page }) => {
  await page.goto(setupUrl());
  await expectHeld1Home(page);
  await page.context().setOffline(true);
  await logExercise(page, "tile-PUSHUP", "1");
  await page.getByTestId("top-menu").click();
  await page.getByTestId("menu-reset").click();
  await expect(page.getByTestId("reset-unsent")).toBeVisible();
});

test("offline phone keeps its entries and has no device reset", async ({ page, browser, request }) => {
  test.setTimeout(90_000);
  await page.goto(setupUrl());
  await expectHeld1Home(page);
  const context = await browser.newContext(pixel8Context);
  const held2 = await context.newPage();
  await held2.goto(joinUrl());
  await held2.getByTestId("person-Held2").click();
  await passHero(held2);
  await expect(held2.locator(".hero")).toHaveAttribute("data-person", "Held2", { timeout: 15_000 });
  const kept = await deviceId(held2);
  await held2.context().setOffline(true);
  await logExercise(held2, "tile-PUSHUP", "1");
  const keptIds = await readLocalEventIds(held2);
  expect(keptIds.length).toBeGreaterThan(0);
  await held2.getByTestId("top-menu").click();
  await expect(held2.getByTestId("menu-leave")).toHaveCount(0);
  expect(await readLocalEventIds(held2)).toEqual(keptIds);
  await held2.context().setOffline(false);
  const posted = await request.post("/v1/events", {
    headers: { ...authHeader(familyToken), "content-type": "application/json", "CaliFit-App": APP_VERSION },
    data: {
      events: [
        {
          id: "01ARZ3NDEKTSV4RRFFQ69G5FB6",
          type: "ExerciseLogged",
          personId: "Held2",
          deviceId: kept,
          createdAt: "2026-11-27T08:00:00Z",
          localDate: "2026-11-27",
          schemaVersion: 1,
          payload: { exercise: "PUSHUP", amount: 1 },
        },
      ],
    },
  });
  expect(posted.status()).toBe(200);
});

test("about shows whether storage is persistent", async ({ page }) => {
  await page.goto(setupUrl());
  await expectHeld1Home(page);
  await page.getByTestId("top-menu").click();
  await page.getByTestId("menu-about").click();
  await expect(page.getByTestId("storage-state")).toContainText("Speicher geschützt:");
  await expect(page.getByTestId("storage-ask")).toBeVisible();
});

import { passHero } from "./pass-hero";
import { expectSync } from "./abgleich";
import { expect, test, pixel8Context } from "./pixel8-fixture";
import {
  PEOPLE,
  authHeader,
  familyToken,
  joinUrl,
  logExercise,
  readBoardTable,
  readFamilyToken,
  readLocalEventIds,
  readPersonStats,
  rejoinWithNewCode,
  resetFamilyDb,
  serverEventIds,
  setupUrl,
  expectHeld1Home,
  type FamilyPerson,
  type PersonStats,
} from "./family-helpers";

test.beforeEach(() => {
  resetFamilyDb();
});

test("family ladder: offline, rotation, rejoin, device cap, identical state", async ({ page, browser, request }) => {
  test.setTimeout(300_000);

  await page.goto(setupUrl());
  await expectHeld1Home(page);
  const held1Phone = page;

  const pages: { person: FamilyPerson; page: typeof page }[] = [];
  for (const person of ["Held2", "Held3", "Held4"] as const) {
    const ctx = await browser.newContext(pixel8Context);
    const peer = await ctx.newPage();
    await peer.goto(joinUrl());
    await peer.getByTestId(`person-${person}`).click();
    await passHero(peer);
    await expect(peer.locator(".hero")).toHaveAttribute("data-person", person);
    await expectSync(peer, "synchron", 20_000);
    pages.push({ person, page: peer });
  }

  const held1TabletCtx = await browser.newContext(pixel8Context);
  const held1Tablet = await held1TabletCtx.newPage();
  await held1Tablet.goto(joinUrl());
  await held1Tablet.getByTestId("person-Held1").click();
  await passHero(held1Tablet);
  await expect(held1Tablet.locator(".hero")).toHaveAttribute("data-person", "Held1");
  await expectSync(held1Tablet, "synchron", 20_000);

  await held1Phone.context().setOffline(true);
  await held1TabletCtx.setOffline(true);
  await logExercise(held1Phone, "tile-SQUAT", "6");
  await logExercise(held1Tablet, "tile-PUSHUP", "4");
  await expectSync(held1Phone, "offline, 1 ungesendet");
  await expectSync(held1Tablet, "offline, 1 ungesendet");
  await held1Phone.context().setOffline(false);
  await held1TabletCtx.setOffline(false);
  await held1Phone.evaluate(() => window.dispatchEvent(new Event("online")));
  await held1Tablet.evaluate(() => window.dispatchEvent(new Event("online")));
  await expectSync(held1Phone, "synchron", 20_000);
  await expectSync(held1Tablet, "synchron", 20_000);

  await logExercise(held1Phone, "tile-PUSHUP", "10");
  for (const { person, page: peer } of pages) {
    const tile = person === "Held4" ? "tile-PLANK" : person === "Held2" ? "tile-SITUP" : "tile-PUSHUP";
    const amount = person === "Held4" ? "1:00" : person === "Held2" ? "8" : "5";
    await logExercise(peer, tile, amount);
  }

  const allDevices = [held1Phone, held1Tablet, ...pages.map((row) => row.page)];
  for (const peer of allDevices) {
    await expectSync(peer, "synchron", 20_000);
    await peer.reload();
    await passHero(peer);
    await expectSync(peer, "synchron", 20_000);
  }

  await held1Phone.getByTestId("top-menu").click();
  await held1Phone.getByTestId("menu-profile").click();
  await held1Phone.getByTestId("renew-code").click();
  await expect(held1Phone.getByTestId("renew-code")).toBeEnabled({ timeout: 20_000 });
  await expectSync(held1Phone, "synchron", 20_000);

  const newToken = await readFamilyToken(held1Phone);
  expect(newToken.length).toBeGreaterThan(0);
  expect(newToken).not.toBe(familyToken);

  for (const peer of [...pages.map((row) => row.page), held1Tablet]) {
    await peer.reload();
    await expectSync(peer, "Neuen Familien-Code scannen", 20_000);
  }

  for (const { person, page: peer } of pages) {
    await rejoinWithNewCode(peer, person, newToken);
  }
  await rejoinWithNewCode(held1Tablet, "Held1", newToken);

  await expectSync(held1Phone, "synchron", 20_000);

  for (const peer of allDevices) {
    await peer.reload();
    await expectSync(peer, "synchron", 20_000);
  }

  const serverIds = await serverEventIds(request, newToken);
  expect(new Set(serverIds).size).toBe(serverIds.length);

  for (const peer of allDevices) {
    const localIds = await readLocalEventIds(peer);
    expect(new Set(localIds).size).toBe(localIds.length);
    expect(localIds).toEqual(serverIds);
  }

  const statsByPerson = {} as Record<FamilyPerson, PersonStats>;
  for (const peer of allDevices) {
    await peer.getByTestId("nav-character").click();
    const person = (await peer.locator(".hero").getAttribute("data-person")) as FamilyPerson;
    const stats = await readPersonStats(peer);
    if (statsByPerson[person] === undefined) {
      statsByPerson[person] = stats;
    } else {
      expect(stats).toEqual(statsByPerson[person]);
    }
  }

  const finalBoard = await readBoardTable(held1Phone);
  for (const peer of allDevices) {
    expect(await readBoardTable(peer)).toEqual(finalBoard);
  }
  for (const person of PEOPLE) {
    expect(finalBoard[person].length).toBeGreaterThan(0);
  }

  const extraHeld4Devices = [
    "01MEMBMEMBMEMBMEMBMEMBMAMB",
    "01ADMNADMNADMNADMNADMNPAPC",
    "01ADMNADMNADMNADMNADMNPAPD",
  ] as const;
  for (const deviceId of extraHeld4Devices) {
    const joined = await request.post("/v1/join", {
      headers: authHeader(newToken),
      data: { deviceId, personId: "Held4" },
    });
    expect(joined.status()).toBe(200);
  }
  const fifth = await request.post("/v1/join", {
    headers: authHeader(newToken),
    data: { deviceId: "01ADMNADMNADMNADMNADMNPAPE", personId: "Held4" },
  });
  expect(fifth.status()).toBe(200);
  const fifthBody = (await fifth.json()) as { deviceId: string; personId: string };
  expect(fifthBody).toEqual({ deviceId: "01ADMNADMNADMNADMNADMNPAPE", personId: "Held4" });

  await held1TabletCtx.close();
});
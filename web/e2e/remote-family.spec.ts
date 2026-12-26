import { passHero } from "./pass-hero";
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { pixel8Context } from "./pixel8-fixture";
import { expectSync } from "./abgleich";
import { expectHeld1Home, joinUrl, readBoardTable, setupUrl, type BoardTable, type FamilyPerson } from "./family-helpers";

const PEOPLE = ["Held2", "Held3", "Held4"] as const satisfies readonly FamilyPerson[];
const ALL = ["Held1", "Held2", "Held3", "Held4"] as const satisfies readonly FamilyPerson[];
/** Feste Geräte für den Lauf ohne Neu-Einrichtung. Keine Geheimnisse. */
const DEVICE: Record<FamilyPerson, string> = {
  Held1: "01ADMNADMNADMNADMNADMNADMN",
  Held2: "01MEMBMEMBMEMBMEMBMEMBMEMB",
  Held3: "01H3RDH3RDH3RDH3RDH3RDH3RD",
  Held4: "01H4RDH4RDH4RDH4RDH4RDH4RD",
};

function tokenFromFile(path: string | undefined): string {
  if (path === undefined || path.trim().length === 0) {
    throw new Error("Token-Datei fehlt.");
  }
  const value = readFileSync(path, "utf8").trim();
  if (value.length === 0) {
    throw new Error("Token-Datei leer.");
  }
  return value;
}

function step(label: string, ok: boolean): void {
  console.log(`${ok ? "OK" : "FAIL"} ${label}`);
  if (!ok) {
    throw new Error(label);
  }
}

test.use({
  ...pixel8Context,
  trace: "off",
  screenshot: "off",
  video: "off",
});

test("remote four-person family smoke", async ({ page, browser }) => {
  test.setTimeout(180_000);
  const adminFile = process.env.CALIFIT_ADMIN_TOKEN_FILE;
  const familyFile = process.env.CALIFIT_FAMILY_TOKEN_FILE;
  if (adminFile === undefined || familyFile === undefined) {
    test.skip(true, "CALIFIT_ADMIN_TOKEN_FILE und CALIFIT_FAMILY_TOKEN_FILE erforderlich");
  }
  const familyToken = tokenFromFile(familyFile);
  const adminToken = tokenFromFile(adminFile);
  const existing = process.env.CALIFIT_STAGING_MODE === "existing";

  if (existing && process.env.CALIFIT_STAGING_RESET === "1") {
    let resetOk = false;
    try {
      const response = await page.request.post("/v1/admin/reset", {
        headers: { authorization: `Bearer ${adminToken}` },
        data: { scope: "all" },
      });
      resetOk = response.status() === 200;
    } finally {
      step("Reset", resetOk);
    }
  }

  let setupOk = false;
  try {
    if (existing) {
      await reusePerson(page, "Held1", familyToken, adminToken);
    } else {
      await page.goto(setupUrl({ family: familyToken, admin: adminToken }));
      await expectHeld1Home(page, 30_000);
    }
    setupOk = true;
  } finally {
    step(existing ? "Held1" : "Einrichtung Held1", setupOk);
  }

  const peerPages: import("@playwright/test").Page[] = [];
  for (const person of PEOPLE) {
    let joined = false;
    const ctx = await browser.newContext(pixel8Context);
    const peer = await ctx.newPage();
    try {
      if (existing) {
        await reusePerson(peer, person, familyToken, "");
      } else {
        await peer.goto(joinUrl(familyToken));
        await peer.getByTestId(`person-${person}`).click();
        await passHero(peer);
      }
      await expectSync(peer, "synchron", 30_000);
      peerPages.push(peer);
      joined = true;
    } finally {
      step(`Beitritt ${person}`, joined);
      if (!joined) {
        await ctx.close();
      }
    }
  }

  const allPages = [page, ...peerPages];
  const tiles: { person: FamilyPerson; page: import("@playwright/test").Page; tile: string; amount: string }[] = [
    { person: "Held1", page, tile: "tile-PUSHUP", amount: "5" },
    { person: "Held2", page: peerPages[0], tile: "tile-SITUP", amount: "6" },
    { person: "Held3", page: peerPages[1], tile: "tile-SQUAT", amount: "4" },
    { person: "Held4", page: peerPages[2], tile: "tile-PLANK", amount: "1:00" },
  ];

  let entriesOk = true;
  for (const row of tiles) {
    try {
      await row.page.getByTestId("nav-capture").click();
      await row.page.getByTestId(row.tile).click();
      await row.page.getByTestId("amount").fill(row.amount);
      await row.page.getByTestId("done").click();
      const reward = row.page.getByTestId("reward");
      await expect(reward).toBeVisible();
      await row.page.getByTestId("reward-done").click();
      await expect(reward).toHaveCount(0);
      await expectSync(row.page, "synchron", 30_000);
    } catch {
      entriesOk = false;
    }
  }
  step("Je ein Eintrag", entriesOk);

  let visibleOk = true;
  const boards: BoardTable[] = [];
  for (const peer of allPages) {
    try {
      await expectSync(peer, "synchron", 30_000);
      await peer.reload();
      await expectSync(peer, "synchron", 30_000);
      boards.push(await readBoardTable(peer));
    } catch {
      visibleOk = false;
    }
  }
  const first = boards[0];
  if (boards.length !== allPages.length || first === undefined) {
    visibleOk = false;
  } else {
    for (const board of boards) {
      if (JSON.stringify(board) !== JSON.stringify(first)) {
        visibleOk = false;
      }
    }
    for (const person of ALL) {
      if (first[person].includes("· 0 XP")) {
        visibleOk = false;
      }
    }
  }
  step("Alle sehen alles", visibleOk);

  let logoutOk = false;
  try {
    await page.getByTestId("top-menu").click();
    await page.getByTestId("menu-profile").click();
    await page.getByTestId("person-Held2").click();
    await passHero(page);
    await expect(page.locator(".hero")).toHaveAttribute("data-person", "Held2");
    logoutOk = true;
  } finally {
    step("Profilwechsel", logoutOk);
  }
});

async function reusePerson(page: Page, person: FamilyPerson, familyToken: string, adminToken: string): Promise<void> {
  const joined = await page.request.post("/v1/join", {
    headers: { authorization: `Bearer ${familyToken}` },
    data: { deviceId: DEVICE[person], personId: person },
  });
  if (joined.status() !== 200) {
    throw new Error(`Beitritt ${person}`);
  }
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "CaliFit" })).toBeVisible();
  await page.evaluate(
    async (seed) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("califit", 4);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error("idb"));
      });
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(["meta", "tokens"], "readwrite");
        tx.objectStore("meta").put(seed.personId, "personId");
        tx.objectStore("meta").put(seed.deviceId, "deviceId");
        tx.objectStore("tokens").put(seed.family, "family_token");
        if (seed.admin.length > 0) {
          tx.objectStore("tokens").put(seed.admin, "admin_token");
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error("write"));
      });
      db.close();
    },
    { personId: person, deviceId: DEVICE[person], family: familyToken, admin: adminToken },
  );
  await page.reload();
  await passHero(page);
  await expect(page.locator(".hero")).toHaveAttribute("data-person", person, { timeout: 30_000 });
}
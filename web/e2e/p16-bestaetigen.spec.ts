import type { Page } from "@playwright/test";
import { passHero } from "./pass-hero";
import { expect, test } from "./pixel8-fixture";

/** 412×892 ist dasselbe Hochformat in der Breite; die Karte verlangt die Zahl. */
const DESKTOP = [
  { width: 1280, height: 720 },
  { width: 1024, height: 600 },
] as const;

const PHONE = [
  { width: 412, height: 915 },
  { width: 412, height: 892 },
  { width: 360, height: 640 },
] as const;

test.describe("kurze Desktop-Fenster", () => {
  test.use({ isMobile: false, hasTouch: false, deviceScaleFactor: 1 });

  for (const size of DESKTOP) {
    const label = `${size.width}×${size.height}`;

    test(`Plank über dem weichen Limit: Mitte von Ja, stimmt bucht ${label}`, async ({ page }) => {
      test.setTimeout(60_000);
      await begin(page, size);
      await ask(page, "tile-PLANK", "2340");
      await clickShownCenter(page, "really-yes");
      await expect.poll(() => exerciseCount(page)).toBe(1);
    });

    test(`Joggen über dem weichen Limit: Mitte von Ja, stimmt bucht ${label}`, async ({ page }) => {
      test.setTimeout(60_000);
      await begin(page, size);
      await ask(page, "tile-JOG", "300");
      await clickShownCenter(page, "really-yes");
      await expect.poll(() => exerciseCount(page)).toBe(1);
    });

    test(`Plank unter dem weichen Limit bucht ohne Rückfrage ${label}`, async ({ page }) => {
      test.setTimeout(60_000);
      await begin(page, size);
      await openAmount(page, "tile-PLANK", "690");
      await clickShownCenter(page, "done");
      await expect(page.getByTestId("really-yes")).toHaveCount(0);
      await expect.poll(() => exerciseCount(page)).toBe(1);
    });

    test(`Plank über dem harten Limit bleibt ohne Eintrag ${label}`, async ({ page }) => {
      test.setTimeout(60_000);
      await begin(page, size);
      await openAmount(page, "tile-PLANK", "9001");
      await clickShownCenter(page, "done");
      await expect(page.getByText("Das ist zu viel.")).toBeVisible();
      await expect(page.getByTestId("really-yes")).toHaveCount(0);
      expect(await exerciseCount(page)).toBe(0);
    });
  }

  test("Enter auf Ja, stimmt bucht", async ({ page }) => {
    test.setTimeout(60_000);
    await begin(page, DESKTOP[0]);
    await ask(page, "tile-PLANK", "2340");
    await page.getByTestId("really-yes").evaluate((element) => {
      if (element instanceof HTMLElement) {
        element.focus({ preventScroll: true });
      }
    });
    await page.keyboard.press("Enter");
    await expect.poll(() => exerciseCount(page)).toBe(1);
  });
});

test.describe("Hochformat", () => {
  for (const size of PHONE) {
    test(`Rückfrage bleibt in der Mitte treffbar ${size.width}×${size.height}`, async ({ page }) => {
      test.setTimeout(60_000);
      await begin(page, size);
      await ask(page, "tile-PLANK", "2340");
      await clickShownCenter(page, "really-yes");
      await expect.poll(() => exerciseCount(page)).toBe(1);
    });
  }
});

async function begin(page: Page, size: { width: number; height: number }): Promise<void> {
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
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await page.setViewportSize(size);
}

async function openAmount(page: Page, tile: string, amount: string): Promise<void> {
  await page.getByTestId("nav-capture").click();
  await page.getByTestId(tile).click();
  await page.getByTestId("amount").fill(amount);
  await page.locator(".capture-rest").evaluate((node) => {
    if (node instanceof HTMLElement) {
      node.scrollTop = 0;
    }
  });
}

async function ask(page: Page, tile: string, amount: string): Promise<void> {
  await openAmount(page, tile, amount);
  await page.getByTestId("done").evaluate((element) => {
    if (element instanceof HTMLButtonElement) {
      element.click();
    }
  });
  await expect(page.getByText("Wirklich so viele?")).toBeVisible();
  await expect(shown(page, ".problem")).resolves.toBe(true);
  const scroll = await page.locator(".capture-rest").evaluate((node) => (node instanceof HTMLElement ? node.scrollTop : -1));
  expect(scroll).toBe(0);
}

async function clickShownCenter(page: Page, testId: string): Promise<void> {
  await expect(shown(page, `[data-testid=${testId}]`)).resolves.toBe(true);
  const box = await page.getByTestId(testId).boundingBox();
  expect(box).toBeTruthy();
  if (!box) {
    return;
  }
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const hit = await page.evaluate(({ x, y }) => {
    const node = document.elementFromPoint(x, y);
    const button = node?.closest("button");
    return button?.getAttribute("data-testid") ?? "";
  }, { x, y });
  expect(hit).toBe(testId);
  await page.mouse.click(x, y);
}

function shown(page: Page, selector: string): Promise<boolean> {
  return page.locator(selector).evaluate((element) => {
    const rect = element.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) {
      return false;
    }
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    if (rect.top < 0 || rect.left < 0 || rect.bottom > viewport.height + 0.5 || rect.right > viewport.width + 0.5) {
      return false;
    }
    const points = [
      [rect.left + rect.width / 2, rect.top + rect.height / 2],
      [rect.left + 2, rect.top + 2],
      [rect.right - 2, rect.top + 2],
      [rect.left + 2, rect.bottom - 2],
      [rect.right - 2, rect.bottom - 2],
    ];
    return points.every(([x, y]) => {
      const node = document.elementFromPoint(x, y);
      return node !== null && (node === element || element.contains(node));
    });
  });
}

async function exerciseCount(page: Page): Promise<number> {
  return page.evaluate(async () => {
    const bodies = await new Promise<string[]>((resolve, reject) => {
      const request = indexedDB.open("califit");
      request.onerror = () => reject(request.error ?? new Error("open"));
      request.onsuccess = () => {
        const db = request.result;
        const read = db.transaction("events", "readonly").objectStore("events").getAll();
        read.onerror = () => reject(read.error ?? new Error("read"));
        read.onsuccess = () => {
          const rows = read.result as { body?: string }[];
          resolve(rows.map((row) => row.body ?? ""));
          db.close();
        };
      };
    });
    return bodies.filter((body) => body.includes('"ExerciseLogged"')).length;
  });
}

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Page } from "@playwright/test";
import { canonicalEventJson, today } from "../src/engine";
import { exerciseEvent } from "../src/ui/journal";
import { finishReward } from "./finish-reward";
import { passHero } from "./pass-hero";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";
const BASE = resolve("e2e/baselines/b1");
const HEIGHTS = [915, 892] as const;

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

test("character and board stay pixel-identical to 0.6.4", async ({ page }) => {
  for (const height of HEIGHTS) {
    await page.setViewportSize({ width: 412, height });
    await freshWho(page);
    await page.getByTestId("person-Held2").click();
    await passHero(page);
    await expect(page.getByTestId("hero-screen")).toHaveCount(0);
    await expect(page.getByTestId("xp-next")).toBeVisible();
    await expect(page.locator(".sheet")).toBeVisible();
    await expect(page.getByTestId("nav-star")).toHaveCount(0);
    await expect(page.locator(".point-gem")).toHaveCount(0);
    await matchPage(page, `charakter-412x${height}`);
    await page.getByTestId("nav-board").click();
    await expect(page.getByTestId("screen-board")).toBeVisible();
    await matchPage(page, `bestenliste-412x${height}`);
  }
});

test("a booking waits for the check and a level-up leaves a star", async ({ page }) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(message.text());
    }
  });

  for (const height of HEIGHTS) {
    await page.setViewportSize({ width: 412, height });
    await freshWho(page);
    await page.getByTestId("person-Held1").click();
    await passHero(page);
    await expect(page.getByTestId("stil-pill")).toHaveText("0");
    await page.getByTestId("nav-capture").click();
    await page.getByTestId("tile-PUSHUP").click();
    await page.getByTestId("amount").fill("10");
    await expect(page.getByTestId("preview")).toHaveCount(0);
    await expect(page.getByTestId("preview-xp")).toHaveCount(0);
    await expect(page.getByTestId("preview-STR")).toHaveCount(0);
    await expect(page.getByTestId("preview-level")).toHaveCount(0);
    await expect(page.locator(".sport-sheet .stil-stat")).toHaveCount(0);
    await expect(page.getByTestId("stil-pill")).toHaveText("0");
    await page.screenshot({ path: `${SHOTS}/b1-sport-412x${height}.png`, animations: "disabled" });

    await page.getByTestId("done").click();
    const reward = page.getByTestId("reward");
    await expect(reward).toBeVisible();
    await expect(reward).toHaveAttribute("aria-label", "Geschafft. 20 XP, Stärke plus 1.");
    await expect(page.getByTestId("reward-banner")).toHaveText("GESCHAFFT!");
    await expect(page.getByTestId("reward-xp")).toContainText("+20");
    await expect(page.getByTestId("reward-stat-STR")).toContainText("STÄ");
    await expect(page.getByTestId("reward-stat-STR")).toContainText("+1");
    await expect(page.getByTestId("reward-done")).toBeFocused();
    await expect(page.getByTestId("stil-pill")).toHaveText("20");
    await page.screenshot({ path: `${SHOTS}/b1-geschafft-412x${height}.png`, animations: "disabled" });
    await page.waitForTimeout(5_000);
    await expect(reward).toBeVisible();
    await finishReward(page);

    await page.getByTestId("tile-PUSHUP").click();
    await page.getByTestId("amount").fill("5");
    await page.getByTestId("done").click();
    await expect(page.getByTestId("reward-banner")).toHaveText("LEVEL UP!");
    await expect(page.getByTestId("reward-level")).toContainText("2");
    await expect(page.getByTestId("reward-star")).toContainText("+1");
    await page.screenshot({ path: `${SHOTS}/b1-levelup-412x${height}.png`, animations: "disabled" });
    await page.waitForTimeout(1_600);
    await expect(reward).toBeVisible();
    await finishReward(page);
    await page.getByRole("button", { name: "Schließen" }).click();

    await expect(page.getByTestId("nav-star")).toBeVisible();
    await expect(page.getByTestId("point-STR")).toBeVisible();
    if (height === 915) {
      const gem = page.locator(".point-gem.awake").first();
      await expect(gem).toHaveCSS("animation-name", "point-glow");
      await page.emulateMedia({ reducedMotion: "reduce" });
      await expect(gem).toHaveCSS("animation-name", "none");
      const glow = await gem.evaluate((node) => getComputedStyle(node).boxShadow);
      expect(glow).not.toBe("none");
      await page.emulateMedia({ reducedMotion: "no-preference" });
    }
    await page.screenshot({ path: `${SHOTS}/b1-stern-412x${height}.png`, animations: "disabled" });
    await page.getByTestId("point-STR").click();
    await expect(page.getByTestId("point-STR")).toHaveCount(0);
    await expect(page.getByTestId("nav-star")).toHaveCount(0);
    await expect(page.getByTestId("reward")).toHaveCount(0);
  }

  expect(errors).toEqual([]);
});

test("a repeat, a correction and an undo stay without a window", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 892 });
  await freshWho(page);
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await page.getByTestId("nav-capture").click();
  await page.getByTestId("tile-PUSHUP").click();
  await page.getByTestId("amount").fill("10");
  await page.getByTestId("done").click();
  await expect(page.getByTestId("reward")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("reward")).toHaveCount(0);

  await page.getByTestId("tile-SQUAT").click();
  await page.getByTestId("amount").fill("10");
  await page.getByTestId("done").click();
  await page.getByTestId("reward-back").click();
  await expect(page.getByTestId("reward")).toHaveCount(0);
  await page.getByRole("button", { name: "Schließen" }).click();

  await page.getByTestId("top-menu").click();
  await page.getByTestId("menu-correct").click();
  await page.getByTestId("correct-list").getByRole("button").first().click();
  await page.getByTestId("correct-amount").fill("12");
  await page.getByTestId("correct-change").click();
  await page.getByTestId("correct-yes").click();
  await expect(page.getByTestId("reward")).toHaveCount(0);

  await page.getByTestId("correct-list").getByRole("button").first().click();
  await page.getByTestId("correct-remove").click();
  await page.getByTestId("correct-yes").click();
  await expect(page.getByTestId("reward")).toHaveCount(0);

  await freshWho(page);
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await seedJog(page);
  await page.getByTestId("nav-capture").click();
  await page.getByTestId("tile-JOG").click();
  await page.getByTestId("amount").fill("1");
  await page.getByTestId("done").click();
  await expect(page.getByText("Schon notiert.")).toBeVisible();
  await expect(page.getByTestId("reward")).toHaveCount(0);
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

async function seedJog(page: Page): Promise<void> {
  const day = today({ now: () => Date.now() });
  const event = exerciseEvent({
    personId: "Held1",
    deviceId: "geraet",
    exercise: "JOG",
    amount: 600,
    localDate: day,
    nowMs: Date.parse(`${day}T08:00:00.000Z`),
  });
  await page.evaluate((row) => {
    return new Promise<void>((ok, reject) => {
      const request = indexedDB.open("califit", 4);
      request.onerror = () => reject(request.error ?? new Error("open"));
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction(["events", "meta"], "readwrite");
        tx.objectStore("meta").put("Held1", "personId");
        tx.objectStore("events").put(row);
        tx.oncomplete = () => {
          db.close();
          ok();
        };
        tx.onerror = () => reject(tx.error ?? new Error("seed"));
      };
    });
  }, { id: event.id, body: canonicalEventJson(event) });
  await page.reload();
  await passHero(page);
  await expect(page.getByTestId("xp-next")).toBeVisible();
}

async function matchPage(page: Page, name: string): Promise<void> {
  const current = await page.screenshot({ scale: "css", animations: "disabled" });
  if (process.env.B1_CAPTURE === "1") {
    writeFileSync(resolve(BASE, `${name}.png`), current);
    return;
  }
  const previous = readFileSync(resolve(BASE, `${name}.png`));
  const diff = await page.evaluate(
    async ({ now, then }) => {
      const load = (data: string) =>
        new Promise<ImageData>((ok, reject) => {
          const img = new Image();
          img.onload = () => {
            const canvas = document.createElement("canvas");
            canvas.width = img.width;
            canvas.height = img.height;
            const ctx = canvas.getContext("2d");
            if (!ctx) {
              reject(new Error("ctx"));
              return;
            }
            ctx.drawImage(img, 0, 0);
            ok(ctx.getImageData(0, 0, img.width, img.height));
          };
          img.onerror = () => reject(new Error("image"));
          img.src = data;
        });
      const left = await load(now);
      const right = await load(then);
      if (left.width !== right.width || left.height !== right.height) {
        return { diff: -1, left: [left.width, left.height], right: [right.width, right.height] };
      }
      let count = 0;
      let minX = left.width;
      let minY = left.height;
      let maxX = 0;
      let maxY = 0;
      for (let index = 0; index < left.data.length; index += 4) {
        const delta = Math.max(
          Math.abs(left.data[index] - right.data[index]),
          Math.abs(left.data[index + 1] - right.data[index + 1]),
          Math.abs(left.data[index + 2] - right.data[index + 2]),
        );
        if (delta > 64) {
          const pixel = index / 4;
          const x = pixel % left.width;
          const y = Math.floor(pixel / left.width);
          count += 1;
          minX = Math.min(minX, x);
          minY = Math.min(minY, y);
          maxX = Math.max(maxX, x);
          maxY = Math.max(maxY, y);
        }
      }
      return { diff: count, left: [left.width, left.height], box: count === 0 ? null : { minX, minY, maxX, maxY } };
    },
    { now: `data:image/png;base64,${current.toString("base64")}`, then: `data:image/png;base64,${previous.toString("base64")}` },
  );
  expect(diff.diff, JSON.stringify(diff)).toBe(0);
}

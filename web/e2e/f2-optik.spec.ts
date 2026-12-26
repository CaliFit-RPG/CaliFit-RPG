import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "./pixel8-fixture";
import { passHero } from "./pass-hero";

const SHOTS = "/opt/cursor/artifacts";
const BASE = resolve("e2e/baselines/f2");
const HEIGHTS = [915, 892] as const;
const CAPTURE = process.env.F2_CAPTURE === "1";

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
  mkdirSync(BASE, { recursive: true });
});

test("Zzz, VER und die aktuelle Serie", async ({ page }) => {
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
    await saveOrMatch(page, `start-412x${height}`, await frame(page));

    await page.getByTestId("person-Held2").click();
    await passHero(page);
    await expect(page.getByTestId("xp-next")).toBeVisible();
    await expect(page.locator(".sheet .zzz")).toBeVisible();

    if (!CAPTURE) {
      await expectZzzInside(page);
      await expectVerLikeSta(page);
    }
    await saveShot(page, `f2-charakter-${CAPTURE ? "vorher" : "nachher"}-412x${height}`);
    await saveOrMatch(page, `buehne-412x${height}`, await stageShot(page), await zzzMask(page));

    await page.getByTestId("attr-DEF").click();
    await expect(page.getByRole("dialog", { name: "Werte" })).toBeVisible();
    if (!CAPTURE) {
      const swatch = page.getByTestId("werte-DEF").locator(".werte-swatch");
      await expect(swatch).toHaveText("VER");
      const paint = await swatch.evaluate((node) => {
        const style = getComputedStyle(node);
        return { background: style.backgroundColor, color: style.color, shadow: style.boxShadow };
      });
      expect(paint.background).toBe("rgb(27, 111, 184)");
      expect(paint.color).toBe("rgb(255, 255, 255)");
      expect(paint.shadow).toBe("none");
    }
    await saveShot(page, `f2-werte-${CAPTURE ? "vorher" : "nachher"}-412x${height}`);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await page.getByTestId("stat-shields").click();
    await expect(page.getByRole("dialog", { name: "SCHILD" })).toBeVisible();
    const current = page.locator(".shield-rank").first();
    const longest = page.locator(".shield-rank").nth(1);
    if (!CAPTURE) {
      await expect(current).toHaveText("Aktuelle Serie");
      await expect(longest).toHaveText("Längste Serie");
      await expect(current).toBeVisible();
      const lines = await current.evaluate((node) => node.getClientRects().length);
      expect(lines).toBe(1);
    }
    await saveShot(page, `f2-schild-${CAPTURE ? "vorher" : "nachher"}-412x${height}`);
    await page.keyboard.press("Escape");

    await page.getByTestId("nav-capture").click();
    await page.getByTestId("tile-PLANK").click();
    await page.getByTestId("amount").fill("120");
    await expect(page.getByTestId("preview-DEF")).toHaveCount(0);
    await expect(page.getByTestId("preview-xp")).toHaveCount(0);
    await saveShot(page, `f2-vorschau-${CAPTURE ? "vorher" : "nachher"}-412x${height}`);

    await page.getByTestId("nav-board").click();
    await expect(page.getByTestId("screen-board")).toBeVisible();
    await saveOrMatch(page, `bestenliste-412x${height}`, await frame(page));
  }

  await page.setViewportSize({ width: 412, height: 915 });
  await page.getByTestId("nav-character").click();
  await expect(page.locator(".sheet .zzz")).toBeVisible();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator(".sheet .zzz")).toHaveCSS("animation-name", "none");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(page.locator(".sheet .zzz")).toHaveCSS("animation-name", "zzz-drift");

  expect(errors).toEqual([]);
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

async function frame(page: Page): Promise<Buffer> {
  return page.screenshot({ scale: "css", animations: "disabled" });
}

async function stageShot(page: Page): Promise<Buffer> {
  return page.locator(".sheet .stage").screenshot({ scale: "css", animations: "disabled" });
}

async function zzzMask(page: Page): Promise<{ x: number; y: number; w: number; h: number }> {
  return page.evaluate(() => {
    const stage = document.querySelector(".sheet .stage");
    const zzz = document.querySelector(".sheet .zzz");
    if (!(stage instanceof Element) || !(zzz instanceof Element)) {
      return { x: 0, y: 0, w: 0, h: 0 };
    }
    const stageBox = stage.getBoundingClientRect();
    const zzzBox = zzz.getBoundingClientRect();
    const pad = 8;
    // The stroke blends a few pixels past the svg box on the left.
    const x = Math.floor(zzzBox.left - stageBox.left) - pad - 8;
    // The mark meets the tree. Its blended edge sits above the svg box.
    const y = Math.floor(zzzBox.top - stageBox.top) - pad - 48;
    return {
      x,
      y,
      w: Math.ceil(stageBox.right - stageBox.left) - x + pad,
      h: Math.ceil(zzzBox.bottom - stageBox.top) - y + pad + 6,
    };
  });
}

async function expectZzzInside(page: Page): Promise<void> {
  const report = await page.evaluate(() => {
    const stage = document.querySelector(".sheet .stage");
    const zzz = document.querySelector(".sheet .zzz");
    if (!(stage instanceof Element) || !(zzz instanceof Element)) {
      return { ok: false, reason: "missing" };
    }
    const stageBox = stage.getBoundingClientRect();
    const zzzBox = zzz.getBoundingClientRect();
    const tol = 1;
    const inside = zzzBox.width > 0 && zzzBox.height > 0 && zzzBox.left >= stageBox.left - tol && zzzBox.top >= stageBox.top - tol && zzzBox.right <= stageBox.right + tol && zzzBox.bottom <= stageBox.bottom + tol;
    return {
      ok: inside,
      stage: { left: stageBox.left, top: stageBox.top, right: stageBox.right, bottom: stageBox.bottom },
      zzz: { left: zzzBox.left, top: zzzBox.top, right: zzzBox.right, bottom: zzzBox.bottom },
    };
  });
  expect(report.ok, JSON.stringify(report)).toBe(true);
}

async function expectVerLikeSta(page: Page): Promise<void> {
  const paints = await page.evaluate(() => {
    const read = (id: string) => {
      const node = document.querySelector(`[data-testid="attr-${id}"] .attr-read`);
      return node instanceof HTMLElement ? getComputedStyle(node).backgroundColor : "";
    };
    return { sta: read("STR"), ges: read("DEX"), ver: read("DEF"), aus: read("END") };
  });
  expect(paints.ver).toBe(paints.sta);
  expect(paints.ver).toBe("rgba(0, 0, 0, 0)");
  expect(paints.ges).toBe("rgba(0, 0, 0, 0)");
  expect(paints.aus).toBe("rgba(0, 0, 0, 0)");
}

async function saveShot(page: Page, name: string): Promise<void> {
  await page.screenshot({ path: `${SHOTS}/${name}.png`, animations: "disabled" });
}

async function saveOrMatch(page: Page, name: string, png: Buffer, mask?: { x: number; y: number; w: number; h: number }): Promise<void> {
  const path = resolve(BASE, `${name}.png`);
  if (CAPTURE) {
    writeFileSync(path, png);
    return;
  }
  const baseline = readFileSync(path);
  const diff = await page.evaluate(
    async ({ current, previous, mask: hole }) => {
      const load = (data: string) =>
        new Promise<HTMLImageElement>((done, fail) => {
          const image = new Image();
          image.onload = () => done(image);
          image.onerror = () => fail(new Error("bild"));
          image.src = `data:image/png;base64,${data}`;
        });
      const next = await load(current);
      const old = await load(previous);
      const canvas = document.createElement("canvas");
      canvas.width = next.width;
      canvas.height = next.height;
      const context = canvas.getContext("2d");
      if (!context || next.width !== old.width || next.height !== old.height) {
        return { diff: -1, width: next.width, height: next.height, oldWidth: old.width, oldHeight: old.height };
      }
      context.drawImage(next, 0, 0);
      const left = context.getImageData(0, 0, next.width, next.height).data;
      context.clearRect(0, 0, next.width, next.height);
      context.drawImage(old, 0, 0);
      const right = context.getImageData(0, 0, next.width, next.height).data;
      let diff = 0;
      let seen = 0;
      let minX = next.width;
      let minY = next.height;
      let maxX = 0;
      let maxY = 0;
      for (let index = 0; index < left.length; index += 4) {
        const pixel = index / 4;
        const x = pixel % next.width;
        const y = Math.floor(pixel / next.width);
        if (hole && x >= hole.x && y >= hole.y && x < hole.x + hole.w && y < hole.y + hole.h) {
          continue;
        }
        seen += 1;
        if (left[index] !== right[index] || left[index + 1] !== right[index + 1] || left[index + 2] !== right[index + 2] || left[index + 3] !== right[index + 3]) {
          diff += 1;
          minX = Math.min(minX, x);
          minY = Math.min(minY, y);
          maxX = Math.max(maxX, x);
          maxY = Math.max(maxY, y);
        }
      }
      return { diff, seen, width: next.width, height: next.height, box: diff === 0 ? null : { minX, minY, maxX, maxY }, hole };
    },
    { current: png.toString("base64"), previous: baseline.toString("base64"), mask: mask ?? null },
  );
  expect(diff.diff, `${name} ${JSON.stringify(diff)}`).toBe(0);
}

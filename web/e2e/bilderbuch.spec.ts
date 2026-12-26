import { finishReward } from "./finish-reward";
import { passHero } from "./pass-hero";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, pixel8Context, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts/wg-a2";

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

test("precache contains the painted webps and the shell entry stays separate", () => {
  const root = resolve(import.meta.dirname, "..");
  const html = readFileSync(resolve(root, "dist/index.html"), "utf8");
  expect(html).not.toContain("bilderbuch.html");
  expect(html).not.toContain("bausteine.html");
  const precache = JSON.parse(readFileSync(resolve(root, "dist/precache.json"), "utf8")) as string[];
  const sums = readFileSync(resolve(root, "public/art/bilderbuch/SHA256SUMS"), "utf8").trim().split("\n");
  expect(sums).toHaveLength(25);
  for (const line of sums) {
    const name = line.slice(66);
    expect(precache).toContain(`/art/bilderbuch/${name}`);
  }
  expect(precache.some((url) => url.endsWith("SHA256SUMS"))).toBe(false);
});

test("level 3 shows simple clothes, Held1 colors, and a small idle", async ({ page }) => {
  await page.goto("/bilderbuch.html?level=3&person=Held1&state=frisch");
  await expect(page.getByTestId("scene-label")).toHaveText("Held1 · Level 3 · Ausrüstung 1 · frisch");
  const figure = page.locator(".figure");
  await expect(figure).toHaveAttribute("data-clothes", "einfach");
  await expect(figure).toHaveAttribute("data-tier", "1");
  await expect(figure).toHaveAttribute("data-sex", "m");
  await expect(figure).toHaveAttribute("data-hair", "0");
  await expect(figure).toHaveAttribute("data-pose", "frisch");
  await expect(page.locator(".doll")).toHaveAttribute("aria-label", "Held1, frisch");
  const html = await page.locator(".doll").innerHTML();
  expect(html).toContain('fill="var(--haar)"');
  expect(html).not.toContain("data-slot");
  await expect(page.locator(".doll-host")).toHaveCSS("--haar", "#7a4a24");
  await expect(page.locator(".doll-bob")).toHaveCSS("animation-name", "doll-idle");
  await expect(page.locator(".doll-bob")).toHaveCSS("animation-duration", "1.6s");
  await expect(page.locator(".doll-bob")).toHaveCSS("animation-timing-function", "ease-in-out");
  await expect(page.locator(".cape")).toHaveCount(0);
  await expect(page.locator(".figure-art")).toHaveCount(0);
  const urls = await page.evaluate(() => performance.getEntriesByType("resource").map((entry) => entry.name));
  expect(urls.some((url) => url.includes("held-ausruestung"))).toBe(false);
  expect(urls.some((url) => url.includes("hintergrund-lichtung"))).toBe(false);
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations).toEqual([]);
  await page.screenshot({ path: `${SHOTS}/01-stufe3-held1-frisch.png`, animations: "disabled" });
});

test("higher levels keep simple clothes", async ({ page }) => {
  await page.goto("/bilderbuch.html?level=15&person=Held3&state=frisch");
  await expect(page.locator(".figure")).toHaveAttribute("data-tier", "2");
  await expect(page.locator(".figure")).toHaveAttribute("data-clothes", "einfach");
  await expect(page.locator(".figure")).toHaveAttribute("data-sex", "m");
  await expect(page.locator(".figure")).toHaveAttribute("data-hair", "2");
  await expect(page.locator("[data-slot=waffe]")).toHaveCount(0);
  await expect(page.locator("[data-slot=umhang]")).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/02-stufe15-held3.png`, animations: "disabled" });
  await page.goto("/bilderbuch.html?level=40&person=Held2&state=frisch");
  await expect(page.locator(".figure")).toHaveAttribute("data-tier", "4");
  await expect(page.locator(".figure")).toHaveAttribute("data-sex", "w");
  await expect(page.locator(".figure")).toHaveAttribute("data-clothes", "einfach");
  await expect(page.locator(".doll-host")).toHaveCSS("--haar", "#e2c07a");
  await expect(page.locator("[data-slot=waffe]")).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/04-stufe40-held2.png`, animations: "disabled" });
});

test("level 30 Held4 ruht keeps the fresh body and sleeps", async ({ page }) => {
  await page.goto("/bilderbuch.html?level=30&person=Held4&state=ruht");
  await expect(page.locator(".figure")).toHaveAttribute("data-tier", "3");
  await expect(page.locator(".figure")).toHaveAttribute("data-pose", "ruht");
  await expect(page.locator(".figure")).toHaveAttribute("data-clothes", "einfach");
  await expect(page.locator(".layer-arme")).toHaveCSS("transform", "none");
  await expect(page.locator(".layer-kopf")).toHaveCSS("transform", "none");
  await expect(page.locator(".layer-augen")).toHaveCSS("transform", "none");
  await expect(page.locator(".layer-augen ellipse")).toHaveCount(0);
  await expect(page.locator(".zzz")).toBeVisible();
  await expect(page.locator(".doll-host")).toHaveCSS("filter", "none");
  await expect(page.locator(".doll-bob")).toHaveCSS("animation-name", "none");
  await expect(page.locator("[data-slot=umhang]")).toHaveCount(0);
  await expect(page.locator(".breathe")).toHaveCount(0);
  const urls = await page.evaluate(() => performance.getEntriesByType("resource").map((entry) => entry.name));
  expect(urls.some((url) => url.includes("held-ausruestung"))).toBe(false);
  await page.screenshot({ path: `${SHOTS}/03-stufe30-held4-ruht.png`, animations: "disabled" });
});

test("müde keeps the fresh pose, desaturated, with two drops", async ({ page }) => {
  await page.goto("/bilderbuch.html?level=3&person=Held1&state=muede");
  await expect(page.locator(".figure")).toHaveAttribute("data-pose", "frisch");
  await expect(page.locator(".figure")).toHaveAttribute("data-state", "muede");
  await expect(page.locator(".doll-host")).toHaveCSS("filter", "saturate(0.75)");
  await expect(page.locator(".sweat")).toHaveCount(2);
  await expect(page.locator(".doll-bob")).toHaveCSS("animation-name", "none");
});

test("level-up midpoint paints sparks and the frozen frame stays", async ({ page }) => {
  await page.goto("/bilderbuch.html?level=40&person=Held2&state=frisch&fx=levelup&t=0.5");
  const canvas = page.getByTestId("levelup-canvas");
  await expect(canvas).toHaveAttribute("data-motion", "frozen");
  const pixels = await canvas.evaluate((node) => {
    const ctx = (node as HTMLCanvasElement).getContext("2d");
    if (!ctx) {
      return 0;
    }
    const { width, height } = node as HTMLCanvasElement;
    const data = ctx.getImageData(0, 0, width, height).data;
    let count = 0;
    for (let i = 3; i < data.length; i += 16) {
      if ((data[i] ?? 0) > 24) {
        count += 1;
      }
    }
    return count;
  });
  expect(pixels).toBeGreaterThan(30);
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations).toEqual([]);
  await page.screenshot({ path: `${SHOTS}/05-levelup-mitte.png`, animations: "disabled" });
});

test("level-up stays at least 55 fps with CPU throttling", async ({ page }) => {
  await page.goto("/bilderbuch.html?level=3&person=Held1&state=frisch&fx=levelup&loop=1");
  const canvas = page.getByTestId("levelup-canvas");
  await expect(canvas).toHaveAttribute("data-fps", /\d/, { timeout: 5_000 });
  const fps = Number(await canvas.getAttribute("data-fps"));
  expect(fps).toBeGreaterThanOrEqual(55);
  writeFileSync(`${SHOTS}/fps.txt`, `${fps}\n`);
});

test("reduced motion keeps a still glow and no breathing", async ({ browser }) => {
  const context = await browser.newContext({ ...pixel8Context, reducedMotion: "reduce" });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 2 });
  await page.goto("/bilderbuch.html?level=3&person=Held1&state=frisch&fx=levelup&t=0.5");
  await expect(page.locator(".doll-bob")).toHaveCSS("animation-name", "none");
  const canvas = page.getByTestId("levelup-canvas");
  await expect(canvas).toHaveAttribute("data-motion", "still");
  const sample = () =>
    canvas.evaluate((node) => {
      const ctx = (node as HTMLCanvasElement).getContext("2d");
      if (!ctx) {
        return "";
      }
      const { width, height } = node as HTMLCanvasElement;
      const data = ctx.getImageData(0, 0, width, height).data;
      let glow = 0;
      for (let i = 3; i < data.length; i += 32) {
        if ((data[i] ?? 0) > 24) {
          glow += 1;
        }
      }
      return `${glow}:${data[0]}:${data[1]}:${data[2]}`;
    });
  const first = await sample();
  expect(Number(first.split(":")[0])).toBeGreaterThan(10);
  await page.waitForTimeout(250);
  expect(await sample()).toBe(first);
  await context.close();
});

test("board shows four people in their colors", async ({ page }) => {
  await page.goto("/bilderbuch.html?view=board");
  await expect(page.getByRole("heading", { name: "Bestenliste" })).toBeVisible();
  const colors: Record<string, string> = {
    Held1: "rgb(255, 196, 61)",
    Held2: "rgb(222, 35, 52)",
    Held3: "rgb(2, 103, 255)",
    Held4: "rgb(138, 79, 208)",
  };
  for (const [person, color] of Object.entries(colors)) {
    const row = page.getByTestId(`board-${person}`);
    await expect(row).toContainText(person);
    await expect(row.locator(".portrait")).toHaveCSS("border-top-color", color);
    await expect(row.locator(".doll")).toHaveCount(1);
    await expect(row.locator("[data-slot=umhang]")).toHaveCount(0);
  }
  await expect(page.getByTestId("board-Held1").locator(".figure, .doll-host")).toHaveCount(1);
  const urls = await page.evaluate(() => performance.getEntriesByType("resource").map((entry) => entry.name));
  expect(urls.some((url) => url.includes("hintergrund-lichtung"))).toBe(false);
  expect(urls.some((url) => url.includes("held-ausruestung"))).toBe(false);
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations).toEqual([]);
  await page.screenshot({ path: `${SHOTS}/06-bestenliste.png`, animations: "disabled" });
});

test("the app hero is the simple doll", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await expect(page.locator(".hero")).toHaveAttribute("data-look", "bilderbuch");
  await expect(page.locator(".hero")).toHaveAttribute("data-person", "Held1");
  const figure = page.locator(".hero .figure");
  await expect(figure).toHaveAttribute("data-clothes", "einfach");
  await expect(figure).toHaveAttribute("data-pose", "ruht");
  await expect(page.locator(".hero .zzz")).toBeVisible();
  await expect(page.locator(".hero .layer-arme")).toHaveCSS("transform", "none");
  await expect(figure).toHaveAttribute("data-sex", "m");
  await expect(page.locator(".hero [data-slot=waffe]")).toHaveCount(0);
  await expect(page.locator(".hero [data-slot=umhang]")).toHaveCount(0);
  await page.getByTestId("nav-capture").click();
  await page.getByTestId("tile-PUSHUP").click();
  await page.getByTestId("amount").fill("10");
  await page.getByTestId("done").click();
  await finishReward(page);
  await page.getByRole("button", { name: "Schließen" }).click();
  await expect(page.locator(".hero .figure")).toHaveAttribute("data-pose", "frisch");
  await expect(page.locator(".hero .zzz")).toHaveCount(0);
  await expect(page.locator(".hero .figure")).toHaveAttribute("data-clothes", "einfach");
  await page.getByTestId("nav-board").click();
  await expect(page.getByTestId("board-Held1").locator(".doll")).toHaveCount(1);
  await expect(page.getByTestId("board-Held2").locator(".doll")).toHaveCount(1);
  await expect(page.getByTestId("board-Held2").locator("[data-slot=umhang]")).toHaveCount(0);
});

const LAYERS = ["kopf", "oberteil", "arme", "hose"] as const;

async function layerBoxes(page: Page): Promise<Record<(typeof LAYERS)[number], { x: number; y: number; w: number; h: number }>> {
  return page.evaluate((names) => {
    const out: Record<string, { x: number; y: number; w: number; h: number }> = {};
    for (const name of names) {
      const node = document.querySelector(`.figure [data-layer="${name}"]`);
      if (!(node instanceof Element)) {
        throw new Error(name);
      }
      const rect = node.getBoundingClientRect();
      out[name] = { x: rect.x, y: rect.y, w: rect.width, h: rect.height };
    }
    return out;
  }, LAYERS);
}

test("ruht keeps frisch boxes and the sleep mark sits beside the head", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const sizes = [
    { width: 412, height: 915 },
    { width: 360, height: 800 },
  ] as const;
  for (const person of ["Held1", "Held2"] as const) {
    const boxes: Partial<Record<"frisch" | "ruht", Awaited<ReturnType<typeof layerBoxes>>>> = {};
    for (const pose of ["frisch", "ruht"] as const) {
      await page.setViewportSize({ width: 412, height: 915 });
      await page.goto(`/bilderbuch.html?level=1&person=${person}&state=${pose}`);
      await expect(page.locator(".figure")).toHaveAttribute("data-state", pose);
      await expect(page.locator(".layer-arme")).toHaveCSS("transform", "none");
      await expect(page.locator(".layer-kopf")).toHaveCSS("transform", "none");
      if (pose === "ruht") {
        await expect(page.locator(".zzz")).toBeVisible();
        await expect(page.locator(".zzz")).toHaveCSS("animation-name", "none");
        await expect(page.locator(".layer-augen ellipse")).toHaveCount(0);
      } else {
        await expect(page.locator(".zzz")).toHaveCount(0);
      }
      boxes[pose] = await layerBoxes(page);
      for (const size of sizes) {
        await page.setViewportSize(size);
        await page.screenshot({
          path: `/opt/cursor/artifacts/s8c-${person.toLowerCase()}-${pose}-${size.width}x${size.height}.png`,
          animations: "disabled",
        });
      }
    }
    const fresh = boxes.frisch;
    const rest = boxes.ruht;
    expect(fresh && rest).toBeTruthy();
    if (!fresh || !rest) {
      continue;
    }
    for (const name of LAYERS) {
      for (const key of ["x", "y", "w", "h"] as const) {
        expect(Math.abs(fresh[name][key] - rest[name][key]), `${person} ${name} ${key}`).toBeLessThanOrEqual(1);
      }
    }
  }
});

const PEOPLE = ["Held1", "Held2", "Held3", "Held4"] as const;

async function shootPhone(page: Page, height: 915 | 892): Promise<void> {
  await page.setViewportSize({ width: 412, height });
  await page.goto("/");
  await expect(page.getByTestId("person-Held1")).toBeVisible();
  await page.screenshot({ path: `/opt/cursor/artifacts/s8b-start-${height}.png`, animations: "disabled" });
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  for (const person of PEOPLE) {
    if (person !== "Held1") {
      await page.getByTestId("top-menu").click();
      await page.getByTestId("menu-profile").click();
      await page.getByTestId(`person-${person}`).click();
      await passHero(page);
    }
    await expect(page.locator(".hero")).toHaveAttribute("data-person", person);
    await expect(page.locator(".hero .figure")).toHaveAttribute("data-clothes", "einfach");
    await expect(page.locator(".hero [data-slot=waffe]")).toHaveCount(0);
    await expect(page.locator(".hero [data-slot=umhang]")).toHaveCount(0);
    await page.screenshot({ path: `/opt/cursor/artifacts/s8b-${person.toLowerCase()}-${height}.png`, animations: "disabled" });
  }
  await page.goto("/bilderbuch.html?view=frisuren");
  await expect(page.getByTestId("hair-m-0")).toBeVisible();
  await expect(page.getByTestId("hair-w-4")).toBeVisible();
  await expect(page.locator("[data-slot=waffe]")).toHaveCount(0);
  await expect(page.locator("[data-slot=umhang]")).toHaveCount(0);
  await page.screenshot({ path: `/opt/cursor/artifacts/s8b-frisuren-${height}.png`, animations: "disabled" });
}

test("character and hairstyles at 412x915", async ({ page }) => {
  await shootPhone(page, 915);
});

test("character and hairstyles at 412x892", async ({ page }) => {
  await shootPhone(page, 892);
});

import { mkdirSync } from "node:fs";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

test("unique trophies sit on the figure at both phone heights", async ({ page }) => {
  test.setTimeout(60_000);
  for (const height of [915, 892]) {
    await page.setViewportSize({ width: 412, height });
    await page.goto("/uniques-bogen.html");
    await expect(page.locator("#laubwacht")).toBeVisible();
    await expect(page.locator("#wellenschild")).toBeVisible();
    await expect(page.locator("#sturmherz")).toBeVisible();
    await expect(page.locator("#frisch")).toBeVisible();
    if (height === 915) {
      const shoot = async (selector: string, path: string) => {
        const node = page.locator(selector);
        await node.scrollIntoViewIfNeeded();
        const box = await node.boundingBox();
        expect(box).toBeTruthy();
        await page.screenshot({ path, clip: box ?? undefined });
      };
      for (const id of ["laubwacht", "wellenschild", "sturmherz"]) {
        await shoot(`#${id} .kachel-rahmen`, `${SHOTS}/${id}-kachel.png`);
        for (const who of ["Held3-170", "Held2-170", "Held3-340", "Held2-340"]) {
          await shoot(`#${id}-${who}`, `${SHOTS}/${id}-${who}.png`);
        }
      }
    }
  }
  const report = await page.evaluate(() => {
    const bad: string[] = [];
    for (const slot of document.querySelectorAll<SVGGraphicsElement>("svg.doll [data-slot]")) {
      const box = slot.getBBox();
      if (box.width === 0 && box.height === 0) {
        continue;
      }
      if (box.x < 10 || box.y < 0 || box.x + box.width > 190 || box.y + box.height > 296) {
        bad.push(`${slot.getAttribute("data-slot")} ${box.x.toFixed(1)},${box.y.toFixed(1)} ${box.width.toFixed(1)}x${box.height.toFixed(1)}`);
      }
    }
    const bob = document.querySelector<SVGElement>("#laubwacht-Held3-170 .doll-bob");
    const cape = bob?.querySelector("[data-slot='umhang']");
    const shirt = bob?.querySelector("[data-layer='oberteil']");
    let drift = 0;
    if (bob && cape && shirt) {
      const beforeC = cape.getBoundingClientRect().y;
      const beforeS = shirt.getBoundingClientRect().y;
      bob.style.transform = "translateY(12px)";
      drift = Math.abs(cape.getBoundingClientRect().y - beforeC - (shirt.getBoundingClientRect().y - beforeS));
    } else {
      bad.push("bob");
    }
    const frisch = document.querySelector("#frisch")?.innerHTML ?? "";
    const heart = document.querySelector("#sturmherz-Held2-340")?.innerHTML ?? "";
    const shield = document.querySelector("#wellenschild-Held3-170 .doll")?.innerHTML ?? "";
    const tile = document.querySelector("#sturmherz .kachel-rahmen")?.getAttribute("style") ?? "";
    return {
      bad,
      drift,
      frischSlot: frisch.includes("data-slot"),
      heartSlot: heart.includes("data-slot"),
      heartGear: heart.includes("data-gear"),
      shieldHand: shield.includes('data-gear="ruestung"') && !shield.includes('data-gear="schild"'),
      gold: tile.includes("#c4922a"),
      figureGold: (document.querySelector("#laubwacht-Held3-170 .doll")?.innerHTML ?? "").includes("#c4922a"),
    };
  });
  expect(report.bad).toEqual([]);
  expect(report.drift).toBeLessThanOrEqual(1);
  expect(report.frischSlot).toBe(false);
  expect(report.heartSlot).toBe(false);
  expect(report.heartGear).toBe(false);
  expect(report.shieldHand).toBe(true);
  expect(report.gold).toBe(true);
  expect(report.figureGold).toBe(false);
});

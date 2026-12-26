import { mkdirSync } from "node:fs";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";
const HEIGHTS = [915, 892] as const;

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

test("equipment sheet keeps every piece on the figure", async ({ page }) => {
  test.setTimeout(60_000);
  for (const height of HEIGHTS) {
    await page.setViewportSize({ width: 412, height });
    await page.goto("/ausruestung-bogen.html");
    await expect(page.locator("#gebiet-1")).toBeVisible();
    await expect(page.locator("#gebiet-3")).toBeVisible();
    await expect(page.locator("#hoehe-90")).toBeVisible();
    await expect(page.locator("#hoehe-48")).toBeVisible();
    if (height === 915) {
      await page.locator("#gebiet-1").screenshot({ path: `${SHOTS}/p2figur-gebiet1-412x915.png` });
      await page.locator("#gebiet-2").screenshot({ path: `${SHOTS}/p2figur-gebiet2-412x915.png` });
      await page.locator("#gebiet-3").screenshot({ path: `${SHOTS}/p2figur-gebiet3-412x915.png` });
      await page.locator("#rand").screenshot({ path: `${SHOTS}/p2figur-rand-412x915.png` });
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
    const gaps: number[] = [];
    for (const pair of document.querySelectorAll("[data-slot='schuhe']")) {
      const left = pair.querySelector<SVGGraphicsElement>("[data-foot='l']");
      const right = pair.querySelector<SVGGraphicsElement>("[data-foot='r']");
      if (!left || !right) {
        bad.push("stiefel");
        continue;
      }
      const a = left.getBBox();
      const b = right.getBBox();
      gaps.push(b.x - (a.x + a.width));
    }
    const bob = document.querySelector<SVGElement>("#voll-m .doll-bob");
    const weapon = bob?.querySelector("[data-slot='waffe']");
    const shirt = bob?.querySelector("[data-layer='oberteil']");
    let drift = 0;
    if (bob && weapon && shirt) {
      const beforeW = weapon.getBoundingClientRect().y;
      const beforeS = shirt.getBoundingClientRect().y;
      bob.style.transform = "translateY(12px)";
      drift = Math.abs(weapon.getBoundingClientRect().y - beforeW - (shirt.getBoundingClientRect().y - beforeS));
    } else {
      bad.push("bob");
    }
    const quiet = document.querySelector("#hoehe-90")?.innerHTML ?? "";
    const mini = document.querySelector("#hoehe-48")?.innerHTML ?? "";
    const full = document.querySelector("#voll-m")?.innerHTML ?? "";
    return {
      bad,
      gaps,
      drift,
      quietZier: quiet.includes("data-zier"),
      quietSlot: quiet.includes('data-slot="waffe"'),
      miniSlot: mini.includes("data-slot"),
      capeFirst: full.indexOf('data-slot="umhang"') < full.indexOf('data-layer="haarHinten"'),
      zweihandOff: (document.querySelector("#zweihand")?.innerHTML ?? "").includes('data-slot="nebenhand"'),
      dual: (document.querySelector("#zwei-einhand")?.innerHTML ?? "").includes('data-hand="off"'),
    };
  });
  expect(report.bad).toEqual([]);
  expect(report.gaps.every((gap) => gap >= 1)).toBe(true);
  expect(report.drift).toBeLessThanOrEqual(1);
  expect(report.quietZier).toBe(false);
  expect(report.quietSlot).toBe(true);
  expect(report.miniSlot).toBe(false);
  expect(report.capeFirst).toBe(true);
  expect(report.zweihandOff).toBe(false);
  expect(report.dual).toBe(true);
});

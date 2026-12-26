import { mkdirSync } from "node:fs";
import { freshHeld1, PORTRAIT, readEvents, seedDays } from "./p12-truhe-seed";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";
// Hochformat 412×915, 412×892, 360×640.

test.beforeAll(() => mkdirSync(SHOTS, { recursive: true }));

for (const size of PORTRAIT) {
  test(`Schlüssel und Truhe ${size.width}x${size.height}`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(size);
    for (const keys of [0, 1, 7] as const) {
      await freshHeld1(page);
      if (keys > 0) {
        await seedDays(page, keys);
      }
      await page.getByTestId("nav-quests").click();
      const group = page.getByTestId("mission-keys");
      await expect(group).toBeVisible();
      await expect(group).toHaveText(String(keys));
      await expect(group).toHaveAttribute("aria-label", keys > 0 ? `${keys} Schlüssel, Truhe wartet` : "0 Schlüssel, keine Truhe");
      const look = await group.evaluate((node) => {
        const style = getComputedStyle(node);
        const gold = document.querySelector("[data-testid=mission-gold]")!.getBoundingClientRect();
        const self = node.getBoundingClientRect();
        const bar = document.querySelector(".mission-bar")!;
        const go = document.querySelector("[data-testid=mission-go]")!.getBoundingClientRect();
        const pouch = document.querySelector("[data-testid=mission-pouch]")?.getBoundingClientRect() ?? null;
        const chest = node.querySelector<HTMLElement>(".mini-chest");
        const overlaps = (a: DOMRect, b: DOMRect) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
        return {
          border: style.borderTopWidth,
          shadow: style.boxShadow,
          pointer: style.pointerEvents,
          tab: node.getAttribute("tabindex"),
          role: node.getAttribute("role"),
          on: chest?.getAttribute("data-on") ?? null,
          height: self.height,
          goldHeight: gold.height,
          topDelta: Math.abs(self.top - gold.top),
          overlapsGold: overlaps(self, gold),
          overlapsPouch: pouch !== null && overlaps(self, pouch),
          wrap: bar.scrollHeight - bar.clientHeight,
          page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          goHeight: go.height,
        };
      });
      expect(look.border).toBe("0px");
      expect(look.shadow).toBe("none");
      expect(look.pointer).toBe("none");
      expect(look.tab).toBeNull();
      expect(look.role).toBe("img");
      expect(look.on).toBe(keys > 0 ? "1" : "0");
      expect(Math.abs(look.height - look.goldHeight)).toBeLessThanOrEqual(1);
      expect(look.height).toBeGreaterThanOrEqual(size.height <= 640 ? 43 : 51);
      expect(look.topDelta).toBeLessThanOrEqual(1);
      expect(look.overlapsGold).toBe(false);
      expect(look.overlapsPouch).toBe(false);
      expect(look.wrap).toBeLessThanOrEqual(1);
      expect(look.page).toBeLessThanOrEqual(1);
      expect(look.goHeight).toBeGreaterThanOrEqual(size.height <= 640 ? 55 : 83);
      expect(look.goHeight).toBeLessThanOrEqual(size.height <= 640 ? 58 : 86);
      const before = (await readEvents(page)).length;
      await group.tap({ force: true });
      await expect(page.getByTestId("mission-page")).toBeVisible();
      await expect(page.locator(".area-map")).toHaveCount(0);
      expect((await readEvents(page)).length).toBe(before);
      await page.locator("body").click({ position: { x: 4, y: 4 } });
      const focused: string[] = [];
      for (let step = 0; step < 6; step += 1) {
        await page.keyboard.press("Tab");
        focused.push(await page.evaluate(() => document.activeElement?.getAttribute("data-testid") ?? ""));
      }
      expect(focused).not.toContain("mission-keys");
    }
    await page.screenshot({ path: `${SHOTS}/p12-schluessel-${size.width}x${size.height}.png`, animations: "disabled" });
  });
}

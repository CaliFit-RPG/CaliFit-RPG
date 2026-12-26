import type { Page } from "@playwright/test";
import { passHero } from "./pass-hero";
import { expect, test } from "./pixel8-fixture";

const HEIGHTS = [915, 892] as const;
const NAMES = ["umhang", "schuhe", "beine", "ruestung", "nebenhand", "handschuhe", "waffe"] as const;

test("equipment marks stay with the front figure", async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    (window as unknown as { __dollMarks?: boolean }).__dollMarks = true;
  });
  for (const height of HEIGHTS) {
    await page.setViewportSize({ width: 412, height });
    await freshWho(page);
    await page.getByTestId("person-Held1").click();
    await passHero(page);
    await page.getByTestId("nav-character").click();
    const stage = await marks(page, ".hero");
    await page.getByTestId("nav-quests").click();
    const rest = await marks(page, ".mission-hero");
    samePlace(stage, rest);
    await page.evaluate(() => {
      const host = window as unknown as Record<string, number | undefined>;
      host.__califitFightScale = 1;
      host.__califitFightSeed = 1;
    });
    await page.getByTestId("mission-go").click();
    await expect(page.getByTestId("mission-stage")).toBeVisible();
    const hop = await marks(page, ".mission-runner");
    await page.evaluate(() => {
      const runner = document.querySelector(".mission-runner");
      runner?.classList.add("lunge");
      runner?.classList.remove("hop");
    });
    const lunge = await marks(page, ".mission-runner");
    samePlace(rest, hop);
    samePlace(hop, lunge);
    await expect(page.locator(".mission-runner [data-anchor='waffe-hinten']")).toHaveCount(1);
  }
});

function samePlace(
  left: Record<string, { x: number; y: number; width: number; height: number }>,
  right: Record<string, { x: number; y: number; width: number; height: number }>,
): void {
  for (const name of NAMES) {
    expect(Math.abs(left[name].x - right[name].x) * left[name].width).toBeLessThanOrEqual(1);
    expect(Math.abs(left[name].y - right[name].y) * left[name].height).toBeLessThanOrEqual(1);
  }
}

async function marks(page: Page, root: string): Promise<Record<string, { x: number; y: number; width: number; height: number }>> {
  return page.evaluate(
    ({ selector, names }) => {
      const style = document.createElement("style");
      style.textContent = "* { animation: none !important; }";
      document.head.appendChild(style);
      const group = document.querySelector(`${selector} .doll-bob`);
      if (!group) {
        throw new Error(selector);
      }
      const box = group.getBoundingClientRect();
      const out: Record<string, { x: number; y: number; width: number; height: number }> = {};
      for (const name of names) {
        const mark = group.querySelector(`[data-mark="${name}"]`);
        if (!mark) {
          throw new Error(name);
        }
        const rect = mark.getBoundingClientRect();
        out[name] = {
          x: (rect.x - box.x) / box.width,
          y: (rect.y - box.y) / box.height,
          width: box.width,
          height: box.height,
        };
      }
      return out;
    },
    { selector: root, names: [...NAMES] },
  );
}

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

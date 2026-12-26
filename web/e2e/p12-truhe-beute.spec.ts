import { mkdirSync } from "node:fs";
import { RARITY_INK } from "../src/bilderbuch/gear/art";
import { passHero } from "./pass-hero";
import { fight, freshHeld1, PORTRAIT, readEvents, seedBossReady, seedDays, seedFor, seedStrongWithoutKeys } from "./p12-truhe-seed";
import { foundGroupWord, itemWord } from "../src/ui/mission-found-model";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";
// Hochformat 412×915, 412×892, 360×640.

test.beforeAll(() => mkdirSync(SHOTS, { recursive: true }));

test("die Truhe zeigt nur die Beute dieses Laufs", async ({ page }) => {
  test.setTimeout(180_000);
  const first = seedFor(4);
  const second = seedFor(6);
  for (const size of PORTRAIT) {
    await page.setViewportSize(size);
    await freshHeld1(page);
    await seedDays(page, 3);
    await page.getByTestId("nav-quests").click();
    await fight(page, first, 1);
    await expect(page.getByTestId("mission-banner")).toHaveText("GESCHAFFT!", { timeout: 20_000 });
    const opened = await shown(page);
    expect(opened.count).toBe(4);
    await page.getByTestId("mission-done").click();
    await page.reload();
    await passHero(page);
    await page.getByTestId("nav-quests").click();
    await expect(page.getByTestId("mission-go")).toBeVisible();
    await fight(page, second, 1);
    await expect(page.getByTestId("mission-banner")).toHaveText("GESCHAFFT!", { timeout: 20_000 });
    const again = await shown(page);
    expect(again.count).toBe(6);
    expect(again.words.join("|")).not.toBe(opened.words.join("|"));
    if (size.height === 915) {
      await page.screenshot({ path: `${SHOTS}/p12-truhe-offen-${size.width}x${size.height}.png`, animations: "disabled" });
    }
  }
});

test("ein Sieg ohne Schlüssel zeigt die graue Truhe, eine Niederlage nichts", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 412, height: 892 });
  await freshHeld1(page);
  await seedStrongWithoutKeys(page);
  await page.getByTestId("nav-quests").click();
  await expect(page.getByTestId("mission-keys")).toHaveText("0");
  await fight(page, 1, 1);
  await expect(page.getByTestId("mission-banner")).toHaveText("GESCHAFFT!", { timeout: 20_000 });
  await expect(page.getByTestId("mission-chest")).toHaveCount(0);
  await expect(page.getByTestId("mission-chest-off")).toBeVisible();
  await expect(page.getByTestId("mission-chest-off")).toHaveAttribute("aria-label", "keine Truhe");
  await expect(page.getByTestId("mission-found")).toHaveCount(0);
  await page.getByTestId("mission-done").click();

  await freshHeld1(page);
  await seedDays(page, 3);
  await page.getByTestId("nav-quests").click();
  await fight(page, 1, 120);
  await expect(page.getByTestId("mission-banner")).toHaveText("FAST!", { timeout: 20_000 });
  await expect(page.getByTestId("mission-chest")).toHaveCount(0);
  await expect(page.getByTestId("mission-chest-off")).toHaveCount(0);
  await expect(page.getByTestId("mission-found")).toHaveCount(0);
});

test("der Boss zeigt die Trophäe einmal und nicht in der Fundliste", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 412, height: 915 });
  await freshHeld1(page);
  await seedBossReady(page);
  await page.getByTestId("nav-quests").click();
  await fight(page, seedFor(10, true), 20);
  await expect(page.getByTestId("mission-banner")).toHaveText("GESCHAFFT!", { timeout: 20_000 });
  await expect(page.getByTestId("unique-found")).toHaveCount(1);
  const found = await shown(page);
  const events = await readEvents(page);
  const loot = events.filter((event) => event.payload.type === "MissionCompleted" && event.payload.missionId !== "welcome").at(-1);
  expect(loot?.payload.type).toBe("MissionCompleted");
  if (loot?.payload.type === "MissionCompleted") {
    expect(loot.payload.loot.some((item) => item.uniqueId !== undefined)).toBe(true);
    expect(found.count).toBe(loot.payload.loot.filter((item) => item.uniqueId === undefined).length);
  }
  expect(found.words.some((word) => word.includes("einzigartig"))).toBe(false);
});

test("der Rahmen trägt die Seltenheitsfarbe und der Sprechtext den Fund", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 360, height: 640 });
  await freshHeld1(page);
  await seedDays(page, 3);
  await page.getByTestId("nav-quests").click();
  await fight(page, seedFor(4), 1);
  await expect(page.getByRole("button", { name: "Truhe öffnen" })).toBeVisible();
  const found = await shown(page);
  await expect(page.getByRole("button", { name: "Truhe offen" })).toBeVisible();
  await expect(page.getByRole("group", { name: foundGroupWord(found.count) })).toBeVisible();
  for (const word of found.words) {
    await expect(page.getByRole("img", { name: word })).toBeVisible();
  }
  const colors = await page.locator("[data-testid=mission-found-item]").evaluateAll((nodes) =>
    nodes.map((node) => ({
      quality: Number(node.getAttribute("data-quality")),
      ink: node.querySelector<HTMLElement>(".kachel-rahmen")?.style.getPropertyValue("--selten") ?? "",
    })),
  );
  expect(colors.length).toBeGreaterThan(0);
  for (const color of colors) {
    expect(color.ink).toBe(RARITY_INK[color.quality]);
  }
});

async function shown(page: import("@playwright/test").Page): Promise<{ count: number; words: string[] }> {
  const events = await readEvents(page);
  const mission = [...events].reverse().find((event) => event.payload.type === "MissionCompleted" && event.payload.missionId !== "welcome" && event.payload.won && event.payload.keyUsed);
  const loot = mission?.payload.type === "MissionCompleted" ? mission.payload.loot.filter((item) => item.uniqueId === undefined) : [];
  await expect.poll(async () => page.getByTestId("mission-found-item").count()).toBe(loot.length);
  const before = await place(page);
  await page.getByTestId("mission-chest").click();
  await expect(page.getByTestId("mission-found")).toHaveAttribute("data-open", "1");
  const after = await place(page);
  expect(shift(before, after)).toBeLessThan(1);
  await page.getByTestId("mission-chest").click();
  expect(shift(after, await place(page))).toBeLessThan(1);
  const words = await page.locator("[data-testid=mission-found-item]").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("aria-label") ?? ""));
  expect(words).toEqual(loot.map((item) => itemWord(item)));
  return { count: loot.length, words };
}

async function place(page: import("@playwright/test").Page): Promise<{ banner: number; chest: number; done: number }> {
  return page.evaluate(() => {
    const box = (id: string) => document.querySelector(`[data-testid=${id}]`)?.getBoundingClientRect().top ?? -1;
    const chest = document.querySelector("[data-testid=mission-chest]")?.getBoundingClientRect().top ?? -1;
    return { banner: box("mission-banner"), chest, done: box("mission-done") };
  });
}

function shift(before: { banner: number; chest: number; done: number }, after: { banner: number; chest: number; done: number }): number {
  return Math.max(Math.abs(before.banner - after.banner), Math.abs(before.chest - after.chest), Math.abs(before.done - after.done));
}

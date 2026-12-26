import { foundGroupWord, itemWord } from "../src/ui/mission-found-model";
import { fight, freshHeld1, readEvents, seedDays, seedFor } from "./p12-truhe-seed";
import { expect, test } from "./pixel8-fixture";

// Hochformat 412×915, 412×892, 360×640.

test("Truhe, Funde und Schlüssel haben einen Namen", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 412, height: 915 });
  await freshHeld1(page);
  await page.getByTestId("nav-quests").click();
  await expect(page.getByRole("img", { name: "0 Schlüssel, keine Truhe" })).toBeVisible();
  await seedDays(page, 3);
  await page.getByTestId("nav-quests").click();
  await expect(page.getByRole("img", { name: "3 Schlüssel, Truhe wartet" })).toBeVisible();
  await fight(page, seedFor(2), 1);
  await expect(page.getByTestId("mission-banner")).toHaveText("GESCHAFFT!", { timeout: 20_000 });
  const chest = page.getByRole("button", { name: "Truhe öffnen" });
  await expect(chest).toBeVisible();
  await chest.focus();
  await expect(chest).toBeFocused();
  await page.getByRole("button", { name: "Truhe öffnen" }).click();
  const events = await readEvents(page);
  const mission = [...events].reverse().find((event) => event.payload.type === "MissionCompleted" && event.payload.won && event.payload.keyUsed);
  const loot = mission?.payload.type === "MissionCompleted" ? mission.payload.loot.filter((item) => item.uniqueId === undefined) : [];
  await expect(page.getByRole("button", { name: "Truhe offen" })).toBeVisible();
  await expect(page.getByRole("group", { name: foundGroupWord(loot.length) })).toBeVisible();
  for (const item of loot) {
    const tile = page.getByRole("img", { name: itemWord(item) });
    await expect(tile).toBeVisible();
    await expect(tile).not.toHaveAttribute("tabindex", /.+/);
  }
});

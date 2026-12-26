import { fight, freshHeld1, seedDays, seedFor } from "./p12-truhe-seed";
import { expect, test } from "./pixel8-fixture";

// Hochformat 412×915, 412×892, 360×640.

test("ohne Bewegung stehen die Funde sofort", async ({ page }) => {
  test.setTimeout(90_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const size of [
    { width: 412, height: 892 },
    { width: 360, height: 640 },
  ] as const) {
    await page.setViewportSize(size);
    await freshHeld1(page);
    await seedDays(page, 3);
    await page.getByTestId("nav-quests").click();
    await fight(page, seedFor(5), 1);
    await expect(page.getByTestId("mission-banner")).toHaveText("GESCHAFFT!", { timeout: 20_000 });
    await page.getByTestId("mission-chest").click();
    const motion = await page.locator("[data-testid=mission-found-item]").evaluateAll((nodes) =>
      nodes.map((node) => {
        const style = getComputedStyle(node);
        return { name: style.animationName, visible: style.visibility };
      }),
    );
    expect(motion.length).toBe(5);
    for (const item of motion) {
      expect(item.name).toBe("none");
      expect(item.visible).toBe("visible");
    }
  }
});

import type { Page } from "@playwright/test";
import { expect } from "./pixel8-fixture";

/** Schließt „Dein Held“, wenn die Person noch kein Aussehen hat. */
export async function passHero(page: Page): Promise<void> {
  const done = page.getByTestId("hero-done");
  const home = page.getByTestId("xp-next");
  await expect(done.or(home)).toBeVisible();
  if (await done.isVisible()) {
    await page.evaluate(() => {
      const button = document.querySelector("[data-testid='hero-done']");
      if (button instanceof HTMLButtonElement) {
        button.click();
      }
    });
    await expect(page.getByTestId("hero-screen")).toHaveCount(0, { timeout: 20_000 });
  }
  const intro = page.getByRole("dialog", { name: "Deine Sport-Begleiter!" });
  try {
    await intro.waitFor({ state: "visible", timeout: 600 });
    await intro.getByRole("button", { name: "Später" }).click();
    await expect(intro).toHaveCount(0);
  } catch {
    // Begleiter-Hinweis nicht offen
  }
}

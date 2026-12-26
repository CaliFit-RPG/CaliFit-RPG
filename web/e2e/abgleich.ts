import { expect, type Page } from "@playwright/test";

/** Öffnet Menü → Abgleich, wenn der Stand nicht schon sichtbar ist. */
export async function showAbgleich(page: Page): Promise<void> {
  const status = page.getByTestId("sync-status");
  if (await status.isVisible()) {
    return;
  }
  const item = page.getByTestId("menu-sync");
  if (!(await item.isVisible())) {
    await page.getByTestId("top-menu").click();
  }
  await item.click();
  await expect(status).toBeVisible();
}

export async function expectSync(page: Page, text: string, timeout = 15_000): Promise<void> {
  await showAbgleich(page);
  await expect(page.getByTestId("sync-status")).toHaveText(text, { timeout });
}

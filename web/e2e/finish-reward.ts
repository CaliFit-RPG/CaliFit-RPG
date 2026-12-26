import { expect, type Page } from "@playwright/test";

export async function finishReward(page: Page): Promise<void> {
  const reward = page.getByTestId("reward");
  await expect(reward).toBeVisible();
  await page.getByTestId("reward-done").click();
  await expect(reward).toHaveCount(0);
}

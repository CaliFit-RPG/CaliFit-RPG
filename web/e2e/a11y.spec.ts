import { passHero } from "./pass-hero";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./pixel8-fixture";

test("who and character have no serious axe findings", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Wer bist du?" })).toBeVisible();
  const who = await new AxeBuilder({ page }).analyze();
  expect(who.violations.filter((item) => item.impact === "serious" || item.impact === "critical")).toEqual([]);
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await expect(page.getByTestId("xp-next")).toBeVisible();
  const character = await new AxeBuilder({ page }).analyze();
  expect(character.violations.filter((item) => item.impact === "serious" || item.impact === "critical")).toEqual([]);
});

test("touch targets stay at least 48px and 130% text does not clip", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Wer bist du?" })).toBeVisible();
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await page.getByTestId("nav-capture").click();
  await page.evaluate(() => document.documentElement.classList.add("font-boost"));
  const problems = await page.evaluate(() => {
    const small = [...document.querySelectorAll("button")].filter((node) => {
      const box = node.getBoundingClientRect();
      return box.width > 0 && (box.width < 48 || box.height < 48);
    }).map((node) => node.textContent ?? "");
    const clipped = [...document.querySelectorAll("h1, h2, p, button, label, a")].filter((node) => {
      const element = node as HTMLElement;
      if (element.getClientRects().length === 0) {
        return false;
      }
      return element.scrollWidth > element.clientWidth + 1;
    }).map((node) => (node.textContent ?? "").trim());
    return { small, clipped };
  });
  expect(problems.small).toEqual([]);
  expect(problems.clipped).toEqual([]);
});

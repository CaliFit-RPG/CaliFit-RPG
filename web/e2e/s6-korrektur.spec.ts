import { finishReward } from "./finish-reward";
import { passHero } from "./pass-hero";
import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

async function held1(page: Page) {
  await page.goto("/");
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await expect(page.getByTestId("xp-next")).toBeVisible();
}

async function both(page: Page, name: string) {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.screenshot({ path: `${SHOTS}/${name}-412x915.png` });
  await page.setViewportSize({ width: 412, height: 892 });
  await page.screenshot({ path: `${SHOTS}/${name}-412x892.png` });
  await page.setViewportSize({ width: 412, height: 915 });
}

async function exported(page: Page): Promise<{ type: string; id: string; payload: { targetId?: string } }[]> {
  await page.getByTestId("top-menu").click();
  await page.getByTestId("menu-export").click();
  const text = await page.getByTestId("export-json").innerText();
  await page.getByTestId("nav-back").click();
  return JSON.parse(text) as { type: string; id: string; payload: { targetId?: string } }[];
}

test("training window keeps a single xp preview and confirms with Notiert", async ({ page }) => {
  await held1(page);
  await page.getByTestId("nav-capture").click();
  await expect(page.getByRole("button", { name: "Rückgängig" })).toHaveCount(0);
  await expect(page.getByTestId("reward")).toHaveCount(0);
  await expect(page.locator(".capture-layer").getByText(/XP/)).toHaveCount(0);
  await both(page, "s6-training-leer");

  await page.getByTestId("tile-PLANK").click();
  await page.getByTestId("amount").fill("1:30");
  await expect(page.getByTestId("preview-xp")).toHaveCount(0);
  await expect(page.locator(".capture-layer").getByText(/XP/)).toHaveCount(0);
  await expect(page.getByTestId("reward")).toHaveCount(0);
  await both(page, "s6-training-plank");

  await page.getByTestId("done").click();
  await expect(page.getByTestId("reward")).toBeVisible();
  await expect(page.locator(".capture-layer").getByText(/XP/)).toHaveCount(0);
  await both(page, "s6-training-notiert");
  await finishReward(page);
  await expect(page.locator(".stil-modal-heading")).toHaveText("Was hast du gemacht?");
  await page.getByRole("button", { name: "Schließen" }).click();
  await page.getByTestId("attr-STR").click();
  await expect(page.getByTestId("werte-STR")).toHaveAttribute("aria-label", /STÄ \d+: Grundwert \d+, Training \d+, Verteilt \d+/);
  await expect(page.getByTestId("werte-STR").locator("button")).toHaveCount(0);
  await expect(page.getByTestId("werte-STR").locator("img")).toHaveCount(3);
  await expect(page.getByTestId("life-origin")).toBeVisible();
  await expect(page.getByTestId("stat-armor")).toHaveCount(0);
  await expect(page.getByTestId("stat-days")).toBeVisible();
  await both(page, "s6-werte");
});

test("cancel leaves the log untouched and yes appends one correction", async ({ page }) => {
  await held1(page);
  await page.getByTestId("nav-capture").click();
  await page.getByTestId("tile-PUSHUP").click();
  await page.getByTestId("amount").fill("20");
  await page.getByTestId("done").click();
  await finishReward(page);
  await expect(page.locator(".stil-modal-heading")).toHaveText("Was hast du gemacht?");
  await page.getByRole("button", { name: "Schließen" }).click();

  await page.getByTestId("top-menu").click();
  await expect(page.getByTestId("menu-correct")).toHaveText("Eintrag korrigieren");
  await both(page, "s6-menu");
  await page.getByTestId("menu-correct").click();
  await expect(page.getByTestId("correct-list").getByRole("button")).toHaveCount(1);
  await both(page, "s6-liste");
  const entryId = (await page.getByTestId("correct-list").getByRole("button").getAttribute("data-testid"))?.replace("correct-", "");
  expect(entryId && entryId.length).toBeGreaterThan(10);
  await page.getByTestId("correct-list").getByRole("button").click();
  await page.getByTestId("correct-amount").fill("15");
  await page.getByTestId("correct-change").click();
  await expect(page.getByTestId("correct-confirm")).toContainText("auf 15 ändern?");
  await expect(page.getByTestId("correct-confirm")).toContainText("XP ändert sich um");
  await expect(page.getByTestId("correct-cancel")).toBeFocused();
  await both(page, "s6-aendern");
  await page.getByTestId("correct-cancel").click();
  await expect(page.getByTestId("correct-confirm")).toHaveCount(0);

  const before = await exported(page);
  expect(before.map((event) => event.type)).toEqual(["LookChosen", "ExerciseLogged"]);
  await page.getByTestId("top-menu").click();
  await page.getByTestId("menu-correct").click();
  await page.getByTestId(`correct-${entryId}`).click();
  await page.getByTestId("correct-amount").fill("15");
  await page.getByTestId("correct-change").click();
  await page.getByTestId("correct-yes").click();
  await expect(page.getByTestId("correct-list")).toContainText("15 Liegestütze");

  const after = await exported(page);
  expect(after).toHaveLength(before.length + 1);
  expect(after.filter((event) => event.type === "ExerciseLogged")).toHaveLength(1);
  expect(after.filter((event) => event.type === "EntryCorrected")).toHaveLength(1);
  expect(after.some((event) => event.id === entryId)).toBe(true);
});

test("removing appends a void and warns when the level falls", async ({ page }) => {
  await held1(page);
  await page.getByTestId("nav-capture").click();
  await page.getByTestId("tile-PUSHUP").click();
  await page.getByTestId("amount").fill("15");
  await page.getByTestId("done").click();
  await finishReward(page);
  await expect(page.locator(".stil-modal-heading")).toHaveText("Was hast du gemacht?");
  await page.getByRole("button", { name: "Schließen" }).click();
  await expect(page.getByTestId("chip-level")).toHaveText("2");
  await page.getByTestId("point-STR").click();
  await expect(page.getByTestId("point-STR")).toHaveCount(0);

  await page.getByTestId("top-menu").click();
  await page.getByTestId("menu-correct").click();
  await page.getByTestId("correct-list").getByRole("button").click();
  await page.getByTestId("correct-remove").click();
  await expect(page.getByTestId("correct-confirm")).toContainText("entfernen?");
  await expect(page.getByTestId("correct-confirm")).toContainText("Stufe sinkt auf 1");
  await expect(page.getByTestId("correct-cancel")).toBeFocused();
  await both(page, "s6-entfernen");
  await page.getByTestId("correct-cancel").click();
  const kept = await exported(page);
  expect(kept.map((event) => event.type).sort()).toEqual(["ExerciseLogged", "LookChosen", "PointAllocated"]);

  await page.getByTestId("top-menu").click();
  await page.getByTestId("menu-correct").click();
  await page.getByTestId("correct-list").getByRole("button").click();
  await page.getByTestId("correct-remove").click();
  await page.getByTestId("correct-yes").click();
  await expect(page.getByTestId("correct-empty")).toHaveText("Keine Einträge der letzten 7 Tage.");
  const gone = await exported(page);
  expect(gone).toHaveLength(kept.length + 1);
  expect(gone.filter((event) => event.type === "EntryVoided")).toHaveLength(1);
  expect(gone.some((event) => event.type === "ExerciseLogged")).toBe(true);
  expect(gone.some((event) => event.type === "PointAllocated")).toBe(true);
  await page.getByTestId("nav-character").click();
  await expect(page.getByTestId("chip-level")).toHaveText("1");
});

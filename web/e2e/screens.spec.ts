import { finishReward } from "./finish-reward";
import { passHero } from "./pass-hero";
import { mkdirSync } from "node:fs";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

async function readyWho(page: import("@playwright/test").Page) {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Wer bist du?" })).toBeVisible();
}

async function logExercise(page: import("@playwright/test").Page, tile: string, amount: string) {
  await page.getByTestId("nav-capture").click();
  await page.getByTestId(tile).click();
  await page.getByTestId("amount").fill(amount);
  await page.getByTestId("done").click();
  await finishReward(page);
}

test("10 Liegestütze zählen in dieser Woche, nie trainiert ruht", async ({ page }) => {
  await readyWho(page);
  await page.screenshot({ path: `${SHOTS}/w2-wer.png` });
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await expect(page.getByTestId("xp-next")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/w2-held.png` });
  await logExercise(page, "tile-PUSHUP", "10");
  await page.screenshot({ path: `${SHOTS}/w2-eintragen.png` });
  await page.getByRole("button", { name: "Schließen" }).click();
  await expect(page.getByTestId("xp-next")).toHaveText("20 / 29 XP");
  await expect(page.getByTestId("attr-STR")).toHaveAttribute("data-base", "5");
  await expect(page.getByTestId("attr-STR")).toHaveAttribute("data-form", "1");
  await page.getByTestId("nav-board").click();
  await expect(page.getByTestId("board-xp-Held1")).toHaveText("20 XP");
  await expect(page.getByTestId("resting-Held2")).toHaveAttribute("aria-label", "ruht");
  await expect(page.getByTestId("resting-Held1")).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/w2-bestenliste.png` });
});

test("15 Liegestütze öffnen einen Punkt", async ({ page }) => {
  await readyWho(page);
  await page.getByTestId("person-Held3").click();
  await passHero(page);
  await logExercise(page, "tile-PUSHUP", "15");
  await page.getByRole("button", { name: "Schließen" }).click();
  await expect(page.getByTestId("xp-next")).toHaveText("1 / 95 XP");
  await page.getByTestId("attr-STR").click();
  await expect(page.getByRole("dialog", { name: "Werte" })).toBeFocused();
  await expect(page.getByTestId("xp-value")).toHaveText("30 XP");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByTestId("chip-level")).toHaveText("2");
  await expect(page.getByTestId("attr-STR")).toHaveAttribute("data-base", "6");
  await expect(page.getByTestId("attr-STR")).toHaveAttribute("data-form", "1");
  await expect(page.getByTestId("point-STR")).toBeVisible();
  await page.getByTestId("point-STR").click();
  await expect(page.getByTestId("point-STR")).toHaveCount(0);
  await expect(page.getByTestId("attr-STR")).toHaveAttribute("data-points", "1");
});

test("Plank 1:30 gibt 36 Punkte und Level 2", async ({ page }) => {
  await readyWho(page);
  await page.getByTestId("person-Held4").click();
  await passHero(page);
  await logExercise(page, "tile-PLANK", "1:30");
  await page.getByRole("button", { name: "Schließen" }).click();
  await expect(page.getByTestId("chip-level")).toHaveText("2");
});

test("das Trainingsfenster hat kein Rückgängig", async ({ page }) => {
  await readyWho(page);
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await logExercise(page, "tile-PUSHUP", "10");
  await expect(page.getByRole("button", { name: "Rückgängig" })).toHaveCount(0);
  await expect(page.getByTestId("reward")).toHaveCount(0);
  await expect(page.locator(".stil-modal-heading")).toHaveText("Was hast du gemacht?");
  await page.getByRole("button", { name: "Schließen" }).click();
  await expect(page.getByTestId("xp-next")).toHaveText("20 / 29 XP");
});

test("Doppeltippen auf Fertig schreibt ein Ereignis", async ({ page }) => {
  await readyWho(page);
  await page.getByTestId("person-Held2").click();
  await passHero(page);
  await page.getByTestId("nav-capture").click();
  await page.getByTestId("tile-PUSHUP").click();
  await page.getByTestId("amount").fill("10");
  await page.getByTestId("done").evaluate((element) => {
    const button = element as HTMLButtonElement;
    button.click();
    button.click();
  });
  await expect(page.getByTestId("reward")).toBeVisible();
  await finishReward(page);
  await page.getByTestId("top-menu").click();
  await page.getByTestId("menu-export").click();
  const exported = await page.getByTestId("export-json").innerText();
  expect(exported.split("ExerciseLogged").length - 1).toBe(1);
  expect(exported).not.toContain("Bearer");
  await page.screenshot({ path: `${SHOTS}/w2-export.png` });
});

test("Schließen und Öffnen behält Person und Punkte", async ({ page }) => {
  await readyWho(page);
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await logExercise(page, "tile-SQUAT", "10");
  await page.reload();
  await expect(page.getByTestId("xp-next")).toBeVisible();
  await expect(page.getByTestId("xp-next")).not.toHaveText("0 / 29 XP");
  await expect(page.getByText("Wer bist du?")).toHaveCount(0);
});

test("langsamer Store zeigt den Ladezustand ohne Platzhalterwerte", async ({ page }) => {
  await page.goto("/?delay=2000");
  await expect(page.getByTestId("loading")).toHaveText("Wird geladen …");
  await expect(page.getByText("0 XP")).toHaveCount(0);
  await expect(page.getByText("Level 1")).toHaveCount(0);
  await expect(page.getByText("ruht")).toHaveCount(0);
  await expect(page.getByTestId("nav-capture")).toBeDisabled();
  await page.screenshot({ path: `${SHOTS}/w2-laden.png` });
  await expect(page.getByRole("heading", { name: "Wer bist du?" })).toBeVisible({ timeout: 15_000 });
});

test("Ladefehler bietet Nochmal versuchen", async ({ page }) => {
  await page.goto("/?fail=1");
  await expect(page.getByTestId("load-error")).toHaveText("Das Laden hat nicht geklappt.");
  await expect(page.getByTestId("nav-capture")).toBeDisabled();
  await expect(page.getByText("0 XP")).toHaveCount(0);
  await expect(page.getByText("ruht")).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/w2-fehler.png` });
  await page.getByTestId("retry").click();
  await expect(page.getByRole("heading", { name: "Wer bist du?" })).toBeVisible();
});

test("Profil wechselt die Person", async ({ page }) => {
  await readyWho(page);
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await page.getByTestId("top-menu").click();
  await page.getByTestId("menu-profile").click();
  await page.screenshot({ path: `${SHOTS}/w2-profil.png` });
  await page.getByTestId("person-Held2").click();
  await passHero(page);
  await expect(page.locator(".hero")).toHaveAttribute("data-person", "Held2");
});

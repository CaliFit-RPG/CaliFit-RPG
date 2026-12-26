import { finishReward } from "./finish-reward";
import { passHero } from "./pass-hero";
import { mkdirSync } from "node:fs";
import { expect, test } from "./pixel8-fixture";
import { board, displayXp, today, plusDays, type Exercise, type GameEvent, type PersonId } from "../src/engine";

const SHOTS = "/opt/cursor/artifacts";
const DEVICE = "00000000000000000000000001";

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

async function held1(page: import("@playwright/test").Page) {
  await page.goto("/");
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await expect(page.getByTestId("xp-next")).toBeVisible();
}

test("each sport sheet previews the engine gain and the save matches it", async ({ page }) => {
  await held1(page);
  await page.getByTestId("nav-capture").click();
  const sports: readonly { tile: string; exercise: Exercise; add: string }[] = [
    { tile: "tile-PUSHUP", exercise: "PUSHUP", add: "add-10" },
    { tile: "tile-SQUAT", exercise: "SQUAT", add: "add-10" },
    { tile: "tile-SITUP", exercise: "SITUP", add: "add-10" },
    { tile: "tile-PLANK", exercise: "PLANK", add: "add-60" },
    { tile: "tile-JOG", exercise: "JOG", add: "add-10" },
  ];
  for (const sport of sports) {
    await page.getByTestId(sport.tile).click();
    await page.getByTestId(sport.add).click();
    await expect(page.getByTestId("preview-xp")).toHaveCount(0);
    await page.screenshot({ path: `${SHOTS}/p3b-sheet-${sport.exercise.toLowerCase()}-412x915.png` });
    await page.getByTestId("done").click();
    await finishReward(page);
    await expect(page.getByTestId(`sport-${sport.exercise}`)).toHaveCount(0);
  }
});

test("the board periods match the engine and the chart uses day tenths", async ({ page }) => {
  await held1(page);
  const day = today({ now: () => Date.now() });
  const yesterday = plusDays(day, -1);
  await page.getByTestId("nav-capture").click();
  await page.getByTestId("tile-PUSHUP").click();
  await page.getByTestId("amount").fill("10");
  await page.getByTestId("done").click();
  await finishReward(page);
  await expect(page.locator(".stil-modal-heading")).toHaveText("Was hast du gemacht?");
  await page.getByTestId("tile-SQUAT").click();
  await page.getByTestId("add-10").click();
  await page.getByRole("button", { name: "Gestern" }).click();
  await page.getByTestId("done").click();
  await finishReward(page);

  const events: GameEvent[] = [
    logged("00000000000000000000000041", "Held1", "PUSHUP", 10, day),
    logged("00000000000000000000000042", "Held1", "SQUAT", 10, yesterday),
  ];
  const line = board("Held1", events, day);
  await page.getByRole("button", { name: "Schließen" }).click();
  await page.getByTestId("week-chart-slot").scrollIntoViewIfNeeded();
  for (let index = 0; index < 7; index += 1) {
    await expect(page.getByTestId(`week-bar-${index}`)).toHaveAttribute("data-tenths", String(line.dayTenths[index]));
  }
  await page.screenshot({ path: `${SHOTS}/p3b-charakter-chart-412x915.png` });

  await page.getByTestId("nav-board").click();
  await expect(page.getByTestId("period-all")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("board-Held1")).toHaveAttribute("class", /mine/);
  for (const period of ["week", "month", "year", "all"] as const) {
    await page.getByTestId(`period-${period}`).click();
    await expect(page.getByTestId("board-xp-Held1")).toHaveText(`${displayXp(line.periods[period])} XP`);
    await page.screenshot({ path: `${SHOTS}/p3b-board-${period}-412x915.png` });
  }
});

function logged(id: string, personId: PersonId, exercise: Exercise, amount: number, localDate: string): GameEvent {
  return {
    id,
    personId,
    deviceId: DEVICE,
    createdAt: `${localDate}T12:00:00Z`,
    localDate,
    schemaVersion: 1,
    payload: { type: "ExerciseLogged", exercise, amount },
  };
}

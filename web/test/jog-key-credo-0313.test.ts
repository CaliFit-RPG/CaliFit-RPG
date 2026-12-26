import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";
import type { Exercise, GameEvent } from "../src/engine";
import { dayKeyProgress } from "../src/game/project-game";
import { exerciseEvent } from "../src/ui/journal";
import { computeCapturePreview } from "../src/ui/sport-sheet-model";

const DAY = "2026-12-08";
const DEV = "01ARZ3NDEKTSV4RRFFQ69G5FAV";

function sportEvent(exercise: Exercise, amount: number, minuteOffset: number): GameEvent {
  return exerciseEvent({
    personId: "Held3",
    deviceId: DEV,
    exercise,
    amount,
    localDate: DAY,
    nowMs: Date.parse(`2026-12-08T08:${String(minuteOffset).padStart(2, "0")}:00.000Z`),
  });
}

describe("Joggen 10m = Key Credo UI (0.31.3)", () => {
  it("liefert jogMinutes und setsByExercise exakt in dayKeyProgress", () => {
    expect(dayKeyProgress([], "Held3", DAY)).toMatchObject({
      jogMinutes: 0,
      setsByExercise: { PUSHUP: 0, SQUAT: 0, SITUP: 0, PLANK: 0, JOG: 0 },
      earnedToday: 0,
      totalToday: 0,
    });

    const partial = [sportEvent("JOG", 6.5, 1), sportEvent("PUSHUP", 15, 2)];
    expect(dayKeyProgress(partial, "Held3", DAY)).toMatchObject({
      jogMinutes: 6.5,
      setsByExercise: { PUSHUP: 1, SQUAT: 0, SITUP: 0, PLANK: 0, JOG: 1 },
      exercisesWith3Sets: 0,
      earnedToday: 0,
    });

    const tenMin = [sportEvent("JOG", 10, 3)];
    expect(dayKeyProgress(tenMin, "Held3", DAY)).toMatchObject({
      jogMinutes: 10,
      setsByExercise: { JOG: 1 },
      exercisesWith3Sets: 1,
      earnedToday: 1,
      totalToday: 1,
    });

    const threeSetsShort = [sportEvent("JOG", 3, 4), sportEvent("JOG", 3, 5), sportEvent("JOG", 3, 6)];
    expect(dayKeyProgress(threeSetsShort, "Held3", DAY)).toMatchObject({
      jogMinutes: 9,
      setsByExercise: { JOG: 3 },
      exercisesWith3Sets: 1,
      earnedToday: 1,
    });
  });

  it("berechnet computeCapturePreview für Joggen ohne irreführendes Satz 1/3", () => {
    const nowMs = Date.parse("2026-12-08T10:00:00.000Z");

    expect(computeCapturePreview({ events: [], person: "Held3", exercise: "JOG", amountText: "2", day: DAY, nowMs })).toMatchObject({
      keysGain: 0,
      setProgress: null,
      jogKeyProgress: null,
      jogMinHint: true,
      keyExerciseProgress: null,
    });

    expect(computeCapturePreview({ events: [], person: "Held3", exercise: "JOG", amountText: "6:30", day: DAY, nowMs })).toMatchObject({
      keysGain: 0,
      setProgress: null,
      jogKeyProgress: { currentMinutes: 6.5, targetMinutes: 10 },
      jogMinHint: false,
      keyExerciseProgress: null,
    });

    expect(computeCapturePreview({ events: [], person: "Held3", exercise: "JOG", amountText: "10", day: DAY, nowMs })).toMatchObject({
      keysGain: 1,
      setProgress: null,
      jogKeyProgress: null,
      jogMinHint: false,
      keyExerciseProgress: null,
    });

    const fourMinEvents = [sportEvent("JOG", 4, 1)];
    expect(computeCapturePreview({ events: fourMinEvents, person: "Held3", exercise: "JOG", amountText: "6", day: DAY, nowMs })).toMatchObject({
      keysGain: 1,
      setProgress: null,
      jogKeyProgress: null,
      jogMinHint: false,
    });

    const threePushups = [sportEvent("PUSHUP", 10, 1), sportEvent("PUSHUP", 10, 2), sportEvent("PUSHUP", 10, 3)];
    expect(computeCapturePreview({ events: threePushups, person: "Held3", exercise: "JOG", amountText: "10", day: DAY, nowMs })).toMatchObject({
      keysGain: 0,
      setProgress: null,
      jogKeyProgress: null,
      jogMinHint: false,
      keyExerciseProgress: 2,
    });

    const tenJogEvents = [sportEvent("JOG", 10, 1)];
    expect(computeCapturePreview({ events: tenJogEvents, person: "Held3", exercise: "JOG", amountText: "5", day: DAY, nowMs })).toMatchObject({
      keysGain: 0,
      setProgress: null,
      jogKeyProgress: null,
      jogMinHint: false,
      keyExerciseProgress: null,
    });
  });

  it("rendert DailyKeysCard und SportSheet visuell korrekt mit 0/10m, 6:30/10 Min., +1 Schlüssel und ✓", async () => {
    const bundled = await build({
      stdin: {
        contents: `
          import { render } from "preact";
          import { DailyKeysCard } from "./goals-panel";
          import { SportSheet } from "./sport-sheet";

          const dailyGoal = {
            id: "daily-all",
            scope: "daily",
            periodKey: "${DAY}",
            title: "Tagesaufgaben",
            unit: "Aufgaben",
            current: 1,
            target: 3,
            done: false,
            claimed: false,
            claimable: false,
            goldReward: 30,
            keyReward: 1,
            tasks: [],
          };
          const emptyKeys = {
            distinctExercises: 0,
            maxSetsOneExercise: 0,
            exercisesWith3Sets: 0,
            jogMinutes: 0,
            setsByExercise: { PUSHUP: 0, SQUAT: 0, SITUP: 0, PLANK: 0, JOG: 0 },
            earnedToday: 0,
            dailyClaimed: false,
            totalToday: 0,
          };
          const doneJogKeys = {
            distinctExercises: 1,
            maxSetsOneExercise: 1,
            exercisesWith3Sets: 1,
            jogMinutes: 10,
            setsByExercise: { PUSHUP: 0, SQUAT: 0, SITUP: 0, PLANK: 0, JOG: 1 },
            earnedToday: 1,
            dailyClaimed: false,
            totalToday: 1,
          };
          render(
            <div>
              <div id="card-empty">
                <DailyKeysCard keys={emptyKeys} daily={dailyGoal} />
              </div>
              <div id="card-done">
                <DailyKeysCard keys={doneJogKeys} daily={dailyGoal} />
              </div>
              <div id="sheet-630">
                <SportSheet
                  exercise="JOG"
                  amount="6:30"
                  problem={null}
                  really={false}
                  onAmount={() => {}}
                  events={[]}
                  person="Held3"
                  day="${DAY}"
                />
              </div>
              <div id="sheet-10">
                <SportSheet
                  exercise="JOG"
                  amount="10"
                  problem={null}
                  really={false}
                  onAmount={() => {}}
                  events={[]}
                  person="Held3"
                  day="${DAY}"
                />
              </div>
            </div>,
            document.getElementById("root"),
          );
        `,
        resolveDir: fileURLToPath(new URL("../src/ui/", import.meta.url)),
        loader: "tsx",
      },
      bundle: true,
      format: "iife",
      write: false,
      jsx: "automatic",
      jsxImportSource: "preact",
      plugins: [
        {
          name: "css-leer",
          setup(result) {
            result.onLoad({ filter: /\.css$/ }, () => ({ contents: "", loader: "js" }));
          },
        },
      ],
    });
    const css =
      readFileSync(new URL("../src/ui/app.css", import.meta.url), "utf8") +
      "\n" +
      readFileSync(new URL("../src/ui/goals-panel.css", import.meta.url), "utf8");
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
      await page.setContent(`<!doctype html><style>${css}</style><div id="root"></div>`);
      await page.addScriptTag({ content: bundled.outputFiles[0]?.text ?? "" });

      const emptyJogChip = await page.locator("#card-empty [data-testid='daily-key-ex-JOG']").innerText();
      expect(emptyJogChip).toContain("0/10m");
      const emptyRule = await page.locator("#card-empty [data-testid='daily-key-rule']").innerText();
      expect(emptyRule).toContain("3 Sätze oder");
      expect(emptyRule).toContain("10 Min. = 1 Übung ✓");

      const doneCount = await page.locator("#card-done [data-testid='daily-keys-count']").innerText();
      expect(doneCount.trim()).toBe("1/3");
      const doneJogChip = await page.locator("#card-done [data-testid='daily-key-ex-JOG']").innerText();
      expect(doneJogChip).toContain("✓");

      const preview630 = await page.locator("#sheet-630 [data-testid='sport-preview']").innerText();
      expect(preview630).toContain("6:30/10 Min.");
      expect(preview630).not.toContain("Satz");

      const preview10 = await page.locator("#sheet-10 [data-testid='sport-preview']").innerText();
      expect(preview10).toContain("+1 Schlüssel");
    } finally {
      await browser.close();
    }
  });
});

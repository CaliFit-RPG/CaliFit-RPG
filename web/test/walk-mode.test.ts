import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";
import { encodeExerciseAmount } from "../src/engine/mechanics";
import { parseStrictEventJson } from "../src/engine/json";
import { interpretCapture } from "../src/ui/capture";
import { exerciseEvent } from "../src/ui/journal";
import {
  WALK_HARD_MAX_MINUTES,
  WALK_MIN_MINUTES,
  WALK_SOFT_MAX_MINUTES,
  formatWalk,
  walkToRunMinutes,
} from "../src/ui/run-mode";
import { addAmount, canAdd, canSubtract, stepAmount } from "../src/ui/sport-amount";
import { computeCapturePreview } from "../src/ui/sport-sheet-model";

const DEV = "01ARZ3NDEKTSV4RRFFQ69G5FAV";
const DAY = "2026-12-26";
const NOW = Date.parse(`${DAY}T10:00:00Z`);

describe("Laufen-Modi: Joggen (1:1) & Spazieren (2:1, ab 10 Min.)", () => {
  it("erzwingt das harte 10-Minuten-Minimum für Spazieren (auch mit confirmed=true)", () => {
    expect(WALK_MIN_MINUTES).toBe(10);
    const nine = interpretCapture("JOG", "9m", false, false, NOW, "walk");
    expect(nine).toEqual({ ok: false, message: "Spazieren erst ab 10 Min.", really: false });

    // Negativ-Test: Bestätigung darf hartes Minimum nicht umgehen
    const nineConfirmed = interpretCapture("JOG", "9", false, true, NOW, "walk");
    expect(nineConfirmed).toEqual({ ok: false, message: "Spazieren erst ab 10 Min.", really: false });

    const oneConfirmed = interpretCapture("JOG", "1m", false, true, NOW, "walk");
    expect(oneConfirmed).toEqual({ ok: false, message: "Spazieren erst ab 10 Min.", really: false });
  });

  it("rechnet Spazieren exakt im Verhältnis 2:1 um und speichert ungerade Minuten verlustfrei als unit:'s'", () => {
    expect(walkToRunMinutes(10)).toBe(5);
    expect(walkToRunMinutes(15)).toBe(7.5);
    expect(walkToRunMinutes(20)).toBe(10);
    expect(formatWalk(20)).toBe("20m");

    // 10m Spazieren -> 5m Laufen, 30 XP
    const plan10 = interpretCapture("JOG", "10m", false, false, NOW, "walk");
    expect(plan10).toEqual({ ok: true, amount: 5, localDate: DAY });
    const prev10 = computeCapturePreview({
      events: [],
      person: "Held1",
      exercise: "JOG",
      amountText: "10m",
      day: DAY,
      nowMs: NOW,
      runMode: "walk",
    });
    expect(prev10?.walkEquivalentMinutes).toBe(5);
    expect(prev10?.walkMinHint).toBe(false);
    expect(prev10?.xp).toBe(30);
    expect(prev10?.keysGain).toBe(0);

    // 15m Spazieren (ungerade!) -> 7.5m = 450s mit unit:'s', strikt akzeptiert vom JSON-Parser
    const plan15 = interpretCapture("JOG", "15m", false, false, NOW, "walk");
    expect(plan15).toEqual({ ok: true, amount: 7.5, localDate: DAY });
    expect(encodeExerciseAmount("JOG", 7.5)).toEqual({ amount: 450, unit: "s" });
    const ev15 = exerciseEvent({
      personId: "Held1",
      deviceId: DEV,
      exercise: "JOG",
      amount: 7.5,
      localDate: DAY,
      nowMs: NOW,
    });
    expect(ev15.payload).toEqual({ type: "ExerciseLogged", exercise: "JOG", amount: 450, unit: "s" });
    const wire = JSON.stringify({
      createdAt: ev15.createdAt,
      deviceId: ev15.deviceId,
      id: ev15.id,
      localDate: ev15.localDate,
      payload: { amount: 450, exercise: "JOG", unit: "s" },
      personId: ev15.personId,
      schemaVersion: 1,
      type: "ExerciseLogged",
    });
    expect(parseStrictEventJson(wire)).not.toBeNull();

    // 20m Spazieren -> 10m Laufen, 60 XP, +1 Tagesschlüssel
    const prev20 = computeCapturePreview({
      events: [],
      person: "Held1",
      exercise: "JOG",
      amountText: "20m",
      day: DAY,
      nowMs: NOW,
      runMode: "walk",
    });
    expect(prev20?.walkEquivalentMinutes).toBe(10);
    expect(prev20?.xp).toBe(60);
    expect(prev20?.keysGain).toBe(1);
  });

  it("kombiniert Spazieren und Joggen am selben Tag für den Tagesschlüssel und respektiert Soft-/Hard-Max", () => {
    const walk10 = exerciseEvent({
      personId: "Held2",
      deviceId: DEV,
      exercise: "JOG",
      amount: walkToRunMinutes(10),
      localDate: DAY,
      nowMs: NOW,
    });
    const combined = computeCapturePreview({
      events: [walk10],
      person: "Held2",
      exercise: "JOG",
      amountText: "5m",
      day: DAY,
      nowMs: NOW + 1000,
      runMode: "jog",
    });
    expect(combined?.keysGain).toBe(1);

    // Unterhalb 10 Min. gibt die Live-Vorschau direkt den Hinweis
    const underMin = computeCapturePreview({
      events: [],
      person: "Held2",
      exercise: "JOG",
      amountText: "5",
      day: DAY,
      nowMs: NOW,
      runMode: "walk",
    });
    expect(underMin?.walkMinHint).toBe(true);
    expect(underMin?.xp).toBe(0);
    expect(underMin?.walkEquivalentMinutes).toBeNull();

    // SoftMax 240, HardMax 600
    const soft = interpretCapture("JOG", String(WALK_SOFT_MAX_MINUTES + 1), false, false, NOW, "walk");
    expect(soft).toEqual({ ok: false, message: "Wirklich so lange?", really: true });
    const softOk = interpretCapture("JOG", String(WALK_SOFT_MAX_MINUTES + 1), false, true, NOW, "walk");
    expect(softOk).toEqual({ ok: true, amount: 120.5, localDate: DAY });
    const hard = interpretCapture("JOG", String(WALK_HARD_MAX_MINUTES + 1), false, true, NOW, "walk");
    expect(hard).toEqual({ ok: false, message: "Das ist zu viel.", really: false });

    // Stepper & Clamp im Walk-Modus
    expect(addAmount("JOG", "", 20, "walk")).toBe("20m");
    expect(stepAmount("JOG", "20m", 1, "walk")).toBe("21m");
    expect(addAmount("JOG", "595m", 15, "walk")).toBe("600m");
    expect(canAdd("JOG", "600m", "walk")).toBe(false);
    expect(canSubtract("JOG", "0m", "walk")).toBe(false);
    expect(canAdd("JOG", "350m", "walk")).toBe(true);
  });

  it("zeigt Pflicht-Tutorial-Pop-up (ohne X/Escape) und den Umschalter Joggen/Spazieren in Chromium", async () => {
    const bundled = await build({
      stdin: {
        contents: `
          import { render } from "preact";
          import { useState } from "preact/hooks";
          import { CaptureModal } from "./capture-modal";
          import { WalkUpdateModal } from "./walk-update-modal";
          import { projectWeeklyGoals } from "../game/goals";
          import { project } from "../engine";
          const DAY = "2026-12-26";
          const events = [];
          const goals = projectWeeklyGoals(events, "Held1", DAY);
          const family = project(events, DAY);
          function App() {
            const [confirmed, setConfirmed] = useState(0);
            const [showTutorial, setShowTutorial] = useState(true);
            const [mode, setMode] = useState("jog");
            const [exercise, setExercise] = useState("JOG");
            const [amount, setAmount] = useState("10m");
            return (
              <div>
                <div data-testid="confirmed-count">{String(confirmed)}</div>
                <CaptureModal
                  person="Held1"
                  events={events}
                  day={DAY}
                  poolTenths={0}
                  goals={goals}
                  family={family}
                  exercise={exercise}
                  amount={amount}
                  problem={null}
                  really={false}
                  runMode={mode}
                  onRunMode={(next) => {
                    setMode(next);
                    setAmount(next === "walk" ? "20m" : "10m");
                  }}
                  onExercise={setExercise}
                  onAmount={setAmount}
                  onSubmit={() => {}}
                  onConfirm={() => {}}
                  onClaimGoal={() => {}}
                  onCloseSport={() => setExercise(null)}
                  onClose={() => {}}
                />
                {showTutorial ? (
                  <WalkUpdateModal
                    onConfirm={() => {
                      setConfirmed((n) => n + 1);
                      setShowTutorial(false);
                    }}
                    onTry={() => {
                      setConfirmed((n) => n + 1);
                      setShowTutorial(false);
                      setMode("walk");
                      setExercise("JOG");
                      setAmount("20m");
                    }}
                  />
                ) : null}
              </div>
            );
          }
          render(<App />, document.getElementById("root"));
        `,
        resolveDir: fileURLToPath(new URL("../src/ui/", import.meta.url)),
        loader: "tsx",
      },
      bundle: true,
      format: "iife",
      write: false,
      jsx: "automatic",
      jsxImportSource: "preact",
      define: { "import.meta.env.MODE": '"test"' },
      plugins: [{ name: "css-leer", setup(r) { r.onLoad({ filter: /\.css$/ }, () => ({ contents: "", loader: "js" })); } }],
    });
    const appCss = readFileSync(new URL("../src/ui/app.css", import.meta.url), "utf8");
    const walkCss = readFileSync(new URL("../src/ui/walk-update-modal.css", import.meta.url), "utf8");
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    try {
      await page.setContent(`<!doctype html><style>body{margin:0}${appCss}${walkCss}</style><div id="root"></div><script>${bundled.outputFiles[0]?.text ?? ""}</script>`);
      // 1) Pflicht-Tutorial hat keinen Schließen-Button und lässt sich per Escape nicht schließen
      await page.getByTestId("walk-update-modal").waitFor({ state: "visible", timeout: 5000 });
      expect(await page.locator(".walk-intro-layer .stil-close").count()).toBe(0);
      await page.keyboard.press("Escape");
      expect(await page.getByTestId("walk-update-modal").isVisible()).toBe(true);
      await page.getByTestId("walk-intro-confirm").click();
      expect(await page.getByTestId("walk-update-modal").count()).toBe(0);
      expect(await page.getByTestId("confirmed-count").innerText()).toBe("1");

      // 2) CaptureModal: Kachel heißt „Laufen“, Joggen hat Sekunden-Leiste
      expect(await page.getByTestId("tile-JOG").innerText()).toContain("Laufen");
      expect(await page.getByTestId("jog-seconds-bar").isVisible()).toBe(true);

      // 3) Wechsel auf Spazieren: keine Sekunden-Leiste, +10m/+15m/+30m, 20m -> = 10m Laufen, +60 XP, +1 Schlüssel
      await page.getByTestId("run-mode-walk").click();
      expect(await page.getByTestId("jog-seconds-bar").count()).toBe(0);
      expect(await page.getByTestId("add-10").innerText()).toBe("+10m");
      expect(await page.getByTestId("add-15").innerText()).toBe("+15m");
      expect(await page.getByTestId("add-30").innerText()).toBe("+30m");
      expect(await page.getByTestId("sport-walk-equiv").innerText()).toContain("= 10m Laufen");
      expect(await page.getByTestId("sport-preview").innerText()).toContain("+60 XP");
      expect(await page.getByTestId("sport-preview-key").innerText()).toContain("+1 Schlüssel");

      // 4) Unter 10 Min. im Spazieren-Modus zeigt sofort den Mindestdauer-Hinweis
      await page.getByTestId("amount").fill("5m");
      expect(await page.getByTestId("sport-walk-min-hint").innerText()).toContain("ab 10 Min.");
      expect(errors).toEqual([]);
    } finally {
      await browser.close();
    }
  });
});

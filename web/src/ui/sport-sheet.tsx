import { useEffect, useMemo, useRef } from "preact/hooks";
import { displayXp, normalizedAmount, type Exercise, type GameEvent, type PersonId } from "../engine";
import { GoldKeyGlyph } from "./goals-panel";
import { computeCapturePreview } from "./sport-sheet-model";
import { ADD_STEPS, addAmount, addLabel, canAdd, canSubtract, formatJog, resetAmount, stepAmount } from "./sport-amount";
import { WALK_ADD_STEPS, readLastWalkAmount, type RunMode } from "./run-mode";
import { OrangeButton } from "./stil/orange-button";

const FIELD: Record<Exercise, string> = {
  PUSHUP: "Wie viele?",
  SQUAT: "Wie viele?",
  SITUP: "Wie viele?",
  PLANK: "Sekunden oder 1:30",
  JOG: "Minuten oder 12:30",
};

const JOG_SECOND_STEPS: readonly number[] = [-10 / 60, -1 / 60, 1 / 60, 10 / 60, 30 / 60];

export function lastAmountText(events: readonly GameEvent[], person: PersonId, exercise: Exercise): string | null {
  let latest: { at: number; amount: number } | null = null;
  for (const event of events) {
    if (event.personId !== person || event.payload.type !== "ExerciseLogged" || event.payload.exercise !== exercise) {
      continue;
    }
    const at = Date.parse(event.createdAt);
    if (latest === null || (Number.isFinite(at) && at >= latest.at)) {
      latest = {
        at: Number.isFinite(at) ? at : 0,
        amount: normalizedAmount(exercise, event.payload.amount, event.payload.unit),
      };
    }
  }
  if (latest === null) {
    return null;
  }
  if (exercise === "PLANK" && latest.amount >= 60) {
    const mins = Math.floor(latest.amount / 60);
    const secs = String(latest.amount % 60).padStart(2, "0");
    return `${mins}:${secs}`;
  }
  if (exercise === "JOG") {
    return formatJog(latest.amount);
  }
  return String(latest.amount);
}

export function SportSheet(props: {
  exercise: Exercise;
  amount: string;
  problem: string | null;
  really: boolean;
  onAmount: (value: string) => void;
  onSubmit?: () => void;
  events?: readonly GameEvent[];
  person?: PersonId;
  day?: string;
  poolTenths?: number;
  runMode?: RunMode;
  onRunMode?: (mode: RunMode) => void;
}) {
  const root = useRef<HTMLElement>(null);
  const mode: RunMode = props.exercise === "JOG" ? (props.runMode ?? "jog") : "jog";
  const isWalk = props.exercise === "JOG" && mode === "walk";
  const steps = isWalk ? WALK_ADD_STEPS : ADD_STEPS[props.exercise];
  const lastText = useMemo(() => {
    if (!props.person) {
      return null;
    }
    if (isWalk) {
      return readLastWalkAmount(props.person);
    }
    return props.events ? lastAmountText(props.events, props.person, props.exercise) : null;
  }, [props.events, props.person, props.exercise, isWalk]);
  const livePreview = useMemo(() => {
    if (!props.events || !props.person || !props.day) {
      return null;
    }
    return computeCapturePreview({
      events: props.events,
      person: props.person,
      exercise: props.exercise,
      amountText: props.amount,
      day: props.day,
      nowMs: Date.now(),
      runMode: mode,
    });
  }, [props.events, props.person, props.day, props.exercise, props.amount, mode]);

  useEffect(() => {
    const node = root.current;
    if (!node) {
      return;
    }
    const keep = () => {
      const scroll = node.closest(".capture-rest");
      const layer = node.closest(".capture-layer");
      const submit = layer?.querySelector<HTMLElement>("[data-testid=done], [data-testid=really-yes]");
      if (!scroll || !submit || !(scroll instanceof HTMLElement) || !scroll.contains(submit)) {
        return;
      }
      const frame = scroll.getBoundingClientRect();
      const box = submit.getBoundingClientRect();
      if (box.bottom > frame.bottom) {
        scroll.scrollTop += box.bottom - frame.bottom + 8;
      }
    };
    keep();
    const input = node.querySelector("#amount");
    input?.addEventListener("focus", keep);
    window.visualViewport?.addEventListener("resize", keep);
    return () => {
      input?.removeEventListener("focus", keep);
      window.visualViewport?.removeEventListener("resize", keep);
      const scroll = node.closest(".capture-rest");
      if (scroll instanceof HTMLElement) {
        scroll.scrollTop = 0;
      }
    };
  }, [props.really, props.problem]);
  return (
    <section class="sport-sheet" data-testid={`sport-${props.exercise}`} ref={root}>
      {props.exercise === "JOG" ? (
        <div class="run-mode-switch" role="tablist" aria-label="Laufart" data-testid="run-mode-switch">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "jog"}
            class={mode === "jog" ? "run-mode-btn on" : "run-mode-btn"}
            data-testid="run-mode-jog"
            onClick={() => props.onRunMode?.("jog")}
          >
            <svg viewBox="0 0 24 24" class="run-mode-ico" aria-hidden="true">
              <path d="M3 16h7l3-4 4 2 2-3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
              <circle cx="15" cy="5.5" r="2" fill="currentColor" />
              <path d="M12.5 9.5l2 2.5 3.5 1.5M12.5 9.5l-3.5 1.5-2 2M14.5 12l-1.5 4-4 3M14.5 12l2.5 3.5 1 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
            <span>Joggen</span>
            <small>1×</small>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "walk"}
            class={mode === "walk" ? "run-mode-btn on" : "run-mode-btn"}
            data-testid="run-mode-walk"
            onClick={() => props.onRunMode?.("walk")}
          >
            <svg viewBox="0 0 24 24" class="run-mode-ico" aria-hidden="true">
              <circle cx="12.5" cy="5" r="2" fill="currentColor" />
              <path d="M12 8.5l-1 5-2.5 6.5M12 8.5l2.5 4.5 2 7M12 8.5l-3.5 3M12 8.5l3.5 2.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
              <path d="M3 20.5h18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" opacity="0.45" />
            </svg>
            <span>Spazieren</span>
            <small>2:1</small>
          </button>
        </div>
      ) : null}
      <form
        class="stepper"
        onSubmit={(event) => {
          event.preventDefault();
          props.onSubmit?.();
        }}
      >
        <button type="button" class="wood-btn" data-testid="amount-minus" aria-label="weniger" disabled={!canSubtract(props.exercise, props.amount, mode)} onClick={() => props.onAmount(stepAmount(props.exercise, props.amount, -1, mode))}>
          −
        </button>
        <input
          id="amount"
          data-testid="amount"
          aria-label={isWalk ? "Spazieren in Minuten (ab 10)" : FIELD[props.exercise]}
          inputMode={isWalk ? "numeric" : props.exercise === "PLANK" || props.exercise === "JOG" ? "text" : "decimal"}
          value={props.amount}
          onInput={(event) => props.onAmount(event.currentTarget.value)}
        />
        <button type="button" class="wood-btn" data-testid="amount-plus" aria-label="mehr" disabled={!canAdd(props.exercise, props.amount, mode)} onClick={() => props.onAmount(stepAmount(props.exercise, props.amount, 1, mode))}>
          +
        </button>
      </form>
      <div class="quick">
        {lastText !== null ? (
          <button
            type="button"
            class="wood-btn quick-last"
            data-testid="amount-last"
            onClick={() => props.onAmount(lastText)}
          >
            ↺ {lastText}
          </button>
        ) : null}
        {steps.map((delta) => (
          <button
            key={delta}
            type="button"
            class="wood-btn"
            data-testid={`add-${delta}`}
            disabled={!canAdd(props.exercise, props.amount, mode)}
            onClick={() => props.onAmount(addAmount(props.exercise, props.amount, delta, mode))}
          >
            {addLabel(props.exercise, delta)}
          </button>
        ))}
        <button type="button" class="wood-btn" data-testid="amount-reset" aria-label="auf null" onClick={() => props.onAmount(resetAmount(props.exercise))}>
          ✕
        </button>
      </div>
      {props.exercise === "JOG" && !isWalk ? (
        <div class="quick quick-sec" data-testid="jog-seconds-bar">
          {JOG_SECOND_STEPS.map((delta) => {
            const secs = Math.round(delta * 60);
            const testId = secs < 0 ? `jog-sec-minus-${Math.abs(secs)}` : `jog-sec-plus-${secs}`;
            const enabled = secs < 0 ? canSubtract("JOG", props.amount) : canAdd("JOG", props.amount);
            return (
              <button
                key={secs}
                type="button"
                class="wood-btn"
                data-testid={testId}
                disabled={!enabled}
                onClick={() => props.onAmount(addAmount("JOG", props.amount, delta))}
              >
                {addLabel("JOG", delta)}
              </button>
            );
          })}
        </div>
      ) : null}
      {livePreview !== null || (props.poolTenths ?? 0) > 0 || (props.amount.trim().length > 0 && !canAdd(props.exercise, props.amount, mode)) ? (
        <div class="sport-preview" data-testid="sport-preview" aria-live="polite">
          {livePreview !== null ? (
            livePreview.walkMinHint ? (
              <span class="sport-preview-pool" data-testid="sport-walk-min-hint">
                Spazieren ab 10 Min. (= 5 Min. Laufen)
              </span>
            ) : (
              <>
                {livePreview.walkEquivalentMinutes !== null ? (
                  <span class="sport-preview-equiv" data-testid="sport-walk-equiv">
                    = {formatJog(livePreview.walkEquivalentMinutes)} Laufen
                  </span>
                ) : null}
                <span class="sport-preview-xp">
                  {livePreview.xp > 0 ? `+${livePreview.xp} XP` : "Tageslimit 1.000 XP"}
                </span>
                {livePreview.levelUp !== null ? <span class="sport-preview-lv">→ St. {livePreview.levelUp}!</span> : null}
                {livePreview.keysGain > 0 ? (
                  <span class="sport-preview-key" data-testid="sport-preview-key">
                    <GoldKeyGlyph />+{livePreview.keysGain} Schlüssel
                  </span>
                ) : livePreview.keyExerciseProgress !== null ? (
                  <span class="sport-preview-key-progress" data-testid="sport-preview-key-ex">
                    <GoldKeyGlyph />
                    {livePreview.keyExerciseProgress}/3 Übungen
                  </span>
                ) : livePreview.jogKeyProgress !== null ? (
                  <span class="sport-preview-key-progress" data-testid="sport-preview-jog-key">
                    <GoldKeyGlyph />
                    {Math.round(livePreview.jogKeyProgress.currentMinutes * 60) % 60 !== 0
                      ? formatJog(livePreview.jogKeyProgress.currentMinutes)
                      : String(Math.round(livePreview.jogKeyProgress.currentMinutes))}
                    /{livePreview.jogKeyProgress.targetMinutes} Min.
                  </span>
                ) : livePreview.setProgress !== null ? (
                  <span class="sport-preview-pool">Satz {livePreview.setProgress}/3</span>
                ) : livePreview.jogMinHint ? (
                  <span class="sport-preview-pool" data-testid="sport-jog-min-hint">
                    <GoldKeyGlyph />
                    ab 3 Min. für Schlüssel
                  </span>
                ) : null}
              </>
            )
          ) : null}
          {props.amount.trim().length > 0 && !canAdd(props.exercise, props.amount, mode) ? (
            <span class="sport-preview-pool" data-testid="sport-max-hint">Max. erreicht</span>
          ) : null}
          {(props.poolTenths ?? 0) > 0 ? (
            <span class="sport-preview-pool">Erholungsbonus +{displayXp(props.poolTenths ?? 0)} XP</span>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

/** Problemtext und Absende-Knopf. Liegt außerhalb von `.capture-rest`, damit kurze Fenster ihn nicht abschneiden. */
export function CaptureSubmit(props: {
  problem: string | null;
  really: boolean;
  submitting?: boolean;
  onSubmit: () => void;
  onConfirm: () => void;
}) {
  return (
    <div class="capture-submit" data-testid="capture-submit">
      {props.problem ? <p class="problem">{props.problem}</p> : null}
      <div aria-live="polite">
        {props.really ? (
          <OrangeButton label="Ja, stimmt" testId="really-yes" disabled={props.submitting} onClick={props.onConfirm} />
        ) : (
          <OrangeButton label="Fertig" image="/art/stil/hantel.webp" testId="done" disabled={props.submitting} onClick={props.onSubmit} />
        )}
      </div>
    </div>
  );
}

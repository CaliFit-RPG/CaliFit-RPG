import { useEffect, useRef, useState } from "preact/hooks";
import type { Exercise, GameEvent, PersonId } from "../engine";
import { dayStamp, entryLabel, recentEntries, type LivingEntry } from "./capture";
import { changeEffect, changeQuestion, draftAmount, removeEffect, removeQuestion } from "./correct-model";
import { formatQuick } from "./sport-amount";

type Ask = { readonly kind: "change" | "remove"; readonly text: string; readonly amount: number };

const EMPTY = "Keine Einträge der letzten 7 Tage.";

/** Eigene Einträge der letzten 7 Tage. Ändern und Entfernen nur nach Bestätigung. */
export function CorrectScreen(props: {
  events: readonly GameEvent[];
  person: PersonId;
  day: string;
  onChange: (targetId: string, amount: number, exercise?: Exercise) => void;
  onRemove: (targetId: string) => void;
  onBack: () => void;
}) {
  const entries = recentEntries(props.events, props.person, props.day);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const selected = entries.find((entry) => entry.id === selectedId) ?? null;
  useEffect(() => {
    if (ask) {
      cancel.current?.focus();
    }
  }, [ask]);
  useEffect(() => {
    if (!ask) {
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") {
        return;
      }
      event.preventDefault();
      setAsk(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [ask]);
  const open = (entry: LivingEntry) => {
    setSelectedId(entry.id);
    setDraft(formatQuick(entry.exercise, entry.amount));
    setError(null);
    setAsk(null);
  };
  const requestChange = () => {
    if (!selected) {
      return;
    }
    const parsed = draftAmount(selected.exercise, draft);
    if (!parsed.ok) {
      setError(parsed.message);
      return;
    }
    if (
      selected.exercise === "JOG"
        ? Math.round(parsed.amount * 60) === Math.round(selected.amount * 60)
        : parsed.amount === selected.amount
    ) {
      setError(null);
      return;
    }
    const nowMs = Date.now();
    const effect = changeEffect(props.events, props.person, props.day, selected, parsed.amount, nowMs);
    setError(null);
    setAsk({ kind: "change", amount: parsed.amount, text: changeQuestion(selected, parsed.amount, effect) });
  };
  const requestRemove = () => {
    if (!selected) {
      return;
    }
    const nowMs = Date.now();
    const effect = removeEffect(props.events, props.person, props.day, selected, nowMs);
    setError(null);
    setAsk({ kind: "remove", amount: selected.amount, text: removeQuestion(selected, effect) });
  };
  const confirm = () => {
    if (!selected || !ask) {
      return;
    }
    if (ask.kind === "change") {
      props.onChange(selected.id, ask.amount, selected.exercise);
    } else {
      props.onRemove(selected.id);
    }
    setAsk(null);
    setSelectedId(null);
  };
  return (
    <section class="stil-screen correct-screen" data-testid="correct-screen" aria-label="Eintrag korrigieren">
      <h2 class="screen-title">Eintrag korrigieren</h2>
      <div class="stil-screen-body">
        <button
          type="button"
          class="wood-btn"
          data-testid="nav-back"
          onClick={() => {
            if (selected !== null) {
              setAsk(null);
              setDraft("");
              setError(null);
              setSelectedId(null);
              return;
            }
            props.onBack();
          }}
        >
          Zurück
        </button>
        {selected === null ? (
          entries.length === 0 ? (
            <p data-testid="correct-empty">{EMPTY}</p>
          ) : (
            <div class="stack" data-testid="correct-list">
              {entries.map((entry) => (
                <button type="button" class="wood-btn" key={entry.id} data-testid={`correct-${entry.id}`} onClick={() => open(entry)}>
                  {dayStamp(entry.localDate)} {entryLabel(entry.exercise, entry.amount)}
                </button>
              ))}
            </div>
          )
        ) : (
          <div class="stack" data-testid="correct-detail">
            <p>
              {dayStamp(selected.localDate)} {entryLabel(selected.exercise, selected.amount)}
            </p>
            <input
              class="member-input"
              data-testid="correct-amount"
              aria-label="Menge"
              inputMode={selected.exercise === "PLANK" || selected.exercise === "JOG" ? "text" : "decimal"}
              value={draft}
              onInput={(event) => setDraft(event.currentTarget.value)}
            />
            {error ? <p class="problem">{error}</p> : null}
            <button type="button" class="wood-btn" data-testid="correct-change" onClick={requestChange}>
              Menge ändern
            </button>
            <button type="button" class="wood-btn menu-danger" data-testid="correct-remove" onClick={requestRemove}>
              Eintrag entfernen
            </button>
          </div>
        )}
        {ask ? (
          <div class="correct-confirm" role="dialog" aria-modal="true" aria-label="Bestätigen" data-testid="correct-confirm">
            <p>{ask.text}</p>
            <button
              type="button"
              class={ask.kind === "remove" ? "wood-btn menu-danger" : "wood-btn"}
              data-testid="correct-yes"
              onClick={confirm}
            >
              {ask.kind === "change" ? "Ja, ändern ✓" : "Ja, entfernen ✓"}
            </button>
            <button type="button" class="wood-btn" data-testid="correct-cancel" ref={cancel} onClick={() => setAsk(null)}>
              Abbrechen
            </button>
          </div>
        ) : null}
      </div>
    </section>
  );
}

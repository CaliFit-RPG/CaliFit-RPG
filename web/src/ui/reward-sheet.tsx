import { useEffect, useRef } from "preact/hooks";
import { dollVars } from "../bilderbuch/colors";
import { LevelUpCanvas } from "../bilderbuch/figure";
import { heldHtml } from "../bilderbuch/figure-model";
import { gearSlots } from "../bilderbuch/gear/wear";
import { projectPerson, type Attribute, type GameEvent, type LookChoice, type PersonId } from "../engine";
import { wornPieces } from "../game/worn";
import { sheetDoll } from "./sheet-model";
import { rayCrown, type RewardSummary } from "./reward-sheet-model";

const ATTR_LABEL: Record<Attribute, string> = {
  STR: "Stärke",
  DEX: "Geschick",
  DEF: "Verteidigung",
  END: "Ausdauer",
};

function keepCanvas(): void {
  return undefined;
}

function KeyBadgeIcon() {
  return (
    <svg class="reward-key-icon" viewBox="0 0 36 36" aria-hidden="true">
      <circle cx="14" cy="16" r="8" fill="var(--xp-gold)" stroke="var(--dark)" stroke-width="3" />
      <path d="M20 16h12v6h-4v4h-5v-4" fill="var(--xp-gold)" stroke="var(--dark)" stroke-width="3" />
    </svg>
  );
}

/** Belohnung nach „Fertig“. Bleibt offen, bis der Haken, Zurück oder Escape kommt. */
export function RewardSheet(props: {
  person: PersonId;
  look: LookChoice | null;
  summary: RewardSummary;
  events: readonly GameEvent[];
  day: string;
  onClose: () => void;
}) {
  const done = useRef<HTMLButtonElement>(null);
  const close = useRef(props.onClose);
  const dismiss = useRef<() => void>(() => close.current());
  close.current = props.onClose;
  const summary = props.summary;
  const doll = sheetDoll(props.person, props.look);
  const level = projectPerson(props.person, props.events, props.day).level;
  const pieces = wornPieces(props.events, props.person, level);
  const figure = heldHtml(props.person, "frisch", doll, pieces.length > 0 ? gearSlots(pieces, doll.sex, true) : undefined);
  const keysEarned = summary.keysEarned ?? 0;

  useEffect(() => {
    const mark = { califitReward: 1 };
    history.pushState(mark, "");
    let popped = false;
    const finish = () => {
      if (!popped) {
        popped = true;
        close.current();
      }
    };
    const onPop = () => finish();
    const request = () => {
      if (history.state && (history.state as { califitReward?: number }).califitReward === 1) {
        history.back();
        return;
      }
      finish();
    };
    dismiss.current = request;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        request();
        return;
      }
      if (event.key !== "Tab") {
        return;
      }
      const node = document.querySelector("[data-testid=reward]");
      if (!(node instanceof HTMLElement)) {
        return;
      }
      const items = [...node.querySelectorAll<HTMLElement>("button")].filter((item) => !item.hasAttribute("disabled"));
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) {
        event.preventDefault();
        return;
      }
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !node.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !node.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("popstate", onPop);
    document.addEventListener("keydown", onKey, true);
    done.current?.focus();
    return () => {
      window.removeEventListener("popstate", onPop);
      document.removeEventListener("keydown", onKey, true);
      if (!popped && history.state && (history.state as { califitReward?: number }).califitReward === 1) {
        history.replaceState(null, "");
      }
    };
  }, []);

  return (
    <div class="reward-layer">
      <div class={summary.levelUp ? "reward-card is-levelup" : "reward-card"} data-testid="reward" role="dialog" aria-modal="true" aria-label={summary.label}>
        <p class={summary.levelUp ? "reward-banner is-levelup" : "reward-banner"} data-testid="reward-banner">
          {summary.levelUp ? "LEVEL UP!" : "GESCHAFFT!"}
        </p>
        <div class="reward-stage look-bilderbuch">
          <svg class="reward-rays" viewBox="0 0 200 200" aria-hidden="true" dangerouslySetInnerHTML={{ __html: rayCrown() }} />
          {summary.levelUp ? <LevelUpCanvas frozen={null} loop onDone={keepCanvas} /> : null}
          <div
            class="reward-doll doll-host"
            style={dollVars(doll)}
            data-sex={doll.sex}
            data-hair={doll.hair}
            dangerouslySetInnerHTML={{ __html: figure }}
          />
        </div>
        {summary.xp > 0 ? (
          <p class="reward-xp" data-testid="reward-xp" aria-hidden="true">
            <img src="/art/stil/xp.webp" alt="" width={48} height={48} />
            <span class="reward-xp-val">+{summary.xp}</span>
            <span class="reward-xp-unit">XP</span>
          </p>
        ) : (
          <p class="reward-cap-note" data-testid="reward-xp">
            Tageslimit 1.000 XP erreicht
          </p>
        )}
        {summary.stats.length > 0 || keysEarned > 0 ? (
          <div class="reward-gains" aria-hidden="true">
            {summary.stats.map((row) => (
              <p key={row.id} class={`reward-gain reward-gain-${row.tone}`} data-testid={`reward-stat-${row.id}`}>
                <span class="reward-gain-name">{ATTR_LABEL[row.id]}</span>
                <b class="reward-gain-val">{row.valueText}</b>
              </p>
            ))}
            {keysEarned > 0 ? (
              <p class="reward-gain reward-gain-key" data-testid="reward-key">
                <KeyBadgeIcon />
                <span class="reward-gain-name">Schlüssel</span>
                <b class="reward-gain-val">+{keysEarned}</b>
              </p>
            ) : null}
          </div>
        ) : null}
        {summary.levelUp ? (
          <div class="reward-rank" aria-hidden="true">
            <p class="reward-lv-pill" data-testid="reward-level">
              <span>Level</span>
              <b>{summary.levelAfter}</b>
            </p>
            {summary.newPoints > 0 ? (
              <p class="reward-point" data-testid="reward-star">
                <span class="band-star" />
                <b>+{summary.newPoints}</b>
                <span>{summary.newPoints === 1 ? "Punkt" : "Punkte"}</span>
              </p>
            ) : null}
          </div>
        ) : null}
        <button type="button" class="reward-done" aria-label="Fertig" data-testid="reward-done" ref={done} onClick={() => dismiss.current()}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 12.5 L9.2 18 L20 6" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
      </div>
    </div>
  );
}

import type { ComponentChildren } from "preact";
import { Portrait } from "../bilderbuch/figure";
import type { PersonId } from "../engine";
import { DISCARD_TITLE, SIGN_IN_AGAIN } from "../google-login";
import { STATUS_SIGN_IN } from "../sync/status";
import { BAND_ITEMS, BandIcon } from "./band-icon";
import { GoogleButton } from "./google-button";
import { WoodBand } from "./stil/wood-band";
import type { BandId, Destination, InstallPrompt } from "./app-types";

export function Band({
  disabled,
  current,
  points = 0,
  nudge = false,
  gearBadge = 0,
  goalBadge = 0,
  onNavigate,
}: {
  disabled: boolean;
  current: BandId | null;
  points?: number;
  nudge?: boolean;
  gearBadge?: number;
  goalBadge?: number;
  onNavigate: (page: Destination) => void;
}) {
  return (
    <div class="band-wrap">
      <nav class="band" aria-label="Bereiche">
        {BAND_ITEMS.map((item) => (
          <button
            key={item.id}
            type="button"
            data-testid={item.testId}
            disabled={disabled}
            aria-label={
              item.id === "skills" && nudge
                ? "Fähigkeiten, etwas zu tun"
                : item.id === "gear" && gearBadge > 0
                  ? `Ausrüstung, ${gearBadge} neu`
                  : item.id === "capture" && goalBadge > 0
                    ? `Erfassen, ${goalBadge} Ziel bereit`
                    : item.label
            }
            aria-current={current === item.id ? "page" : undefined}
            class={current === item.id ? "on" : undefined}
            onClick={() => onNavigate(item.id)}
          >
            <BandIcon id={item.id} />
            {item.id === "capture" && goalBadge > 0 ? <span class="band-star" data-testid="nav-goal-star" aria-hidden="true" /> : null}
            {item.id === "character" && points > 0 ? <span class="band-star" data-testid="nav-star" aria-hidden="true" /> : null}
            {item.id === "gear" && gearBadge > 0 ? (
              <span class="band-badge" data-testid="nav-gear-badge" aria-hidden="true">
                {gearBadge > 9 ? "9+" : gearBadge}
              </span>
            ) : null}
            {item.id === "skills" && nudge ? <span class="band-dot" data-testid="nav-skills-dot" aria-hidden="true" /> : null}
          </button>
        ))}
      </nav>
      <WoodBand />
    </div>
  );
}

export function SignInAgain(props: {
  clientId: string;
  onCredential: (credential: string) => void;
  onUnavailable: () => void;
}) {
  return (
    <div class="notice" data-testid="signin-again">
      <p data-testid="signin-status">{STATUS_SIGN_IN}</p>
      <p data-testid="signin-again-label">{SIGN_IN_AGAIN}</p>
      <GoogleButton clientId={props.clientId} autoSelect onCredential={props.onCredential} onUnavailable={props.onUnavailable} />
    </div>
  );
}

export function DiscardCard(props: { copied: boolean; onSave: () => void; onYes: () => void; onNo: () => void }) {
  return (
    <ScreenCard title={DISCARD_TITLE}>
      <button type="button" class="wood-btn" data-testid="discard-save" onClick={props.onSave}>
        {props.copied ? "Kopiert" : "Einträge sichern"}
      </button>
      <button type="button" class="wood-btn" data-testid="discard-yes" onClick={props.onYes}>
        Ja
      </button>
      <button type="button" class="wood-btn" data-testid="discard-no" onClick={props.onNo}>
        Nein
      </button>
    </ScreenCard>
  );
}

export function ScreenCard(props: { title: string; testId?: string; children?: ComponentChildren }) {
  return (
    <section class="stil-screen" data-testid={props.testId} aria-label={props.title}>
      <h2 class="screen-title">{props.title}</h2>
      <div class="stil-screen-body">{props.children}</div>
    </section>
  );
}

export function PersonButton(props: { person: PersonId; label?: string; onClick: () => void; testId?: string; selected?: boolean }) {
  return (
    <button
      type="button"
      class={props.selected ? "wood-btn person-btn on" : "wood-btn person-btn"}
      data-testid={props.testId ?? `person-${props.person}`}
      aria-pressed={props.selected === undefined ? undefined : props.selected}
      onClick={props.onClick}
    >
      <Portrait person={props.person} level={1} frame="who" />
      <span>{props.label ?? props.person}</span>
    </button>
  );
}

export function BackButton(props: { onBack: () => void }) {
  return (
    <button type="button" class="wood-btn" data-testid="nav-back" onClick={props.onBack}>
      Zurück
    </button>
  );
}

export function InstallHint(props: { prompt: InstallPrompt | null }) {
  if (!props.prompt) {
    return null;
  }
  return (
    <button type="button" class="pill-line" data-testid="install-app" onClick={() => void props.prompt?.prompt()}>
      Installieren
    </button>
  );
}

import { GoldKeyGlyph } from "./goals-panel";
import { Modal } from "./stil/modal";
import "./walk-update-modal.css";

function JogCardArt() {
  return (
    <svg viewBox="0 0 88 64" class="walk-intro-art" aria-hidden="true">
      <rect x="0" y="0" width="88" height="64" rx="12" fill="#ffe9bd" />
      <ellipse cx="46" cy="54" rx="28" ry="5" fill="#e5c88f" />
      <path d="M12 24h14M8 32h18M14 40h10" stroke="#e07a12" stroke-width="3" stroke-linecap="round" opacity="0.7" />
      <path
        d="M32 42 L44 26 L56 26 L68 38 C73 41 76 44 74 48 C72 51 64 52 50 51 L33 49 C29 48 29 45 32 42 Z"
        fill="#f06b2b"
        stroke="#2a2118"
        stroke-width="2.8"
        stroke-linejoin="round"
      />
      <path d="M31 48 L73 48" stroke="#fff8e8" stroke-width="3" stroke-linecap="round" />
      <path d="M48 28 L55 34 M53 26 L60 32" stroke="#fff8e8" stroke-width="2.2" stroke-linecap="round" />
      <circle cx="64" cy="15" r="7" fill="#ffd159" stroke="#2a2118" stroke-width="2.2" />
    </svg>
  );
}

function WalkCardArt() {
  return (
    <svg viewBox="0 0 88 64" class="walk-intro-art" aria-hidden="true">
      <rect x="0" y="0" width="88" height="64" rx="12" fill="#dff3d8" />
      <circle cx="66" cy="16" r="8" fill="#ffd159" stroke="#2a2118" stroke-width="2.2" />
      <path d="M6 52 Q28 40 50 48 T84 44 L84 64 L6 64 Z" fill="#9bc782" />
      <path d="M22 64 C28 50 44 48 54 44" fill="none" stroke="#f5e3ba" stroke-width="9" stroke-linecap="round" />
      <rect x="17" y="28" width="6" height="18" rx="2" fill="#7c5232" stroke="#2a2118" stroke-width="2.2" />
      <circle cx="20" cy="24" r="11" fill="#4f9b53" stroke="#2a2118" stroke-width="2.4" />
      <circle cx="17" cy="21" r="3" fill="#77bf6d" opacity="0.7" />
      <circle cx="48" cy="22" r="5" fill="#ffd3a8" stroke="#2a2118" stroke-width="2.2" />
      <path d="M47 28 L44 39 L40 50 M47 28 L52 39 L55 50 M47 30 L40 36 M47 30 L54 35" fill="none" stroke="#2a2118" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
      <path d="M44 30 L51 30 L53 39 L42 39 Z" fill="#2e82c9" stroke="#2a2118" stroke-width="1.8" stroke-linejoin="round" />
    </svg>
  );
}

/** Einmaliges, bestätigungspflichtiges Tutorial-Pop-up zur Umstellung von „Joggen“ auf „Laufen“ inkl. Spazieren (2:1). */
export function WalkUpdateModal(props: {
  onConfirm: () => void;
  onTry: () => void;
}) {
  return (
    <Modal
      banner="NEU"
      title="Laufen: Jetzt auch Spazieren!"
      framed
      dismissible={false}
      dimClass="walk-intro-layer"
      onClose={() => {}}
    >
      <div class="walk-intro" data-testid="walk-update-modal">
        <h2 class="walk-intro-title">Laufen: Jetzt auch Spazieren!</h2>

        <div class="walk-intro-compare" aria-label="Vergleich Joggen und Spazieren im Verhältnis 2 zu 1">
          <div class="walk-intro-card is-jog">
            <JogCardArt />
            <strong>Joggen</strong>
            <span class="walk-intro-rate">
              10 Min. = <GoldKeyGlyph />1
            </span>
          </div>
          <span class="walk-intro-ratio" aria-hidden="true">2 : 1</span>
          <div class="walk-intro-card is-walk">
            <WalkCardArt />
            <strong>Spazieren</strong>
            <span class="walk-intro-rate">
              20 Min. = <GoldKeyGlyph />1
            </span>
          </div>
        </div>

        <ul class="walk-intro-points">
          <li>
            <b>„Joggen“ heißt jetzt „Laufen“:</b> Beim Eintragen wechselst du oben einfach zwischen <b>Joggen</b> und <b>Spazieren</b>.
          </li>
          <li>
            <b>Fair im Verhältnis 2 : 1:</b> 20 Min. Spazieren zählen wie 10 Min. Joggen (1 Tagesschlüssel, volle Ausdauer-XP &amp; Phönix-Wachstum).
          </li>
          <li>
            <b>Ab 10 Minuten:</b> Spaziergänge zählen ab 10 Min. und lassen sich am selben Tag mit Joggen kombinieren.
          </li>
        </ul>

        <div class="walk-intro-actions">
          <button
            type="button"
            class="walk-intro-try"
            data-testid="walk-intro-try"
            onClick={props.onTry}
          >
            Direkt testen
          </button>
          <button
            type="button"
            class="walk-intro-go"
            data-testid="walk-intro-confirm"
            onClick={props.onConfirm}
          >
            Verstanden!
          </button>
        </div>
      </div>
    </Modal>
  );
}

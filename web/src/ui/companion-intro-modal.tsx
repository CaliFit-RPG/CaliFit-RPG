import { companionSvg } from "../bilderbuch/companions";
import { COMPANIONS } from "../game/companions";
import { Modal } from "./stil/modal";
import "./companion-board.css";

/** Einmaliges Einführungs-Pop-up für das neue Begleitersystem im laufenden App-Betrieb. */
export function CompanionIntroModal(props: {
  onChoose: () => void;
  onDismiss: () => void;
}) {
  return (
    <Modal banner="NEU" title="Deine Sport-Begleiter!" framed dimClass="companion-intro-layer" onClose={props.onDismiss}>
      <div class="comp-intro" data-testid="companion-intro-modal">
        <h2 class="comp-intro-title">Deine Sport-Begleiter!</h2>
        <div class="comp-intro-parade" aria-hidden="true">
          {COMPANIONS.map((c) => (
            <div class="comp-intro-item" key={c.id}>
              <span class="comp-intro-art" dangerouslySetInnerHTML={{ __html: companionSvg(c.id, 1) }} />
              <span>{c.exerciseLabel}</span>
            </div>
          ))}
        </div>
        <p class="comp-intro-lead">
          Wähle ab sofort einen von 5 treuen Gefährten, der deinen Helden mit Auren & Zaubern stärkt.
        </p>
        <ul class="comp-intro-points">
          <li>🐾 <b>Alle 5 sofort ab Stufe 1 wählbar</b> – finde deinen Favoriten.</li>
          <li>💪 <b>Training lässt sie wachsen</b> – kumulierte Sport-Meilensteine schalten höhere Stufen frei.</li>
          <li>✨ <b>Eigene Begleiter-Skills</b> – unter Fähigkeiten oben auf „Begleiter“ schalten & mit Gold ausbauen.</li>
        </ul>
        <div class="comp-intro-actions">
          <button type="button" class="comp-intro-later" data-testid="companion-intro-later" onClick={props.onDismiss}>
            Später
          </button>
          <button type="button" class="comp-intro-go" data-testid="companion-intro-choose" onClick={props.onChoose}>
            Begleiter wählen
          </button>
        </div>
      </div>
    </Modal>
  );
}

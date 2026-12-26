import { useState } from "preact/hooks";
import type { CharmId } from "../engine";
import { charmSilhouetteSvg, charmSvg } from "../bilderbuch/charms";
import { CHARMS, charmById, type SettledCharms } from "../game/charms";
import { Modal } from "./stil/modal";
import "./gear-screen.css";

export function CharmBoxModal(props: {
  settled: SettledCharms;
  onEquipCharm: (charmId: CharmId | null) => Promise<boolean> | void;
  onClose: () => void;
}) {
  const { settled } = props;
  const initialSelected: CharmId =
    settled.activeId ?? settled.owned[0]?.charmId ?? CHARMS[0].id;
  const [selectedId, setSelectedId] = useState<CharmId>(initialSelected);
  const [busy, setBusy] = useState(false);

  const selectedDef = charmById(selectedId) ?? CHARMS[0];
  const ownedEntry = settled.owned.find((entry) => entry.charmId === selectedId) ?? null;
  const isOwned = ownedEntry !== null;
  const isActive = settled.activeId === selectedId;

  const choose = async (nextId: CharmId | null) => {
    if (busy) {
      return;
    }
    setBusy(true);
    try {
      await props.onEquipCharm(nextId);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal banner="Glücksbringer" title="Deine Glücksbringer-Schatulle" framed dimClass="charm-layer" onClose={props.onClose}>
      <div class="charm-box" data-testid="charm-box-modal">
        <div class="charm-box-grid" role="group" aria-label="Alle Glücksbringer">
          {CHARMS.map((def) => {
            const own = settled.owned.find((entry) => entry.charmId === def.id) ?? null;
            const active = settled.activeId === def.id;
            const selected = selectedId === def.id;
            return (
              <button
                key={def.id}
                type="button"
                class={`charm-tile${own ? " is-owned" : " is-locked"}${active ? " is-active" : ""}${selected ? " is-selected" : ""}`}
                data-testid={`charm-tile-${def.id}`}
                aria-label={own ? `${def.name}, ${active ? "aktiv" : "gesammelt"}` : "Unbekannter Glücksbringer, noch unentdeckt"}
                aria-pressed={selected}
                onClick={() => setSelectedId(def.id)}
              >
                <span
                  class="charm-tile-art"
                  dangerouslySetInnerHTML={{ __html: own ? charmSvg(def.id) : charmSilhouetteSvg(def.id) }}
                />
                <span class="charm-tile-name">{own ? def.name : "???"}</span>
                {own ? <span class="charm-tile-year">{own.year}</span> : null}
                {active ? (
                  <span class="charm-tile-badge" aria-hidden="true">
                    ✓
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        <div class="charm-detail" data-testid={`charm-detail-${selectedDef.id}`}>
          <div
            class={`charm-detail-art${isOwned ? "" : " is-locked"}`}
            dangerouslySetInnerHTML={{ __html: isOwned ? charmSvg(selectedDef.id) : charmSilhouetteSvg(selectedDef.id) }}
          />
          <div class="charm-detail-copy">
            <div class="charm-detail-head">
              <b>{isOwned ? selectedDef.name : "Unbekannte Figur"}</b>
              {ownedEntry ? <span class="charm-detail-year">Neujahr {ownedEntry.year}</span> : null}
            </div>
            {isOwned ? (
              <>
                <div class="charm-detail-badges">
                  {selectedDef.badges.map((b) => (
                    <span key={b.text} class="charm-badge-pill">
                      <span aria-hidden="true">{b.icon}</span>
                      <span>{b.text}</span>
                    </span>
                  ))}
                </div>
                <p class="charm-detail-oracle">„{selectedDef.oracle}“</p>
              </>
            ) : (
              <p class="charm-detail-locked">Beim Neujahrs-Bleigießen am 01.01. gießbar!</p>
            )}
          </div>
        </div>

        <div class="charm-box-actions">
          {isOwned && !isActive ? (
            <button
              type="button"
              class="wood-btn on charm-equip-btn"
              data-testid="charm-equip-btn"
              disabled={busy}
              onClick={() => void choose(selectedDef.id)}
            >
              Tragen
            </button>
          ) : isActive ? (
            <>
              <span class="charm-active-pill" data-testid="charm-active-pill">
                Aktiv ✓
              </span>
              <button
                type="button"
                class="wood-btn charm-unequip-btn"
                data-testid="charm-unequip-btn"
                disabled={busy}
                onClick={() => void choose(null)}
              >
                Ablegen
              </button>
            </>
          ) : null}
        </div>
      </div>
    </Modal>
  );
}

import { areaArt } from "./area-art";
import { areaOpen, showSoon, shownAreas, UI_STAGE_CAP } from "./mission-choice";

export function AreaMap(props: { won: number; chosen: number | null; onChoose: (areaId: number) => void; onClose: () => void }) {
  const cards = shownAreas();
  return (
    <div
      class="area-map"
      data-testid="area-map"
      role="dialog"
      aria-modal="true"
      aria-label="Gebietskarte"
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          props.onClose();
        }
      }}
    >
      <div class="area-map-bar">
        <b>Gebiete</b>
        <button type="button" data-testid="area-close" onClick={props.onClose}>
          Zurück
        </button>
      </div>
      {cards.map((area) => {
        const open = areaOpen(area, props.won);
        return (
          <button
            type="button"
            key={area.id}
            class={props.chosen === area.id ? "area-card on" : "area-card"}
            data-testid={`area-${area.id}`}
            data-open={open ? "1" : "0"}
            disabled={!open}
            onClick={() => props.onChoose(area.id)}
          >
            <span class="area-art" dangerouslySetInnerHTML={{ __html: areaArt(area.art) }} />
            <span class="area-card-copy">
              <b>{area.name}</b>
              <small>{open ? `Etappen ${area.first}–${area.last} · St. ${area.lMin}–${area.lMax}` : `Ab Etappe ${area.first}`}</small>
            </span>
          </button>
        );
      })}
      {showSoon(props.won) ? (
        <div class="area-card soon" data-testid="area-soon">
          Etappe {UI_STAGE_CAP} gemeistert · Weitere Gebiete folgen
        </div>
      ) : null}
    </div>
  );
}

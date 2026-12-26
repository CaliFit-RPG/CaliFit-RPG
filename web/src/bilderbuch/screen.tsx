import { useCallback, useState } from "preact/hooks";
import { dollVars } from "./colors";
import { dollMarkup } from "./doll";
import { FigureStage, Portrait } from "./figure";
import { levelLine, orderedBoard, readProbe, stateLabel, weekLine } from "./model";
import { hairCells } from "./screen-model";

function Board() {
  return (
    <section aria-label="Bestenliste">
      <h2 class="screen-title">Bestenliste</h2>
      <ul class="board">
        {orderedBoard().map((row) => (
          <li key={row.person} class="board-row" data-testid={`board-${row.person}`}>
            <Portrait person={row.person} level={row.level} />
            <div class="board-copy">
              <p class="board-line">{row.person}</p>
              <p class="board-line">{levelLine(row)}</p>
              <p class="board-line">{weekLine(row)}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Frisuren() {
  return (
    <section aria-label="Frisuren">
      <ul class="hair-grid">
        {hairCells().map((cell) => (
          <li key={`${cell.sex}-${cell.hair}`} data-testid={`hair-${cell.sex}-${cell.hair}`}>
            <div
              class="doll-host look-bilderbuch"
              style={dollVars(cell.look)}
              dangerouslySetInnerHTML={{
                __html: dollMarkup({ look: cell.look, id: `hair-${cell.sex}${cell.hair}`, label: cell.name }),
              }}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Probe(props: { search?: string }) {
  const probe = readProbe(props.search ?? window.location.search);
  const [fxOn, setFxOn] = useState(probe.levelUp && probe.view === "held");
  const stopFx = useCallback(() => setFxOn(false), []);

  return (
    <main class="shell">
      <h1 class="brand">CaliFit RPG</h1>
      {probe.view === "board" ? (
        <Board />
      ) : probe.view === "frisuren" ? (
        <Frisuren />
      ) : (
        <>
          <p class="scene-label" data-testid="scene-label">
            {probe.person} · Level {probe.level} · Ausrüstung {probe.tier} · {stateLabel(probe.state)}
          </p>
          <FigureStage
            person={probe.person}
            level={probe.level}
            state={probe.state}
            levelUp={fxOn}
            frozen={probe.frozen}
            loop={probe.loop}
            onDone={stopFx}
          />
          {fxOn ? (
            <button type="button" class="skip" data-testid="skip-levelup" onClick={stopFx}>
              Weiter
            </button>
          ) : null}
        </>
      )}
    </main>
  );
}

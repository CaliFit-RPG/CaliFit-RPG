import { dollVars } from "./colors";
import { itemArt } from "./gear/art";
import { equippedDoll } from "./gear/wear";
import { contactEdges, contactGrid, type ContactFigure } from "./ausruestung-sheet-model";

export function AusruestungSheet() {
  const grid = contactGrid();
  const edges = contactEdges();
  return (
    <main class="gear-sheet">
      <h1>Ausrüstung, Variante B</h1>
      <p>Seltenheit färbt nur den Kachelrahmen.</p>
      <section id="selten">
        {[0, 1, 2, 3, 4, 5].map((quality) => (
          <span key={quality} dangerouslySetInnerHTML={{ __html: itemArt({ slot: "waffe", ilvl: 5, quality }, "m").kachel }} />
        ))}
      </section>
      {grid.map((area) => (
        <section key={area.id} id={`gebiet-${area.id}`}>
          <h2>
            Gebiet {area.id}: {area.name}
          </h2>
          {area.rows.map((row) => (
            <div class="gear-row" key={row.slot} data-slot-row={row.slot}>
              <b class="gear-caption">{row.slot}</b>
              <span dangerouslySetInnerHTML={{ __html: itemArt({ slot: row.slot, ilvl: area.ilvl, quality: 1 }, "m").kachel }} />
              {row.figures.map((figure) => (
                <Figure key={figure.key} figure={figure} />
              ))}
            </div>
          ))}
        </section>
      ))}
      <section id="rand">
        <h2>Randfälle</h2>
        <div class="gear-row">
          {edges.map((figure) => (
            <Figure key={figure.key} figure={figure} />
          ))}
        </div>
      </section>
    </main>
  );
}

function Figure(props: { figure: ContactFigure }) {
  const figure = props.figure;
  const html = equippedDoll({
    look: figure.look,
    id: figure.key,
    label: figure.who,
    pieces: figure.pieces,
    height: figure.height,
  });
  return (
    <figure class="gear-figur" id={figure.key} style={{ ...dollVars(figure.look), "--h": `${figure.height}px` }} data-height={figure.height}>
      <div dangerouslySetInnerHTML={{ __html: html }} />
      <figcaption class="gear-caption">
        {figure.who} {figure.height}
      </figcaption>
    </figure>
  );
}

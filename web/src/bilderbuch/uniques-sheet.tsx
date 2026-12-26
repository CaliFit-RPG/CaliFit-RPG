import { NORDSTERN_ITEM } from "../game/events";
import { ALL_STANDARD_UNIQUES } from "../game/uniques";
import { PERSON_LOOK, dollVars } from "./colors";
import { itemArt } from "./gear/art";
import { equippedDoll } from "./gear/wear";
import "./ausruestung-sheet.css";
import "./uniques-sheet.css";

const PEOPLE = [
  { who: "Held1", look: PERSON_LOOK.Held1 },
  { who: "Held2", look: PERSON_LOOK.Held2 },
] as const;
const HEIGHTS = [170, 340] as const;

/** Dev-Bogen. Nur im Probe-Build, nicht im Release. */
export function UniquesSheet() {
  const bare = equippedDoll({ look: PERSON_LOOK.Held1, id: "frisch", label: "Held 1", height: 170 });
  return (
    <main class="gear-sheet">
      <h1>Uniques</h1>
      <figure class="gear-figur" id="frisch" style={{ ...dollVars(PERSON_LOOK.Held1), "--h": "170px" }} data-height="170">
        <div dangerouslySetInnerHTML={{ __html: bare }} />
        <figcaption class="gear-caption">Held 1 170</figcaption>
      </figure>
      {[...ALL_STANDARD_UNIQUES, NORDSTERN_ITEM].map((item) => (
        <section key={item.uniqueId} id={item.uniqueId}>
          <h2>{item.name}</h2>
          <div class="unique-board" id={`${item.uniqueId}-karte`}>
            <span dangerouslySetInnerHTML={{ __html: itemArt({ slot: item.slot, ilvl: item.ilvl, quality: 5, uniqueId: item.uniqueId }, "m").kachel }} />
            {PEOPLE.flatMap((person) =>
              HEIGHTS.map((height) => {
                const key = `${item.uniqueId}-${person.who}-${height}`;
                const html = equippedDoll({
                  look: person.look,
                  id: key,
                  label: person.who,
                  height,
                  pieces: [{ id: item.uniqueId, slot: item.slot, ilvl: item.ilvl, quality: 5, uniqueId: item.uniqueId }],
                });
                return (
                  <figure class="gear-figur" id={key} key={key} style={{ ...dollVars(person.look), "--h": `${height}px` }} data-height={String(height)}>
                    <div dangerouslySetInnerHTML={{ __html: html }} />
                    <figcaption class="gear-caption">
                      {person.who} {height}
                    </figcaption>
                  </figure>
                );
              }),
            )}
          </div>
        </section>
      ))}
    </main>
  );
}

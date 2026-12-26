import { render } from "preact";
import { areaArt, type AreaArtKind } from "./area-art";
import { SCENE_LAYERS, sceneTile } from "./area-scene";

const AREAS: readonly { id: number; art: AreaArtKind; name: string }[] = [
  { id: 1, art: "wald", name: "Räuberwald" },
  { id: 2, art: "kueste", name: "Piratenküste" },
  { id: 3, art: "gebirge", name: "Windgebirge" },
  { id: 4, art: "moor", name: "Modder-Moor" },
  { id: 5, art: "vulkan", name: "Glutkamm" },
];

export function GebietKacheln() {
  return (
    <main>
      {AREAS.map((area) => (
        <section key={area.id}>
          <h2>{area.name}</h2>
          <div data-testid={`karte-${area.id}`} dangerouslySetInnerHTML={{ __html: areaArt(area.art) }} />
          {SCENE_LAYERS.map((layer) => (
            <div key={layer} data-testid={`kachel-${area.id}-${layer}`} dangerouslySetInnerHTML={{ __html: sceneTile(area.id, layer) }} />
          ))}
        </section>
      ))}
    </main>
  );
}

const root = document.getElementById("app");
if (root) {
  render(<GebietKacheln />, root);
}

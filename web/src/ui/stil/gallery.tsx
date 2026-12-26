import { Bar } from "./bar";
import { EarthEdge } from "./earth-edge";
import { LvPill } from "./lv-pill";
import { Modal } from "./modal";
import { OrangeButton } from "./orange-button";
import { Parchment } from "./parchment";
import { Pill } from "./pill";
import { StatPill } from "./stat-pill";
import { Tile } from "./tile";
import { WoodBand } from "./wood-band";

/** Jeder Stil-Baustein einmal, nur für den Probe-Build. */
export function StilGallery() {
  return (
    <main class="stil-gallery">
      <Pill value="2" label="Schutzschilde 2" image="/art/stil/schild.webp" />
      <LvPill level={1} />
      <Bar tone="lp" percent={100} value="70/70" />
      <Bar tone="xp" percent={69} value="20/29" />
      <div class="stil-gallery-stats">
        <StatPill tone="sta" value={6} />
        <StatPill tone="ges" value={5} />
        <StatPill tone="ver" value={5} />
        <StatPill tone="aus" value={5} />
      </div>
      <Parchment>
        <span />
      </Parchment>
      <EarthEdge />
      <div class="stil-gallery-tiles">
        <Tile label="Liegestütz" image="/art/stil/ex-PUSHUP.webp" />
        <Tile label="Kniebeuge" image="/art/stil/ex-SQUAT.webp" active />
      </div>
      <OrangeButton label="Fertig" image="/art/stil/kettlebell.webp" />
      <div class="stil-gallery-modal">
        <Modal banner="Training" title="Liegestütz" onClose={() => undefined}>
          <span />
        </Modal>
      </div>
      <WoodBand />
    </main>
  );
}

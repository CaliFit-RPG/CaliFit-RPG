import { areaById, AREA_COUNT } from "../../game/areas";
import { itemStyleIndex } from "../../game/weapons";
import type { Sex } from "../colors";
import { ARM_ROOT, FIST, GRIP_2H } from "../parts/arme";
import { HEM } from "../parts/oberteil";
import { uniqueDrawing } from "./uniques";

/** Zehn Klassen. Ring und Amulett gibt es nur als Kachel. */
export const GEAR_CLASSES = [
  "waffe",
  "zweihand",
  "schild",
  "umhang",
  "ruestung",
  "beine",
  "schuhe",
  "handschuhe",
  "ring",
  "amulett",
] as const;

export type GearClass = (typeof GEAR_CLASSES)[number];
export type GearStyle = 0 | 1 | 2;

export type GearPiece = {
  id?: string;
  itemId?: string;
  slot: GearClass;
  ilvl: number;
  quality?: number;
  uniqueId?: string;
  hand?: "main" | "off";
  style?: GearStyle;
};

export type GearArt = {
  figur: string;
  kachel: string;
};

/** Weiß/Grau, Grün, Blau, Gelb, Lila, Orange/Gold. 6 klar unterscheidbare Seltenheitsfarben. */
export const RARITY_INK = ["#7a7066", "#22a540", "#1d6fd6", "#d4a017", "#8a3bd1", "#e67e22"] as const;

const O4 = `stroke="var(--kontur)" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"`;
const O3 = `stroke="var(--kontur)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"`;

type Ink = {
  main: string;
  mainD: string;
  sec: string;
  secD: string;
  acc: string;
  metal: string;
  metalD: string;
};

/** Dieselben Farben wie die Monster: Wald, Küste, Gebirge, Moor, Glutkamm. Ab Gebiet 5 bleibt vorerst Glutkamm. */
const THEME: Record<1 | 2 | 3 | 4 | 5, Ink> = {
  1: { main: "#7aa35a", mainD: "#5f8644", sec: "#8a5a36", secD: "#6b4528", acc: "#d4693a", metal: "#c7c1b3", metalD: "#948d7e" },
  2: { main: "#4fb3b0", mainD: "#2f8c89", sec: "#e8735a", secD: "#c45a44", acc: "#e9d49a", metal: "#dfd0b3", metalD: "#ad9778" },
  3: { main: "#6fb3e0", mainD: "#4e94c4", sec: "#f6f2ea", secD: "#d5cfc4", acc: "#d9a441", metal: "#c0bab2", metalD: "#8a847b" },
  4: { main: "#4f7d44", mainD: "#375c2f", sec: "#7a5334", secD: "#5c3b22", acc: "#b6d85a", metal: "#b8ae96", metalD: "#857c67" },
  5: { main: "#d95b38", mainD: "#a83d20", sec: "#4a444d", secD: "#332e36", acc: "#ffb833", metal: "#d49b6a", metalD: "#9e6b42" },
};

const TILE_BOX: Record<GearClass, string> = {
  waffe: "10 96 88 150",
  zweihand: "-4 64 106 196",
  schild: "108 104 88 184",
  umhang: "28 128 146 146",
  ruestung: "28 128 144 148",
  beine: "58 206 84 58",
  schuhe: "52 224 108 66",
  handschuhe: "0 0 96 96",
  ring: "0 0 96 96",
  amulett: "0 0 96 96",
};

/** Monsterstufe zu Gebiet, dann Palette 1–5. Solange Gebiet 6+ noch nicht ausgebaut ist, bleibt St. 33+ bei Glutkamm (5). */
export function gearTheme(ilvl: number): 1 | 2 | 3 | 4 | 5 {
  if (!Number.isFinite(ilvl) || Math.floor(ilvl) <= 0) {
    return 3;
  }
  const level = Math.floor(ilvl);
  for (let id = 1; id <= AREA_COUNT; id += 1) {
    const area = areaById(id);
    if (area && level >= area.lMin && level <= area.lMax) {
      if (id === 1) {
        return 1;
      }
      if (id === 2) {
        return 2;
      }
      if (id === 3) {
        return 3;
      }
      if (id === 4) {
        return 4;
      }
      return 5;
    }
  }
  return level > 32 ? 5 : 3;
}

/** Deterministische Handwerks-Form (0, 1 oder 2) aus der Item-ID. Ohne ID bleibt Grundform 0. */
export function gearStyle(piece: Pick<GearPiece, "id" | "itemId" | "style">): GearStyle {
  if (piece.style !== undefined) {
    return piece.style;
  }
  return itemStyleIndex(piece.id ?? piece.itemId);
}

/** Rahmen der Kachel. Die Figur liest diese Farbe nicht. */
export function rarityInk(quality: number | undefined): string {
  if (quality === 1) {
    return RARITY_INK[1];
  }
  if (quality === 2) {
    return RARITY_INK[2];
  }
  if (quality === 3) {
    return RARITY_INK[3];
  }
  if (quality === 4) {
    return RARITY_INK[4];
  }
  if (quality !== undefined && quality >= 5) {
    return RARITY_INK[5];
  }
  return RARITY_INK[0];
}

function fill(color: string, stroke: "4" | "3" = "4"): string {
  return `fill="${color}" ${stroke === "4" ? O4 : O3}`;
}

/** Blatt, Muschel, Feder, Sumpfpilz, Glutflamme. Mindestens 12 Einheiten, nie in die Mitte eines Rings. */
function ornament(theme: 1 | 2 | 3 | 4 | 5, ink: Ink, x: number, y: number, rot: number): string {
  const d = theme === 1
    ? "M0,-9 C-8,-3 -8,6 0,9 C8,6 8,-3 0,-9 Z M0,-6 V7"
    : theme === 2
      ? "M-9,4 Q-8,-8 0,-6 Q8,-8 9,4 Q0,8 -9,4 Z M-4,2 Q0,-4 4,2"
      : theme === 4
        ? "M-8,2 Q-8,-8 0,-8 Q8,-8 8,2 Z M-3,2 V8 H3 V2"
        : theme === 5
          ? "M0,-10 C6,-4 8,3 4,8 C1,10 -1,10 -4,8 C-8,3 -6,-4 0,-10 Z M0,-2 C3,1 3,5 0,7 C-3,5 -3,1 0,-2 Z"
          : "M0,-10 C8,-4 8,6 0,10 C-8,6 -8,-4 0,-10 Z M0,-8 V8";
  return `<path data-zier="1" transform="translate(${x} ${y}) rotate(${rot})" d="${d}" ${fill(ink.acc, "3")}/>`;
}

function fist(x: number, y: number = FIST.y): string {
  return `<circle cx="${x}" cy="${y}" r="${FIST.r}" fill="var(--haut)" ${O4}/>`;
}

/** 3 Einhand-Handwerksformen: 0 Ritterschwert · 1 Streitaxt · 2 Morgenstern. */
type ThemeId = 1 | 2 | 3 | 4 | 5;
function oneHandBody(ink: Ink, theme: ThemeId, style: GearStyle, zier: boolean): string {
  const gem = zier ? ornament(theme, ink, 0, -14, 0) : "";
  if (style === 1) {
    // Handaxt: kräftiger Holzschaft + geschwungene Bartaxt-Klinge nach außen (-x) + Lichtkante
    return (
      `<rect x="-4.5" y="-82" width="9" height="102" rx="4" ${fill(ink.sec)}/>` +
      `<path d="M-3,-76 C-16,-84 -28,-76 -29,-54 C-28,-36 -16,-32 -3,-44 Z" ${fill(ink.metal)}/>` +
      `<path d="M-20,-75 C-26,-69 -28,-56 -23,-41 L-16,-45 C-20,-54 -20,-65 -14,-73 Z" fill="#fffaf0" opacity="0.45"/>` +
      `<path d="M4,-66 L12,-59 L4,-52 Z" ${fill(ink.metalD, "3")}/>` +
      `<rect x="-6.5" y="-44" width="13" height="8" rx="3" ${fill(ink.main, "3")}/>` +
      `${gem}<circle cx="0" cy="21" r="6" ${fill(ink.acc)}/>`
    );
  }
  if (style === 2) {
    // Morgenstern / Streitkolben: gekrönter Stahlkopf mit Zacken + gerippter Griff
    return (
      `<rect x="-4.5" y="-58" width="9" height="78" rx="4" ${fill(ink.sec)}/>` +
      `<path d="M0,-92 L7,-78 L20,-79 L13,-66 L21,-56 L9,-52 L0,-44 L-9,-52 L-21,-56 L-13,-66 L-20,-79 L-7,-78 Z" ${fill(ink.metalD)}/>` +
      `<circle cx="0" cy="-66" r="14" ${fill(ink.metal)}/>` +
      `<circle cx="-4" cy="-70" r="4.5" fill="#fffaf0" opacity="0.45"/>` +
      `<rect x="-7" y="-22" width="14" height="7" rx="3" ${fill(ink.main, "3")}/>` +
      `${gem}<circle cx="0" cy="20" r="6" ${fill(ink.acc)}/>`
    );
  }
  // Ritterschwert: breite Klinge mit Lichtkante, geschwungene Parierstange & Edelsteinknauf
  return (
    `<path d="M-8,-16 L-8,-82 L0,-96 L8,-82 L8,-16 Z" fill="${ink.metal}"/>` +
    `<path d="M1,-16 L1,-88 L8,-82 L8,-16 Z" fill="${ink.metalD}"/>` +
    `<path d="M-6,-22 L-6,-79 L-1,-88 L-1,-22 Z" fill="#fffaf0" opacity="0.32"/>` +
    `<path d="M-8,-16 L-8,-82 L0,-96 L8,-82 L8,-16 Z" fill="none" ${O4}/>` +
    `<path d="M0 -24 V-78" fill="none" ${O3} opacity="0.55"/>` +
    `<path d="M-15,-14 Q0,-22 15,-14 Q14,-8 0,-10 Q-14,-8 -15,-14 Z" ${fill(ink.sec)}/>` +
    `${gem}<rect x="-4.5" y="-10" width="9" height="26" rx="4" ${fill(ink.main)}/>` +
    `<circle cx="0" cy="19" r="6.5" ${fill(ink.acc)}/>`
  );
}

/** Einhandwaffe an der Figur: nach außen geneigt (±28°), damit beide Seiten frei neben dem Gesicht stehen. */
function oneHand(ink: Ink, theme: ThemeId, style: GearStyle, zier: boolean, hand: "main" | "off"): string {
  const x = hand === "main" ? FIST.left : FIST.right;
  const rot = hand === "main" ? -28 : 28;
  const sx = hand === "off" ? -1 : 1;
  return `<g transform="translate(${x} ${FIST.y}) rotate(${rot}) scale(${sx} 1)">${oneHandBody(ink, theme, style, zier)}</g>${fist(x)}`;
}

/** Einhandwaffe in der Kachel: kompakt aufrecht (-14°) und mittig gerahmt. */
function oneHandTile(ink: Ink, theme: ThemeId, style: GearStyle, zier: boolean): string {
  return `<g transform="translate(${FIST.left} ${FIST.y}) rotate(-14) scale(1 1)">${oneHandBody(ink, theme, style, zier)}</g>${fist(FIST.left)}`;
}

/** 3 Zweihand-Handwerksformen: 0 Großschwert · 1 Kriegshammer · 2 Doppelaxt. */
function twoHandBody(ink: Ink, theme: ThemeId, style: GearStyle, zier: boolean): string {
  const gem = zier ? ornament(theme, ink, 0, -14, 0) : "";
  if (style === 1) {
    // Kriegshammer: massiver Hammerkopf + Rückendorn + umwickelter Schaft
    return (
      `<rect x="-4" y="-82" width="8" height="104" rx="4" ${fill(ink.sec)}/>` +
      `<path d="M-18,-84 L18,-84 L21,-78 L21,-54 L18,-48 L-18,-48 L-21,-54 L-21,-78 Z" ${fill(ink.metal)}/>` +
      `<rect x="-18" y="-66" width="36" height="14" fill="${ink.metalD}" opacity="0.65"/>` +
      `<rect x="-15" y="-80" width="28" height="8" rx="2" fill="#fffaf0" opacity="0.35"/>` +
      `<path d="M-18,-84 L18,-84 L21,-78 L21,-54 L18,-48 L-18,-48 L-21,-54 L-21,-78 Z" fill="none" ${O4}/>` +
      `<rect x="-7" y="-86" width="14" height="40" rx="3" ${fill(ink.main, "3")}/>` +
      `${gem}<circle cx="0" cy="22" r="6" ${fill(ink.acc)}/>`
    );
  }
  if (style === 2) {
    // Doppelaxt: symmetrische Zwillingsklingen + Speerspitze oben
    return (
      `<rect x="-4" y="-82" width="8" height="104" rx="4" ${fill(ink.sec)}/>` +
      `<path d="M0,-96 L6,-79 L-6,-79 Z" ${fill(ink.metal, "3")}/>` +
      `<path d="M4,-76 C14,-83 22,-77 23,-60 C22,-45 14,-39 4,-48 Z" ${fill(ink.metal)}/>` +
      `<path d="M-4,-76 C-14,-83 -22,-77 -23,-60 C-22,-45 -14,-39 -4,-48 Z" ${fill(ink.metalD)}/>` +
      `<path d="M15,-76 C20,-70 21,-56 17,-46 L12,-49 C15,-56 15,-66 11,-73 Z" fill="#fffaf0" opacity="0.4"/>` +
      `<rect x="-6.5" y="-68" width="13" height="14" rx="3" ${fill(ink.main, "3")}/>` +
      `${gem}<circle cx="0" cy="22" r="6" ${fill(ink.acc)}/>`
    );
  }
  // Großschwert: lange breite Klinge + weite Flügel-Parierstange
  return (
    `<path d="M-9,-16 L-9,-84 L0,-98 L9,-84 L9,-16 Z" fill="${ink.metal}"/>` +
    `<path d="M1,-16 L1,-90 L9,-84 L9,-16 Z" fill="${ink.metalD}"/>` +
    `<path d="M-6,-22 L-6,-80 L-1,-90 L-1,-22 Z" fill="#fffaf0" opacity="0.34"/>` +
    `<path d="M-9,-16 L-9,-84 L0,-98 L9,-84 L9,-16 Z" fill="none" ${O4}/>` +
    `<path d="M0 -24 V-80" fill="none" ${O3} opacity="0.55"/>` +
    `<path d="M-19,-15 Q0,-24 19,-15 Q16,-7 0,-11 Q-16,-7 -19,-15 Z" ${fill(ink.sec)}/>` +
    `${gem}<rect x="-4.5" y="-10" width="9" height="27" rx="4" ${fill(ink.main)}/>` +
    `<circle cx="0" cy="20" r="6.5" ${fill(ink.acc)}/>`
  );
}

/** Zweihandwaffe an der Figur: schräg vor dem Körper mit beiden Händen am Griff, klar unterhalb des Gesichts. */
function twoHandFigur(ink: Ink, theme: ThemeId, style: GearStyle, zier: boolean): string {
  const body = twoHandBody(ink, theme, style, zier);
  return (
    `<g transform="translate(74 218) rotate(66) scale(1.18 1.18)">${body}</g>` +
    `<g data-grip="2h">${fist(GRIP_2H.left.x, GRIP_2H.left.y)}${fist(GRIP_2H.right.x, GRIP_2H.right.y)}</g>`
  );
}

/** Zweihandwaffe in der Kachel: aufrecht und zentriert für Inventar- & Vergleichskarten. */
function twoHandTile(ink: Ink, theme: ThemeId, style: GearStyle, zier: boolean): string {
  const body = twoHandBody(ink, theme, style, zier);
  return `<g transform="translate(${FIST.left} ${FIST.y}) rotate(-14) scale(1.4 1.4)">${body}</g>${fist(FIST.left)}`;
}

/**
 * 3 sofort erkennbare Schildformen (Schluss mit der „Avocado“!):
 * 0 Ritter-Wappenschild (Heater mit Metallrand, Wappenkreuz & Schildbuckel)
 * 1 Wikinger-Rundschild (Holzplanken, Eisenrand & gewölbter Buckel)
 * 2 Drachen-/Turmschild (Metallrand, Schrägband & Nieten)
 */
function shield(ink: Ink, theme: ThemeId, style: GearStyle, zier: boolean): string {
  const gem = zier ? ornament(theme, ink, 170, 188, 16) : "";
  if (style === 1) {
    // Wikinger-Rundschild (oval-rund innerhalb 122..190, 148..242)
    const body = "M158,146 C136,146 122,168 122,194 C122,220 136,242 158,242 C180,242 190,220 190,194 C190,168 180,146 158,146 Z";
    const inner = "M158,156 C141,156 131,173 131,194 C131,215 141,232 158,232 C175,232 181,215 181,194 C181,173 175,156 158,156 Z";
    return (
      `<path data-schild="koerper" d="${body}" ${fill(ink.metal)}/>` +
      `<path data-schild="spiegel" d="${inner}" ${fill(ink.sec, "3")}/>` +
      `<path d="M144,160 V228 M158,156 V232 M172,162 V226" fill="none" ${O3} opacity="0.45"/>` +
      `<circle cx="158" cy="194" r="12" ${fill(ink.metal, "3")}/>` +
      `<circle cx="154" cy="190" r="4" fill="#fffaf0" opacity="0.5"/>` +
      `${gem}`
    );
  }
  if (style === 2) {
    // Drachen-/Kite-Schild mit Metallrand & Wappen-Sparren
    const body = "M158,140 Q140,142 124,152 L124,186 C124,214 140,238 158,248 C176,238 188,214 188,186 L188,152 Q176,142 158,140 Z";
    const face = "M158,151 Q144,152 133,160 L133,186 C133,208 145,227 158,236 C171,227 179,208 179,186 L179,160 Q172,152 158,151 Z";
    return (
      `<path data-schild="koerper" d="${body}" ${fill(ink.metal)}/>` +
      `<path data-schild="spiegel" d="${face}" ${fill(ink.main, "3")}/>` +
      `<path d="M133,192 L158,174 L179,192 L179,205 L158,187 L133,205 Z" ${fill(ink.sec, "3")}/>` +
      `<circle cx="158" cy="164" r="5" ${fill(ink.acc, "3")}/>` +
      `${gem}`
    );
  }
  // Style 0: Klassischer Ritter-Wappenschild (klare Oberkante, Metallrahmen, Wappenkreuz & Schildbuckel)
  const body = "M158,140 Q141,148 124,150 L122,190 C122,218 138,238 158,248 C178,238 190,218 190,190 L188,150 Q174,148 158,140 Z";
  const face = "M158,151 Q145,157 132,159 L131,190 C131,212 143,228 158,236 C173,228 181,212 181,190 L180,159 Q170,157 158,151 Z";
  return (
    `<path data-schild="koerper" d="${body}" ${fill(ink.metal)}/>` +
    `<path data-schild="spiegel" d="${face}" ${fill(ink.main, "3")}/>` +
    `<path d="M158,154 V233 M132,188 H180" fill="none" ${O4} opacity="0.85"/>` +
    `<path d="M153,154 H163 V231 H153 Z M133,183 H179 V193 H133 Z" fill="${ink.sec}" opacity="0.9"/>` +
    `<circle cx="158" cy="188" r="8" ${fill(ink.metal, "3")}/>` +
    `<circle cx="155" cy="185" r="2.8" fill="#fffaf0" opacity="0.55"/>` +
    `${gem}`
  );
}

/** 3 Umhang-Formen: 0 Klassischer Reiseumhang · 1 Waldläufer-Umhang · 2 Königsmantel. */
function cape(ink: Ink, theme: ThemeId, style: GearStyle, zier: boolean): string {
  const gem = zier ? ornament(theme, ink, 78, 196, -20) : "";
  if (style === 1) {
    // Waldläufer-Umhang mit geschwungener Schulterkappe & Zacken-Saum
    return (
      `<path d="M66,150 Q100,140 134,150 L164,238 L142,230 L122,250 L100,236 L78,250 L58,230 L36,238 Z" ${fill(ink.main)}/>` +
      `<path d="M134,150 L164,238 L142,230 L122,250 L124,160 Z" fill="${ink.mainD}" opacity="0.5"/>` +
      `<path d="M64,152 Q100,174 136,152 L144,174 Q100,192 56,174 Z" ${fill(ink.sec, "3")}/>` +
      `<circle cx="100" cy="162" r="5.5" ${fill(ink.acc, "3")}/>${gem}`
    );
  }
  if (style === 2) {
    // Königsmantel mit heller Kragen-Borte & Goldsaum
    return (
      `<path d="M64,148 Q100,138 136,148 L166,242 Q100,264 34,242 Z" ${fill(ink.sec)}/>` +
      `<path d="M40,230 Q100,250 160,230 L165,242 Q100,264 35,242 Z" fill="${ink.acc}" opacity="0.85"/>` +
      `<path d="M64,148 Q100,138 136,148 L166,242 Q100,264 34,242 Z" fill="none" ${O4}/>` +
      `<path d="M64,148 Q100,164 136,148 L138,162 Q100,176 62,162 Z" ${fill(ink.metal, "3")}/>` +
      `<circle cx="80" cy="158" r="4.5" ${fill(ink.acc, "3")}/>` +
      `<circle cx="120" cy="158" r="4.5" ${fill(ink.acc, "3")}/>${gem}`
    );
  }
  // Style 0: Klassischer Reiseumhang
  return (
    `<path d="M66,150 Q100,140 134,150 L162,240 Q100,262 38,240 Z" ${fill(ink.sec)}/>` +
    `<path d="M134,150 L162,240 Q140,248 120,251 L124,160 Z" fill="${ink.secD}" opacity="0.55"/>` +
    `<path d="M66,150 Q100,166 134,150" fill="none" ${O3}/>` +
    `<path d="M100,158 L100,252" fill="none" ${O3} opacity="0.45"/>` +
    `<circle cx="100" cy="160" r="6" ${fill(ink.acc, "3")}/>${gem}`
  );
}

/** 3 Rüstungs-Formen (m/w-Passform & Schulterabdeckung exakt an HEM & ARM_ROOT): 0 Ritterpanzer · 1 Lederwams · 2 Schuppenpanzer. */
function plate(sex: Sex, ink: Ink, theme: ThemeId, style: GearStyle, zier: boolean): string {
  const hem = HEM[sex];
  const torso = sex === "w"
    ? `M${hem.left},160 Q100,148 ${hem.right},160 L${hem.right},228 Q100,238 ${hem.left},228 Z`
    : `M${hem.left},160 Q100,148 ${hem.right},160 L${hem.right},224 Q100,232 ${hem.left},224 Z`;
  const gem = zier ? ornament(theme, ink, 114, 188, 12) : "";
  const ay = ARM_ROOT.y;
  const lx = ARM_ROOT.left;
  const rx = ARM_ROOT.right;
  const leftArm = `M${lx + 12},${ay - 10} Q${lx - 4},${ay - 16} ${lx - 16},${ay - 2} Q${lx - 28},${ay + 14} ${lx - 20},${ay + 34} Q${lx - 8},${ay + 40} ${lx + 2},${ay + 24} Q${lx + 14},${ay + 10} ${lx + 12},${ay - 10} Z`;
  const rightArm = `M${rx - 12},${ay - 10} Q${rx + 4},${ay - 16} ${rx + 16},${ay - 2} Q${rx + 28},${ay + 14} ${rx + 20},${ay + 34} Q${rx + 8},${ay + 40} ${rx - 2},${ay + 24} Q${rx - 14},${ay + 10} ${rx - 12},${ay - 10} Z`;
  const beltY = sex === "w" ? 208 : 205;

  let detail: string;
  if (style === 1) {
    // Waldläufer-Lederwams: Schräggurt + Schnalle + V-Ausschnitt
    detail =
      `<path d="M84,158 L100,174 L116,158" fill="none" ${O3}/>` +
      `<path d="M${hem.left + 4},168 L${hem.right - 4},${beltY + 6} L${hem.right - 4},${beltY - 4} L${hem.left + 12},160 Z" ${fill(ink.sec, "3")}/>` +
      `<rect x="${hem.left + 2}" y="${beltY}" width="${hem.right - hem.left - 4}" height="10" rx="3" ${fill(ink.secD, "3")}/>` +
      `<rect x="93" y="${beltY - 1}" width="14" height="12" rx="3" ${fill(ink.acc, "3")}/>`;
  } else if (style === 2) {
    // Schuppenpanzer: geschichtete Panzer-Bögen + Schulterkappen + Gürtel
    detail =
      `<path d="M76,178 Q100,188 124,178 M74,194 Q100,204 126,194" fill="none" ${O3} opacity="0.7"/>` +
      `<rect x="${hem.left + 2}" y="${beltY}" width="${hem.right - hem.left - 4}" height="10" rx="3" ${fill(ink.metal, "3")}/>` +
      `<circle cx="100" cy="${beltY + 5}" r="5.5" ${fill(ink.acc, "3")}/>`;
  } else {
    // Ritter-Brustpanzer: klare Brustkante, Gürtel & Schnalle
    detail =
      `<path d="M112,170 L128,166 L130,210 L114,214 Z" fill="${ink.mainD}" opacity="0.5"/>` +
      `<path d="M84,162 Q100,170 116,162" fill="none" ${O3}/>` +
      `<rect x="${hem.left + 2}" y="${beltY}" width="${hem.right - hem.left - 4}" height="10" rx="3" ${fill(ink.sec, "3")}/>` +
      `<rect x="93" y="${beltY - 1}" width="14" height="12" rx="3" ${fill(ink.acc, "3")}/>`;
  }

  return (
    `<path d="${torso}" ${fill(ink.main)}/>` +
    `<path d="${leftArm}" ${fill(style === 2 ? ink.metal : ink.sec)}/>` +
    `<path d="${rightArm}" ${fill(style === 2 ? ink.metalD : ink.secD)}/>` +
    `${detail}${gem}`
  );
}

/** Beinschutz auf der Figur (sitzt exakt auf den Beinen, m/w angepasst). */
function greaves(sex: Sex, ink: Ink, theme: ThemeId, style: GearStyle, zier: boolean): string {
  const left = sex === "w" ? "M70,220 L99,218 L99,250 L68,252 Z" : "M76,222 L95,220 L95,250 L74,252 Z";
  const right = sex === "w" ? "M101,218 L130,220 L132,252 L101,250 Z" : "M105,220 L124,222 L126,252 L105,250 Z";
  const gem = zier ? ornament(theme, ink, sex === "w" ? 84 : 86, 234, -8) : "";
  const knee = style === 2
    ? `<rect x="74" y="232" width="18" height="10" rx="4" ${fill(ink.metal, "3")}/><rect x="108" y="232" width="18" height="10" rx="4" ${fill(ink.metalD, "3")}/>`
    : style === 1
      ? `<path d="M74,234 H95 M105,234 H126" fill="none" ${O3}/>`
      : "";
  return `<path d="${left}" ${fill(ink.main)}/><path d="${right}" ${fill(ink.mainD)}/>${knee}${gem}`;
}

/** Sofort erkennbare Hosen-/Beinschutz-Kachel mit Gürtelbund, Schnalle & zwei Hosenbeinen (ViewBox 58 206 84 58). */
function greavesTile(ink: Ink, theme: ThemeId, style: GearStyle, zier: boolean): string {
  const gem = zier ? ornament(theme, ink, 85, 240, -10) : "";
  const pants = "M72,213 H128 L133,257 H106 L100,235 L94,257 H67 Z";
  const belt = `<rect x="71" y="211" width="58" height="9" rx="3" ${fill(ink.sec, "3")}/>` +
    `<rect x="94" y="210" width="12" height="11" rx="2.5" ${fill(ink.acc, "3")}/>`;
  const knees = style === 2
    ? `<rect x="71" y="236" width="21" height="12" rx="4" ${fill(ink.metal, "3")}/><rect x="108" y="236" width="21" height="12" rx="4" ${fill(ink.metalD, "3")}/>`
    : style === 1
      ? `<path d="M70,234 H95 M105,234 H130 M69,246 H94 M106,246 H131" fill="none" ${O3}/>`
      : `<rect x="74" y="238" width="16" height="9" rx="3" ${fill(ink.sec, "3")}/><rect x="110" y="238" width="16" height="9" rx="3" ${fill(ink.secD, "3")}/>`;
  return (
    `<path d="${pants}" ${fill(ink.main)}/>` +
    `<path d="M100,220 L128,220 L133,257 H106 L100,235 Z" fill="${ink.mainD}" opacity="0.45"/>` +
    `<path d="${pants}" fill="none" ${O4}/>` +
    `${belt}${knees}${gem}`
  );
}

/** 3 Stiefel-Formen: 0 Lederstiefel · 1 Schnallenstiefel · 2 Eisen-Plattenstiefel. */
function boots(ink: Ink, theme: ThemeId, style: GearStyle, zier: boolean): string {
  const gem = (x: number) => (zier ? ornament(theme, ink, x, 262, 0) : "");
  const cuffFill = style === 2 ? ink.metal : ink.sec;
  const extraL = style === 1
    ? `<rect x="76" y="241" width="12" height="7" rx="2" ${fill(ink.acc, "3")}/>`
    : style === 2
      ? `<path d="M67,264 Q68,277 84,277 L86,262 Z" ${fill(ink.metal, "3")}/>`
      : "";
  const extraR = style === 1
    ? `<rect x="112" y="241" width="12" height="7" rx="2" ${fill(ink.acc, "3")}/>`
    : style === 2
      ? `<path d="M133,264 Q132,277 116,277 L114,262 Z" ${fill(ink.metalD, "3")}/>`
      : "";
  return (
    `<g data-foot="l"><path d="M67,262 Q66,279 91,279 Q99.5,279 99.5,264 L98.5,246 L71,246 Z" ${fill(ink.main)}/>` +
    `<path d="M70,273 Q86,278 98,274" fill="none" ${O3} opacity="0.7"/>` +
    `<rect x="68" y="238" width="31" height="13" rx="5" ${fill(cuffFill)}/>${extraL}${gem(84)}</g>` +
    `<g data-foot="r"><path d="M133,262 Q134,279 109,279 Q100.5,279 100.5,264 L101.5,246 L129,246 Z" ${fill(ink.main)}/>` +
    `<path d="M130,273 Q114,278 102,274" fill="none" ${O3} opacity="0.7"/>` +
    `<rect x="101" y="238" width="31" height="13" rx="5" ${fill(cuffFill)}/>${extraR}${gem(116)}</g>`
  );
}

/** Sofort erkennbare Stiefel-Kachel im 3/4-Seitenprofil (ViewBox 52 224 108 66). */
function bootsTile(ink: Ink, theme: ThemeId, style: GearStyle, zier: boolean): string {
  const gem = zier ? ornament(theme, ink, 88, 260, -10) : "";
  const cuffFill = style === 2 ? ink.metal : ink.sec;
  // Hinterer Stiefel (leicht versetzt rechts) + vorderer Hauptstiefel (klare L-Form mit Absatz & gebogener Spitze)
  const backBoot =
    `<path d="M98,233 H122 V257 Q142,257 148,266 Q151,274 140,276 H98 Z" ${fill(ink.mainD)}/>` +
    `<rect x="95" y="229" width="30" height="11" rx="4" ${fill(style === 2 ? ink.metalD : ink.secD, "3")}/>`;
  const frontBoot =
    `<path d="M68,238 H94 V263 Q116,263 123,273 Q126,282 114,284 H68 Z" ${fill(ink.main)}/>` +
    `<path d="M68,278 H120" fill="none" ${O3}/>` +
    `<rect x="65" y="233" width="32" height="12" rx="4" ${fill(cuffFill)}/>`;
  const detail = style === 1
    ? `<rect x="70" y="253" width="24" height="7" rx="2.5" ${fill(ink.secD, "3")}/><rect x="78" y="252" width="10" height="9" rx="2" ${fill(ink.acc, "3")}/>`
    : style === 2
      ? `<path d="M104,264 Q120,264 123,275 Q124,282 114,284 H102 Z" ${fill(ink.metal, "3")}/>`
      : "";
  return `${backBoot}${frontBoot}${detail}${gem}`;
}

/** Handschuhe auf der Figur: Faust + erkennbare Handgelenks-Stulpe (passt sich 2H-Griff an). */
function gloves(ink: Ink, theme: ThemeId, style: GearStyle, zier: boolean, twoHanded = false): string {
  const r = FIST.r + 1.5;
  const cuff = style === 2 ? ink.metal : ink.sec;
  if (twoHanded) {
    const left = GRIP_2H.left;
    const right = GRIP_2H.right;
    const trim = zier ? `<circle cx="${left.x - 1}" cy="${left.y + 1}" r="3" ${fill(ink.acc, "3")}/>` : "";
    return (
      `<g transform="translate(${left.x} ${left.y}) rotate(-28)"><rect x="-11" y="-7" width="9" height="14" rx="4" ${fill(cuff, "3")}/></g>` +
      `<g transform="translate(${right.x} ${right.y}) rotate(22)"><rect x="2" y="-7" width="9" height="14" rx="4" ${fill(cuff, "3")}/></g>` +
      `<circle cx="${left.x}" cy="${left.y}" r="${r}" ${fill(ink.main)}/>` +
      `<circle cx="${right.x}" cy="${right.y}" r="${r}" ${fill(ink.mainD)}/>${trim}`
    );
  }
  const gem = zier ? ornament(theme, ink, FIST.left + 5, FIST.y - 5, -16) + ornament(theme, ink, FIST.right - 5, FIST.y - 5, 16) : "";
  return (
    `<rect x="${FIST.left - 8}" y="${FIST.y - 16}" width="16" height="10" rx="4" ${fill(cuff, "3")}/>` +
    `<rect x="${FIST.right - 8}" y="${FIST.y - 16}" width="16" height="10" rx="4" ${fill(cuff, "3")}/>` +
    `<circle cx="${FIST.left}" cy="${FIST.y}" r="${r}" ${fill(ink.main)}/>` +
    `<circle cx="${FIST.right}" cy="${FIST.y}" r="${r}" ${fill(ink.mainD)}/>${gem}`
  );
}

/** 3 klar erkennbare Handschuh-Kacheln (Stulpe, Daumen, Finger). */
function glovesTile(ink: Ink, theme: ThemeId, style: GearStyle, zier: boolean): string {
  const gem = zier ? ornament(theme, ink, 50, 50, -10) : "";
  const palm =
    "M32,64 L30,36 C30,30 37,30 37,36 L37,43 L39,24 C39,18 46,18 46,24 L46,42 L49,22 C49,16 56,16 56,22 L56,42 L59,26 C59,20 66,20 66,26 L66,46 C73,41 80,45 77,52 L66,64 Z";
  const cuff = "M28,63 L68,63 L72,82 Q48,86 24,82 Z";
  const detail = style === 2
    ? `<rect x="33" y="42" width="32" height="9" rx="4" ${fill(ink.metal, "3")}/>`
    : style === 1
      ? `<path d="M32,54 L64,46 M32,46 L64,54" fill="none" ${O3}/>`
      : `<rect x="32" y="68" width="32" height="6" rx="3" ${fill(ink.acc, "3")}/>`;
  return `<path d="${palm}" ${fill(style === 2 ? ink.metal : ink.main)}/><path d="${cuff}" ${fill(ink.sec)}/>${detail}${gem}`;
}

/** 3 sofort erkennbare 3D-Ringe (gekrümmtes Metallband + Edelstein-Krone oben). */
function ring(ink: Ink, theme: ThemeId, style: GearStyle, zier: boolean): string {
  const gem = zier ? ornament(theme, ink, 74, 52, 18) : "";
  const band =
    `<ellipse cx="48" cy="56" rx="28" ry="24" ${fill(ink.metal)}/>` +
    `<ellipse cx="48" cy="58" rx="18" ry="14" fill="#fffaf0" ${O4}/>` +
    `<path d="M24,62 Q48,80 72,62" fill="none" ${O3} opacity="0.45"/>`;
  if (style === 1) {
    // Siegelring mit breiter Wappenplatte oben
    return (
      `${band}` +
      `<rect x="31" y="20" width="34" height="22" rx="7" ${fill(ink.metal)}/>` +
      `<rect x="37" y="25" width="22" height="12" rx="4" ${fill(ink.main, "3")}/>${gem}`
    );
  }
  if (style === 2) {
    // Dreistein- / Kronenring
    return (
      `${band}` +
      `<circle cx="32" cy="31" r="6.5" ${fill(ink.acc, "3")}/>` +
      `<circle cx="64" cy="31" r="6.5" ${fill(ink.acc, "3")}/>` +
      `<polygon points="48,14 60,26 48,38 36,26" ${fill(ink.main)}/>` +
      `<polygon points="48,19 53,26 48,29 43,26" fill="#fffaf0" opacity="0.65"/>${gem}`
    );
  }
  // Style 0: Klassischer Edelstein-Ring mit funkelndem Schliff oben
  return (
    `${band}` +
    `<path d="M36,34 L40,22 H56 L60,34 Z" ${fill(ink.sec, "3")}/>` +
    `<polygon points="48,14 62,25 48,37 34,25" ${fill(ink.main)}/>` +
    `<polygon points="48,19 54,25 48,29 42,25" fill="#fffaf0" opacity="0.65"/>${gem}`
  );
}

/** 3 sofort erkennbare Halsketten-Amulette (sichtbare Kette oben + markanter Anhänger). */
function amulet(ink: Ink, theme: ThemeId, style: GearStyle, zier: boolean): string {
  const gem = zier ? ornament(theme, ink, 70, 62, -14) : "";
  const chain =
    `<path d="M18,12 Q48,46 78,12" fill="none" ${O4}/>` +
    `<circle cx="30" cy="23" r="3.5" ${fill(ink.metal, "3")}/>` +
    `<circle cx="66" cy="23" r="3.5" ${fill(ink.metal, "3")}/>` +
    `<circle cx="48" cy="34" r="6" ${fill(ink.metal, "3")}/>`;
  if (style === 1) {
    // Facettierter Kristall-Anhänger
    return (
      `${chain}` +
      `<polygon points="48,38 62,56 48,84 34,56" ${fill(ink.main)}/>` +
      `<polygon points="48,42 54,56 48,76 42,56" fill="#fffaf0" opacity="0.45"/>` +
      `<rect x="41" y="36" width="14" height="7" rx="3" ${fill(ink.metal, "3")}/>${gem}`
    );
  }
  if (style === 2) {
    // Sonnen- / Stern-Medaillon
    return (
      `${chain}` +
      `<polygon points="48,36 54,48 68,50 58,60 61,74 48,67 35,74 38,60 28,50 42,48" ${fill(ink.acc)}/>` +
      `<circle cx="48" cy="57" r="10" ${fill(ink.main, "3")}/>` +
      `<circle cx="45" cy="54" r="3" fill="#fffaf0" opacity="0.6"/>${gem}`
    );
  }
  // Style 0: Klassisches Edelstein-Medaillon an goldener Kette
  return (
    `${chain}` +
    `<circle cx="48" cy="60" r="21" ${fill(ink.metal)}/>` +
    `<circle cx="48" cy="60" r="13" ${fill(ink.main, "3")}/>` +
    `<circle cx="44" cy="55" r="4" fill="#fffaf0" opacity="0.55"/>${gem}`
  );
}

function bodyOf(
  slot: GearClass,
  sex: Sex,
  ink: Ink,
  theme: ThemeId,
  style: GearStyle,
  zier: boolean,
  hand: "main" | "off",
  twoHanded = false,
): string {
  if (slot === "waffe") {
    return oneHand(ink, theme, style, zier, hand);
  }
  if (slot === "zweihand") {
    return twoHandFigur(ink, theme, style, zier);
  }
  if (slot === "schild") {
    return shield(ink, theme, style, zier);
  }
  if (slot === "umhang") {
    return cape(ink, theme, style, zier);
  }
  if (slot === "ruestung") {
    return plate(sex, ink, theme, style, zier);
  }
  if (slot === "beine") {
    return greaves(sex, ink, theme, style, zier);
  }
  if (slot === "schuhe") {
    return boots(ink, theme, style, zier);
  }
  if (slot === "handschuhe") {
    return gloves(ink, theme, style, zier, twoHanded);
  }
  if (slot === "ring") {
    return ring(ink, theme, style, zier);
  }
  return amulet(ink, theme, style, zier);
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

/**
 * Dieselbe Handwerks-Form für Figurebene, Kachel und Vergleich.
 * Ring und Amulett liefern eine leere Figurebene; Handschuhe und Beine zeigen eigene Kacheln.
 * Seltenheit steckt nur im Kachelrahmen (`--selten`).
 */
export function itemArt(piece: GearPiece, sex: Sex, opts?: { zier?: boolean; hand?: "main" | "off"; twoHanded?: boolean }): GearArt {
  const stored = piece.uniqueId !== undefined ? uniqueDrawing(piece.uniqueId, sex, opts) : undefined;
  const theme = gearTheme(piece.ilvl);
  const style = gearStyle(piece);
  const zier = opts?.zier !== false;
  const hand = opts?.hand ?? "main";
  const twoHanded = opts?.twoHanded === true;
  const ink = THEME[theme];
  const inner = bodyOf(piece.slot, sex, ink, theme, style, zier, hand, twoHanded);
  const tileInner =
    piece.slot === "waffe"
      ? oneHandTile(ink, theme, style, zier)
      : piece.slot === "zweihand"
        ? twoHandTile(ink, theme, style, zier)
        : piece.slot === "handschuhe"
          ? glovesTile(ink, theme, style, zier)
          : piece.slot === "beine"
            ? greavesTile(ink, theme, style, zier)
            : piece.slot === "schuhe"
              ? bootsTile(ink, theme, style, zier)
              : inner;
  const onBody = piece.slot === "ring" || piece.slot === "amulett" ? "" : inner;
  const itemKey = piece.id ?? piece.itemId;
  const item = itemKey ? ` data-item="${escapeAttr(itemKey)}"` : "";
  const which = hand === "off" ? ` data-hand="off"` : "";
  const figur = onBody.length === 0 ? "" : `<g data-gear="${piece.slot}"${item}${which}>${onBody}</g>`;
  const svg = `<svg class="kachel" data-gear="${piece.slot}" viewBox="${TILE_BOX[piece.slot]}" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">${tileInner}</svg>`;
  const kachel = `<span class="kachel-rahmen" style="--selten:${rarityInk(piece.quality)}">${svg}</span>`;
  return stored ?? { figur, kachel };
}

/** Schulterpunkte, an denen die Rüstung den Armansatz deckt. */
export const ARMOR_ROOT = ARM_ROOT;

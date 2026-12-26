import type { Sex } from "../colors";
import { ARM_ROOT, FIST, GRIP_2H } from "../parts/arme";
import { HEM } from "../parts/oberteil";
import type { GearArt } from "./art";

/**
 * Eigene Silhouette je Unique. Die Kachel trägt den Goldrahmen selbst,
 * weil itemArt einen vorhandenen Eintrag unverändert zurückgibt.
 * Amulett und Ring haben keine Figurebene.
 */

const O4 = `stroke="var(--kontur)" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"`;
const O3 = `stroke="var(--kontur)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"`;
const GOLD = "#e67e22";

/** Blattumhang: Schulterschluss, seitliche Blattspitzen, eine Spitze unter dem Saum. */
const CAPE = `<path d="M70,152 L46,168 L28,210 L52,228 L40,250 L70,236 L100,268 L130,236 L160,250 L148,228 L172,210 L154,168 L130,152 Q100,164 70,152 Z" fill="#5f8644" ${O4}/><path d="M100,160 L130,236 L160,250 L148,228 L172,210 L154,168 L130,152 Q100,164 100,160 Z" fill="#3f6b32"/><path d="M100,164 L100,260" fill="none" ${O3}/><path d="M100,252 C92,260 94,272 100,268 C106,272 108,260 100,252 Z" fill="#c45a32" ${O3}/><rect x="90" y="148" width="20" height="10" rx="3" fill="#8a5a36" ${O4}/>`;

/** Muschelbrust in der Hülle der Rüstung. Zwei Körper, keine Faust. */
function panzer(sex: Sex): string {
  const hem = HEM[sex];
  const torso = sex === "w"
    ? `M${hem.left},160 Q100,148 ${hem.right},160 L${hem.right},228 Q100,238 ${hem.left},228 Z`
    : `M${hem.left},160 Q100,148 ${hem.right},160 L${hem.right},224 Q100,232 ${hem.left},224 Z`;
  const ay = ARM_ROOT.y;
  const lx = ARM_ROOT.left;
  const rx = ARM_ROOT.right;
  const leftArm = `M${lx + 12},${ay - 10} Q${lx - 4},${ay - 16} ${lx - 16},${ay - 2} Q${lx - 28},${ay + 14} ${lx - 20},${ay + 34} Q${lx - 8},${ay + 40} ${lx + 2},${ay + 24} Q${lx + 14},${ay + 10} ${lx + 12},${ay - 10} Z`;
  const rightArm = `M${rx - 12},${ay - 10} Q${rx + 4},${ay - 16} ${rx + 16},${ay - 2} Q${rx + 28},${ay + 14} ${rx + 20},${ay + 34} Q${rx + 8},${ay + 40} ${rx - 2},${ay + 24} Q${rx - 14},${ay + 10} ${rx - 12},${ay - 10} Z`;
  const rib = (y: number, left: number, right: number) => `M${left},${y} Q100,${y - 8} ${right},${y} L${right},${y + 4} Q100,${y - 3} ${left},${y + 4} Z`;
  const ribs = sex === "w"
    ? `${rib(178, 72, 128)}${rib(196, 68, 132)}${rib(214, 70, 130)}`
    : `${rib(176, 76, 124)}${rib(194, 72, 128)}${rib(210, 74, 126)}`;
  const shellY = sex === "w" ? 196 : 192;
  return `<path data-panzer="brust" d="${torso}" fill="#4fb3b0" ${O4}/><path d="M112,172 L128,166 L130,214 L114,218 Z" fill="#2f8c89"/><path d="${leftArm}" fill="#2f8c89" ${O4}/><path d="${rightArm}" fill="#4fb3b0" ${O4}/><path d="${ribs}" fill="#e9d49a" ${O3}/><circle cx="100" cy="${shellY}" r="7" fill="#e8735a" ${O3}/>`;
}

const PANZER: Record<Sex, GearArt> = {
  w: { figur: worn("ruestung", panzer("w")), kachel: tile("ruestung", "28 128 144 148", panzer("w")) },
  m: { figur: worn("ruestung", panzer("m")), kachel: tile("ruestung", "28 128 144 148", panzer("m")) },
};

/** Herz mit Windstrich. Nur die Kachel. */
const HEART = `<path d="M48,28 C34,14 14,22 14,42 C14,60 32,72 48,84 C64,72 82,60 82,42 C82,22 62,14 48,28 Z" fill="#6fb3e0" ${O4}/><path d="M48,32 C62,20 76,30 76,44 C76,58 62,70 48,80 C54,68 60,50 48,32 Z" fill="#4e94c4"/><path d="M46,40 C38,48 40,56 48,56 C56,56 56,66 48,70 C56,62 54,46 46,40 Z" fill="#f6f2ea" ${O3}/><path d="M40,50 L52,46 L48,58 Z" fill="#d9a441" ${O3}/>`;

/** Nordstern-Umhang: tiefblauer Wintermantel, weißer Pelzkragen und leuchtender goldener Polarstern. */
const NORDSTERN = `<path d="M70,152 L44,170 L32,224 L56,250 L100,266 L144,250 L168,224 L156,170 L130,152 Q100,164 70,152 Z" fill="#21406e" ${O4}/><path d="M100,160 L100,264 L144,250 L168,224 L156,170 L130,152 Z" fill="#162b4d"/><path d="M68,148 Q100,166 132,148 Q138,162 126,168 Q100,178 74,168 Q62,162 68,148 Z" fill="#f6fbff" ${O3}/><path d="M100,148 L104,160 L116,164 L104,168 L100,180 L96,168 L84,164 L96,160 Z" fill="#ffd859" ${O3}/>`;

/** Donnerkeil: Sturmblauer Kriegshammer mit goldener Blitz-Rune (in Weltkoordinaten für Figur & Kachel). */
const DONNERKEIL_CORE =
  `<rect x="53" y="138" width="10" height="100" rx="4" fill="#6f4324" ${O4}/>` +
  `<path d="M32,126 L84,126 L90,136 L90,158 L84,166 L32,166 L26,158 L26,136 Z" fill="#5aa6d8" ${O4}/>` +
  `<path d="M58,128 L84,128 L88,136 L88,158 L84,164 L58,164 Z" fill="#3575a8" opacity="0.6"/>` +
  `<rect x="52" y="120" width="12" height="50" rx="3" fill="#ffd447" ${O3}/>` +
  `<path d="M62,130 L52,145 L60,145 L54,160 L66,143 L58,143 Z" fill="#fff7b8" ${O3}/>` +
  `<circle cx="58" cy="238" r="6" fill="#ffd447" ${O3}/>`;

function donnerkeilFigur(hand: "main" | "off"): string {
  const x = hand === "main" ? FIST.left : FIST.right;
  const body =
    hand === "main"
      ? `<g transform="translate(${FIST.left} ${FIST.y}) rotate(-26) scale(0.86) translate(${-FIST.left} ${-FIST.y})">${DONNERKEIL_CORE}</g>`
      : `<g transform="translate(200 0) scale(-1 1) translate(${FIST.left} ${FIST.y}) rotate(-26) scale(0.86) translate(${-FIST.left} ${-FIST.y})">${DONNERKEIL_CORE}</g>`;
  return worn("waffe", `${body}<circle cx="${x}" cy="${FIST.y}" r="${FIST.r}" fill="var(--haut)" ${O4}/>`);
}

/** Seelenfinder: Goldener Siegelring mit magischem violett-goldenem Seelenkristall. Nur Kachel. */
const SEELENFINDER_CORE =
  `<ellipse cx="48" cy="57" rx="28" ry="23" fill="#f4bf3a" ${O4}/>` +
  `<ellipse cx="48" cy="59" rx="18" ry="13" fill="#fffaf0" ${O4}/>` +
  `<path d="M32,33 L40,21 H56 L64,33 Z" fill="#d99a1e" ${O3}/>` +
  `<polygon points="48,10 64,26 48,42 32,26" fill="#9b4de0" ${O4}/>` +
  `<polygon points="48,16 55,26 48,32 41,26" fill="#f3d9ff" opacity="0.78"/>` +
  `<circle cx="48" cy="26" r="4" fill="#ffe066"/>`;

/** Zeitgreifer: Türkis-goldene Chronomanten-Panzerhandschuhe mit Sanduhr-Wappen. */
function zeitgreiferFigur(twoHanded: boolean): string {
  const r = FIST.r + 2;
  if (twoHanded) {
    const l = GRIP_2H.left;
    const ri = GRIP_2H.right;
    return worn(
      "handschuhe",
      `<rect x="${l.x - 10}" y="${l.y - 8}" width="11" height="16" rx="4" fill="#f4bf3a" ${O3}/>` +
        `<rect x="${ri.x - 1}" y="${ri.y - 8}" width="11" height="16" rx="4" fill="#d99a1e" ${O3}/>` +
        `<circle cx="${l.x}" cy="${l.y}" r="${r}" fill="#2b9d96" ${O4}/>` +
        `<circle cx="${ri.x}" cy="${ri.y}" r="${r}" fill="#1f7671" ${O4}/>` +
        `<circle cx="${l.x}" cy="${l.y}" r="3.5" fill="#ffd859" ${O3}/>`,
    );
  }
  return worn(
    "handschuhe",
    `<rect x="${FIST.left - 9}" y="${FIST.y - 18}" width="18" height="11" rx="4" fill="#f4bf3a" ${O3}/>` +
      `<rect x="${FIST.right - 9}" y="${FIST.y - 18}" width="18" height="11" rx="4" fill="#d99a1e" ${O3}/>` +
      `<circle cx="${FIST.left}" cy="${FIST.y}" r="${r}" fill="#2b9d96" ${O4}/>` +
      `<circle cx="${FIST.right}" cy="${FIST.y}" r="${r}" fill="#1f7671" ${O4}/>` +
      `<circle cx="${FIST.left}" cy="${FIST.y}" r="3.5" fill="#ffd859" ${O3}/>` +
      `<circle cx="${FIST.right}" cy="${FIST.y}" r="3.5" fill="#ffd859" ${O3}/>`,
  );
}

const ZEITGREIFER_KACHEL =
  `<path d="M32,64 L30,36 C30,30 37,30 37,36 L37,43 L39,24 C39,18 46,18 46,24 L46,42 L49,22 C49,16 56,16 56,22 L56,42 L59,26 C59,20 66,20 66,26 L66,46 C73,41 80,45 77,52 L66,64 Z" fill="#2b9d96" ${O4}/>` +
  `<path d="M28,63 L68,63 L72,82 Q48,86 24,82 Z" fill="#f4bf3a" ${O4}/>` +
  `<path d="M40,42 H58 L49,51 L58,60 H40 L49,51 Z" fill="#ffe680" ${O3}/>`;

/** Moorläufer-Stiefel: dicke moosbewachsene Lederstiefel mit leuchtenden Sumpfpilz-Schnallen. */
const MOORLAEUFER_FIGUR =
  `<g data-foot="l"><path d="M67,262 Q66,279 91,279 Q99.5,279 99.5,264 L98.5,245 L71,245 Z" fill="#6b472b" ${O4}/>` +
  `<path d="M70,273 Q86,278 98,274" fill="none" ${O3} opacity="0.8"/>` +
  `<rect x="68" y="236" width="31" height="14" rx="5" fill="#4e8540" ${O4}/>` +
  `<path d="M76,261 Q83,253 90,261 Z" fill="#a7eb5a" ${O3}/><circle cx="83" cy="264" r="3" fill="#ffe46b" ${O3}/></g>` +
  `<g data-foot="r"><path d="M133,262 Q134,279 109,279 Q100.5,279 100.5,264 L101.5,245 L129,245 Z" fill="#573922" ${O4}/>` +
  `<path d="M130,273 Q114,278 102,274" fill="none" ${O3} opacity="0.8"/>` +
  `<rect x="101" y="236" width="31" height="14" rx="5" fill="#38632e" ${O4}/>` +
  `<path d="M110,261 Q117,253 124,261 Z" fill="#a7eb5a" ${O3}/><circle cx="117" cy="264" r="3" fill="#ffe46b" ${O3}/></g>`;

const MOORLAEUFER_KACHEL =
  `<path d="M98,233 H122 V257 Q142,257 148,266 Q151,274 140,276 H98 Z" fill="#573922" ${O4}/>` +
  `<rect x="95" y="229" width="30" height="11" rx="4" fill="#38632e" ${O3}/>` +
  `<path d="M68,238 H94 V263 Q116,263 123,273 Q126,282 114,284 H68 Z" fill="#6b472b" ${O4}/>` +
  `<path d="M68,278 H120" fill="none" ${O3}/>` +
  `<rect x="65" y="232" width="32" height="13" rx="4" fill="#4e8540" ${O4}/>` +
  `<path d="M74,259 Q83,249 92,259 Z" fill="#a7eb5a" ${O3}/>` +
  `<rect x="80" y="259" width="6" height="6" rx="2" fill="#ffe46b" ${O3}/>` +
  `<circle cx="136" cy="248" r="4" fill="#a7eb5a" ${O3}/><circle cx="145" cy="239" r="3" fill="#c7f5a6" ${O3}/>`;

/** Vulkanbrecher: Glühender Zweihand-Vulkanhammer in Weltkoordinaten. */
const VULKANBRECHER_CORE =
  `<rect x="44" y="106" width="8" height="128" rx="4" fill="#3c353f" ${O4}/>` +
  `<path d="M24,84 L72,84 L76,92 L76,118 L72,126 L24,126 L20,118 L20,92 Z" fill="#564e59" ${O4}/>` +
  `<rect x="42" y="80" width="12" height="50" rx="3" fill="#ff7b29" ${O3}/>` +
  `<path d="M26,96 L36,105 L26,114 Z M70,96 L60,105 L70,114 Z" fill="#ffb833" ${O3}/>` +
  `<circle cx="48" cy="234" r="6.5" fill="#ff7b29" ${O3}/>`;

const VULKANBRECHER_FIGUR = worn(
  "zweihand",
  `<g transform="translate(74 218) rotate(66) scale(0.88 0.88) translate(-48 -196)">${VULKANBRECHER_CORE}</g>` +
    `<g data-grip="2h"><circle cx="${GRIP_2H.left.x}" cy="${GRIP_2H.left.y}" r="${FIST.r}" fill="var(--haut)" ${O4}/>` +
    `<circle cx="${GRIP_2H.right.x}" cy="${GRIP_2H.right.y}" r="${FIST.r}" fill="var(--haut)" ${O4}/></g>`,
);

const VULKANBRECHER_KACHEL = tile(
  "zweihand",
  "-4 64 106 196",
  `<g transform="rotate(-14 48 162) scale(1.08)">${VULKANBRECHER_CORE}</g>`,
);

/** Spiegelbollwerk: Golden-türkiser Spiegelschild mit Sonnen-Emblem. */
const SPIEGELBOLLWERK_CORE =
  `<path data-schild="koerper" d="M158,140 Q140,144 123,152 L123,190 C123,218 139,239 158,248 C177,239 189,218 189,190 L189,152 Q174,144 158,140 Z" fill="#f4bf3a" ${O4}/>` +
  `<path data-schild="spiegel" d="M158,151 Q144,154 132,160 L132,190 C132,211 144,228 158,236 C172,228 180,211 180,190 L180,160 Q170,154 158,151 Z" fill="#8ce0ff" ${O3}/>` +
  `<path d="M138,186 L166,158 L175,167 L147,195 Z" fill="#fffaf0" opacity="0.72"/>` +
  `<circle cx="158" cy="192" r="9" fill="#ffe066" ${O3}/><circle cx="158" cy="160" r="4" fill="#d94e4e" ${O3}/>`;

/** Glutherz-Beinschienen: Basaltpanzer mit glühenden Magmakernen am Knie. */
function glutherzFigur(sex: Sex): string {
  const l = sex === "w" ? "M70,220 L99,218 L99,250 L68,252 Z" : "M76,222 L95,220 L95,250 L74,252 Z";
  const r = sex === "w" ? "M101,218 L130,220 L132,252 L101,250 Z" : "M105,220 L124,222 L126,252 L105,250 Z";
  return worn(
    "beine",
    `<path d="${l}" fill="#4a444d" ${O4}/><path d="${r}" fill="#3c353f" ${O4}/>` +
      `<circle cx="${sex === "w" ? 84 : 85}" cy="236" r="5" fill="#ff7b29" ${O3}/>` +
      `<circle cx="${sex === "w" ? 116 : 115}" cy="236" r="5" fill="#ffb833" ${O3}/>`,
  );
}

const GLUTHERZ_KACHEL = tile(
  "beine",
  "58 206 84 58",
  `<path d="M72,213 H128 L133,257 H106 L100,235 L94,257 H67 Z" fill="#4a444d" ${O4}/>` +
    `<rect x="71" y="211" width="58" height="9" rx="3" fill="#d95b38" ${O3}/>` +
    `<rect x="94" y="210" width="12" height="11" rx="2.5" fill="#ffb833" ${O3}/>` +
    `<circle cx="82" cy="242" r="6" fill="#ff7b29" ${O3}/><circle cx="118" cy="242" r="6" fill="#ff7b29" ${O3}/>`,
);

function worn(slot: string, inner: string): string {
  return `<g data-gear="${slot}">${inner}</g>`;
}

function tile(slot: string, viewBox: string, inner: string): string {
  return `<span class="kachel-rahmen" style="--selten:${GOLD}"><svg class="kachel" data-gear="${slot}" viewBox="${viewBox}" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">${inner}</svg></span>`;
}

export const UNIQUE_DRAWINGS: Readonly<Record<string, GearArt>> = {
  laubwacht: { figur: worn("umhang", CAPE), kachel: tile("umhang", "22 142 156 136", CAPE) },
  nordstern: { figur: worn("umhang", NORDSTERN), kachel: tile("umhang", "22 142 156 136", NORDSTERN) },
  wellenschild: PANZER.w,
  sturmherz: { figur: "", kachel: tile("amulett", "0 0 96 96", HEART) },
  moorlaeufer: { figur: worn("schuhe", MOORLAEUFER_FIGUR), kachel: tile("schuhe", "52 224 108 66", MOORLAEUFER_KACHEL) },
  vulkanbrecher: { figur: VULKANBRECHER_FIGUR, kachel: VULKANBRECHER_KACHEL },
  donnerkeil: { figur: donnerkeilFigur("main"), kachel: tile("waffe", "18 96 78 150", DONNERKEIL_CORE) },
  seelenfinder: { figur: "", kachel: tile("ring", "0 0 96 96", SEELENFINDER_CORE) },
  zeitgreifer: { figur: zeitgreiferFigur(false), kachel: tile("handschuhe", "0 0 96 96", ZEITGREIFER_KACHEL) },
  spiegelbollwerk: { figur: worn("schild", SPIEGELBOLLWERK_CORE), kachel: tile("schild", "108 104 88 184", SPIEGELBOLLWERK_CORE) },
  glutherz: { figur: glutherzFigur("m"), kachel: GLUTHERZ_KACHEL },
};

/** Wellenpanzer folgt der Körperbreite, Donnerkeil der Waffenhand, Zeitgreifer dem 2H-Griff. */
export function uniqueDrawing(
  uniqueId: string,
  sex: Sex,
  opts?: { hand?: "main" | "off"; twoHanded?: boolean },
): GearArt | undefined {
  if (uniqueId === "wellenschild") {
    return PANZER[sex];
  }
  if (uniqueId === "glutherz") {
    return { figur: glutherzFigur(sex), kachel: GLUTHERZ_KACHEL };
  }
  if (uniqueId === "donnerkeil" && opts?.hand === "off") {
    return { figur: donnerkeilFigur("off"), kachel: UNIQUE_DRAWINGS.donnerkeil.kachel };
  }
  if (uniqueId === "zeitgreifer" && opts?.twoHanded === true) {
    return { figur: zeitgreiferFigur(true), kachel: UNIQUE_DRAWINGS.zeitgreifer.kachel };
  }
  return UNIQUE_DRAWINGS[uniqueId];
}

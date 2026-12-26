/** Gebiet 5, Glutkamm. Selbst gezeichnet: Basaltgrau, Glutrot & Magmagold. */

import { cheek, eye, groundShadow, line, on, paint, wrap } from "./foe-kit";

type Vulkan = {
  ember: string;
  emberD: string;
  basalt: string;
  basaltD: string;
  lava: string;
  gold: string;
  glow: string;
};

const LOOK: readonly [Vulkan, Vulkan, Vulkan] = [
  { ember: "#d95b38", emberD: "#a83d20", basalt: "#564e59", basaltD: "#3c353f", lava: "#ff7b29", gold: "#ffb833", glow: "#ffe066" },
  { ember: "#c94a38", emberD: "#943222", basalt: "#6b616e", basaltD: "#4a444d", lava: "#ff922b", gold: "#ffd452", glow: "#fff3a8" },
  { ember: "#e06d38", emberD: "#b24c22", basalt: "#4f5666", basaltD: "#353a47", lava: "#ff6b2b", gold: "#ffcc40", glow: "#fff5b8" },
];

const BOX = "0 0 120 100";
const TALL = "0 0 160 220";
const FACE = `data-skip="1"`;

export function drawVulkan(id: string, variant: 0 | 1 | 2): string | null {
  const tone = LOOK[variant];
  if (id === "funkenfloh") return funkenfloh(tone);
  if (id === "aschling") return aschling(tone);
  if (id === "lavaschnecke") return lavaschnecke(tone);
  if (id === "glutkrabbe") return glutkrabbe(tone);
  if (id === "schmiedewicht") return schmiedewicht(tone);
  if (id === "magmamolch") return magmamolch(tone);
  if (id === "basaltklotz") return basaltklotz(tone);
  if (id === "schmiedekoenig-glutbart") return schmiedekoenig(tone);
  return null;
}

function funkenfloh(p: Vulkan): string {
  return wrap(`${groundShadow()}
    <path d="M36 74 L24 88 M44 76 L38 90 M84 74 L96 88 M76 76 L82 90" ${on("bein", line())}/>
    <path d="M51 39 L60 20 L69 39 Z" ${on("funke", paint(p.glow))}/>
    <ellipse cx="60" cy="58" rx="26" ry="22" ${on("body", paint(p.ember))}/>
    <ellipse cx="60" cy="64" rx="16" ry="12" ${on("body", paint(p.lava))}/>
    <path d="M48 38 L38 26 M72 38 L82 26" ${on("fuehler", line())}/>
    <circle cx="38" cy="25" r="4" ${on("fuehler", paint(p.gold))}/>
    <circle cx="82" cy="25" r="4" ${on("fuehler", paint(p.gold))}/>
    ${eye(50, 52, 4)}${eye(70, 52, 4)}
    <path d="M53 62 Q60 68 67 62" ${FACE} ${line()}/>
    ${cheek(42, 60)}${cheek(78, 60)}`, BOX);
}

function aschling(p: Vulkan): string {
  return wrap(`${groundShadow()}
    <ellipse cx="44" cy="88" rx="11" ry="5" ${on("fuss", paint(p.basaltD))}/>
    <ellipse cx="76" cy="88" rx="11" ry="5" ${on("fuss", paint(p.basaltD))}/>
    <path d="M52 24 C46 14 58 10 60 14 C64 8 74 14 68 24 Z" ${on("rauch", paint(p.basalt))}/>
    <ellipse cx="60" cy="62" rx="28" ry="24" ${on("body", paint(p.basalt))}/>
    <ellipse cx="60" cy="68" rx="18" ry="13" ${on("body", paint(p.ember))}/>
    <circle cx="60" cy="38" r="17" ${on("body", paint(p.basalt))}/>
    <circle cx="60" cy="24" r="5" ${on("funke", paint(p.gold))}/>
    ${eye(52, 38, 3.6)}${eye(68, 38, 3.6)}
    <path d="M54 46 Q60 50 66 46" ${FACE} ${line()}/>
    ${cheek(46, 44)}${cheek(74, 44)}`, BOX);
}

function lavaschnecke(p: Vulkan): string {
  return wrap(`${groundShadow()}
    <path d="M22 86 C24 68 42 64 60 68 L94 72 C102 74 102 88 92 92 L28 92 C20 92 20 88 22 86 Z" ${on("body", paint(p.ember))}/>
    <path d="M52 30 L60 18 L68 30 Z" ${on("flamme", paint(p.glow))}/>
    <circle cx="58" cy="52" r="22" ${on("haus", paint(p.basaltD))}/>
    <path d="M58 52 m-10 0 a10 10 0 1 1 20 0 a7 7 0 1 1 -14 0" ${FACE} ${line()}/>
    <circle cx="58" cy="52" r="5" ${on("haus", paint(p.lava))}/>
    <path d="M84 74 L80 54 M92 74 L94 54" ${on("fuehler", line())}/>
    <circle cx="80" cy="52" r="4" ${on("auge", paint(p.gold))}/>
    <circle cx="94" cy="52" r="4" ${on("auge", paint(p.gold))}/>
    ${eye(80, 52, 2.2)}${eye(94, 52, 2.2)}
    <path d="M82 82 Q88 85 94 82" ${FACE} ${line()}/>`, BOX);
}

function glutkrabbe(p: Vulkan): string {
  return wrap(`${groundShadow()}
    <path d="M32 72 L20 86 M36 78 L28 90 M88 72 L100 86 M84 78 L92 90" ${on("bein", line())}/>
    <path d="M22 50 C14 34 26 26 36 36 L30 46 L47 54 C36 60 26 56 22 50 Z" ${on("schere", paint(p.ember))}/>
    <path d="M98 50 C106 34 94 26 84 36 L90 46 L73 54 C84 60 94 56 98 50 Z" ${on("schere", paint(p.ember))}/>
    <path d="M52 48 L60 24 L68 48 Z" ${on("panzer", paint(p.lava))}/>
    <ellipse cx="60" cy="64" rx="28" ry="20" ${on("body", paint(p.basalt))}/>
    <ellipse cx="60" cy="60" rx="20" ry="12" ${on("body", paint(p.emberD))}/>
    <circle cx="50" cy="46" r="6" ${on("auge", paint(p.gold))}/>
    <circle cx="70" cy="46" r="6" ${on("auge", paint(p.gold))}/>
    ${eye(50, 46, 3)}${eye(70, 46, 3)}
    <path d="M52 62 Q60 68 68 62" ${FACE} ${line()}/>`, BOX);
}

function schmiedewicht(p: Vulkan): string {
  return wrap(`${groundShadow()}
    <ellipse cx="49" cy="83" rx="9" ry="5" ${on("fuss", paint(p.basaltD))}/>
    <ellipse cx="71" cy="83" rx="9" ry="5" ${on("fuss", paint(p.basaltD))}/>
    <rect x="24" y="61" width="20" height="6" rx="2" ${on("arm", paint(p.ember))}/>
    <rect x="22" y="42" width="6" height="40" rx="2" ${on("stiel", paint(p.basaltD))}/>
    <rect x="14" y="32" width="22" height="14" rx="4" ${on("hammer", paint(p.lava))}/>
    <ellipse cx="60" cy="68" rx="20" ry="16" ${on("body", paint(p.basalt))}/>
    <ellipse cx="60" cy="46" rx="16" ry="14" ${on("body", paint(p.ember))}/>
    <path d="M42 40 L60 12 L78 40 Z" ${on("helm", paint(p.basaltD))}/>
    <circle cx="60" cy="24" r="4" ${on("funke", paint(p.gold))}/>
    <path d="M48 54 L60 66 L72 54 Z" ${on("bart", paint(p.lava))}/>
    ${eye(54, 46, 3.2)}${eye(66, 46, 3.2)}`, BOX);
}

function magmamolch(p: Vulkan): string {
  return wrap(`${groundShadow()}
    <path d="M24 78 C12 72 14 54 28 58 L38 70 Z" ${on("schwanz", paint(p.lava))}/>
    <ellipse cx="48" cy="82" rx="10" ry="5" ${on("fuss", paint(p.emberD))}/>
    <ellipse cx="72" cy="82" rx="10" ry="5" ${on("fuss", paint(p.emberD))}/>
    <ellipse cx="60" cy="64" rx="24" ry="20" ${on("body", paint(p.ember))}/>
    <ellipse cx="60" cy="68" rx="14" ry="12" ${on("body", paint(p.gold))}/>
    <ellipse cx="62" cy="40" rx="18" ry="14" ${on("body", paint(p.ember))}/>
    <path d="M48 28 L54 16 L60 26 L66 16 L72 28 Z" ${on("kamm", paint(p.glow))}/>
    ${eye(54, 38, 3.6)}${eye(70, 38, 3.6)}
    <path d="M54 48 Q62 54 70 48" ${FACE} ${line()}/>
    ${cheek(46, 45)}${cheek(76, 45)}`, BOX);
}

function basaltklotz(p: Vulkan): string {
  return wrap(`${groundShadow()}
    <rect x="42" y="76" width="12" height="14" rx="3" ${on("fuss", paint(p.basaltD))}/>
    <rect x="66" y="76" width="12" height="14" rx="3" ${on("fuss", paint(p.basaltD))}/>
    <rect x="26" y="48" width="16" height="24" rx="4" ${on("arm", paint(p.basaltD))}/>
    <rect x="78" y="48" width="16" height="24" rx="4" ${on("arm", paint(p.basaltD))}/>
    <path d="M52 34 L60 14 L68 34 Z" ${on("kristall", paint(p.lava))}/>
    <path d="M36 80 L40 36 L60 24 L80 36 L84 80 Z" ${on("body", paint(p.basalt))}/>
    <path d="M46 56 L60 66 L74 56" ${FACE} ${line()}/>
    <circle cx="60" cy="60" r="6" ${on("kern", paint(p.gold))}/>
    ${eye(50, 44, 3.8)}${eye(70, 44, 3.8)}`, BOX);
}

function schmiedekoenig(p: Vulkan): string {
  return wrap(`${groundShadow(80, 212)}
    <rect x="24" y="130" width="24" height="12" rx="4" ${on("arm", paint(p.basalt))}/>
    <rect x="18" y="88" width="10" height="96" rx="4" ${on("stiel", paint(p.basaltD))}/>
    <rect x="4" y="64" width="38" height="26" rx="6" ${on("hammer", paint(p.lava))}/>
    <rect x="12" y="68" width="22" height="10" rx="3" ${on("hammer", paint(p.glow))}/>
    <ellipse cx="52" cy="198" rx="18" ry="10" ${on("fuss", paint(p.basaltD))}/>
    <ellipse cx="108" cy="198" rx="18" ry="10" ${on("fuss", paint(p.basaltD))}/>
    <ellipse cx="126" cy="138" rx="14" ry="22" ${on("arm", paint(p.basalt))}/>
    <path d="M38 196 L46 106 Q80 88 114 106 L122 196 Z" ${on("body", paint(p.basalt))}/>
    <circle cx="80" cy="144" r="18" ${on("kern", paint(p.lava))}/>
    <circle cx="80" cy="144" r="9" ${on("kern", paint(p.glow))}/>
    <path d="M48 82 Q80 54 112 82 L110 110 Q80 120 50 110 Z" ${on("body", paint(p.ember))}/>
    <path d="M52 104 L66 134 L80 116 L94 134 L108 104 Z" ${on("bart", paint(p.gold))}/>
    <path d="M54 74 L66 32 L80 50 L94 32 L106 74 Z" ${on("krone", paint(p.gold))}/>
    <circle cx="80" cy="46" r="7" ${on("krone", paint(p.lava))}/>
    ${eye(64, 86, 5.2)}${eye(96, 86, 5.2)}
    <path d="M54 74 L72 80 M106 74 L88 80" ${FACE} ${line()}/>`, TALL);
}

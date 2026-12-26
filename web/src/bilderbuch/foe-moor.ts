/** Gebiet 4, Modder-Moor. Selbst gezeichnet, Warmes Torfbraun, Moosgrün & Nebel-Türkis. */

import { cheek, eye, groundShadow, line, on, paint, wrap } from "./foe-kit";

type Moor = { moss: string; mossD: string; peat: string; peatD: string; mist: string; lily: string; gold: string };

const LOOK: readonly [Moor, Moor, Moor] = [
  { moss: "#5cb568", mossD: "#3c7a43", peat: "#7a5334", peatD: "#5b3b22", mist: "#9bc9bf", lily: "#f29cb6", gold: "#ffd452" },
  { moss: "#4b8a6e", mossD: "#2f624d", peat: "#946842", peatD: "#6b472b", mist: "#c7f5a6", lily: "#ffd452", gold: "#f29cb6" },
  { moss: "#74a846", mossD: "#4a732a", peat: "#6d5239", peatD: "#4b3523", mist: "#8ad4c4", lily: "#f6a9bf", gold: "#ffe066" },
];

const BOX = "0 0 120 100";
const TALL = "0 0 160 220";
const FACE = `data-skip="1"`;

export function drawMoor(id: string, variant: 0 | 1 | 2): string | null {
  const tone = LOOK[variant];
  if (id === "moorfrosch") return moorfrosch(tone);
  if (id === "schlammschnecke") return schlammschnecke(tone);
  if (id === "irrlichtwicht") return irrlichtwicht(tone);
  if (id === "schilfkaefer") return schilfkaefer(tone);
  if (id === "torfkroete") return torfkroete(tone);
  if (id === "nebelkranich") return nebelkranich(tone);
  if (id === "wurzelgnom") return wurzelgnom(tone);
  if (id === "koenig-quakbart") return koenigQuakbart(tone);
  return null;
}

function moorfrosch(p: Moor): string {
  return wrap(`${groundShadow()}
    <ellipse cx="38" cy="88" rx="14" ry="5" ${on("fuss", paint(p.mossD))}/>
    <ellipse cx="82" cy="88" rx="14" ry="5" ${on("fuss", paint(p.mossD))}/>
    <ellipse cx="60" cy="64" rx="32" ry="25" ${on("body", paint(p.moss))}/>
    <ellipse cx="60" cy="70" rx="22" ry="15" ${on("body", paint(p.mist))}/>
    <ellipse cx="60" cy="34" rx="16" ry="14" ${on("body", paint(p.moss))}/>
    <circle cx="44" cy="36" r="10" ${on("auge", paint(p.moss))}/>
    <circle cx="76" cy="36" r="10" ${on("auge", paint(p.moss))}/>
    ${eye(44, 36, 4)}${eye(76, 36, 4)}
    <path d="M44 54 Q60 64 76 54" ${FACE} ${line()}/>
    ${cheek(36, 56)}${cheek(84, 56)}`, BOX);
}

function schlammschnecke(p: Moor): string {
  return wrap(`${groundShadow(60, 95)}
    <path d="M22 86 C22 68 42 64 60 68 L94 72 C102 74 102 88 92 92 L28 92 C20 92 20 88 22 86 Z" ${on("body", paint(p.peat))}/>
    <path d="M54 34 L62 18 L68 36 Z" ${on("schilf", paint(p.moss))}/>
    <circle cx="58" cy="54" r="22" ${on("haus", paint(p.peatD))}/>
    <path d="M58 54 m-10 0 a10 10 0 1 1 20 0 a7 7 0 1 1 -14 0" ${FACE} ${line()}/>
    <path d="M84 74 L80 54" ${on("fuehler", line())}/>
    <path d="M92 74 L94 54" ${on("fuehler", line())}/>
    <circle cx="80" cy="52" r="4" ${on("auge", paint(p.mist))}/>
    <circle cx="94" cy="52" r="4" ${on("auge", paint(p.mist))}/>
    ${eye(80, 52, 2.2)}${eye(94, 52, 2.2)}
    <path d="M82 82 Q88 85 94 82" ${FACE} ${line()}/>`, BOX);
}

function irrlichtwicht(p: Moor): string {
  return wrap(`${groundShadow()}
    <path d="M46 92 L42 74 L56 76 Z" ${on("fuss", paint(p.peatD))}/>
    <path d="M74 92 L70 74 L84 76 Z" ${on("fuss", paint(p.peatD))}/>
    <path d="M42 54 L28 56 L36 66 L48 64 Z" ${on("arm", paint(p.mossD))}/>
    <circle cx="24" cy="56" r="8" ${on("licht", paint(p.gold))}/>
    <ellipse cx="60" cy="68" rx="22" ry="18" ${on("body", paint(p.moss))}/>
    <ellipse cx="60" cy="46" rx="16" ry="14" ${on("body", paint(p.mist))}/>
    <path d="M44 40 L60 12 L76 40 Z" ${on("hut", paint(p.peat))}/>
    ${eye(54, 46, 3.2)}${eye(66, 46, 3.2)}
    <path d="M55 54 Q60 58 65 54" ${FACE} ${line()}/>
    ${cheek(48, 52)}${cheek(72, 52)}`, BOX);
}

function schilfkaefer(p: Moor): string {
  return wrap(`${groundShadow()}
    <path d="M36 72 L24 84 M36 80 L28 90 M84 72 L96 84 M84 80 L92 90" ${on("bein", line())}/>
    <ellipse cx="60" cy="64" rx="28" ry="23" ${on("body", paint(p.peat))}/>
    <path d="M60 41 V87" ${FACE} ${line()}/>
    <ellipse cx="60" cy="40" rx="16" ry="12" ${on("body", paint(p.mossD))}/>
    <path d="M54 32 L60 22 L66 32 Z" ${on("horn", paint(p.gold))}/>
    <path d="M48 34 L38 24 M72 34 L82 24" ${on("fuehler", line())}/>
    ${eye(52, 40, 3.2)}${eye(68, 40, 3.2)}
    <circle cx="46" cy="60" r="4" ${on("fleck", paint(p.moss))}/>
    <circle cx="74" cy="60" r="4" ${on("fleck", paint(p.moss))}/>`, BOX);
}

function torfkroete(p: Moor): string {
  return wrap(`${groundShadow()}
    <ellipse cx="34" cy="88" rx="14" ry="5.5" ${on("fuss", paint(p.peatD))}/>
    <ellipse cx="86" cy="88" rx="14" ry="5.5" ${on("fuss", paint(p.peatD))}/>
    <ellipse cx="60" cy="68" rx="34" ry="23" ${on("body", paint(p.peat))}/>
    <ellipse cx="60" cy="74" rx="22" ry="13" ${on("body", paint(p.mist))}/>
    <ellipse cx="60" cy="44" rx="22" ry="16" ${on("body", paint(p.peat))}/>
    <path d="M48 32 C52 20 60 16 60 16 C60 16 68 20 72 32 Z" ${on("moos", paint(p.moss))}/>
    <circle cx="42" cy="60" r="4" ${on("warze", paint(p.mossD))}/>
    <circle cx="78" cy="62" r="4" ${on("warze", paint(p.mossD))}/>
    ${eye(48, 42, 4)}${eye(72, 42, 4)}
    <path d="M46 54 Q60 60 74 54" ${FACE} ${line()}/>
    ${cheek(38, 52)}${cheek(82, 52)}`, BOX);
}

function nebelkranich(p: Moor): string {
  return wrap(`${groundShadow()}
    <path d="M52 74 V92 H44 M68 74 V92 H60" ${on("bein", line())}/>
    <ellipse cx="58" cy="60" rx="22" ry="17" ${on("body", paint(p.mist))}/>
    <path d="M38 56 C44 46 66 48 70 64 C56 72 42 68 38 56 Z" ${on("fluegel", paint(p.mossD))}/>
    <rect x="54" y="28" width="12" height="24" rx="5" ${on("body", paint(p.mist))}/>
    <circle cx="60" cy="26" r="11" ${on("body", paint(p.mist))}/>
    <path d="M54 18 L60 10 L66 18 Z" ${on("schopf", paint(p.lily))}/>
    <path d="M70 24 L92 28 L70 32 Z" ${on("schnabel", paint(p.gold))}/>
    ${eye(62, 25, 3)}`, BOX);
}

function wurzelgnom(p: Moor): string {
  return wrap(`${groundShadow()}
    <path d="M44 92 L40 72 L56 74 Z" ${on("wurzel", paint(p.peatD))}/>
    <path d="M76 92 L72 72 L88 74 Z" ${on("wurzel", paint(p.peatD))}/>
    <rect x="26" y="42" width="6" height="48" rx="2.5" ${on("stab", paint(p.peatD))}/>
    <circle cx="29" cy="40" r="6" ${on("knolle", paint(p.moss))}/>
    <path d="M30 62 L46 60 L44 68 L30 68 Z" ${on("arm", paint(p.peat))}/>
    <ellipse cx="60" cy="66" rx="22" ry="18" ${on("body", paint(p.peat))}/>
    <ellipse cx="60" cy="46" rx="15" ry="13" ${on("body", paint(p.mist))}/>
    <path d="M44 38 C48 22 60 12 60 12 C60 12 72 22 76 38 Z" ${on("hut", paint(p.moss))}/>
    ${eye(54, 46, 3.2)}${eye(66, 46, 3.2)}
    <path d="M54 54 Q60 58 66 54" ${FACE} ${line()}/>`, BOX);
}

function koenigQuakbart(p: Moor): string {
  return wrap(`${groundShadow(80, 212)}
    <ellipse cx="48" cy="204" rx="22" ry="9" ${on("fuss", paint(p.mossD))}/>
    <ellipse cx="112" cy="204" rx="22" ry="9" ${on("fuss", paint(p.mossD))}/>
    <path d="M26 142 C18 174 28 202 52 204 L108 204 C132 202 142 174 134 142 Q80 124 26 142 Z" ${on("umhang", paint(p.mossD))}/>
    <rect x="130" y="54" width="8" height="146" rx="3.5" ${on("zepter", paint(p.peatD))}/>
    <rect x="128" y="42" width="12" height="22" rx="5" ${on("kolben", paint(p.peat))}/>
    <ellipse cx="122" cy="148" rx="16" ry="11" ${on("arm", paint(p.moss))}/>
    <ellipse cx="80" cy="156" rx="48" ry="44" ${on("body", paint(p.moss))}/>
    <ellipse cx="80" cy="166" rx="32" ry="28" ${on("body", paint(p.mist))}/>
    <ellipse cx="80" cy="104" rx="38" ry="26" ${on("body", paint(p.moss))}/>
    <path d="M48 118 C52 146 66 154 80 144 C94 154 108 146 112 118 Q80 126 48 118 Z" ${on("bart", paint(p.mist))}/>
    <circle cx="58" cy="78" r="14" ${on("auge", paint(p.moss))}/>
    <circle cx="102" cy="78" r="14" ${on("auge", paint(p.moss))}/>
    ${eye(58, 78, 5)}${eye(102, 78, 5)}
    <path d="M54 110 Q80 122 106 110" ${FACE} ${line()}/>
    <path d="M54 80 L60 32 L72 56 L80 16 L88 56 L100 32 L106 80 Z" ${on("krone", paint(p.gold))}/>
    <circle cx="80" cy="52" r="9" ${on("blume", paint(p.lily))}/>
    ${cheek(44, 108)}${cheek(116, 108)}`, TALL);
}

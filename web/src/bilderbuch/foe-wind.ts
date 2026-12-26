/** Gebiet 3, Windgebirge. Selbst gezeichnet, Stilvorlage Pieper. */

import { cheek, eye, groundShadow, line, on, paint, wrap } from "./foe-kit";

type Wind = { sky: string; shade: string; paper: string; ochre: string; rock: string; rockShade: string };

const LOOK: readonly [Wind, Wind, Wind] = [
  { sky: "#6fb3e0", shade: "#6394b4", paper: "#f6f2ea", ochre: "#d9a441", rock: "#a9a39a", rockShade: "#91877d" },
  { sky: "#d9a441", shade: "#b68838", paper: "#f6f2ea", ochre: "#6fb3e0", rock: "#a9a39a", rockShade: "#91877d" },
  { sky: "#a9a39a", shade: "#91877d", paper: "#f6f2ea", ochre: "#6fb3e0", rock: "#d9a441", rockShade: "#b68838" },
];

const BOX = "0 0 120 100";
const TALL = "0 0 160 220";
const FACE = `data-skip="1"`;

export function drawWind(id: string, variant: 0 | 1 | 2): string | null {
  const tone = LOOK[variant];
  if (id === "flatterfalter") {
    return flatterfalter(tone);
  }
  if (id === "windpieper") {
    return windpieper(tone);
  }
  if (id === "klippenkobold") {
    return klippenkobold(tone);
  }
  if (id === "klippenwaechter") {
    return klippenwaechter(tone);
  }
  if (id === "hangraeuber") {
    return hangraeuber(tone);
  }
  if (id === "zinnensoldat") {
    return zinnensoldat(tone);
  }
  if (id === "baron-windbausch") {
    return baron(tone);
  }
  if (id === "sturmfried") {
    return sturmfried(tone);
  }
  return null;
}

function flatterfalter(p: Wind): string {
  const wing = `<path d="M48 58 C18 30 4 48 16 72 C28 90 48 78 52 64 Z" ${on("fluegel", paint(p.sky))}/>`;
  return wrap(`${groundShadow()}
    ${wing}<g transform="translate(120 0) scale(-1 1)">${wing}</g>
    <ellipse cx="60" cy="64" rx="16" ry="22" ${on("body", paint(p.paper))}/>
    <path d="M54 50 L60 16 L66 50 Z" ${on("body", paint(p.paper))}/>
    <path d="M56 46 L48 18" ${on("fuehler", line())}/>
    <path d="M64 46 L72 18" ${on("fuehler", line())}/>
    <circle cx="48" cy="18" r="3.2" ${on("kugel", paint(p.ochre))}/>
    <circle cx="72" cy="18" r="3.2" ${on("kugel", paint(p.ochre))}/>
    ${eye(54, 58, 3.4)}${eye(66, 58, 3.4)}
    <path d="M56 70 Q60 74 64 70" ${FACE} ${line()}/>
    ${cheek(46, 66)}${cheek(74, 66)}`, BOX);
}

function windpieper(p: Wind): string {
  const wing = `<ellipse cx="28" cy="62" rx="14" ry="16" transform="rotate(18 28 62)" ${on("fluegel", paint(p.shade))}/>`;
  return wrap(`${groundShadow()}
    <rect x="50" y="82" width="5" height="12" rx="2" ${on("bein", paint(p.ochre))}/>
    <rect x="68" y="82" width="5" height="12" rx="2" ${on("bein", paint(p.ochre))}/>
    <ellipse cx="52" cy="94" rx="8" ry="3.4" ${on("zeh", paint(p.ochre))}/>
    <ellipse cx="70" cy="94" rx="8" ry="3.4" ${on("zeh", paint(p.ochre))}/>
    ${wing}<g transform="translate(120 0) scale(-1 1)">${wing}</g>
    <path d="M46 40 C40 18 52 8 60 8 C68 8 80 18 74 40 C66 30 54 30 46 40 Z" ${on("schopf", paint(p.ochre))}/>
    <ellipse cx="60" cy="56" rx="34" ry="32" ${on("body", paint(p.sky))}/>
    <ellipse cx="60" cy="70" rx="20" ry="16" data-body="1" fill="${p.paper}"/>
    ${eye(44, 50, 4.6)}${eye(76, 50, 4.6)}
    <path d="M34 42 L48 48 M86 42 L72 48" ${FACE} ${line()}/>
    <path d="M52 56 L68 56 L60 68 Z" ${on("schnabel", paint(p.ochre))}/>
    ${cheek(32, 60)}${cheek(88, 60)}`, BOX);
}

function klippenkobold(p: Wind): string {
  return wrap(`${groundShadow()}
    <path d="M38 54 L20 76 L46 68 Z" ${on("hacke", paint(p.rockShade))}/>
    <path d="M48 92 L44 74 L58 76 Z" ${on("fuss", paint(p.rock))}/>
    <path d="M74 92 L70 74 L84 76 Z" ${on("fuss", paint(p.rock))}/>
    <ellipse cx="62" cy="68" rx="22" ry="18" ${on("body", paint(p.ochre))}/>
    <ellipse cx="62" cy="46" rx="18" ry="16" ${on("body", paint(p.paper))}/>
    <path d="M52 42 L58 16 L68 42 Z" ${on("body", paint(p.paper))}/>
    <path d="M46 42 L40 16 L56 40 Z" ${on("ohr", paint(p.paper))}/>
    <path d="M76 42 L86 16 L70 40 Z" ${on("ohr", paint(p.paper))}/>
    ${eye(54, 46, 3.2)}${eye(70, 46, 3.2)}
    <path d="M56 56 Q62 60 68 56" ${FACE} ${line()}/>
    ${cheek(46, 52)}`, BOX);
}

function klippenwaechter(p: Wind): string {
  return wrap(`${groundShadow()}
    <path d="M34 52 L16 76 L48 66 Z" ${on("schild", paint(p.sky))}/>
    <path d="M48 92 L44 72 L58 74 Z" ${on("fuss", paint(p.rock))}/>
    <path d="M78 92 L74 72 L88 74 Z" ${on("fuss", paint(p.rock))}/>
    <ellipse cx="64" cy="68" rx="24" ry="18" ${on("body", paint(p.ochre))}/>
    <ellipse cx="64" cy="46" rx="18" ry="16" ${on("body", paint(p.paper))}/>
    <path d="M48 40 L58 12 L78 40 Z" ${on("helm", paint(p.rock))}/>
    <path d="M52 24 L58 12 L66 26 Z" ${on("horn", paint(p.rockShade))}/>
    ${eye(56, 46, 3.2)}${eye(72, 46, 3.2)}
    <path d="M48 38 L58 42 M80 38 L70 42" ${FACE} ${line()}/>
    <path d="M58 56 Q64 60 70 56" ${FACE} ${line()}/>`, BOX);
}

function hangraeuber(p: Wind): string {
  return wrap(`${groundShadow()}
    <path d="M62 62 C108 42 116 68 90 78 C80 66 62 66 62 62 Z" ${on("tuch", paint(p.sky))}/>
    <path d="M48 92 L44 72 L58 74 Z" ${on("fuss", paint(p.rockShade))}/>
    <path d="M78 92 L74 72 L88 74 Z" ${on("fuss", paint(p.rockShade))}/>
    <path d="M40 76 C44 54 84 54 84 78 L74 86 L48 86 Z" ${on("body", paint(p.rock))}/>
    <path d="M48 80 C52 44 58 12 58 12 C68 22 76 44 72 78 Z" ${on("body", paint(p.ochre))}/>
    <path d="M50 30 L58 12 L66 32 Z" ${on("feder", paint(p.sky))}/>
    <path d="M60 26 L70 14 L68 34 Z" ${on("feder", paint(p.sky))}/>
    ${eye(54, 48, 3.4)}${eye(70, 48, 3.4)}
    <path d="M56 60 Q62 64 70 60" ${FACE} ${line()}/>`, BOX);
}

function zinnensoldat(p: Wind): string {
  return wrap(`${groundShadow()}
    <rect x="74" y="22" width="6" height="58" rx="2.5" ${on("schaft", paint(p.rockShade))}/>
    <path d="M74 28 L94 16 L90 34 Z" ${on("spitze", paint(p.sky))}/>
    <path d="M48 92 L44 70 L58 72 Z" ${on("fuss", paint(p.rock))}/>
    <path d="M74 92 L70 70 L84 72 Z" ${on("fuss", paint(p.rock))}/>
    <path d="M40 76 L38 50 L82 50 L80 78 Z" ${on("body", paint(p.sky))}/>
    <path d="M52 58 L61 70 L70 58 Z" ${on("wappen", paint(p.ochre))}/>
    <ellipse cx="60" cy="44" rx="16" ry="14" ${on("body", paint(p.paper))}/>
    <path d="M44 40 C50 22 58 10 58 10 C68 14 76 26 76 40 Z" ${on("helm", paint(p.rock))}/>
    ${eye(54, 44, 3)}${eye(68, 44, 3)}
    <path d="M50 52 Q56 50 60 54 Q66 50 72 52" ${FACE} ${line()}/>`, BOX);
}

function baron(p: Wind): string {
  return wrap(`${groundShadow()}
    <rect x="32" y="34" width="6" height="42" rx="2.5" ${on("stab", paint(p.ochre))}/>
    <circle cx="35" cy="30" r="6" ${on("kugel", paint(p.ochre))}/>
    <path d="M42 90 L38 66 L56 68 Z" ${on("fuss", paint(p.rockShade))}/>
    <path d="M82 90 L78 66 L96 68 Z" ${on("fuss", paint(p.rockShade))}/>
    <ellipse cx="64" cy="72" rx="30" ry="20" ${on("body", paint(p.sky))}/>
    <path d="M40 66 C36 56 92 56 88 68 C70 60 50 60 40 66 Z" ${on("kragen", paint(p.paper))}/>
    <ellipse cx="64" cy="46" rx="18" ry="16" ${on("body", paint(p.paper))}/>
    <path d="M46 40 C54 22 60 10 60 10 C72 14 80 26 78 42 Z" ${on("hut", paint(p.rock))}/>
    <circle cx="76" cy="46" r="6" ${on("monokel", line())}/>
    ${eye(56, 46, 3.2)}
    <path d="M56 56 Q62 60 70 56" ${FACE} ${line()}/>`, BOX);
}

function sturmfried(p: Wind): string {
  return wrap(`${groundShadow(80, 212)}
    <path d="M30 130 C8 140 12 210 42 214 L78 160 Z" ${on("umhang", paint(p.sky))}/>
    <path d="M108 158 C150 128 154 192 116 188 Z" ${on("aermel", paint(p.shade))}/>
    <rect x="116" y="28" width="8" height="156" rx="3" ${on("stange", paint(p.rockShade))}/>
    <path d="M124 34 L156 52 L124 70 Z" ${on("fahne", paint(p.ochre))}/>
    <path d="M44 150 C32 150 28 212 50 216 L112 216 C132 212 128 150 114 150 Z" ${on("body", paint(p.sky))}/>
    <ellipse cx="78" cy="124" rx="32" ry="26" ${on("body", paint(p.paper))}/>
    <path d="M48 112 C60 40 80 10 80 10 C100 16 108 50 104 112 C88 84 64 84 48 112 Z" ${on("helm", paint(p.rock))}/>
    <path d="M74 36 C70 20 84 14 90 26 C100 18 98 36 86 44 Z" ${on("feder", paint(p.paper))}/>
    ${eye(66, 120, 4.6)}${eye(92, 120, 4.6)}
    <path d="M54 108 L70 114 M104 108 L88 114" ${FACE} ${line()}/>
    <path d="M66 138 L72 146 L78 136 L84 146 L90 138" ${FACE} ${line()}/>`, TALL);
}

/** Gebiet 2, Piratenküste. Selbst gezeichnet, Stilvorlage Krabbe. */

import { cheek, eye, groundShadow, hair, line, on, paint, wrap } from "./foe-kit";

type Kueste = { shell: string; light: string; sand: string; shade: string; coral: string };

const LOOK: readonly [Kueste, Kueste, Kueste] = [
  { shell: "#e8735a", light: "#e9d49a", sand: "#c3ad7d", shade: "#c2624b", coral: "#4fb3b0" },
  { shell: "#4fb3b0", light: "#e9d49a", sand: "#c3ad7d", shade: "#4a948e", coral: "#e8735a" },
  { shell: "#e9d49a", light: "#fff", sand: "#c3ad7d", shade: "#c2624b", coral: "#4fb3b0" },
];

const BOX = "0 0 120 100";
const TALL = "0 0 160 220";
const FACE = `data-skip="1"`;

export function drawKueste(id: string, variant: 0 | 1 | 2): string | null {
  const tone = LOOK[variant];
  if (id === "pfuetzling") {
    return pfuetzling(tone);
  }
  if (id === "zangenzipf") {
    return zangenzipf(tone);
  }
  if (id === "blubbling") {
    return blubbling(tone);
  }
  if (id === "kajuetenkerl") {
    return kajuetenkerl(tone);
  }
  if (id === "singmuschel") {
    return singmuschel(tone);
  }
  if (id === "glibberbrocken") {
    return glibberbrocken(tone);
  }
  if (id === "rummelmaat") {
    return rummelmaat(tone);
  }
  if (id === "kaeptn-salzbart") {
    return salzbart(tone);
  }
  return null;
}

function pfuetzling(p: Kueste): string {
  return wrap(`${groundShadow()}
    <path d="M14 88 Q38 74 60 58 Q82 74 106 88 Q60 100 14 88 Z" ${on("body", paint(p.coral))}/>
    <ellipse cx="60" cy="86" rx="26" ry="8" data-body="1" fill="${p.sand}" opacity="0.7"/>
    ${eye(46, 78, 3.2)}${eye(74, 78, 3.2)}
    <path d="M52 86 Q60 90 68 86" ${FACE} ${line()}/>
    ${cheek(36, 84)}${cheek(84, 84)}`, BOX);
}

function zangenzipf(p: Kueste): string {
  const claw = `<path d="M16 58 C4 48 8 28 20 30 C30 36 42 58 36 66 Z" ${on("zange", paint(p.shell))}/>`;
  const legs = [
    [42, 80, -30],
    [46, 88, -12],
    [78, 80, 30],
    [74, 88, 12],
  ]
    .map(([x, y, r]) => `<ellipse cx="${x}" cy="${y}" rx="10" ry="4.4" transform="rotate(${r} ${x} ${y})" ${on("bein", paint(p.shell))}/>`)
    .join("");
  return wrap(`${groundShadow()}
    ${legs}${claw}<g transform="translate(120 0) scale(-1 1)">${claw}</g>
    <ellipse cx="60" cy="70" rx="36" ry="22" ${on("body", paint(p.shell))}/>
    <path d="M52 56 L60 18 L68 56 Z" ${on("body", paint(p.shell))}/>
    <ellipse cx="60" cy="78" rx="22" ry="10" data-body="1" fill="${p.light}" opacity="0.7"/>
    <rect x="44" y="24" width="6" height="32" rx="3" ${on("stiel", paint(p.light))}/>
    <rect x="70" y="24" width="6" height="32" rx="3" ${on("stiel", paint(p.light))}/>
    <circle cx="47" cy="22" r="8" ${on("auge", paint("#fff"))}/>
    <circle cx="73" cy="22" r="8" ${on("auge", paint("#fff"))}/>
    ${eye(47, 23, 3.6)}${eye(73, 23, 3.6)}
    <path d="M50 68 Q60 76 70 68" ${FACE} ${line()}/>
    ${cheek(38, 72)}${cheek(82, 72)}
    <circle cx="48" cy="66" r="3" ${on("fleck", paint(p.coral))}/>
    <circle cx="74" cy="64" r="3.2" ${on("fleck", paint(p.coral))}/>`, BOX);
}

function blubbling(p: Kueste): string {
  return wrap(`${groundShadow()}
    <ellipse cx="60" cy="70" rx="30" ry="24" ${on("body", paint(p.coral))}/>
    <ellipse cx="60" cy="78" rx="16" ry="10" data-body="1" fill="${p.light}" opacity="0.65"/>
    <circle cx="60" cy="52" r="10" ${on("blase", paint(p.light))}/>
    <circle cx="52" cy="42" r="7" ${on("blase", paint(p.light))}/>
    <circle cx="60" cy="36" r="6" ${on("blase", paint("#fff"))}/>
    ${eye(48, 64)}${eye(72, 64)}
    <path d="M52 76 Q60 82 68 76" ${FACE} ${line()}/>
    ${cheek(38, 72)}${cheek(82, 72)}`, BOX);
}

function kajuetenkerl(p: Kueste): string {
  return wrap(`${groundShadow()}
    <path d="M40 60 L30 78 L48 74 Z" ${on("messer", paint(p.shade))}/>
    <path d="M48 92 L44 72 L58 74 Z" ${on("fuss", paint(p.sand))}/>
    <path d="M76 92 L72 72 L86 74 Z" ${on("fuss", paint(p.sand))}/>
    <path d="M38 76 L36 54 L84 54 L80 80 Z" ${on("body", paint(p.shell))}/>
    <path d="M36 62 H84 M36 70 H80" ${FACE} ${hair()}/>
    <ellipse cx="60" cy="48" rx="18" ry="16" ${on("body", paint(p.light))}/>
    <path d="M44 46 C52 28 58 14 58 14 C68 18 78 32 76 46 Z" ${on("muetze", paint(p.coral))}/>
    ${eye(52, 48, 3.4)}${eye(68, 48, 3.4)}
    <path d="M54 58 Q60 62 66 58" ${FACE} ${line()}/>
    ${cheek(44, 54)}`, BOX);
}

function singmuschel(p: Kueste): string {
  return wrap(`${groundShadow()}
    <path d="M18 78 C18 48 46 40 60 58 C74 40 102 48 102 78 C80 92 40 92 18 78 Z" ${on("body", paint(p.light))}/>
    <path d="M34 70 C40 52 80 52 86 70" ${FACE} ${line()}/>
    <ellipse cx="60" cy="52" rx="16" ry="18" ${on("body", paint(p.shell))}/>
    <path d="M52 44 L60 22 L68 44 Z" ${on("body", paint(p.coral))}/>
    <path d="M46 42 C40 24 52 30 54 44 Z" ${on("haar", paint(p.coral))}/>
    <path d="M74 42 C80 24 68 30 66 44 Z" ${on("haar", paint(p.coral))}/>
    ${eye(54, 50, 3.2)}${eye(68, 50, 3.2)}
    <ellipse cx="60" cy="60" rx="5" ry="4" ${FACE} ${line()}/>
    <circle cx="78" cy="66" r="5" ${on("perle", paint("#fff"))}/>
    ${cheek(44, 58)}`, BOX);
}

function glibberbrocken(p: Kueste): string {
  return wrap(`${groundShadow()}
    <path d="M8 78 C8 48 30 18 60 18 C90 18 112 48 112 78 C112 96 8 96 8 78 Z" ${on("body", paint(p.coral))}/>
    <path d="M28 74 C24 94 40 96 36 76 Z" ${on("tropfen", paint(p.coral))}/>
    <path d="M84 74 C90 96 102 92 92 74 Z" ${on("tropfen", paint(p.coral))}/>
    <path d="M40 62 C40 46 80 46 80 64 C70 74 50 74 40 62 Z" ${on("body", paint(p.light))}/>
    <ellipse cx="60" cy="80" rx="18" ry="10" data-body="1" fill="${p.light}" opacity="0.55"/>
    ${eye(42, 48, 5)}${eye(78, 48, 5)}
    <path d="M48 64 Q60 72 72 64" ${FACE} ${line()}/>`, BOX);
}

function rummelmaat(p: Kueste): string {
  return wrap(`${groundShadow()}
    <path d="M48 94 L46 70 L58 72 Z" ${on("fuss", paint(p.sand))}/>
    <path d="M78 94 L84 68 L70 68 L68 94 Z" ${on("holzbein", paint(p.shade))}/>
    <path d="M40 76 L38 52 L84 52 L82 78 Z" ${on("body", paint(p.coral))}/>
    <ellipse cx="60" cy="46" rx="18" ry="16" ${on("body", paint(p.light))}/>
    <path d="M34 46 L46 20 L58 12 L74 20 L86 46 Z" ${on("hut", paint(p.shell))}/>
    <path d="M46 22 H74" ${on("hutband", line())}/>
    <ellipse cx="70" cy="46" rx="7" ry="6" ${on("klappe", paint(p.shade))}/>
    ${eye(50, 46, 3.4)}
    <path d="M52 56 Q58 60 66 56" ${FACE} ${line()}/>`, BOX);
}

function salzbart(p: Kueste): string {
  return wrap(`${groundShadow(80, 212)}
    <path d="M36 150 C24 150 20 212 46 216 L114 216 C140 212 136 150 122 150 Z" ${on("body", paint(p.coral))}/>
    <path d="M114 156 C148 146 152 190 118 186 Z" ${on("aermel", paint(p.shade))}/>
    <path d="M48 162 C16 170 20 198 46 190 L44 168 Z" ${on("haken", paint(p.shell))}/>
    <ellipse cx="80" cy="128" rx="34" ry="26" ${on("body", paint(p.light))}/>
    <path d="M16 116 L48 86 L78 14 L112 86 L144 116 L116 128 L80 100 L44 128 Z" ${on("hut", paint(p.shell))}/>
    <path d="M70 148 C66 188 74 196 80 168 C86 196 94 188 90 148 Z" ${on("bart", paint(p.sand))}/>
    <path d="M74 168 H86 M76 180 H84" ${FACE} ${hair()}/>
    ${eye(66, 124, 5)}${eye(96, 124, 5)}
    <path d="M54 112 L70 118 M106 112 L90 118" ${FACE} ${line()}/>
    <path d="M68 140 L74 148 L80 138 L86 148 L92 140" ${FACE} ${line()}/>`, TALL);
}

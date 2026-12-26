/** Gebiet 1, Räuberwald. Selbst gezeichnet, Stilvorlage Welpe. */

import { cheek, eye, groundShadow, hair, line, on, paint, wrap } from "./foe-kit";

type Wald = { fur: string; shade: string; leaf: string; rust: string; cloth: string };

const LOOK: readonly [Wald, Wald, Wald] = [
  { fur: "#8a5a36", shade: "#784e2f", leaf: "#7aa35a", rust: "#d4693a", cloth: "#6c874b" },
  { fur: "#d4693a", shade: "#b25a32", leaf: "#7aa35a", rust: "#8a5a36", cloth: "#6c874b" },
  { fur: "#7aa35a", shade: "#6c874b", leaf: "#d4693a", rust: "#8a5a36", cloth: "#784e2f" },
];

const BOX = "0 0 120 100";
const TALL = "0 0 160 220";
const FACE = `data-skip="1"`;

export function drawWald(id: string, variant: 0 | 1 | 2): string | null {
  const tone = LOOK[variant];
  if (id === "fellknuff") {
    return fellknuff(tone);
  }
  if (id === "graupelz") {
    return graupelz(tone);
  }
  if (id === "pfeilstrolch") {
    return pfeilstrolch(tone);
  }
  if (id === "keulenkarl") {
    return keulenkarl(tone);
  }
  if (id === "narbenfang") {
    return narbenfang(tone);
  }
  if (id === "funkelzipfel") {
    return funkelzipfel(tone);
  }
  if (id === "spaehnase") {
    return spaehnase(tone);
  }
  if (id === "hauptmann-rotfeder") {
    return rotfeder(tone);
  }
  return null;
}

function fellknuff(p: Wald): string {
  return wrap(`${groundShadow()}
    <path d="M78 70 C104 66 112 52 100 44 C98 56 90 64 78 66 Z" ${on("schwanz", paint(p.fur))}/>
    <ellipse cx="64" cy="78" rx="26" ry="14" ${on("body", paint(p.fur))}/>
    <ellipse cx="48" cy="90" rx="10" ry="5" ${on("fuss", paint(p.shade))}/>
    <ellipse cx="78" cy="90" rx="10" ry="5" ${on("fuss", paint(p.shade))}/>
    <path d="M40 48 L30 16 L50 40 Z" ${on("ohr", paint(p.fur))}/>
    <path d="M38 44 L33 22 L46 38 Z" ${on("ohr-innen", paint(p.rust))}/>
    <path d="M74 46 L90 14 L86 48 Z" ${on("ohr", paint(p.fur))}/>
    <path d="M78 42 L90 20 L84 44 Z" ${on("ohr-innen", paint(p.rust))}/>
    <ellipse cx="58" cy="52" rx="34" ry="28" ${on("body", paint(p.fur))}/>
    <path d="M58 8 C44 16 48 30 58 34 C68 30 72 16 58 8 Z" ${on("blatt", paint(p.leaf))}/>
    <ellipse cx="56" cy="62" rx="16" ry="11" ${on("schnauze", paint(p.cloth))}/>
    <ellipse cx="56" cy="58" rx="4.4" ry="3" ${on("nase", `fill="#3a2416"`)}/>
    <path d="M56 60 V63 M50 65 Q56 70 62 65" ${FACE} ${line()}/>
    ${eye(42, 48)}${eye(72, 48)}
    <path d="M36 44 L48 46 M80 44 L68 46" ${FACE} ${line()}/>
    ${cheek(32, 60)}${cheek(84, 60)}`, BOX);
}

function graupelz(p: Wald): string {
  return wrap(`${groundShadow()}
    <path d="M84 66 C112 48 116 74 96 78 C88 72 84 68 84 66 Z" ${on("schwanz", paint(p.fur))}/>
    <ellipse cx="70" cy="74" rx="30" ry="16" ${on("body", paint(p.fur))}/>
    <ellipse cx="50" cy="90" rx="10" ry="5" ${on("fuss", paint(p.shade))}/>
    <ellipse cx="82" cy="90" rx="10" ry="5" ${on("fuss", paint(p.shade))}/>
    <path d="M36 70 C12 66 10 54 28 52 C32 62 36 70 36 70 Z" ${on("schnauze", paint(p.cloth))}/>
    <ellipse cx="46" cy="58" rx="24" ry="20" ${on("body", paint(p.fur))}/>
    <path d="M40 50 L52 22 L62 50 Z" ${on("body", paint(p.fur))}/>
    <path d="M32 48 L26 22 L44 46 Z" ${on("ohr", paint(p.fur))}/>
    <path d="M54 46 L66 22 L64 48 Z" ${on("ohr", paint(p.fur))}/>
    <path d="M34 44 L30 28 L40 42 Z" ${on("ohr-innen", paint(p.rust))}/>
    <path d="M56 42 L64 26 L62 44 Z" ${on("ohr-innen", paint(p.rust))}/>
    <ellipse cx="30" cy="64" rx="12" ry="8" ${on("schnauze", paint(p.cloth))}/>
    <ellipse cx="24" cy="64" rx="3" ry="2.2" ${on("nase", `fill="#3a2416"`)}/>
    ${eye(36, 54)}${eye(56, 52)}
    <path d="M24 48 L36 52 M64 46 L54 50" ${FACE} ${line()}/>
    <path d="M24 68 Q30 73 36 68" ${FACE} ${line()}/>`, BOX);
}

function pfeilstrolch(p: Wald): string {
  return wrap(`${groundShadow()}
    <path d="M76 68 C96 62 100 86 82 88 C72 80 72 72 76 68 Z" ${on("beutel", paint(p.rust))}/>
    <path d="M42 90 L36 74 L52 76 Z" ${on("fuss", paint(p.shade))}/>
    <path d="M78 90 L72 74 L88 76 Z" ${on("fuss", paint(p.shade))}/>
    <path d="M36 80 L32 58 C48 48 78 48 86 62 L80 82 Z" ${on("body", paint(p.cloth))}/>
    <path d="M34 66 C44 36 58 14 58 14 C72 22 84 42 84 66 C70 52 48 52 34 66 Z" ${on("body", paint(p.leaf))}/>
    <path d="M48 48 L58 30 L68 48 Z" ${on("gesicht", paint(p.shade))}/>
    ${eye(50, 52)}${eye(70, 52)}
    <path d="M54 64 Q60 68 68 63" ${FACE} ${line()}/>
    <path d="M30 50 Q42 64 30 78" ${on("bogen", line())}/>
    <path d="M30 50 L30 78" ${on("sehne", hair())}/>
    <path d="M30 64 L44 58" ${on("pfeil", hair())}/>
    ${cheek(40, 60)}`, BOX);
}

function keulenkarl(p: Wald): string {
  return wrap(`${groundShadow()}
    <path d="M84 32 C98 26 108 18 104 38 C96 34 90 40 86 46 Z" ${on("keule", paint(p.shade))}/>
    <rect x="86" y="36" width="12" height="32" rx="5" ${on("stiel", paint(p.rust))}/>
    <ellipse cx="60" cy="70" rx="38" ry="24" ${on("body", paint(p.cloth))}/>
    <ellipse cx="42" cy="90" rx="12" ry="5" ${on("fuss", paint(p.shade))}/>
    <ellipse cx="78" cy="90" rx="12" ry="5" ${on("fuss", paint(p.shade))}/>
    <ellipse cx="60" cy="46" rx="28" ry="24" ${on("body", paint(p.fur))}/>
    ${eye(48, 46, 4)}${eye(72, 46, 4)}
    <path d="M36 34 L52 40 M84 34 L68 40" ${FACE} ${line()}/>
    <path d="M50 58 Q60 64 70 58" ${FACE} ${line()}/>`, BOX);
}

function narbenfang(p: Wald): string {
  return wrap(`${groundShadow()}
    <path d="M86 68 C116 56 118 80 98 84 C90 74 86 70 86 68 Z" ${on("schwanz", paint(p.fur))}/>
    <ellipse cx="66" cy="78" rx="28" ry="14" ${on("body", paint(p.fur))}/>
    <ellipse cx="48" cy="92" rx="10" ry="5" ${on("fuss", paint(p.shade))}/>
    <ellipse cx="82" cy="92" rx="10" ry="5" ${on("fuss", paint(p.shade))}/>
    <path d="M32 66 C8 62 8 50 28 48 L36 64 Z" ${on("schnauze", paint(p.cloth))}/>
    <ellipse cx="48" cy="48" rx="30" ry="26" ${on("body", paint(p.fur))}/>
    <path d="M46 42 L58 10 L70 42 Z" ${on("body", paint(p.fur))}/>
    <path d="M24 40 C18 10 40 18 42 40 Z" ${on("ohr", paint(p.fur))}/>
    <path d="M60 36 C70 10 88 18 72 42 Z" ${on("ohr", paint(p.fur))}/>
    <path d="M28 34 L30 20 L36 34 Z" ${on("ohr-innen", paint(p.rust))}/>
    <path d="M64 32 L72 16 L74 34 Z" ${on("ohr-innen", paint(p.rust))}/>
    <ellipse cx="32" cy="58" rx="14" ry="9" ${on("schnauze", paint(p.cloth))}/>
    <path d="M24 54 L18 60 L28 58 L24 66 L32 60 L36 68 L38 58 L46 60 L38 52 Z" ${on("zahn", paint(p.shade))}/>
    ${eye(36, 46)}${eye(60, 44)}
    <path d="M22 36 L36 40 M74 34 L60 40" ${FACE} ${line()}/>
    <path d="M40 40 L46 48" ${FACE} ${hair()}/>
    <path d="M26 64 Q32 69 40 64" ${FACE} ${line()}/>`, BOX);
}

function funkelzipfel(p: Wald): string {
  return wrap(`${groundShadow()}
    <rect x="36" y="44" width="8" height="44" rx="3" ${on("stab", paint(p.shade))}/>
    <circle cx="40" cy="40" r="7" ${on("kugel", paint(p.rust))}/>
    <circle cx="34" cy="34" r="3" ${on("funke", `fill="#d4693a"`)}/>
    <circle cx="44" cy="34" r="3" ${on("funke", `fill="#d4693a"`)}/>
    <path d="M48 90 L42 72 L58 74 Z" ${on("fuss", paint(p.shade))}/>
    <path d="M76 90 L70 72 L86 74 Z" ${on("fuss", paint(p.shade))}/>
    <path d="M40 76 C44 56 80 56 82 78 L74 86 L48 86 Z" ${on("body", paint(p.cloth))}/>
    <ellipse cx="62" cy="58" rx="20" ry="16" ${on("body", paint(p.fur))}/>
    <path d="M56 8 L40 48 L82 48 Z" ${on("hut", paint(p.leaf))}/>
    <path d="M56 22 L50 46 L68 46 Z" ${on("hutband", paint(p.shade))}/>
    ${eye(54, 58, 3.6)}${eye(70, 58, 3.6)}
    <path d="M56 68 Q62 72 68 68" ${FACE} ${line()}/>`, BOX);
}

function spaehnase(p: Wald): string {
  return wrap(`${groundShadow()}
    <path d="M50 92 L46 70 L60 72 Z" ${on("fuss", paint(p.shade))}/>
    <path d="M74 92 L70 70 L84 72 Z" ${on("fuss", paint(p.shade))}/>
    <path d="M46 74 C48 56 78 54 80 76 L72 84 L52 84 Z" ${on("body", paint(p.cloth))}/>
    <path d="M42 54 C50 32 64 14 64 14 C78 20 84 40 80 54 C66 40 50 40 42 54 Z" ${on("body", paint(p.leaf))}/>
    <ellipse cx="62" cy="52" rx="16" ry="14" ${on("body", paint(p.fur))}/>
    <path d="M58 54 L42 62 L58 66 Z" ${on("nase", paint(p.cloth))}/>
    <rect x="36" y="58" width="24" height="8" rx="4" ${on("fernrohr", paint(p.shade))}/>
    <circle cx="38" cy="62" r="5" ${on("linse", paint(p.rust))}/>
    ${eye(70, 50, 3.4)}
    <path d="M52 70 Q60 74 68 70" ${FACE} ${line()}/>`, BOX);
}

function rotfeder(p: Wald): string {
  return wrap(`${groundShadow(80, 212)}
    <path d="M40 150 C28 150 24 210 48 214 L112 214 C136 210 132 150 118 150 Z" ${on("body", paint(p.cloth))}/>
    <path d="M48 162 C20 154 16 198 46 198 Z" ${on("aermel", paint(p.leaf))}/>
    <path d="M112 162 C140 154 144 198 114 198 Z" ${on("aermel", paint(p.leaf))}/>
    <path d="M108 156 L150 96 L122 164 Z" ${on("saebel", paint(p.shade))}/>
    <ellipse cx="80" cy="132" rx="36" ry="28" ${on("body", paint(p.fur))}/>
    <path d="M80 16 C46 48 44 112 80 122 C116 112 114 48 80 16 Z" ${on("blatt", paint(p.leaf))}/>
    <path d="M92 44 C110 30 124 46 104 62 C96 50 92 44 92 44 Z" ${on("feder", paint(p.rust))}/>
    <path d="M64 148 L76 176 L88 148 Z" ${on("bart", paint(p.shade))}/>
    ${eye(66, 124, 5)}${eye(94, 124, 5)}
    <path d="M52 112 L70 120 M108 112 L90 120" ${FACE} ${line()}/>
    <path d="M70 142 L74 150 L80 140 L86 150 L90 142" ${FACE} ${line()}/>`, TALL);
}

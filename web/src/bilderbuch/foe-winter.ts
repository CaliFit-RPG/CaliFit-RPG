/** Weihnachts-Event: Winterwacht im Tannental — 5 prozedurale Bilderbuch-Gegner. */

import { cheek, eye, groundShadow, hair, line, on, paint, wrap } from "./foe-kit";

const BOX = "0 0 120 100";
const TALL = "0 0 160 220";
const FACE = `data-skip="1"`;

export function drawWinter(id: string, variant: 0 | 1 | 2): string | null {
  if (id === "schneewicht") return schneewicht(variant);
  if (id === "lebkuchen") return lebkuchen(variant);
  if (id === "geschenkwicht") return geschenkwicht(variant);
  if (id === "eiszapfen") return eiszapfen(variant);
  if (id === "goldschneemann") return goldschneemann();
  if (id === "frostbart") return frostbart();
  return null;
}

function schneewicht(variant: 0 | 1 | 2): string {
  const scarf = variant === 1 ? "#2b8a57" : variant === 2 ? "#4a78c2" : "#d94e4e";
  return wrap(
    `${groundShadow()}
    <ellipse cx="60" cy="72" rx="30" ry="22" ${on("body", paint("#f4fbff"))}/>
    <ellipse cx="60" cy="44" rx="22" ry="18" ${on("kopf", paint("#f4fbff"))}/>
    <rect x="40" y="54" width="40" height="9" rx="4" ${on("schal", paint(scarf))}/>
    <path d="M68 59 L76 76 L64 76 Z" ${on("schal", paint(scarf))}/>
    <path d="M40 32 C42 14 78 14 80 32 Z" ${on("muetze", paint(scarf))}/>
    <rect x="37" y="29" width="46" height="7" rx="3.5" ${on("krempe", paint("#fff8e8"))}/>
    <circle cx="60" cy="14" r="5" ${on("bommel", paint("#fff8e8"))}/>
    <path d="M56 44 L44 47 L56 50 Z" ${paint("#ee7b30")}/>
    <circle cx="60" cy="70" r="2.6" fill="#3a2416"/>
    <circle cx="60" cy="80" r="2.6" fill="#3a2416"/>
    ${eye(50, 39, 3.8)}${eye(68, 39, 3.8)}
    ${cheek(44, 46)}${cheek(73, 46)}`,
    BOX,
  );
}

function lebkuchen(variant: 0 | 1 | 2): string {
  const icing = variant === 1 ? "#ffd859" : variant === 2 ? "#7dd3fc" : "#fffdf7";
  return wrap(
    `${groundShadow()}
    <ellipse cx="42" cy="86" rx="10" ry="6" ${paint("#b6723b")}/>
    <ellipse cx="78" cy="86" rx="10" ry="6" ${paint("#b6723b")}/>
    <rect x="34" y="48" width="52" height="38" rx="14" ${on("body", paint("#b6723b"))}/>
    <circle cx="30" cy="60" r="9" ${paint("#b6723b")}/>
    <circle cx="90" cy="60" r="9" ${paint("#b6723b")}/>
    <circle cx="60" cy="34" r="22" ${on("kopf", paint("#b6723b"))}/>
    <path d="M40 34 Q46 28 52 34 T64 34 T76 34" fill="none" stroke="${icing}" stroke-width="3" stroke-linecap="round"/>
    <path d="M50 42 Q60 49 70 42" ${FACE} fill="none" stroke="${icing}" stroke-width="2.8" stroke-linecap="round"/>
    <circle cx="60" cy="60" r="3.4" ${paint("#d94e4e")}/>
    <circle cx="60" cy="72" r="3.4" ${paint("#2b8a57")}/>
    ${eye(51, 30, 3.8)}${eye(69, 30, 3.8)}
    ${cheek(45, 37)}${cheek(75, 37)}`,
    BOX,
  );
}

function geschenkwicht(variant: 0 | 1 | 2): string {
  const box = variant === 1 ? "#2b8a57" : variant === 2 ? "#4a78c2" : "#d94e4e";
  return wrap(
    `${groundShadow()}
    <rect x="32" y="40" width="56" height="48" rx="7" ${on("body", paint(box))}/>
    <rect x="28" y="34" width="64" height="12" rx="4" ${paint(box)}/>
    <rect x="55" y="34" width="10" height="54" ${paint("#ffd859")}/>
    <rect x="28" y="54" width="64" height="8" ${paint("#ffd859")}/>
    <path d="M60 34 C44 16 32 24 44 34 Z" ${paint("#ffd859")}/>
    <path d="M60 34 C76 16 88 24 76 34 Z" ${paint("#ffd859")}/>
    <circle cx="60" cy="33" r="4.5" ${paint("#ffd859")}/>
    <ellipse cx="46" cy="91" rx="8" ry="4.5" ${paint("#3a2416")}/>
    <ellipse cx="74" cy="91" rx="8" ry="4.5" ${paint("#3a2416")}/>
    ${eye(44, 62, 3.8)}${eye(76, 62, 3.8)}
    <path d="M53 69 Q60 75 67 69" ${FACE} ${line()}/>`,
    BOX,
  );
}

function eiszapfen(variant: 0 | 1 | 2): string {
  const ice = variant === 1 ? "#9bdaf9" : variant === 2 ? "#b6e3ff" : "#7cc7f0";
  return wrap(
    `${groundShadow()}
    <path d="M40 88 L36 38 L48 16 L60 30 L72 14 L84 38 L80 88 Z" ${on("body", paint(ice))}/>
    <path d="M44 46 L56 26 L60 40 L72 24 L76 46" ${hair()}/>
    <ellipse cx="46" cy="90" rx="9" ry="4.5" ${paint("#4a78c2")}/>
    <ellipse cx="74" cy="90" rx="9" ry="4.5" ${paint("#4a78c2")}/>
    <rect x="40" y="66" width="40" height="9" rx="4" ${paint("#d94e4e")}/>
    ${eye(50, 52, 4)}${eye(70, 52, 4)}
    <path d="M45 46 L54 49 M75 46 L66 49" ${FACE} ${line()}/>
    ${cheek(44, 58)}${cheek(76, 58)}`,
    BOX,
  );
}

function goldschneemann(): string {
  return wrap(
    `${groundShadow()}
    <ellipse cx="60" cy="56" rx="34" ry="34" fill="#ffe066" opacity="0.34"/>
    <circle cx="60" cy="71" r="24" ${on("body", paint("#ffd54f"))}/>
    <path d="M40 73 A22 22 0 0 0 80 73 A24 20 0 0 1 40 73 Z" fill="#e6a117"/>
    <ellipse cx="52" cy="64" rx="7" ry="4" transform="rotate(-24 52 64)" fill="#fff8cc" opacity="0.88"/>
    <circle cx="60" cy="44" r="17" ${on("kopf", paint("#ffe066"))}/>
    <ellipse cx="53" cy="37" rx="5" ry="3" transform="rotate(-22 53 37)" fill="#fff9db" opacity="0.9"/>
    <rect x="43" y="25" width="34" height="6.5" rx="3" ${paint("#f5b027")}/>
    <path d="M47 25 L50 7 H70 L73 25 Z" ${paint("#ffd84d")}/>
    <rect x="49" y="19.5" width="22" height="5" ${paint("#d94e4e")}/>
    <rect x="41" y="54" width="38" height="8" rx="4" ${paint("#e88f12")}/>
    <path d="M68 58 L78 73 L64 73 Z" ${paint("#e88f12")}/>
    <path d="M58 44 L44 47 L58 50 Z" ${paint("#ee6c24")}/>
    <circle cx="60" cy="68" r="3.4" ${paint("#fff4a8")}/>
    <circle cx="60" cy="79" r="3.4" ${paint("#fff4a8")}/>
    <path d="M22 28 L24.5 34.5 L31 37 L24.5 39.5 L22 46 L19.5 39.5 L13 37 L19.5 34.5 Z" fill="#ffe678" stroke="#3a2416" stroke-width="1.4"/>
    <path d="M97 34 L99 39.5 L104.5 41.5 L99 43.5 L97 49 L95 43.5 L89.5 41.5 L95 39.5 Z" fill="#ffe678" stroke="#3a2416" stroke-width="1.4"/>
    <path d="M26 70 L27.5 74 L31.5 75.5 L27.5 77 L26 81 L24.5 77 L20.5 75.5 L24.5 74 Z" fill="#fff5b8" stroke="#3a2416" stroke-width="1.2"/>
    <path d="M94 68 L95.5 72 L99.5 73.5 L95.5 75 L94 79 L92.5 75 L88.5 73.5 L92.5 72 Z" fill="#fff5b8" stroke="#3a2416" stroke-width="1.2"/>
    ${eye(52, 39, 3.6)}${eye(68, 39, 3.6)}
    ${cheek(46, 46)}${cheek(73, 46)}`,
    BOX,
  );
}

function frostbart(): string {
  return wrap(
    `${groundShadow(80, 212)}
    <path d="M36 198 L44 106 Q80 94 116 106 L124 198 Z" ${on("body", paint("#c83737"))}/>
    <rect x="34" y="186" width="92" height="16" rx="7" ${paint("#fffaf0")}/>
    <rect x="72" y="106" width="16" height="82" ${paint("#fffaf0")}/>
    <rect x="42" y="144" width="76" height="12" rx="4" ${paint("#3a2416")}/>
    <rect x="70" y="141" width="20" height="18" rx="4" ${paint("#ffd859")}/>
    <path d="M132 204 V58 C132 34 152 34 152 54" fill="none" stroke="#fffaf0" stroke-width="9" stroke-linecap="round"/>
    <path d="M132 204 V58 C132 34 152 34 152 54" fill="none" stroke="#d94e4e" stroke-width="9" stroke-dasharray="10 10" stroke-linecap="round"/>
    <circle cx="80" cy="76" r="28" ${paint("#ffd7c2")}/>
    <path d="M52 80 Q62 128 80 132 Q98 128 108 80 Q92 94 80 86 Q68 94 52 80 Z" ${paint("#f4fbff")}/>
    <path d="M54 56 L66 26 L80 42 L94 26 L106 56 Z" ${on("krone", paint("#ffd859"))}/>
    <circle cx="80" cy="48" r="4" ${paint("#4a78c2")}/>
    ${eye(69, 68, 4.4)}${eye(91, 68, 4.4)}
    <path d="M62 60 L74 63 M98 60 L86 63" ${FACE} ${line()}/>
    ${cheek(62, 76)}${cheek(98, 76)}`,
    TALL,
  );
}

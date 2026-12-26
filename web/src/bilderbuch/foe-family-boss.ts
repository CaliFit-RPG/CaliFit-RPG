/** Gemeinsamer Familien-Wochenboss: 5 rotierende Kolosse im Bilderbuch-Stil. */

import { cheek, eye, groundShadow, line, on, paint, wrap } from "./foe-kit";

const TALL = "0 0 160 220";
const FACE = `data-skip="1"`;

export function drawFamilyBoss(id: string): string | null {
  switch (id) {
    case "borkengolem":
      return borkengolem();
    case "flutkrake":
      return flutkrake();
    case "donnergreif":
      return donnergreif();
    case "sumpfhydra":
      return sumpfhydra();
    case "magmakoloss":
      return magmakoloss();
    default:
      return null;
  }
}

function borkengolem(): string {
  return wrap(
    `${groundShadow(80, 212)}
    <ellipse cx="32" cy="148" rx="18" ry="26" ${paint("#6b4426")}/>
    <ellipse cx="128" cy="148" rx="18" ry="26" ${paint("#6b4426")}/>
    <path d="M40 202 L48 112 Q80 96 112 112 L120 202 Z" ${on("body", paint("#7d502d"))}/>
    <path d="M56 122 L62 194 M80 110 V196 M104 122 L98 194" ${line()} opacity="0.45"/>
    <path d="M22 114 Q42 86 68 102 Q52 122 26 122 Z" ${paint("#4c8c3a")}/>
    <path d="M138 114 Q118 86 92 102 Q108 122 134 122 Z" ${paint("#4c8c3a")}/>
    <rect x="48" y="60" width="64" height="58" rx="20" ${paint("#8b5a34")}/>
    <path d="M48 64 Q80 34 112 64 Q96 76 80 68 Q64 76 48 64 Z" ${on("krone", paint("#559c41"))}/>
    <circle cx="80" cy="44" r="10" ${paint("#66b54e")}/>
    <circle cx="63" cy="86" r="6" ${paint("#ffd43b")}/>
    <circle cx="97" cy="86" r="6" ${paint("#ffd43b")}/>
    <circle cx="63" cy="86" r="2.8" fill="#3a2416"/>
    <circle cx="97" cy="86" r="2.8" fill="#3a2416"/>
    <path d="M64 102 Q80 96 96 102" ${FACE} ${line()}/>
    <path d="M24 168 L36 178 M136 168 L124 178" ${line()}/>`,
    TALL,
  );
}

function flutkrake(): string {
  return wrap(
    `${groundShadow(80, 212)}
    <path d="M24 198 C16 172 34 156 48 176 C44 192 34 204 24 198 Z" ${paint("#1c7ed6")}/>
    <path d="M136 198 C144 172 126 156 112 176 C116 192 126 204 136 198 Z" ${paint("#1c7ed6")}/>
    <path d="M42 204 C38 170 52 152 64 172 L64 204 Z" ${paint("#228be6")}/>
    <path d="M118 204 C122 170 108 152 96 172 L96 204 Z" ${paint("#228be6")}/>
    <ellipse cx="80" cy="146" rx="40" ry="38" ${on("body", paint("#228be6"))}/>
    <path d="M48 118 C36 62 62 34 80 34 C98 34 124 62 112 118 Z" ${paint("#339af0")}/>
    <path d="M58 46 L68 24 L80 38 L92 24 L102 46 Z" ${on("krone", paint("#ffd859"))}/>
    <circle cx="80" cy="36" r="4" ${paint("#3bc9db")}/>
    <circle cx="34" cy="186" r="4" ${paint("#a5d8ff")}/>
    <circle cx="126" cy="186" r="4" ${paint("#a5d8ff")}/>
    <circle cx="52" cy="188" r="4" ${paint("#a5d8ff")}/>
    <circle cx="108" cy="188" r="4" ${paint("#a5d8ff")}/>
    ${eye(64, 98, 5)}${eye(96, 98, 5)}
    <path d="M54 88 L72 93 M106 88 L88 93" ${FACE} ${line()}/>
    ${cheek(52, 108)}${cheek(108, 108)}
    <path d="M68 114 Q80 124 92 114" ${FACE} ${line()}/>`,
    TALL,
  );
}

function donnergreif(): string {
  return wrap(
    `${groundShadow(80, 212)}
    <path d="M44 134 C14 114 10 74 28 56 C40 76 48 92 56 116 Z" ${paint("#f59f00")}/>
    <path d="M116 134 C146 114 150 74 132 56 C120 76 112 92 104 116 Z" ${paint("#f59f00")}/>
    <path d="M46 196 L56 114 Q80 100 104 114 L114 196 Z" ${on("body", paint("#d97706"))}/>
    <ellipse cx="80" cy="148" rx="22" ry="26" ${paint("#fff3bf")}/>
    <circle cx="80" cy="82" r="28" ${paint("#fcc419")}/>
    <path d="M56 64 L44 38 L66 56 Z" ${paint("#ffe066")}/>
    <path d="M104 64 L116 38 L94 56 Z" ${paint("#ffe066")}/>
    <path d="M72 52 L80 24 L88 52 Z" ${on("krone", paint("#4dabf7"))}/>
    <path d="M70 86 L80 102 L90 86 Z" ${paint("#ff922b")}/>
    ${eye(66, 78, 4.6)}${eye(94, 78, 4.6)}
    <path d="M58 68 L72 74 M102 68 L88 74" ${FACE} ${line()}/>
    <path d="M54 198 L46 208 M60 198 L60 209 M106 198 L114 208 M100 198 L100 209" ${line()}/>`,
    TALL,
  );
}

function sumpfhydra(): string {
  return wrap(
    `${groundShadow(80, 212)}
    <path d="M42 200 C36 148 52 118 80 118 C108 118 124 148 118 200 Z" ${on("body", paint("#4d7c0f"))}/>
    <ellipse cx="80" cy="166" rx="24" ry="28" ${paint("#bef264")}/>
    <path d="M58 134 C40 106 32 90 36 68 L52 74 C50 94 56 108 68 126 Z" ${paint("#65a30d")}/>
    <path d="M102 134 C120 106 128 90 124 68 L108 74 C110 94 104 108 92 126 Z" ${paint("#65a30d")}/>
    <ellipse cx="38" cy="64" rx="18" ry="15" ${paint("#84cc16")}/>
    <ellipse cx="122" cy="64" rx="18" ry="15" ${paint("#84cc16")}/>
    <ellipse cx="80" cy="76" rx="26" ry="22" ${paint("#84cc16")}/>
    <path d="M62 56 L72 34 L80 48 L88 34 L98 56 Z" ${on("krone", paint("#a3e635"))}/>
    ${eye(70, 72, 4.4)}${eye(90, 72, 4.4)}
    ${eye(33, 61, 3.3)}${eye(44, 61, 3.3)}
    ${eye(116, 61, 3.3)}${eye(127, 61, 3.3)}
    <path d="M68 88 L74 94 L80 88 L86 94 L92 88" ${FACE} ${line()}/>`,
    TALL,
  );
}

function magmakoloss(): string {
  return wrap(
    `${groundShadow(80, 212)}
    <ellipse cx="30" cy="146" rx="18" ry="26" ${paint("#4a444d")}/>
    <ellipse cx="130" cy="146" rx="18" ry="26" ${paint("#4a444d")}/>
    <path d="M22 162 L38 172 M138 162 L122 172" ${line()}/>
    <path d="M40 202 L46 112 L80 94 L114 112 L120 202 Z" ${on("body", paint("#564e59"))}/>
    <circle cx="80" cy="148" r="20" ${paint("#ff7b29")}/>
    <circle cx="80" cy="148" r="10" ${paint("#ffe066")}/>
    <path d="M24 114 Q44 86 68 102 Q52 122 28 122 Z" ${paint("#d95b38")}/>
    <path d="M136 114 Q116 86 92 102 Q108 122 132 122 Z" ${paint("#d95b38")}/>
    <rect x="48" y="60" width="64" height="58" rx="18" ${paint("#4a444d")}/>
    <path d="M52 64 L66 30 L80 48 L94 30 L108 64 Z" ${on("krone", paint("#ff7b29"))}/>
    <circle cx="80" cy="42" r="7" ${paint("#ffb833")}/>
    <circle cx="64" cy="86" r="6" ${paint("#ffe066")}/>
    <circle cx="96" cy="86" r="6" ${paint("#ffe066")}/>
    <circle cx="64" cy="86" r="2.6" fill="#3a2416"/>
    <circle cx="96" cy="86" r="2.6" fill="#3a2416"/>
    <path d="M56 75 L72 80 M104 75 L88 80" ${FACE} ${line()}/>
    <path d="M64 102 L72 97 L80 103 L88 97 L96 102" ${FACE} ${line()}/>`,
    TALL,
  );
}

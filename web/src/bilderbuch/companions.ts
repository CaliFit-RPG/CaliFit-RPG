import type { CompanionId, CompanionSkillIcon, CompanionStage } from "../game/companions";

const INK = "#2a2118";

const STAGE_SCALE: Readonly<Record<CompanionStage, number>> = {
  1: 0.88,
  2: 0.94,
  3: 1.0,
  4: 1.05,
};

function growWrap(stage: CompanionStage, inner: string): string {
  const s = STAGE_SCALE[stage];
  return `<g class="comp-body" transform="translate(60,98) scale(${s}) translate(-60,-98)">${inner}</g>`;
}

function eyes(lx: number, rx: number, y: number, r = 4.2): string {
  return `<g>
    <circle cx="${lx}" cy="${y}" r="${r}" fill="${INK}"/>
    <circle cx="${lx + 1.4}" cy="${y - 1.4}" r="${(r * 0.36).toFixed(1)}" fill="#ffffff"/>
    <circle cx="${rx}" cy="${y}" r="${r}" fill="${INK}"/>
    <circle cx="${rx + 1.4}" cy="${y - 1.4}" r="${(r * 0.36).toFixed(1)}" fill="#ffffff"/>
  </g>`;
}

function shadow(stage: CompanionStage): string {
  const rx = Math.round(33 * STAGE_SCALE[stage]);
  return `<ellipse class="comp-shadow" cx="60" cy="100" rx="${rx}" ry="5.5" fill="${INK}" opacity="0.18"/>`;
}

function lion(stage: CompanionStage): string {
  const maneR = stage === 1 ? 22 : 24;
  const maneTufts =
    stage >= 2
      ? `<path d="M36 42 L31 31 L42 33 M84 42 L89 31 L78 33 M44 25 L49 18 L55 23 M65 23 L71 18 L76 25" fill="#e8590c" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/>`
      : `<path d="M48 25 L52 20 L57 24 M63 24 L68 20 L72 25" fill="#e8590c" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>`;
  const innerMane =
    stage >= 3
      ? `<path d="M40 37 L37 29 L45 31 M80 37 L83 29 L75 31 M53 26 L60 20 L67 26" fill="none" stroke="#ffd43b" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`
      : "";
  const tailCore =
    stage >= 3
      ? `<path d="M90 50 Q94 44 97 49 Q94 53 90 52 Z" fill="#ffd43b"/>`
      : "";
  const scarf =
    stage >= 2
      ? `<path d="M40 62 Q60 72 80 62 L76 70 Q60 78 44 70 Z" fill="#e03131" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/><path d="M68 67 L78 79 L70 81 L64 71 Z" fill="#ff6b6b" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>`
      : "";
  const scarfGem =
    stage >= 3
      ? `<circle cx="60" cy="69" r="3" fill="#ffd43b" stroke="${INK}" stroke-width="1.8"/>`
      : "";
  const browCrest =
    stage === 4
      ? `<path d="M56 36 L60 27 L64 36 Q60 39 56 36 Z" fill="#ffd43b" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>`
      : "";
  const inner = `
    <path d="M82 82 Q98 76 96 58 Q94 49 88 52" fill="none" stroke="${INK}" stroke-width="7.2" stroke-linecap="round"/>
    <path d="M82 82 Q98 76 96 58 Q94 49 88 52" fill="none" stroke="#f2a93b" stroke-width="3.6" stroke-linecap="round"/>
    <path d="M87 50 Q94 40 99 48 Q95 56 87 54 Z" fill="#e8590c" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>
    ${tailCore}
    <ellipse cx="60" cy="76" rx="22" ry="18" fill="#f2a93b" stroke="${INK}" stroke-width="3.2"/>
    <ellipse cx="60" cy="79" rx="13" ry="11" fill="#ffe8a3"/>
    <ellipse cx="47" cy="94" rx="7" ry="4.5" fill="#f2a93b" stroke="${INK}" stroke-width="2.8"/>
    <ellipse cx="73" cy="94" rx="7" ry="4.5" fill="#f2a93b" stroke="${INK}" stroke-width="2.8"/>
    <circle cx="60" cy="46" r="${maneR}" fill="#d9480f" stroke="${INK}" stroke-width="3.2"/>
    ${maneTufts}${innerMane}
    <circle cx="40" cy="31" r="6" fill="#f2a93b" stroke="${INK}" stroke-width="2.8"/>
    <circle cx="80" cy="31" r="6" fill="#f2a93b" stroke="${INK}" stroke-width="2.8"/>
    <circle cx="60" cy="48" r="18" fill="#f7be56" stroke="${INK}" stroke-width="3"/>
    <ellipse cx="47" cy="53" rx="4" ry="2.4" fill="#ff8787" opacity="0.65"/>
    <ellipse cx="73" cy="53" rx="4" ry="2.4" fill="#ff8787" opacity="0.65"/>
    ${eyes(51, 69, 46)}
    <polygon points="57,52 63,52 60,56" fill="${INK}"/>
    <path d="M55 58 Q60 62 65 58" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>
    ${browCrest}${scarf}${scarfGem}`;
  return `<svg class="companion-art is-glutloewe" viewBox="0 0 120 110" aria-hidden="true">${shadow(stage)}${growWrap(stage, inner)}</svg>`;
}

function lynx(stage: CompanionStage): string {
  const ears =
    stage === 1
      ? `<polygon points="40,39 37,19 52,30" fill="#adb5bd" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
         <polygon points="80,39 83,19 68,30" fill="#adb5bd" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
         <path d="M37 19 L35 14 M83 19 L85 14" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>`
      : `<polygon points="39,38 35,15 52,29" fill="#adb5bd" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
         <polygon points="81,38 85,15 68,29" fill="#adb5bd" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
         <path d="M35 15 L31 10 M35 15 L38 10 M85 15 L82 10 M85 15 L89 10" stroke="${INK}" stroke-width="2.5" stroke-linecap="round"/>`;
  const tabby =
    stage >= 3
      ? `<path d="M54 35 L55 40 M60 34 L60 40 M66 35 L65 40" stroke="#868e96" stroke-width="2.2" stroke-linecap="round"/>
         <circle cx="90" cy="68" r="3" fill="#f8f9fa"/>`
      : "";
  const scarf =
    stage >= 2
      ? `<path d="M42 63 Q60 72 78 63 L75 70 Q60 77 45 70 Z" fill="#339af0" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>`
      : "";
  const scarfTail =
    stage >= 3
      ? `<path d="M68 68 L76 78 L69 80 L64 71 Z" fill="#4dabf7" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>
         <circle cx="60" cy="69" r="2.8" fill="#e7f5ff" stroke="${INK}" stroke-width="1.6"/>`
      : "";
  const frostCrest =
    stage === 4
      ? `<polygon points="60,30 63.5,35.5 60,41 56.5,35.5" fill="#74c0fc" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>
         <circle cx="33" cy="12" r="1.8" fill="#74c0fc"/><circle cx="87" cy="12" r="1.8" fill="#74c0fc"/>`
      : "";
  const inner = `
    <path d="M78 84 Q92 78 90 68" fill="none" stroke="${INK}" stroke-width="7" stroke-linecap="round"/>
    <path d="M78 84 Q92 78 90 68" fill="none" stroke="#adb5bd" stroke-width="3.6" stroke-linecap="round"/>
    <ellipse cx="60" cy="77" rx="20" ry="17" fill="#ced4da" stroke="${INK}" stroke-width="3.2"/>
    <ellipse cx="60" cy="80" rx="11" ry="11" fill="#f8f9fa"/>
    <ellipse cx="48" cy="94" rx="6.5" ry="4.5" fill="#dee2e6" stroke="${INK}" stroke-width="2.8"/>
    <ellipse cx="72" cy="94" rx="6.5" ry="4.5" fill="#dee2e6" stroke="${INK}" stroke-width="2.8"/>
    ${ears}
    <circle cx="60" cy="48" r="19" fill="#e9ecef" stroke="${INK}" stroke-width="3.2"/>
    <path d="M38 49 Q42 57 49 58 M82 49 Q78 57 71 58" fill="none" stroke="${INK}" stroke-width="2.8" stroke-linecap="round"/>
    ${tabby}
    <ellipse cx="46" cy="53" rx="3.8" ry="2.2" fill="#f3907e" opacity="0.65"/>
    <ellipse cx="74" cy="53" rx="3.8" ry="2.2" fill="#f3907e" opacity="0.65"/>
    ${eyes(51, 69, 46)}
    <polygon points="57,51 63,51 60,55" fill="#f06595" stroke="${INK}" stroke-width="1.6"/>
    <path d="M55 57 Q60 61 65 57" fill="none" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>
    ${frostCrest}${scarf}${scarfTail}`;
  return `<svg class="companion-art is-silberluchs" viewBox="0 0 120 110" aria-hidden="true">${shadow(stage)}${growWrap(stage, inner)}</svg>`;
}

function turtle(stage: CompanionStage): string {
  const crystals =
    stage === 1
      ? `<polygon points="48,34 55,23 62,34" fill="#66d9e8" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>`
      : stage === 2
        ? `<polygon points="36,36 42,20 48,34" fill="#66d9e8" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>
           <polygon points="62,33 69,18 75,35" fill="#99e9f2" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>`
        : `<polygon points="35,37 41,21 47,35" fill="#66d9e8" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>
           <polygon points="63,34 70,19 76,36" fill="#99e9f2" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>
           <polygon points="48,34 56,14 63,34" fill="#3bc9db" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>`;
  const shellFacets =
    stage >= 3
      ? `<path d="M56 41 L56 34 M45 49 L35 45 M67 49 L76 45 M49 63 L41 71 M63 63 L71 71" stroke="#099268" stroke-width="2.1" stroke-linecap="round"/>`
      : "";
  const crystalGlint =
    stage === 4
      ? `<polygon points="56,18 53,31 59,31" fill="#e3fafc" opacity="0.9"/>
         <circle cx="44" cy="18" r="1.8" fill="#e3fafc"/><circle cx="67" cy="15" r="2" fill="#e3fafc"/>`
      : "";
  const headGem =
    stage === 4
      ? `<polygon points="89,49 92,45 95,49 92,53" fill="#66d9e8" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>`
      : "";
  const inner = `
    <ellipse cx="36" cy="88" rx="7" ry="6" fill="#51cf66" stroke="${INK}" stroke-width="2.8"/>
    <ellipse cx="74" cy="88" rx="7" ry="6" fill="#51cf66" stroke="${INK}" stroke-width="2.8"/>
    <path d="M22 76 L13 72 L22 69 Z" fill="#51cf66" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>
    ${crystals}${crystalGlint}
    <path d="M24 72 C24 44 40 34 56 34 C72 34 86 44 86 72 Z" fill="#20c997" stroke="${INK}" stroke-width="3.2" stroke-linejoin="round"/>
    ${shellFacets}
    <polygon points="56,41 67,49 63,63 49,63 45,49" fill="#66d9e8" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>
    <path d="M24 74 Q55 81 88 74 Q84 85 55 86 Q28 85 24 74 Z" fill="#ffe066" stroke="${INK}" stroke-width="2.8" stroke-linejoin="round"/>
    <circle cx="91" cy="59" r="14" fill="#69db7c" stroke="${INK}" stroke-width="3.2"/>
    <ellipse cx="95" cy="64" rx="3.4" ry="2.2" fill="#f3907e" opacity="0.65"/>
    <circle cx="93" cy="56" r="3.6" fill="${INK}"/>
    <circle cx="94.2" cy="54.8" r="1.3" fill="#ffffff"/>
    <path d="M89 65 Q94 68 98 64" fill="none" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>
    ${headGem}`;
  return `<svg class="companion-art is-schildkroete" viewBox="0 0 120 110" aria-hidden="true">${shadow(stage)}${growWrap(stage, inner)}</svg>`;
}

function owl(stage: CompanionStage): string {
  const ears =
    stage === 1
      ? `<polygon points="41,30 37,21 48,25" fill="#7048e8" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/>
         <polygon points="79,30 83,21 72,25" fill="#7048e8" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/>`
      : `<polygon points="41,30 34,17 48,25" fill="#7048e8" stroke="${INK}" stroke-width="2.8" stroke-linejoin="round"/>
         <polygon points="79,30 86,17 72,25" fill="#7048e8" stroke="${INK}" stroke-width="2.8" stroke-linejoin="round"/>`;
  const scarf =
    stage >= 2
      ? `<path d="M43 58 Q60 66 77 58" fill="none" stroke="#9775fa" stroke-width="4.5" stroke-linecap="round"/><circle cx="60" cy="63" r="4.3" fill="#ffd43b" stroke="${INK}" stroke-width="2.1"/>`
      : "";
  const wingChevrons =
    stage >= 3
      ? `<path d="M31 64 L35 71 M29 72 L34 78 M89 64 L85 71 M91 72 L86 78" stroke="#d0bfff" stroke-width="2.2" stroke-linecap="round"/>
         <polygon points="60,72 62,76 66,77 62,78 60,82 58,78 54,77 58,76" fill="#ffd43b" stroke="${INK}" stroke-width="1.3"/>`
      : "";
  const mastery =
    stage === 4
      ? `<path d="M56 30 A4.5 4.5 0 1 0 64 30 A3.5 3.5 0 1 1 56 30 Z" fill="#ffd43b" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>
         <polygon points="22,35 23.6,39 27.5,40.5 23.6,42 22,46 20.4,42 16.5,40.5 20.4,39" fill="#ffd43b" stroke="${INK}" stroke-width="1.4"/>
         <polygon points="98,33 99.6,37 103.5,38.5 99.6,40 98,44 96.4,40 92.5,38.5 96.4,37" fill="#ffd43b" stroke="${INK}" stroke-width="1.4"/>`
      : "";
  const inner = `
    <path d="M49 92 L45 97 M49 92 L49 98 M49 92 L53 97 M71 92 L67 97 M71 92 L71 98 M71 92 L75 97" stroke="#f59f00" stroke-width="3" stroke-linecap="round"/>
    <path d="M35 44 C26 56 26 76 39 84 Z" fill="#7048e8" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
    <path d="M85 44 C94 56 94 76 81 84 Z" fill="#7048e8" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
    <ellipse cx="60" cy="64" rx="23" ry="27" fill="#845ef7" stroke="${INK}" stroke-width="3.2"/>
    <ellipse cx="60" cy="72" rx="14" ry="15" fill="#f3f0ff" stroke="${INK}" stroke-width="2.4"/>
    ${wingChevrons}${ears}
    <circle cx="51" cy="44" r="9.5" fill="#ffffff" stroke="${INK}" stroke-width="2.8"/>
    <circle cx="69" cy="44" r="9.5" fill="#ffffff" stroke="${INK}" stroke-width="2.8"/>
    ${eyes(52, 68, 44, 4.2)}
    <polygon points="56,49 64,49 60,56" fill="#fcc419" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>
    ${scarf}${mastery}`;
  return `<svg class="companion-art is-sterneneule" viewBox="0 0 120 110" aria-hidden="true">${shadow(stage)}${growWrap(stage, inner)}</svg>`;
}

function phoenix(stage: CompanionStage): string {
  const crest =
    stage === 1
      ? `<path d="M57 22 Q59 13 63 17 Q66 13 65 23" fill="#ffd43b" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>`
      : `<path d="M55 24 Q50 11 59 14 Q65 9 68 17 Q75 12 72 24" fill="#e8590c" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/>`;
  const crestCore =
    stage === 4
      ? `<path d="M58 23 Q57 16 61 17 Q65 13 67 23 Z" fill="#ffd43b"/>`
      : "";
  const tail =
    stage === 2
      ? `<path d="M76 78 Q94 70 97 56 Q87 62 79 71 Z" fill="#e8590c" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>
         <path d="M78 82 Q98 78 102 68 Q90 71 80 77 Z" fill="#ffd43b" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>`
      : stage >= 3
        ? `<path d="M75 76 Q96 66 101 50 Q88 57 78 69 Z" fill="#e8590c" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>
           <path d="M78 81 Q101 76 105 63 Q92 67 80 75 Z" fill="#ffd43b" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>
           <path d="M77 85 Q96 86 102 78 Q90 79 79 81 Z" fill="#ff922b" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>`
        : "";
  const wingTips =
    stage >= 2
      ? `<path d="M31 54 L23 44 L36 47 Z" fill="#e8590c" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/><path d="M89 54 L97 44 L84 47 Z" fill="#e8590c" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>`
      : "";
  const chestPlume =
    stage >= 3
      ? `<path d="M53 66 Q60 72 67 66 L60 75 Z" fill="#ffd43b" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>`
      : "";
  const sparks =
    stage === 4
      ? `<circle cx="21" cy="39" r="2.2" fill="#ffd43b" stroke="${INK}" stroke-width="1.3"/><circle cx="99" cy="39" r="2.2" fill="#ffd43b" stroke="${INK}" stroke-width="1.3"/>`
      : "";
  const inner = `
    ${tail}
    <path d="M50 92 L46 98 M50 92 L50 98 M50 92 L54 97 M70 92 L66 97 M70 92 L70 98 M70 92 L74 98" stroke="#e8590c" stroke-width="3" stroke-linecap="round"/>
    ${wingTips}${sparks}
    <path d="M36 68 Q22 52 34 45 Q42 54 44 66 Z" fill="#ff922b" stroke="${INK}" stroke-width="2.8" stroke-linejoin="round"/>
    <path d="M84 68 Q98 52 86 45 Q78 54 76 66 Z" fill="#ff922b" stroke="${INK}" stroke-width="2.8" stroke-linejoin="round"/>
    ${crest}${crestCore}
    <ellipse cx="60" cy="70" rx="20" ry="21" fill="#ffa94d" stroke="${INK}" stroke-width="3.2"/>
    <ellipse cx="60" cy="74" rx="12" ry="12" fill="#fff3bf"/>
    ${chestPlume}
    <circle cx="60" cy="44" r="18" fill="#ffd43b" stroke="${INK}" stroke-width="3.2"/>
    <ellipse cx="47" cy="49" rx="3.8" ry="2.2" fill="#ff6b6b" opacity="0.65"/>
    <ellipse cx="73" cy="49" rx="3.8" ry="2.2" fill="#ff6b6b" opacity="0.65"/>
    ${eyes(52, 68, 44)}
    <polygon points="56,48 64,48 60,55" fill="#f76707" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>`;
  return `<svg class="companion-art is-phoenixkueken" viewBox="0 0 120 110" aria-hidden="true">${shadow(stage)}${growWrap(stage, inner)}</svg>`;
}

const COMPANION_SVG_CACHE: Record<string, string> = {
  "glutloewe:1": lion(1),
  "glutloewe:2": lion(2),
  "glutloewe:3": lion(3),
  "glutloewe:4": lion(4),
  "silberluchs:1": lynx(1),
  "silberluchs:2": lynx(2),
  "silberluchs:3": lynx(3),
  "silberluchs:4": lynx(4),
  "schildkroete:1": turtle(1),
  "schildkroete:2": turtle(2),
  "schildkroete:3": turtle(3),
  "schildkroete:4": turtle(4),
  "sterneneule:1": owl(1),
  "sterneneule:2": owl(2),
  "sterneneule:3": owl(3),
  "sterneneule:4": owl(4),
  "phoenixkueken:1": phoenix(1),
  "phoenixkueken:2": phoenix(2),
  "phoenixkueken:3": phoenix(3),
  "phoenixkueken:4": phoenix(4),
};

export function isFlyingCompanion(id: CompanionId): boolean {
  return id === "sterneneule" || id === "phoenixkueken";
}

export function companionSvg(id: CompanionId, stage: CompanionStage = 1): string {
  return COMPANION_SVG_CACHE[`${id}:${stage}`] ?? lion(1);
}

const STROKE = `stroke="${INK}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"`;

const SKILL_ICON_SVG: Record<CompanionSkillIcon, string> = {
  sword: `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M8 24 L23 7 L26 10 L11 26 Z" fill="#f8f9fa" ${STROKE}/><path d="M7 18 L15 26" fill="none" ${STROKE}/></svg>`,
  fury: `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 4 C22 10 25 16 22 23 C19 27 12 27 10 22 C8 16 12 11 16 4 Z" fill="#ff6b6b" ${STROKE}/><path d="M16 12 C18 16 19 20 16 23 C13 20 14 16 16 12 Z" fill="#ffd43b"/></svg>`,
  roar: `<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="13" cy="16" r="7" fill="#ffa94d" ${STROKE}/><path d="M22 10 Q27 16 22 22 M25 7 Q31 16 25 25" fill="none" ${STROKE}/></svg>`,
  spark: `<svg viewBox="0 0 32 32" aria-hidden="true"><polygon points="16,3 19,12 28,16 19,20 16,29 13,20 4,16 13,12" fill="#ff922b" ${STROKE}/></svg>`,
  crit: `<svg viewBox="0 0 32 32" aria-hidden="true"><polygon points="16,4 19.5,12 28,13 21.5,18.5 23.5,27 16,22.5 8.5,27 10.5,18.5 4,13 12.5,12" fill="#ffd43b" ${STROKE}/></svg>`,
  speed: `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M5 10 H21 M8 16 H27 M6 22 H19" fill="none" stroke="#339af0" stroke-width="3.5" stroke-linecap="round"/><path d="M21 11 L27 16 L21 21" fill="none" ${STROKE}/></svg>`,
  crown: `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M5 24 L4 10 L11 16 L16 7 L21 16 L28 10 L27 24 Z" fill="#ffd43b" ${STROKE}/></svg>`,
  dodge: `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M5 12 C12 7 19 13 27 7 M5 22 C12 17 19 23 27 17" fill="none" stroke="#51cf66" stroke-width="3.2" stroke-linecap="round"/></svg>`,
  armor: `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 4 L26 8 V16 C26 22 21 27 16 29 C11 27 6 22 6 16 V8 Z" fill="#94d82d" ${STROKE}/></svg>`,
  thorns: `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M6 26 C11 21 18 15 26 7" fill="none" stroke="#2f6a38" stroke-width="3.5" stroke-linecap="round"/><path d="M10 19 L6 10 L15 14 Z M17 13 L15 4 L22 9 Z M19 20 L27 16 L23 25 Z" fill="#9ef048" ${STROKE}/></svg>`,
  shield: `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 3 L27 7 V15 C27 22 22 27 16 29 C10 27 5 22 5 15 V7 Z" fill="#66d9e8" ${STROKE}/><path d="M16 8 V24 M10 14 H22" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round"/></svg>`,
  cdr: `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M9 5 H23 M9 27 H23" fill="none" ${STROKE}/><path d="M11 5 C11 12 16 14 16 16 C16 18 11 20 11 27 H21 C21 20 16 18 16 16 C16 14 21 12 21 5 Z" fill="#b197fc" ${STROKE}/></svg>`,
  heart: `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 27 C7 18 5 11 10 8 C13 6 16 10 16 10 C16 10 19 6 22 8 C27 11 25 18 16 27 Z" fill="#51cf66" ${STROKE}/></svg>`,
  clock: `<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="11" fill="#e5dbff" ${STROKE}/><path d="M16 9 V16 L21 19" fill="none" ${STROKE}/></svg>`,
  gold: `<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="11" fill="#ffd43b" ${STROKE}/><circle cx="16" cy="16" r="4.5" fill="none" ${STROKE}/></svg>`,
  chest: `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M6 14 H26 V26 H6 Z" fill="#fcc419" ${STROKE}/><path d="M4 14 L8 8 H24 L28 14 Z" fill="#f08c00" ${STROKE}/><rect x="14" y="16" width="4" height="5" fill="${INK}"/></svg>`,
  wind: `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M4 12 H21 C24 12 25 8 22 7 M4 19 H25 C28 19 28 24 24 24 M7 25 H17" fill="none" stroke="#4dabf7" stroke-width="3" stroke-linecap="round"/></svg>`,
  sun: `<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="7" fill="#ffd43b" ${STROKE}/><path d="M16 3 V6 M16 26 V29 M3 16 H6 M26 16 H29 M7 7 L9 9 M23 23 L25 25 M25 7 L23 9 M9 23 L7 25" fill="none" ${STROKE}/></svg>`,
};

export function companionSkillIconSvg(icon: CompanionSkillIcon): string {
  return SKILL_ICON_SVG[icon];
}

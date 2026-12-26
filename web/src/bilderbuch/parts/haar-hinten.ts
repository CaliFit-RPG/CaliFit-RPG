import type { HairIndex, Sex } from "../colors";

/** Haar hinter dem Körper. Leer, wenn die Frisur nichts nach hinten legt. */
export function haarHinten(sex: Sex, hair: HairIndex): string {
  const dark = `fill="var(--haar-schatten)" stroke="var(--kontur)" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"`;
  let shape = "";
  if (sex === "m" && hair === 4) {
    shape = `<path d="M30,110 Q28,146 40,154 L50,142 L58,156 L70,144 L130,144 L142,156 L150,142 L160,154 Q172,146 170,110Z" ${dark}/>`;
  } else if (sex === "w" && hair === 0) {
    shape = `<path d="M150,54 Q196,70 192,130 Q190,170 176,196 Q178,166 166,140 Q178,150 182,132 Q170,110 150,96Z" ${dark}/><path d="M146,52 l14,-6 l4,14 l-14,6z" fill="var(--band)" stroke="var(--kontur)" stroke-width="3"/>`;
  } else if (sex === "w" && hair === 1) {
    shape = `<path d="M28,100 Q14,170 24,214 L40,198 L50,218 L64,196 L70,186 L130,186 L136,196 L150,218 L160,198 L176,214 Q186,170 172,100Z" ${dark}/>`;
  } else if (sex === "w" && hair === 2) {
    shape = `<circle cx="100" cy="14" r="24" ${dark}/><path d="M86,6 Q100,-4 114,6" fill="none" stroke="var(--kontur)" stroke-width="2.5"/>`;
  } else if (sex === "w" && hair === 3) {
    shape = `<path d="M34,128 Q16,160 26,196 Q34,206 42,196 Q48,166 54,140Z M166,128 Q184,160 174,196 Q166,206 158,196 Q152,166 146,140Z" ${dark}/><circle cx="36" cy="140" r="6" fill="var(--perle)" stroke="var(--kontur)" stroke-width="3"/><circle cx="164" cy="140" r="6" fill="var(--perle)" stroke="var(--kontur)" stroke-width="3"/>`;
  } else if (sex === "w" && hair === 4) {
    shape = `<path d="M26,100 Q20,140 28,160 Q100,172 172,160 Q180,140 174,100Z" ${dark}/>`;
  }
  return `<g class="layer-haar-hinten" data-layer="haarHinten" transform="translate(100,40) scale(1.09,1.07) translate(-100,-40)">${shape}</g>`;
}

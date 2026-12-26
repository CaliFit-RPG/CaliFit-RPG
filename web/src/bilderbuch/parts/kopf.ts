import type { HairIndex, Sex } from "../colors";
import { hairFrontPath, isCurls } from "./haar-vorne";
import { painted } from "./pinsel";

const FACE = "M34,110 C34,60 66,38 100,38 C134,38 166,60 166,110 C166,144 138,166 100,166 C62,166 34,144 34,110Z";

export function kopf(sex: Sex, hair: HairIndex, id: string): string {
  const clip = `${id}-fc`;
  const shadow = isCurls(sex, hair)
    ? `<ellipse cx="100" cy="92" rx="70" ry="18" fill="var(--haut-schatten)"/>`
    : `<path d="${hairFrontPath(sex, hair)}" fill="var(--haut-schatten)" transform="translate(2,8) translate(100,40) scale(1.09,1.07) translate(-100,-40)"/>`;
  return `<g class="layer-kopf" data-layer="kopf"><path d="${FACE}" ${painted("var(--haut)")}/><clipPath id="${clip}"><path d="${FACE}"/></clipPath><g clip-path="url(#${clip})">${shadow}</g><ellipse cx="60" cy="146" rx="10" ry="6" fill="var(--wange)" opacity=".55"/><ellipse cx="140" cy="146" rx="10" ry="6" fill="var(--wange)" opacity=".55"/><path d="M95,150 Q100,155 105,150" fill="none" stroke="var(--kontur)" stroke-width="3.5" stroke-linecap="round"/></g>`;
}

import type { Sex } from "../colors";
import { painted } from "./pinsel";

/** Saum des Oberteils. Die Rüstung deckt genau diese Breite ab. */
export const HEM = {
  w: { left: 58, right: 142 },
  m: { left: 64, right: 136 },
} as const;

export function oberteil(sex: Sex, id: string): string {
  const hem = HEM[sex];
  const torso = sex === "w"
    ? `M70,158 Q100,150 130,158 L${hem.right},226 Q100,236 ${hem.left},226Z`
    : `M70,158 Q100,150 130,158 L${hem.right},222 Q100,230 ${hem.left},222Z`;
  const seam = sex === "w" ? "M60,214 Q100,224 140,214" : "M65,206 Q100,214 135,206";
  const clip = `${id}-tc`;
  return `<g class="layer-oberteil" data-layer="oberteil"><path d="${torso}" ${painted("var(--oberteil)")}/><clipPath id="${clip}"><path d="${torso}"/></clipPath><g clip-path="url(#${clip})"><rect x="112" y="150" width="40" height="90" fill="var(--oberteil-schatten)"/><ellipse cx="100" cy="160" rx="30" ry="10" fill="var(--oberteil-schatten)"/></g><path d="${torso}" fill="none" stroke="var(--kontur)" stroke-width="4" stroke-linejoin="round"/><path d="M90,158 L100,172 L110,158" fill="none" stroke="var(--kontur)" stroke-width="3" stroke-linejoin="round"/><path d="${seam}" fill="none" stroke="var(--kontur)" stroke-width="3"/></g>`;
}

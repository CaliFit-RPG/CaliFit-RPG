import type { Sex } from "../colors";

export function augen(sex: Sex, happy: boolean): string {
  const open = `<ellipse cx="76" cy="124" rx="8.5" ry="13" fill="#2a1a12"/><ellipse cx="124" cy="124" rx="8.5" ry="13" fill="#2a1a12"/><ellipse cx="76" cy="130" rx="5.5" ry="6" fill="var(--augen)"/><ellipse cx="124" cy="130" rx="5.5" ry="6" fill="var(--augen)"/><circle cx="79" cy="118" r="3.6" fill="#fff"/><circle cx="127" cy="118" r="3.6" fill="#fff"/><circle cx="73" cy="131" r="1.6" fill="#fff"/><circle cx="121" cy="131" r="1.6" fill="#fff"/>${sex === "w" ? `<path d="M68,117 L60,115 M132,117 L140,115" stroke="var(--kontur)" stroke-width="3.5" stroke-linecap="round"/>` : ""}`;
  const glad = `<path d="M68,124 Q77,112 86,124 M114,124 Q123,112 132,124" fill="none" stroke="var(--kontur)" stroke-width="4.5" stroke-linecap="round"/>`;
  return `<g class="layer-augen" data-layer="augen">${happy ? glad : open}</g>`;
}

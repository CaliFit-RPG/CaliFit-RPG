import { bonusSvg } from "./gear-bonus-icons";
import type { SkillIconName } from "../game/skill-facts";

const STROKE = `stroke="var(--ink)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"`;

function wrap(inner: string): string {
  return `<svg viewBox="0 0 32 32" aria-hidden="true">${inner}</svg>`;
}

const EXTRA: Record<Exclude<SkillIconName, "sword" | "heart" | "chest" | "swoosh" | "crit" | "thorns">, string> = {
  clock: wrap(`<circle cx="16" cy="17" r="10" fill="var(--parchment)" ${STROKE}/><path d="M16 10 V17 L21 20" fill="none" ${STROKE}/>`),
  tempo: wrap(`<path d="M4 11 H17 L13 6 M8 22 H28 L23 17" fill="none" stroke="#3b7dc9" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 11 H17 L13 6 M8 22 H28 L23 17" fill="none" ${STROKE}/>`),
  shield: wrap(`<path d="M16 4 L26 8 V16 C26 23 16 28 16 28 C16 28 6 23 6 16 V8 Z" fill="var(--xp-gold)" ${STROKE}/>`),
  hourglass: wrap(`<path d="M8 5 H24 L17 16 L24 27 H8 L15 16 Z" fill="var(--gold)" ${STROKE}/>`),
  eye: wrap(`<path d="M19 5 Q26 16 19 27" fill="none" stroke="#5b8cc4" stroke-width="5" stroke-linecap="round"/><path d="M19 5 Q26 16 19 27" fill="none" ${STROKE}/><path d="M4 22 L16 15 L8 8" fill="none" stroke="var(--lp)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><path d="M6 12 L7 7 L12 8" fill="none" stroke="var(--lp)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`),
  pause: wrap(`<path d="M16 4 L19 12 L28 13 L21 19 L23 28 L16 23 L9 28 L11 19 L4 13 L13 12 Z" fill="var(--xp-gold)" ${STROKE}/><circle cx="16" cy="16" r="3" fill="var(--lp)"/>`),
  crossed: wrap(`<path d="M16 4 L25 9 V17 C25 23 16 28 16 28 C16 28 7 23 7 17 V9 Z" fill="var(--parchment)" ${STROKE}/><path d="M16 22 Q10 17 12 13 Q14 10 16 13 Q18 10 20 13 Q22 17 16 22 Z" fill="var(--lp)" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round"/>`),
  coin: wrap(`<circle cx="16" cy="16" r="11" fill="var(--xp-gold)" ${STROKE}/><path d="M16 8 V24" fill="none" ${STROKE}/>`),
  lock: wrap(`<rect x="7" y="14" width="18" height="13" rx="2" fill="var(--gold)" ${STROKE}/><path d="M11 14 V10 A5 5 0 0 1 21 10 V14" fill="none" ${STROKE}/>`),
  poison: wrap(`<path d="M16 5 C16 5 8 15 8 21 A8 8 0 0 0 24 21 C24 15 16 5 16 5 Z" fill="#46b84b" ${STROKE}/><circle cx="13" cy="21" r="2" fill="#e9ffd8"/>`),
  leech: wrap(`<path d="M16 27 C7 18 5 11 10 8 C13 6 16 10 16 10 C16 10 19 6 22 8 C27 11 25 18 16 27 Z" fill="var(--lp)" ${STROKE}/><path d="M10 16 L16 10 L22 16" fill="none" stroke="#fff8e8" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`),
};

export function skillIconSvg(name: SkillIconName): string {
  if (name === "sword") {
    return bonusSvg("dmg");
  }
  if (name === "heart") {
    return bonusSvg("life");
  }
  if (name === "chest") {
    return bonusSvg("magicFind");
  }
  if (name === "swoosh") {
    return bonusSvg("dodge");
  }
  if (name === "crit") {
    return bonusSvg("critChance");
  }
  if (name === "thorns") {
    return bonusSvg("thorns");
  }
  const svg = EXTRA[name];
  if (svg === undefined) {
    throw new Error(`kein Symbol für ${name}`);
  }
  return svg;
}

export function SkillIcon(props: { name: SkillIconName; size?: number }) {
  const size = props.size ?? 28;
  return (
    <span class="bonus-icon" style={{ width: `${size}px`, height: `${size}px` }} aria-hidden="true" dangerouslySetInnerHTML={{ __html: skillIconSvg(props.name) }} />
  );
}

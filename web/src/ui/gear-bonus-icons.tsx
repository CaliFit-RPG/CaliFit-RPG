import { BONUS_KEYS, type BonusName } from "../game/bonus-keys";

const STROKE = `stroke="var(--ink)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"`;

const SVG: Record<BonusName, string> = {
  dmg: `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 3 L20 14 H12 Z" fill="var(--parchment)" ${STROKE}/><path d="M8 14 H24" fill="none" ${STROKE}/><path d="M16 14 V28" fill="none" ${STROKE}/></svg>`,
  life: `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 27 C7 18 5 11 10 8 C13 6 16 10 16 10 C16 10 19 6 22 8 C27 11 25 18 16 27 Z" fill="var(--lp)" ${STROKE}/></svg>`,
  armor: `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M9 5 L13 9 H19 L23 5 L27 9 L24 14 V27 H8 V14 L5 9 Z" fill="#9fb8cf" ${STROKE}/><path d="M16 12 V24 M11 16 H21" fill="none" stroke="var(--ink)" stroke-width="2" stroke-linecap="round"/><circle cx="16" cy="11" r="2" fill="var(--xp-gold)" stroke="var(--ink)" stroke-width="1.5"/></svg>`,
  block: `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 3 L27 7 V15 C27 22 22 27 16 29 C10 27 5 22 5 15 V7 Z" fill="#82b4e6" ${STROKE}/><path d="M16 8 V24 M10 14 H22" fill="none" stroke="var(--parchment)" stroke-width="2.5" stroke-linecap="round"/></svg>`,
  cdr: `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M8 5 H24 M8 27 H24" fill="none" ${STROKE}/><path d="M10 5 C10 12 15 14 15 16 C15 18 10 20 10 27 H22 C22 20 17 18 17 16 C17 14 22 12 22 5 Z" fill="#5fd4d0" ${STROKE}/><path d="M12 24 H20 L16 19 Z" fill="var(--xp-gold)"/></svg>`,
  thorns: `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M6 26 C11 21 18 15 26 7" fill="none" stroke="#2f6a38" stroke-width="3.5" stroke-linecap="round"/><path d="M10 19 L6 10 L15 14 Z" fill="#9ef048" ${STROKE}/><path d="M17 13 L15 4 L22 9 Z" fill="#9ef048" ${STROKE}/><path d="M19 20 L27 16 L23 25 Z" fill="#9ef048" ${STROKE}/></svg>`,
  magicFind: `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M6 14 H26 V26 H6 Z" fill="var(--xp-gold)" ${STROKE}/><path d="M4 14 L8 8 H24 L28 14" fill="var(--gold)" ${STROKE}/><path d="M14 17 H18 V21 H14 Z" fill="var(--ink)"/></svg>`,
  gold: `<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="11" fill="var(--xp-gold)" ${STROKE}/><circle cx="16" cy="16" r="4" fill="none" ${STROKE}/></svg>`,
  critChance: `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 3 L19 13 L29 16 L19 19 L16 29 L13 19 L3 16 L13 13 Z" fill="var(--xp-gold)" ${STROKE}/></svg>`,
  critDmg: `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M11 6 L14 14 H8 Z" fill="var(--parchment)" ${STROKE}/><path d="M5 14 H16" fill="none" ${STROKE}/><path d="M11 14 V26" fill="none" ${STROKE}/><path d="M23 4 L25 9 L30 11 L25 13 L23 18 L21 13 L16 11 L21 9 Z" fill="var(--xp-gold)" ${STROKE}/></svg>`,
  dodge: `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M5 12 C12 8 18 12 27 6" fill="none" ${STROKE}/><path d="M5 22 C12 18 18 22 27 16" fill="none" ${STROKE}/></svg>`,
  hit: `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M18 3 L7 18 H15 L13 29 L25 14 H17 Z" fill="var(--xp-gold)" ${STROKE}/></svg>`,
};

const SKILL_STAR_SVG = `<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="11" fill="#efe3c8" ${STROKE}/><path d="M16 7 L18.5 13.5 L25 16 L18.5 18.5 L16 25 L13.5 18.5 L7 16 L13.5 13.5 Z" fill="var(--xp-gold)" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round"/></svg>`;

export function bonusSvg(key: BonusName): string {
  const svg = SVG[key];
  if (svg === undefined) {
    throw new Error(`kein Symbol für ${key}`);
  }
  return svg;
}

export function skillStarIcon(size = 24, label = "Fähigkeitsbonus") {
  return (
    <span class="bonus-icon" style={{ width: `${size}px`, height: `${size}px` }} aria-label={label} dangerouslySetInnerHTML={{ __html: SKILL_STAR_SVG }} />
  );
}

export function bonusIcon(key: BonusName, size = 28) {
  return (
    <span class="bonus-icon" style={{ width: `${size}px`, height: `${size}px` }} aria-label={BONUS_KEYS[key].label} dangerouslySetInnerHTML={{ __html: bonusSvg(key) }} />
  );
}

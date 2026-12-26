import { painted } from "./pinsel";

/** Waffenhand links im Bild, Nebenhand rechts. Faust und Ansatz teilen sich Waffe, Schild und Handschuhe. */
export const FIST = { y: 217, r: 8.5, left: 58, right: 142 } as const;
export const GRIP_2H = { left: { x: 64, y: 222 }, right: { x: 87, y: 212 } } as const;
export const ARM_ROOT = { y: 166, left: 72, right: 128 } as const;

export function arme(twoHanded = false): string {
  if (twoHanded) {
    return "";
  }
  const skin = painted("var(--haut)");
  return `<g class="layer-arme" data-layer="arme"><path d="M${ARM_ROOT.left},${ARM_ROOT.y} Q54,186 ${FIST.left},212" stroke="var(--kontur)" stroke-width="24" fill="none" stroke-linecap="round"/><path d="M${ARM_ROOT.left},${ARM_ROOT.y} Q54,186 ${FIST.left},212" stroke="var(--oberteil)" stroke-width="16" fill="none" stroke-linecap="round"/><path d="M${ARM_ROOT.right},${ARM_ROOT.y} Q146,186 ${FIST.right},212" stroke="var(--kontur)" stroke-width="24" fill="none" stroke-linecap="round"/><path d="M${ARM_ROOT.right},${ARM_ROOT.y} Q146,186 ${FIST.right},212" stroke="var(--oberteil-schatten)" stroke-width="16" fill="none" stroke-linecap="round"/><circle cx="${FIST.left}" cy="${FIST.y}" r="${FIST.r}" ${skin}/><circle cx="${FIST.right}" cy="${FIST.y}" r="${FIST.r}" ${skin}/></g>`;
}

/** Beide Arme vorn über dem Oberkörper zum beidhändigen Griff vor der Brust/Hüfte. */
export function armeFront2H(): string {
  const skin = painted("var(--haut)");
  return (
    `<g class="layer-arme" data-layer="arme" data-pose="2h">` +
    `<path d="M${ARM_ROOT.left},${ARM_ROOT.y + 4} Q54,198 ${GRIP_2H.left.x},${GRIP_2H.left.y}" stroke="var(--kontur)" stroke-width="22" fill="none" stroke-linecap="round"/>` +
    `<path d="M${ARM_ROOT.left},${ARM_ROOT.y + 4} Q54,198 ${GRIP_2H.left.x},${GRIP_2H.left.y}" stroke="var(--oberteil)" stroke-width="14" fill="none" stroke-linecap="round"/>` +
    `<path d="M${ARM_ROOT.right},${ARM_ROOT.y + 4} Q124,206 ${GRIP_2H.right.x},${GRIP_2H.right.y}" stroke="var(--kontur)" stroke-width="22" fill="none" stroke-linecap="round"/>` +
    `<path d="M${ARM_ROOT.right},${ARM_ROOT.y + 4} Q124,206 ${GRIP_2H.right.x},${GRIP_2H.right.y}" stroke="var(--oberteil-schatten)" stroke-width="14" fill="none" stroke-linecap="round"/>` +
    `<circle cx="${GRIP_2H.left.x}" cy="${GRIP_2H.left.y}" r="${FIST.r}" ${skin}/>` +
    `<circle cx="${GRIP_2H.right.x}" cy="${GRIP_2H.right.y}" r="${FIST.r}" ${skin}/>` +
    `</g>`
  );
}

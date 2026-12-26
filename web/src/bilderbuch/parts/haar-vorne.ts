import type { HairIndex, Sex } from "../colors";
import { MALE } from "./haar-m";
import { FEMALE } from "./haar-w";
import { painted } from "./pinsel";

function tuft(pts: ReadonlyArray<readonly [number, number]>): string {
  let d = "";
  for (let i = 1; i < pts.length; i += 1) {
    const prev = pts[i - 1] ?? [0, 0];
    const next = pts[i] ?? [0, 0];
    const cx = (prev[0] + next[0]) / 2 + (next[1] > prev[1] ? 3 : -3);
    const cy = Math.min(prev[1], next[1]) + Math.abs(next[1] - prev[1]) * 0.35;
    d += ` Q${cx},${cy} ${next[0]},${next[1]}`;
  }
  return d;
}

export function isCurls(sex: Sex, hair: HairIndex): boolean {
  return sex === "m" && hair === 3;
}

export function hairFrontPath(sex: Sex, hair: HairIndex): string {
  const front = (sex === "w" ? FEMALE : MALE)[hair];
  if (!front || front.top.length === 0) {
    return "";
  }
  return `${front.top}${tuft(front.edge)}Z`;
}

function curls(): string {
  const rings: ReadonlyArray<readonly [number, number, number]> = [
    [40, 104, 18], [34, 80, 18], [50, 54, 20], [76, 34, 22], [104, 28, 22], [130, 36, 22], [152, 56, 20], [166, 82, 18], [160, 106, 18],
    [90, 60, 18], [114, 60, 18],
    [62, 86, 16], [86, 80, 16], [112, 82, 16], [138, 86, 16],
  ];
  const outline = rings.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r + 2}" fill="var(--kontur)"/>`).join("");
  const shade = rings.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r - 0.5}" fill="var(--haar-schatten)"/>`).join("");
  const light = rings.map(([x, y, r]) => `<circle cx="${x - 2}" cy="${y - 3}" r="${r - 4}" fill="var(--haar)"/>`).join("");
  const lines = rings.slice(-4).map(([x, y]) => `<path d="M${x - 8},${y + 4} Q${x},${y + 10} ${x + 8},${y + 4}" fill="none" stroke="var(--kontur)" stroke-width="2.5" stroke-linecap="round"/>`).join("");
  return `${outline}${shade}${light}${lines}`;
}

export function haarVorne(sex: Sex, hair: HairIndex, id: string): string {
  const front = (sex === "w" ? FEMALE : MALE)[hair];
  const body = isCurls(sex, hair) || !front
    ? curls()
    : `${front.ahoge ? `<path d="M98,18 Q88,0 110,-2 Q96,6 106,18Z" ${painted("var(--haar)")}/>` : ""}<path d="${hairFrontPath(sex, hair)}" ${painted("var(--haar-schatten)")}/><clipPath id="${id}-hc"><path d="${hairFrontPath(sex, hair)}"/></clipPath><g clip-path="url(#${id}-hc)"><path d="${hairFrontPath(sex, hair)}" fill="var(--haar)" transform="translate(0,-6)"/></g><path d="${hairFrontPath(sex, hair)}" fill="none" stroke="var(--kontur)" stroke-width="4" stroke-linejoin="round"/><path d="M72,34 Q60,56 62,78 M118,26 Q132,44 134,70 M98,22 Q96,40 100,60" fill="none" stroke="var(--kontur)" stroke-width="2.5" stroke-linecap="round" opacity=".75"/>${front.band ? `<path d="M34,96 Q100,48 166,96" fill="none" stroke="var(--kontur)" stroke-width="10" stroke-linecap="round"/><path d="M34,96 Q100,48 166,96" fill="none" stroke="var(--band)" stroke-width="5" stroke-linecap="round"/>` : ""}`;
  return `<g class="layer-haar-vorne" data-layer="haarVorne" transform="translate(100,40) scale(1.09,1.07) translate(-100,-40)">${body}</g>`;
}

import { painted } from "./pinsel";

export function schuhe(): string {
  return `<g class="layer-schuhe" data-layer="schuhe"><path d="M70,258 Q70,276 92,276 Q100,276 99,262 L98,250 L74,250Z" ${painted("var(--schuhe)")}/><path d="M130,258 Q130,276 108,276 Q100,276 101,262 L102,250 L126,250Z" ${painted("var(--schuhe)")}/><path d="M76,270 Q86,274 94,272 M106,272 Q114,274 124,270" stroke="var(--schuhe-schatten)" stroke-width="3" fill="none"/></g>`;
}

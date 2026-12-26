import { painted } from "./pinsel";

export function hose(): string {
  return `<g class="layer-hose" data-layer="hose"><path d="M68,214 L132,214 L128,256 L104,256 L100,238 L96,256 L72,256Z" ${painted("var(--hose)")}/><path d="M118,218 L128,218 L126,252 L112,252Z" fill="var(--hose-schatten)" opacity=".9"/></g>`;
}

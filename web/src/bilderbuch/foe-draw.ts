import { crownMarkup } from "./foe-kit";
import { drawFamilyBoss } from "./foe-family-boss";
import { drawKueste } from "./foe-kueste";
import { drawMoor } from "./foe-moor";
import { drawVulkan } from "./foe-vulkan";
import { drawWald } from "./foe-wald";
import { drawWind } from "./foe-wind";
import { drawWinter } from "./foe-winter";
import { crownOf, speciesById, type FoeRole } from "../game/monsters";

export function foeMarkup(kindId: string, variant: 0 | 1 | 2, role: FoeRole): string | null {
  const body =
    drawWald(kindId, variant) ??
    drawKueste(kindId, variant) ??
    drawWind(kindId, variant) ??
    drawMoor(kindId, variant) ??
    drawVulkan(kindId, variant) ??
    drawWinter(kindId, variant) ??
    drawFamilyBoss(kindId);
  if (!body || role !== "leader") {
    return body;
  }
  const species = speciesById(kindId);
  const crown = species ? crownOf(kindId) : null;
  if (!species || !crown) {
    return body;
  }
  return body.replace("</svg>", `${crownMarkup(crown, species.cx, species.top)}</svg>`);
}

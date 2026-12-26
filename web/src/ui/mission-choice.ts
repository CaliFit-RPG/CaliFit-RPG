import { areaOfStage, areas, isAreaBoss, type Area } from "../game/areas";
import { goldWin } from "../game/hero";
import { idleStage } from "../game/idle";
import { kindFor, speciesById, type FoeRole } from "../game/monsters";

/** Sichtbare Missionen. `STAGE_CAP` bleibt 500. */
export const UI_STAGE_CAP = 100;

/** Sichtbare Gebiete. `AREA_COUNT` bleibt 25. */
export const UI_AREA_CAP = 5;

export type MissionMark = "won" | "next" | "locked";

export type MissionPick = {
  readonly local: number;
  readonly stage: number;
  readonly mark: MissionMark;
  readonly gold: number;
  readonly boss: boolean;
};

export type PreviewFace = {
  readonly kindId: string;
  readonly name: string;
  readonly variant: 0 | 1;
  readonly role: FoeRole;
};

/** Höchste Etappe, die −/+, die Liste und Los! anbieten. */
export function offeredStage(stageOfValue: number): number {
  if (!Number.isInteger(stageOfValue) || stageOfValue < 1) {
    return 1;
  }
  return Math.min(UI_STAGE_CAP, stageOfValue);
}

export function shownAreas(): readonly Area[] {
  return areas().filter((area) => area.id <= UI_AREA_CAP);
}

export function showSoon(won: number): boolean {
  return won >= UI_STAGE_CAP;
}

export function areaOpen(area: Area, won: number): boolean {
  return area.first <= won + 1;
}

/** Gewonnene Missionen und die nächste, nicht über dem UI-Deckel. */
export function missionPicks(area: Area, stageOfValue: number): readonly MissionPick[] {
  const picks: MissionPick[] = [];
  for (let stage = area.first; stage <= area.last; stage += 1) {
    picks.push({
      local: stage - area.first + 1,
      stage,
      mark: missionMark(stage, stageOfValue),
      gold: goldWin(stage),
      boss: isAreaBoss(stage),
    });
  }
  return picks;
}

export function missionMark(stage: number, stageOfValue: number): MissionMark {
  if (stage > UI_STAGE_CAP || stage > stageOfValue) {
    return "locked";
  }
  if (stage === stageOfValue) {
    return "next";
  }
  return "won";
}

export function canPick(mark: MissionMark): boolean {
  return mark !== "locked";
}

/** Markierte Zeile in diesem Gebiet. Sonst die nächste, sonst die letzte gewonnene. */
export function pickInArea(area: Area, stageOfValue: number, current: number): number {
  const rows = missionPicks(area, stageOfValue);
  const held = rows.find((row) => row.stage === current && canPick(row.mark));
  if (held) {
    return held.stage;
  }
  const next = rows.find((row) => row.mark === "next");
  if (next) {
    return next.stage;
  }
  for (let index = rows.length - 1; index >= 0; index -= 1) {
    const row = rows[index];
    if (row && row.mark === "won") {
      return row.stage;
    }
  }
  return area.first;
}

/** Arten in der Reihenfolge des ersten Auftritts. Der Anführer oder Boss steht am Ende. */
export function missionPreview(stage: number): readonly PreviewFace[] {
  const faces: PreviewFace[] = [];
  const seen = new Set<string>();
  for (let index = 1; index <= 8; index += 1) {
    const kind = kindFor(stage, index);
    if (!kind || seen.has(kind.kindId)) {
      continue;
    }
    seen.add(kind.kindId);
    faces.push(faceOf(kind.kindId, kind.variant, "normal"));
  }
  const leader = kindFor(stage, 9);
  if (!leader) {
    return faces;
  }
  const rest = faces.filter((item) => item.kindId !== leader.kindId);
  rest.push(faceOf(leader.kindId, leader.variant, leader.role));
  return rest;
}

/**
 * Gebiet, das Los! als `IdleAreaChosen` schreibt.
 * Gleichstand und Etappen über dem UI-Deckel schreiben nichts.
 */
export function bagAreaOnGo(stage: number, current: number | null): number | null {
  if (!Number.isInteger(stage) || stage < 1 || stage > UI_STAGE_CAP) {
    return null;
  }
  const area = areaOfStage(stage);
  if (area.id > UI_AREA_CAP || current === area.id) {
    return null;
  }
  return area.id;
}

/** Beutel-Etappe nach einem Gebietswechsel. Dieselbe Formel wie `idleOffer`. */
export function bagStageAfter(wallStage: number, won: number, areaId: number): number {
  const area = areas().find((item) => item.id === areaId);
  return idleStage(wallStage, won, area ? area.last : null);
}

function faceOf(kindId: string, variant: 0 | 1, role: FoeRole): PreviewFace {
  return { kindId, name: speciesById(kindId)?.name ?? kindId, variant, role };
}

import { areaOfStage, isAreaBoss } from "./areas";

export const BOSS_LIGHT_MULT = 0.8;
export const BOSS_HEAVY_MULT = 1.65;
export const BOSS_HEAVY_WINDUP = 20;
export const FAMILY_BOSS_WINDUP = 24;
export const BOSS_HEAVY_EXTRA_GAP = 8;

export type FamilyBossId = "borkengolem" | "flutkrake" | "donnergreif" | "sumpfhydra" | "magmakoloss";

export type FamilyBossSkillId =
  | "wurzelbeben"
  | "moosbollwerk"
  | "flutwelle"
  | "tintenwolke"
  | "donnersturz"
  | "sturmboe"
  | "giftschwall"
  | "wutnachwuchs"
  | "magmaschlag"
  | "lavaruestung";

export type BossSkillId =
  | "wuchtschlag"
  | "panzerhaut"
  | "heilschub"
  | "sturmhieb"
  | "kriegsruf"
  | "dornenwelle"
  | FamilyBossSkillId;

export type BossSkillMeta = {
  readonly id: BossSkillId;
  readonly label: string;
  readonly tint: string;
  readonly target: "hero" | "foe";
  readonly desc: string;
};

export const BOSS_SKILL_META: Record<BossSkillId, BossSkillMeta> = {
  wuchtschlag: { id: "wuchtschlag", label: "Wucht!", tint: "#c43018", target: "hero", desc: "Schwerer Schlag nach Ansage" },
  panzerhaut: { id: "panzerhaut", label: "Panzer!", tint: "#5a7691", target: "foe", desc: "Verringert kurz deinen Schaden" },
  heilschub: { id: "heilschub", label: "Heil!", tint: "#1f7a34", target: "foe", desc: "Heilt einen Teil seiner LP" },
  sturmhieb: { id: "sturmhieb", label: "Sturm!", tint: "#0b6e85", target: "hero", desc: "Schneller Mehrfach-Angriff" },
  kriegsruf: { id: "kriegsruf", label: "Wut!", tint: "#c92a2a", target: "foe", desc: "Steigert eigene Angriffskraft" },
  dornenwelle: { id: "dornenwelle", label: "Welle!", tint: "#7950f2", target: "hero", desc: "Wuchtige Welle · verzögert deinen Schlag" },
  wurzelbeben: { id: "wurzelbeben", label: "Wurzel-Beben!", tint: "#2e7524", target: "hero", desc: "Verzögert deinen nächsten Schlag" },
  moosbollwerk: { id: "moosbollwerk", label: "Moos-Bollwerk!", tint: "#4b7b40", target: "foe", desc: "Dicker Rinden-Schutzschild" },
  flutwelle: { id: "flutwelle", label: "Riesen-Welle!", tint: "#1971c2", target: "hero", desc: "Wuchtige Riesenwelle" },
  tintenwolke: { id: "tintenwolke", label: "Tinten-Wolke!", tint: "#2b2442", target: "hero", desc: "Nebel erschwert deine Treffer" },
  donnersturz: { id: "donnersturz", label: "Donner-Sturz!", tint: "#b35400", target: "hero", desc: "Wuchtiger Doppelschlag" },
  sturmboe: { id: "sturmboe", label: "Sturm-Böe!", tint: "#086d7e", target: "hero", desc: "Starker Windstoß · verzögert deinen Schlag" },
  giftschwall: { id: "giftschwall", label: "Gift-Schwall!", tint: "#4b7a08", target: "hero", desc: "Vergiftet über mehrere Sekunden" },
  wutnachwuchs: { id: "wutnachwuchs", label: "Hydra-Wut!", tint: "#c92a2a", target: "foe", desc: "Steigert eigene Angriffskraft" },
  magmaschlag: { id: "magmaschlag", label: "Magma-Schlag!", tint: "#c92a2a", target: "hero", desc: "Glühender Schlag · verzögert deinen Angriff" },
  lavaruestung: { id: "lavaruestung", label: "Lava-Panzer!", tint: "#b83200", target: "foe", desc: "Glühender Basalt-Schutzschild" },
};

const FAMILY_BOSS_PAIRS: Record<FamilyBossId, readonly [FamilyBossSkillId, FamilyBossSkillId]> = {
  borkengolem: ["wurzelbeben", "moosbollwerk"],
  flutkrake: ["flutwelle", "tintenwolke"],
  donnergreif: ["donnersturz", "sturmboe"],
  sumpfhydra: ["giftschwall", "wutnachwuchs"],
  magmakoloss: ["magmaschlag", "lavaruestung"],
};

const MINIBOSS_ROTATION: readonly BossSkillId[] = [
  "panzerhaut",
  "sturmhieb",
  "wuchtschlag",
  "heilschub",
];

const AREA_BOSS_PAIRS: Record<number, readonly [BossSkillId, BossSkillId]> = {
  1: ["wuchtschlag", "heilschub"],
  2: ["sturmhieb", "panzerhaut"],
  0: ["dornenwelle", "kriegsruf"],
};

const MOOR_BOSS_SKILLS: readonly BossSkillId[] = ["panzerhaut", "heilschub", "dornenwelle"];
const VULKAN_BOSS_SKILLS: readonly BossSkillId[] = ["wuchtschlag", "kriegsruf", "dornenwelle"];

export type BossStrikePlan = {
  readonly skill: BossSkillId | null;
  readonly hits: readonly number[];
  readonly shieldMult?: number;
  readonly shieldTicks?: number;
  readonly healFrac?: number;
  readonly furyTicks?: number;
  readonly delayHeroTicks?: number;
  readonly inkTicks?: number;
  readonly poisonTicks?: number;
};

export function isFamilyBossSkillHit(hitIndex: number): boolean {
  return hitIndex >= 2 && (hitIndex - 2) % 3 === 0;
}

export function familyBossSkillForCycle(bossId: FamilyBossId, cycle: number): FamilyBossSkillId {
  const pair = FAMILY_BOSS_PAIRS[bossId] ?? FAMILY_BOSS_PAIRS.borkengolem;
  return pair[Math.abs(cycle) % 2];
}

/** Plant Spezialattacken der 5 wöchentlichen Familienbosse (alle 3 Angriffe im Wechsel). */
export function planFamilyBossAttack(params: {
  readonly bossId: FamilyBossId;
  readonly hitIndex: number;
  readonly furyActive: boolean;
}): BossStrikePlan {
  const furyMult = params.furyActive ? 1.15 : 1;
  if (!isFamilyBossSkillHit(params.hitIndex)) {
    return { skill: null, hits: [0.85 * furyMult] };
  }
  const cycle = Math.floor((params.hitIndex - 2) / 3);
  const skill = familyBossSkillForCycle(params.bossId, cycle);
  switch (skill) {
    case "wurzelbeben":
      return { skill, hits: [1.55 * furyMult], delayHeroTicks: 12 };
    case "moosbollwerk":
      return { skill, hits: [1.0 * furyMult], shieldMult: 0.6, shieldTicks: 45 };
    case "flutwelle":
      return { skill, hits: [1.7 * furyMult] };
    case "tintenwolke":
      return { skill, hits: [1.15 * furyMult], inkTicks: 60 };
    case "donnersturz":
      return { skill, hits: [0.95 * furyMult, 0.95 * furyMult] };
    case "sturmboe":
      return { skill, hits: [1.35 * furyMult], delayHeroTicks: 15 };
    case "giftschwall":
      return { skill, hits: [1.1 * furyMult], poisonTicks: 4 };
    case "wutnachwuchs":
      return { skill, hits: [1.15 * furyMult], furyTicks: 80 };
    case "magmaschlag":
      return { skill, hits: [1.6 * furyMult], delayHeroTicks: 10 };
    case "lavaruestung":
      return { skill, hits: [1.1 * furyMult], shieldMult: 0.62, shieldTicks: 45 };
  }
}

export function isAreaBossFight(stage: number, boss: boolean): boolean {
  return boss && isAreaBoss(stage);
}

export function isBossSkillHit(hitIndex: number, areaBoss: boolean): boolean {
  return areaBoss ? hitIndex >= 2 && hitIndex % 2 === 0 : hitIndex % 3 === 2;
}

export function bossSkillCycle(hitIndex: number, areaBoss: boolean): number {
  return areaBoss ? Math.floor((hitIndex - 2) / 2) : Math.floor(hitIndex / 3);
}

/** Wählt die Boss-Fähigkeit pro Zyklus deterministisch nach Gebiets-Archetyp oder Missionsnummer. */
export function bossSkillForCycle(stage: number, boss: boolean, cycle: number): BossSkillId {
  if (isAreaBossFight(stage, boss)) {
    const areaId = areaOfStage(stage).id;
    if (areaId === 4) {
      return MOOR_BOSS_SKILLS[Math.abs(cycle) % MOOR_BOSS_SKILLS.length] ?? "panzerhaut";
    }
    if (areaId === 5) {
      return VULKAN_BOSS_SKILLS[Math.abs(cycle) % VULKAN_BOSS_SKILLS.length] ?? "wuchtschlag";
    }
    const pair = AREA_BOSS_PAIRS[areaId % 3] ?? AREA_BOSS_PAIRS[1];
    return pair[Math.abs(cycle) % 2];
  }
  if (stage <= 1) {
    return "wuchtschlag";
  }
  return MINIBOSS_ROTATION[Math.abs(stage + cycle) % MINIBOSS_ROTATION.length];
}

/** Plant einen einzelnen Boss-Angriff (leichte Schläge dazwischen, sonst Fähigkeiten-Zyklus). */
export function planBossAttack(params: {
  readonly stage: number;
  readonly boss: boolean;
  readonly hitIndex: number;
  readonly furyActive: boolean;
}): BossStrikePlan {
  const areaBoss = isAreaBossFight(params.stage, params.boss);
  const furyMult = params.furyActive ? 1.12 : 1;

  if (!isBossSkillHit(params.hitIndex, areaBoss)) {
    return {
      skill: null,
      hits: [BOSS_LIGHT_MULT * furyMult],
    };
  }

  const cycle = bossSkillCycle(params.hitIndex, areaBoss);
  const skill = bossSkillForCycle(params.stage, params.boss, cycle);

  switch (skill) {
    case "wuchtschlag":
      return {
        skill,
        hits: [(areaBoss ? 1.72 : BOSS_HEAVY_MULT) * furyMult],
      };
    case "panzerhaut":
      return {
        skill,
        hits: [(areaBoss ? 1.18 : 1.12) * furyMult],
        shieldMult: areaBoss ? 0.68 : 0.76,
        shieldTicks: 40,
      };
    case "heilschub":
      return {
        skill,
        hits: [(areaBoss ? 1.18 : 1.12) * furyMult],
        healFrac: areaBoss ? 0.07 : 0.045,
      };
    case "sturmhieb":
      return {
        skill,
        hits: areaBoss ? [0.9 * furyMult, 0.9 * furyMult] : [0.85 * furyMult, 0.85 * furyMult],
      };
    case "kriegsruf":
      return {
        skill,
        hits: [(areaBoss ? 1.35 : 1.3) * furyMult],
        furyTicks: areaBoss ? 55 : 45,
      };
    case "dornenwelle":
      return {
        skill,
        hits: [(areaBoss ? 1.45 : 1.38) * furyMult],
        delayHeroTicks: areaBoss ? 10 : 8,
      };
    default:
      return {
        skill: "wuchtschlag",
        hits: [BOSS_HEAVY_MULT * furyMult],
      };
  }
}

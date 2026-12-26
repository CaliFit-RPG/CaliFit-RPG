import { BOSS_SKILL_META, type BossSkillId } from "../game/boss-skills";
import type { FightState, SkillClock } from "../game/fight";
import { type SkillId } from "../game/skills";
import "./skill-fx.css";

export type SkillFxTarget = "hero" | "foe";
export type HeroDollAnim = "moor" | "leap" | "whirl" | "smash" | "dash" | "guard" | "channel";

const SMASH_SKILLS = new Set<SkillId>(["wuchthieb", "donnerschlag", "spaltklinge", "erdbeben", "brechhieb", "sonnensturm"]);
const DASH_SKILLS = new Set<SkillId>(["charge", "spurt", "flinkstich", "schleichen", "giftklinge", "schattenhieb", "zeitklinge", "schildstoss"]);
const GUARD_SKILLS = new Set<SkillId>(["standfest", "felsblick", "dornenschild", "frostpanzer", "titanenbollwerk", "aegislicht", "wachschild", "spiegelwall"]);
const CHANNEL_SKILLS = new Set<SkillId>([
  "breath",
  "lebensquell",
  "ruhepol",
  "lichtfunke",
  "scharfblick",
  "kraftwelle",
  "kampfrausch",
  "blutdurst",
  "seelenfeuer",
  "schattenzwilling",
  "berserkerzorn",
  "weltenbaum",
  "sternenkomet",
  "kraftschub",
  "heilnebel",
]);

export const HERO_DOLL_ANIM_META: Record<HeroDollAnim, { readonly priority: number; readonly ticks: number }> = {
  leap: { priority: 3, ticks: 16 },
  moor: { priority: 3, ticks: 13 },
  whirl: { priority: 3, ticks: 12 },
  smash: { priority: 2, ticks: 9 },
  dash: { priority: 2, ticks: 7 },
  guard: { priority: 1, ticks: 9 },
  channel: { priority: 1, ticks: 10 },
};

/** Ordnet frisch ausgelösten Fähigkeiten die passende Helden-Körperanimation nach fester Priorität zu. */
export function pickHeroDollAnim(castSkills: readonly SkillId[], moorJumpHit = false): HeroDollAnim | null {
  if (castSkills.includes("mutsprung")) return "leap";
  if (moorJumpHit) return "moor";
  if (castSkills.some((id) => id === "wirbel" || id === "klingensturm")) return "whirl";
  if (castSkills.some((id) => SMASH_SKILLS.has(id))) return "smash";
  if (castSkills.some((id) => DASH_SKILLS.has(id))) return "dash";
  if (castSkills.some((id) => GUARD_SKILLS.has(id))) return "guard";
  if (castSkills.some((id) => CHANNEL_SKILLS.has(id))) return "channel";
  return null;
}

/** Verhindert, dass eine höherpriore Körperanimation (z. B. Mutsprung-Sprung) mitten im Ablauf abgebrochen wird. */
export function resolveHeroDollAnim(
  prevAnim: HeroDollAnim | null,
  prevUntilTick: number,
  nextAnim: HeroDollAnim | null,
  nowTick: number,
): { readonly anim: HeroDollAnim | null; readonly untilTick: number; readonly triggered: boolean } {
  if (nextAnim === null) {
    return { anim: prevAnim, untilTick: prevUntilTick, triggered: false };
  }
  if (
    prevAnim !== null &&
    nowTick < prevUntilTick &&
    HERO_DOLL_ANIM_META[nextAnim].priority < HERO_DOLL_ANIM_META[prevAnim].priority
  ) {
    return { anim: prevAnim, untilTick: prevUntilTick, triggered: false };
  }
  return {
    anim: nextAnim,
    untilTick: nowTick + HERO_DOLL_ANIM_META[nextAnim].ticks,
    triggered: true,
  };
}

export type SkillCast = {
  readonly skill: SkillId;
  readonly seq: number;
};

export type BossSkillCast = {
  readonly skill: BossSkillId;
  readonly seq: number;
};

export const MULTI_STRIKE_COUNT: Readonly<Partial<Record<SkillId, number>>> = {
  wirbel: 4,
  flinkstich: 2,
  zeitklinge: 3,
  klingensturm: 5,
};

const MULTI_SLASH_ANGLES = [-30, 28, -10, 38, 0] as const;
const MULTI_SLASH_Y = [-14, 12, -4, 18, 2] as const;
const MULTI_SLASH_X = [-8, 10, -4, 8, 0] as const;
const MULTI_SLASH_STEP_MS: Readonly<Partial<Record<SkillId, number>>> = {
  wirbel: 105,
  flinkstich: 120,
  zeitklinge: 115,
  klingensturm: 90,
};

/** Gestaffelte Mehrfach-Hiebe direkt auf dem Gegner (synchron zu einzelnen Schadenszahlen). */
export function MultiStrikeFx(props: { skill: SkillId; count: number }) {
  const stepMs = MULTI_SLASH_STEP_MS[props.skill] ?? 105;
  const goldAccent = props.skill === "wirbel" || props.skill === "klingensturm";
  return (
    <div class="multi-strike-fx" data-testid={`multi-strike-${props.skill}`} aria-hidden="true">
      {Array.from({ length: props.count }, (_, idx) => {
        const angle = MULTI_SLASH_ANGLES[idx % MULTI_SLASH_ANGLES.length] ?? 0;
        const dy = MULTI_SLASH_Y[idx % MULTI_SLASH_Y.length] ?? 0;
        const dx = MULTI_SLASH_X[idx % MULTI_SLASH_X.length] ?? 0;
        const mainColor = idx % 2 === 0 ? "#4cc9f0" : goldAccent ? "#ffd43b" : "#f8fafc";
        return (
          <svg
            key={idx}
            class="multi-slash-arc"
            data-testid="multi-slash-hit"
            viewBox="0 0 112 72"
            style={{
              "--slash-rot": `${angle}deg`,
              "--slash-x": `${dx}px`,
              "--slash-y": `${dy}px`,
              animationDelay: `${idx * stepMs}ms`,
            }}
          >
            <path
              d="M10 46 Q56 12 102 36 Q58 28 10 46 Z"
              fill={mainColor}
              stroke="#2a2118"
              stroke-width="3.2"
              stroke-linejoin="round"
            />
            <path d="M22 36 Q58 18 96 34" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round" />
            <circle cx="96" cy="34" r="5" fill="#fff9db" stroke="#2a2118" stroke-width="2" />
          </svg>
        );
      })}
    </div>
  );
}

/** Ziel-Anker je Kampffähigkeit (alle aktiven Kampffähigkeiten T1–T5 sowie Wiederbelebungs-FX). */
export const SKILL_FX_TARGET: Readonly<Partial<Record<SkillId, SkillFxTarget>>> = {
  charge: "foe",
  breath: "hero",
  spurt: "hero",
  standfest: "hero",
  wirbel: "hero",
  lichtfunke: "foe",
  mutsprung: "hero",
  felsblick: "foe",
  ruhepol: "hero",
  scharfblick: "foe",
  donnerschlag: "foe",
  giftklinge: "foe",
  kampfrausch: "hero",
  dornenschild: "hero",
  blutdurst: "foe",
  notfunke: "hero",
  schleichen: "hero",
  sternenkomet: "foe",
  schattenzwilling: "hero",
  titanenbollwerk: "hero",
  phoenixherz: "hero",
  lebensquell: "hero",
  wuchthieb: "foe",
  flinkstich: "foe",
  spaltklinge: "foe",
  klingensturm: "hero",
  schildstoss: "foe",
  kraftwelle: "foe",
  erdbeben: "foe",
  schattenhieb: "foe",
  frostpanzer: "hero",
  seelenfeuer: "hero",
  berserkerzorn: "hero",
  zeitklinge: "foe",
  aegislicht: "hero",
  weltenbaum: "hero",
  wachschild: "hero",
  kraftschub: "hero",
  heilnebel: "hero",
  brechhieb: "foe",
  spiegelwall: "hero",
  sonnensturm: "foe",
};

/**
 * Erkennt frisch ausgelöste Fähigkeiten rein über Zustandsübergänge (Cooldown 0 → >0 bzw. Notfunke-Auslösung),
 * ohne die deterministische Kampfmathematik oder RNG-Folge anzutasten.
 */
export function detectCastSkills(
  prev: FightState,
  next: FightState,
  slots: readonly (SkillId | null)[],
): SkillId[] {
  const fired: SkillId[] = [];
  let chargeFired = false;
  const push = (id: SkillId) => {
    if (id === "charge") {
      if (chargeFired) {
        return;
      }
      chargeFired = true;
    }
    fired.push(id);
  };
  if (next.kit === undefined) {
    // Ansturm aus dem Lauf heraus löst die Schlag-Animation am Gegner erst beim Aufprall aus.
    if (prev.cd1 === 0 && next.cd1 > 0 && prev.phase === "fight") {
      push("charge");
    }
    if (prev.charge && !next.charge && next.foeHp < prev.foeHp) {
      push("charge");
    }
    if (prev.cd2 === 0 && next.cd2 > 0) {
      push("breath");
    }
    return fired;
  }
  const prevCd = prev.kit?.cd;
  const nextCd = next.kit.cd;
  for (let i = 0; i < slots.length; i += 1) {
    const id = slots[i];
    if (!id) {
      continue;
    }
    const before = prevCd?.[i] ?? 0;
    const after = nextCd[i] ?? 0;
    if (before === 0 && after > 0) {
      if (id === "charge" && next.charge) {
        continue;
      }
      push(id);
    }
  }
  if (prev.charge && !next.charge && next.foeHp < prev.foeHp) {
    push("charge");
  }
  if (prev.kit?.spark === true && next.kit?.spark === false) {
    push("notfunke");
  }
  if (prev.kit?.phoenixReady !== false && next.kit?.phoenixReady === false) {
    push("phoenixherz");
  }
  if (prev.kit?.sneakUsed !== true && next.kit?.sneakUsed === true) {
    push("schleichen");
  }
  return fired;
}

/** Individuelle Einmal-Animation je ausgelöster Fähigkeit auf Held oder Gegner. */
export function SkillCastFx(props: { skill: SkillId }) {
  const { skill } = props;
  return (
    <span class={`skill-fx is-${skill}`} data-testid={`skill-fx-${skill}`} aria-hidden="true">
      {renderSkillSvg(skill)}
    </span>
  );
}

function renderSkillSvg(skill: SkillId) {
  switch (skill) {
    case "charge":
      return (
        <svg viewBox="0 0 96 96">
          <path d="M8 32h34M4 48h40M10 64h30" stroke="#ffe066" stroke-width="5" stroke-linecap="round" />
          <path d="M36 12 Q88 26 78 82 Q62 46 36 12 Z" fill="#ffd43b" stroke="#2a2118" stroke-width="3.5" stroke-linejoin="round" />
          <path d="M52 24 L82 44 M46 54 L76 72" stroke="#fff9db" stroke-width="3.5" stroke-linecap="round" />
        </svg>
      );
    case "breath":
      return (
        <svg viewBox="0 0 96 96">
          <circle cx="48" cy="54" r="30" fill="rgba(116, 196, 89, 0.25)" stroke="#52b788" stroke-width="3" stroke-dasharray="7 6" />
          <path d="M34 62c-7-5-9-11-5-15 3-3 6 0 6 3 0-3 3-6 6-3 4 4 2 10-7 15z" fill="#e23b3b" stroke="#2a2118" stroke-width="2.5" />
          <path d="M62 46c-6-4-7-9-4-12 2-2 5 0 5 2 0-2 3-4 5-2 3 3 2 8-6 12z" fill="#ff758f" stroke="#2a2118" stroke-width="2.2" />
          <path d="M48 26v14M41 33h14" stroke="#52b788" stroke-width="4" stroke-linecap="round" />
        </svg>
      );
    case "spurt":
      return (
        <svg viewBox="0 0 110 72">
          <path d="M6 18 Q42 12 88 20" fill="none" stroke="#4cc9f0" stroke-width="5" stroke-linecap="round" />
          <path d="M16 36 Q56 30 104 36" fill="none" stroke="#caf0f8" stroke-width="6" stroke-linecap="round" />
          <path d="M8 54 Q46 48 92 54" fill="none" stroke="#4895ef" stroke-width="4.5" stroke-linecap="round" />
          <path d="M84 26 L104 36 L84 46" fill="none" stroke="#2a2118" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      );
    case "standfest":
      return (
        <svg viewBox="0 0 104 104">
          <circle cx="52" cy="52" r="42" fill="rgba(92, 168, 240, 0.28)" stroke="#f6c438" stroke-width="5" />
          <circle cx="52" cy="52" r="34" fill="none" stroke="#fff8e8" stroke-width="3" stroke-dasharray="10 7" />
          <path d="M52 18 L72 26 V50 C72 66 62 76 52 82 C42 76 32 66 32 50 V26 Z" fill="rgba(246, 196, 56, 0.35)" stroke="#2a2118" stroke-width="3" />
        </svg>
      );
    case "wirbel":
      return (
        <svg viewBox="0 0 144 144">
          <circle cx="72" cy="72" r="54" fill="none" stroke="rgba(76, 201, 240, 0.45)" stroke-width="5" stroke-dasharray="28 18" stroke-linecap="round" />
          <path d="M22 52 A56 56 0 0 1 88 18 A62 62 0 0 0 32 58 Z" fill="#4cc9f0" stroke="#2a2118" stroke-width="2.6" stroke-linejoin="round" />
          <path d="M122 92 A56 56 0 0 1 56 126 A62 62 0 0 0 112 86 Z" fill="#ffd43b" stroke="#2a2118" stroke-width="2.6" stroke-linejoin="round" />
          <path d="M92 22 A56 56 0 0 1 126 88 A62 62 0 0 0 86 32 Z" fill="#e9f1f7" stroke="#2a2118" stroke-width="2.4" stroke-linejoin="round" />
          <path d="M52 122 A56 56 0 0 1 18 56 A62 62 0 0 0 58 112 Z" fill="#ffe066" stroke="#2a2118" stroke-width="2.4" stroke-linejoin="round" />
          <path d="M30 42 A50 50 0 0 1 68 22 M114 102 A50 50 0 0 1 76 122" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" />
        </svg>
      );
    case "lichtfunke":
      return (
        <svg viewBox="0 0 88 128">
          <polygon points="30,0 58,0 74,116 14,116" fill="rgba(255, 224, 102, 0.55)" />
          <polygon points="38,0 50,0 58,116 30,116" fill="#fff9db" />
          <path d="M44 74 L51 90 L68 96 L51 102 L44 118 L37 102 L20 96 L37 90 Z" fill="#ffd43b" stroke="#2a2118" stroke-width="3" stroke-linejoin="round" />
        </svg>
      );
    case "mutsprung":
      return (
        <svg viewBox="0 0 180 120">
          <g class="leap-trail">
            <path
              d="M22 86 Q76 4 126 88"
              fill="none"
              stroke="#ff9f1c"
              stroke-width="11"
              stroke-linecap="round"
              opacity="0.48"
            />
            <path
              d="M24 85 Q76 6 126 88"
              fill="none"
              stroke="#ffd43b"
              stroke-width="5.5"
              stroke-linecap="round"
              stroke-dasharray="14 8"
            />
            <path
              d="M112 72 L128 91 L107 90"
              fill="none"
              stroke="#2a2118"
              stroke-width="3.6"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </g>
          <g class="leap-impact">
            <ellipse cx="126" cy="96" rx="42" ry="13" fill="rgba(255, 195, 25, 0.34)" stroke="#ff9f1c" stroke-width="4" />
            <ellipse cx="126" cy="96" rx="24" ry="7.5" fill="rgba(255, 243, 191, 0.55)" stroke="#ffd43b" stroke-width="3.2" />
            <path
              d="M126 92 L92 78 M126 92 L106 62 M126 92 L126 54 M126 92 L148 64 M126 92 L162 80"
              stroke="#ffe066"
              stroke-width="4"
              stroke-linecap="round"
            />
            <path
              d="M100 96 L84 103 M114 102 L106 111 M138 102 L148 111 M150 95 L168 102"
              stroke="#2a2118"
              stroke-width="3.2"
              stroke-linecap="round"
            />
            <polygon points="88,74 96,68 94,78" fill="#d97706" stroke="#2a2118" stroke-width="2" />
            <polygon points="164,75 156,69 158,79" fill="#d97706" stroke="#2a2118" stroke-width="2" />
          </g>
        </svg>
      );
    case "felsblick":
      return (
        <svg viewBox="0 0 96 96">
          <polygon points="48,12 78,30 78,66 48,84 18,66 18,30" fill="rgba(148, 163, 184, 0.35)" stroke="#475569" stroke-width="4.5" stroke-linejoin="round" />
          <path d="M30 48 Q48 30 66 48 Q48 66 30 48 Z" fill="#f8fafc" stroke="#2a2118" stroke-width="3.5" />
          <circle cx="48" cy="48" r="8" fill="#64748b" stroke="#2a2118" stroke-width="2.5" />
          <path d="M22 24 L34 32 M74 24 L62 32 M22 72 L34 64 M74 72 L62 64" stroke="#334155" stroke-width="3.5" stroke-linecap="round" />
        </svg>
      );
    case "ruhepol":
      return (
        <svg viewBox="0 0 104 104">
          <circle cx="52" cy="56" r="36" fill="rgba(72, 191, 227, 0.22)" stroke="#38bdf8" stroke-width="4" />
          <circle cx="52" cy="56" r="24" fill="rgba(167, 243, 208, 0.3)" stroke="#2dd4bf" stroke-width="3.5" />
          <path d="M52 24 C60 36 60 48 52 56 C44 48 44 36 52 24 Z" fill="#5eead4" stroke="#2a2118" stroke-width="2.5" />
          <path d="M32 42 C42 42 50 48 52 56 C42 56 34 50 32 42 Z" fill="#99f6e4" stroke="#2a2118" stroke-width="2.5" />
          <path d="M72 42 C62 42 54 48 52 56 C62 56 70 50 72 42 Z" fill="#99f6e4" stroke="#2a2118" stroke-width="2.5" />
        </svg>
      );
    case "scharfblick":
      return (
        <svg viewBox="0 0 96 96">
          <circle cx="48" cy="48" r="30" fill="none" stroke="#f59e0b" stroke-width="4.5" />
          <circle cx="48" cy="48" r="14" fill="rgba(255, 224, 102, 0.35)" stroke="#2a2118" stroke-width="2.5" />
          <path d="M48 6 V24 M48 72 V90 M6 48 H24 M72 48 H90" stroke="#2a2118" stroke-width="4.5" stroke-linecap="round" />
          <circle cx="48" cy="48" r="4.5" fill="#ef4444" />
        </svg>
      );
    case "donnerschlag":
      return (
        <svg viewBox="0 0 88 128">
          <path d="M54 2 L24 58 H46 L30 120 L70 52 H48 Z" fill="#ffe066" stroke="#2a2118" stroke-width="4" stroke-linejoin="round" />
          <path d="M48 16 L33 50 H48 L40 94" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round" />
          <circle cx="22" cy="96" r="6" fill="#38bdf8" stroke="#2a2118" stroke-width="2.5" />
          <circle cx="68" cy="92" r="5" fill="#38bdf8" stroke="#2a2118" stroke-width="2.5" />
        </svg>
      );
    case "giftklinge":
      return (
        <svg viewBox="0 0 96 96">
          <path d="M14 20 Q48 44 82 78" fill="none" stroke="#22c55e" stroke-width="9" stroke-linecap="round" />
          <path d="M82 20 Q48 44 14 78" fill="none" stroke="#16a34a" stroke-width="7" stroke-linecap="round" />
          <path d="M18 22 Q48 44 78 74 M78 22 Q48 44 18 74" fill="none" stroke="#bbf7d0" stroke-width="3" stroke-linecap="round" />
          <circle cx="26" cy="68" r="7" fill="#4ade80" stroke="#14532d" stroke-width="2.5" />
          <circle cx="70" cy="64" r="6" fill="#4ade80" stroke="#14532d" stroke-width="2.5" />
          <circle cx="50" cy="24" r="5.5" fill="#86efac" stroke="#14532d" stroke-width="2" />
        </svg>
      );
    case "kampfrausch":
      return (
        <svg viewBox="0 0 104 104">
          <path d="M22 86 C14 58 26 36 38 22 C36 38 46 42 52 14 C64 34 74 36 72 24 C86 42 90 64 82 86 Z" fill="rgba(239, 68, 68, 0.65)" stroke="#7f1d1d" stroke-width="3.5" stroke-linejoin="round" />
          <path d="M34 86 C30 66 38 52 52 36 C66 52 74 66 70 86 Z" fill="#fb923c" />
          <path d="M42 86 C42 72 46 62 52 54 C58 62 62 72 62 86 Z" fill="#fef08a" />
        </svg>
      );
    case "dornenschild":
      return (
        <svg viewBox="0 0 108 108">
          <circle cx="54" cy="54" r="34" fill="rgba(34, 197, 94, 0.22)" stroke="#15803d" stroke-width="4.5" />
          <path d="M54 6 L61 24 L47 24 Z M54 102 L61 84 L47 84 Z M6 54 L24 47 L24 61 Z M102 54 L84 47 L84 61 Z M20 20 L35 28 L28 35 Z M88 20 L80 35 L73 28 Z M20 88 L28 73 L35 80 Z M88 88 L73 80 L80 73 Z" fill="#facc15" stroke="#2a2118" stroke-width="2.5" stroke-linejoin="round" />
        </svg>
      );
    case "blutdurst":
      return (
        <svg viewBox="0 0 112 88">
          <path d="M92 44 C70 18 42 18 14 44" fill="none" stroke="#dc2626" stroke-width="7" stroke-linecap="round" />
          <path d="M92 44 C70 70 42 70 14 44" fill="none" stroke="#991b1b" stroke-width="5" stroke-linecap="round" />
          <circle cx="84" cy="44" r="11" fill="#ef4444" stroke="#2a2118" stroke-width="3" />
          <circle cx="52" cy="30" r="6" fill="#fca5a5" stroke="#7f1d1d" stroke-width="2" />
          <circle cx="24" cy="44" r="8" fill="#ef4444" stroke="#2a2118" stroke-width="2.5" />
        </svg>
      );
    case "notfunke":
      return (
        <svg viewBox="0 0 112 112">
          <path d="M56 6 L66 40 L102 36 L74 58 L90 92 L56 72 L22 92 L38 58 L10 36 L46 40 Z" fill="#ffd43b" stroke="#2a2118" stroke-width="3.5" stroke-linejoin="round" />
          <circle cx="56" cy="56" r="18" fill="#fff9db" stroke="#f59e0b" stroke-width="3" />
        </svg>
      );
    case "schleichen":
      return (
        <svg viewBox="0 0 104 104">
          <circle cx="52" cy="54" r="36" fill="rgba(94, 84, 120, 0.35)" stroke="#5e5478" stroke-width="3.5" stroke-dasharray="10 6" />
          <circle cx="34" cy="60" r="14" fill="rgba(166, 157, 194, 0.72)" stroke="#2a2118" stroke-width="2.5" />
          <circle cx="54" cy="48" r="18" fill="rgba(130, 118, 165, 0.78)" stroke="#2a2118" stroke-width="2.5" />
          <circle cx="70" cy="62" r="12" fill="rgba(166, 157, 194, 0.72)" stroke="#2a2118" stroke-width="2.5" />
        </svg>
      );
    case "sternenkomet":
      return (
        <svg viewBox="0 0 112 112">
          <path d="M10 12 L62 56 M24 8 L70 48 M6 26 L52 64" stroke="#f97316" stroke-width="7" stroke-linecap="round" />
          <path d="M68 38 L76 54 L94 58 L80 70 L84 88 L68 78 L52 88 L56 70 L42 58 L60 54 Z" fill="#ffe066" stroke="#2a2118" stroke-width="3" stroke-linejoin="round" />
          <circle cx="68" cy="64" r="9" fill="#fff8e8" />
        </svg>
      );
    case "schattenzwilling":
      return (
        <svg viewBox="0 0 112 112">
          <circle cx="36" cy="40" r="14" fill="rgba(124, 104, 184, 0.78)" stroke="#2a2118" stroke-width="2.8" />
          <path d="M18 86 C18 66 26 58 36 58 C46 58 54 66 54 86 Z" fill="rgba(124, 104, 184, 0.78)" stroke="#2a2118" stroke-width="2.8" />
          <circle cx="74" cy="40" r="14" fill="rgba(67, 52, 107, 0.85)" stroke="#ffe066" stroke-width="2.8" />
          <path d="M56 86 C56 66 64 58 74 58 C84 58 92 66 92 86 Z" fill="rgba(67, 52, 107, 0.85)" stroke="#ffe066" stroke-width="2.8" />
          <path d="M48 34 L62 34 M48 64 L62 64" stroke="#ffe066" stroke-width="3.5" stroke-linecap="round" />
        </svg>
      );
    case "titanenbollwerk":
      return (
        <svg viewBox="0 0 112 112">
          <path d="M56 14 L92 30 V60 Q56 98 20 60 V30 Z" fill="rgba(56, 189, 248, 0.36)" stroke="#0284c7" stroke-width="4" stroke-linejoin="round" />
          <path d="M56 26 L78 40 L56 82 L34 40 Z" fill="rgba(224, 242, 254, 0.75)" stroke="#2a2118" stroke-width="2.8" stroke-linejoin="round" />
          <path d="M56 26 V82" stroke="#ffe066" stroke-width="3" stroke-linecap="round" />
        </svg>
      );
    case "phoenixherz":
      return (
        <svg viewBox="0 0 124 124">
          <path d="M10 42 Q28 16 54 44 L46 72 Q22 64 10 42 Z M114 42 Q96 16 70 44 L78 72 Q102 64 114 42 Z" fill="#f97316" stroke="#2a2118" stroke-width="3" stroke-linejoin="round" />
          <path d="M62 98 Q34 72 44 46 Q52 28 62 46 Q72 28 80 46 Q90 72 62 98 Z" fill="#ef4444" stroke="#ffe066" stroke-width="3.2" stroke-linejoin="round" />
          <path d="M62 78 Q50 62 62 48 Q74 62 62 78 Z" fill="#fff3c4" />
        </svg>
      );
    case "lebensquell":
      return (
        <svg viewBox="0 0 96 96">
          <circle cx="48" cy="54" r="28" fill="rgba(56, 189, 248, 0.24)" stroke="#38bdf8" stroke-width="3.5" />
          <path d="M48 18 Q64 40 60 56 Q56 68 48 68 Q40 68 36 56 Q32 40 48 18 Z" fill="#38bdf8" stroke="#2a2118" stroke-width="2.8" />
          <path d="M48 38 V54 M40 46 H56" stroke="#fff8e8" stroke-width="4" stroke-linecap="round" />
        </svg>
      );
    case "wuchthieb":
      return (
        <svg viewBox="0 0 104 104">
          <path d="M18 82 L46 50" stroke="#8a5228" stroke-width="7" stroke-linecap="round" />
          <polygon points="36,36 58,14 82,38 60,60" fill="#cbd5e1" stroke="#2a2118" stroke-width="3.5" stroke-linejoin="round" />
          <polygon points="62,64 76,52 72,72 90,78 68,82 58,94 60,76 42,72" fill="#ffe066" stroke="#2a2118" stroke-width="2.5" stroke-linejoin="round" />
        </svg>
      );
    case "flinkstich":
      return (
        <svg viewBox="0 0 104 104">
          <path d="M12 36 L86 24 M16 68 L90 54" stroke="#e2e8f0" stroke-width="7" stroke-linecap="round" />
          <path d="M12 36 L86 24 M16 68 L90 54" stroke="#2a2118" stroke-width="3" stroke-linecap="round" />
          <path d="M72 16 L88 24 L76 36 M76 46 L92 54 L80 66" fill="none" stroke="#f0a91a" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      );
    case "spaltklinge":
      return (
        <svg viewBox="0 0 108 108">
          <path d="M14 14 L88 86" stroke="#ef4444" stroke-width="10" stroke-linecap="round" />
          <path d="M24 14 L92 78" stroke="#f8fafc" stroke-width="5" stroke-linecap="round" />
          <path d="M88 20 L20 88" stroke="#ffe066" stroke-width="4" stroke-linecap="round" opacity="0.85" />
        </svg>
      );
    case "klingensturm":
      return (
        <svg viewBox="0 0 116 116">
          <circle cx="58" cy="58" r="40" fill="none" stroke="#60a5fa" stroke-width="6" stroke-dasharray="16 10" />
          <path d="M58 10 L66 44 L102 48 L72 68 L84 104 L58 80 L32 104 L44 68 L14 48 L50 44 Z" fill="rgba(226, 232, 240, 0.85)" stroke="#2a2118" stroke-width="3" stroke-linejoin="round" />
        </svg>
      );
    case "schildstoss":
      return (
        <svg viewBox="0 0 104 104">
          <path d="M44 18 L74 30 V56 Q44 86 14 56 V30 Z" fill="#60a5fa" stroke="#2a2118" stroke-width="3.5" stroke-linejoin="round" />
          <path d="M62 52 H96 M82 38 L96 52 L82 66" fill="none" stroke="#ffe066" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      );
    case "kraftwelle":
      return (
        <svg viewBox="0 0 108 108">
          <circle cx="54" cy="54" r="18" fill="rgba(52, 211, 153, 0.72)" stroke="#059669" stroke-width="3.5" />
          <circle cx="54" cy="54" r="34" fill="none" stroke="#10b981" stroke-width="5" stroke-dasharray="12 7" />
          <circle cx="54" cy="54" r="46" fill="none" stroke="#fde047" stroke-width="3.2" />
          <path d="M54 38 V70 M38 54 H70" stroke="#ecfdf5" stroke-width="4.5" stroke-linecap="round" />
        </svg>
      );
    case "erdbeben":
      return (
        <svg viewBox="0 0 112 112">
          <path d="M12 88 L30 42 L44 76 L62 24 L78 72 L94 46 L102 88 Z" fill="#92400e" stroke="#2a2118" stroke-width="3.5" stroke-linejoin="round" />
          <path d="M16 94 H96" stroke="#fde047" stroke-width="5" stroke-linecap="round" />
        </svg>
      );
    case "schattenhieb":
      return (
        <svg viewBox="0 0 108 108">
          <path d="M16 84 Q48 26 94 14 Q74 58 26 92 Z" fill="#43346b" stroke="#2a2118" stroke-width="3.2" stroke-linejoin="round" />
          <path d="M22 24 L86 84" stroke="#ffe066" stroke-width="5" stroke-linecap="round" />
        </svg>
      );
    case "frostpanzer":
      return (
        <svg viewBox="0 0 112 112">
          <path d="M56 14 L88 28 V58 Q56 96 24 58 V28 Z" fill="rgba(125, 211, 252, 0.42)" stroke="#0284c7" stroke-width="4" stroke-linejoin="round" />
          <path d="M56 26 V80 M32 42 L80 66 M80 42 L32 66" stroke="#fff" stroke-width="4" stroke-linecap="round" />
        </svg>
      );
    case "seelenfeuer":
      return (
        <svg viewBox="0 0 112 112">
          <path d="M56 12 Q86 44 76 74 Q64 96 56 96 Q48 96 36 74 Q26 44 56 12 Z" fill="rgba(168, 85, 247, 0.8)" stroke="#2a2118" stroke-width="3" stroke-linejoin="round" />
          <path d="M56 36 Q70 54 64 74 Q56 84 48 74 Q42 54 56 36 Z" fill="#fde047" />
        </svg>
      );
    case "berserkerzorn":
      return (
        <svg viewBox="0 0 116 116">
          <circle cx="58" cy="58" r="42" fill="rgba(220, 38, 38, 0.28)" stroke="#dc2626" stroke-width="5" />
          <path d="M30 22 L48 48 M86 22 L68 48 M22 58 H42 M74 58 H94" stroke="#fde047" stroke-width="6" stroke-linecap="round" />
        </svg>
      );
    case "zeitklinge":
      return (
        <svg viewBox="0 0 112 112">
          <circle cx="56" cy="56" r="36" fill="rgba(254, 243, 199, 0.55)" stroke="#0284c7" stroke-width="4" />
          <path d="M56 30 V56 L76 66" stroke="#2a2118" stroke-width="4.5" stroke-linecap="round" />
          <path d="M20 88 L94 18" stroke="#38bdf8" stroke-width="7" stroke-linecap="round" />
        </svg>
      );
    case "aegislicht":
      return (
        <svg viewBox="0 0 118 118">
          <path d="M59 14 L92 28 V60 Q59 98 26 60 V28 Z" fill="rgba(253, 224, 71, 0.48)" stroke="#ca8a04" stroke-width="4" stroke-linejoin="round" />
          <path d="M59 28 V82 M36 52 H82" stroke="#fff8e8" stroke-width="6" stroke-linecap="round" />
        </svg>
      );
    case "weltenbaum":
      return (
        <svg viewBox="0 0 120 120">
          <path d="M52 98 V56 H68 V98 Z" fill="#92400e" stroke="#2a2118" stroke-width="3" />
          <circle cx="60" cy="40" r="24" fill="rgba(34, 197, 94, 0.78)" stroke="#15803d" stroke-width="3.5" />
          <circle cx="36" cy="52" r="16" fill="rgba(74, 222, 128, 0.82)" stroke="#15803d" stroke-width="3" />
          <circle cx="84" cy="52" r="16" fill="rgba(74, 222, 128, 0.82)" stroke="#15803d" stroke-width="3" />
        </svg>
      );
    case "wachschild":
      return (
        <svg viewBox="0 0 108 108">
          <path d="M54 14 L88 28 V58 Q54 94 20 58 V28 Z" fill="rgba(96, 165, 250, 0.45)" stroke="#2a2118" stroke-width="3.2" stroke-linejoin="round" />
          <circle cx="54" cy="50" r="14" fill="#fef08a" stroke="#2a2118" stroke-width="2.6" />
          <path d="M54 24 V34 M54 66 V76 M28 50 H38 M70 50 H80" stroke="#fff8e8" stroke-width="3.5" stroke-linecap="round" />
        </svg>
      );
    case "kraftschub":
      return (
        <svg viewBox="0 0 112 112">
          <path d="M24 84 L56 52 L88 84" fill="none" stroke="#f97316" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" />
          <path d="M20 54 L56 18 L92 54" fill="none" stroke="#ef4444" stroke-width="10" stroke-linecap="round" stroke-linejoin="round" />
          <path d="M20 54 L56 18 L92 54" fill="none" stroke="#ffe066" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      );
    case "heilnebel":
      return (
        <svg viewBox="0 0 112 112">
          <circle cx="38" cy="64" r="20" fill="rgba(153, 246, 228, 0.7)" stroke="#0f766e" stroke-width="2.6" />
          <circle cx="74" cy="66" r="20" fill="rgba(153, 246, 228, 0.7)" stroke="#0f766e" stroke-width="2.6" />
          <circle cx="56" cy="48" r="24" fill="rgba(94, 234, 212, 0.78)" stroke="#0f766e" stroke-width="2.8" />
          <path d="M56 36 V62 M43 49 H69" stroke="#fff8e8" stroke-width="5" stroke-linecap="round" />
        </svg>
      );
    case "brechhieb":
      return (
        <svg viewBox="0 0 112 112">
          <path d="M24 88 L48 64 L62 84 H20 Z" fill="#94a3b8" stroke="#2a2118" stroke-width="2.8" stroke-linejoin="round" />
          <path d="M88 88 L64 64 L54 84 H92 Z" fill="#64748b" stroke="#2a2118" stroke-width="2.8" stroke-linejoin="round" />
          <path d="M26 20 L78 68" stroke="#ef4444" stroke-width="9" stroke-linecap="round" />
          <path d="M62 18 L88 42 L70 54 L48 34 Z" fill="#f59e0b" stroke="#2a2118" stroke-width="3" stroke-linejoin="round" />
        </svg>
      );
    case "spiegelwall":
      return (
        <svg viewBox="0 0 112 112">
          <polygon points="56,14 86,34 86,78 56,98 26,78 26,34" fill="rgba(186, 230, 253, 0.55)" stroke="#0284c7" stroke-width="3.5" stroke-linejoin="round" />
          <polygon points="56,28 74,40 74,72 56,84 38,72 38,40" fill="rgba(224, 242, 254, 0.75)" stroke="#fff8e8" stroke-width="2.4" stroke-linejoin="round" />
          <path d="M12 42 L48 56 L14 72" fill="none" stroke="#f59e0b" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      );
    case "sonnensturm":
      return (
        <svg viewBox="0 0 116 116">
          <circle cx="58" cy="58" r="22" fill="#fde047" stroke="#2a2118" stroke-width="3" />
          <path d="M58 10 V28 M58 88 V106 M10 58 H28 M88 58 H106 M22 22 L36 36 M80 80 L94 94 M94 22 L80 36 M36 80 L22 94" stroke="#f97316" stroke-width="6" stroke-linecap="round" />
          <circle cx="58" cy="58" r="10" fill="#fff8e8" />
        </svg>
      );
    default:
      return null;
  }
}

/** Dauerhafte Buff-Auren am Helden, solange der jeweilige Skill aktiv läuft. */
export function HeroSkillAuras(props: { kit?: SkillClock }) {
  const kit = props.kit;
  if (!kit) {
    return null;
  }
  return (
    <>
      {kit.standfest > 0 ? <i class="skill-aura is-standfest" aria-hidden="true" /> : null}
      {(kit.sneakBuff ?? 0) > 0 ? <i class="skill-aura is-schleichen" aria-hidden="true" /> : null}
      {(kit.dornenschild ?? 0) > 0 ? <i class="skill-aura is-dornenschild" aria-hidden="true" /> : null}
      {(kit.kampfrausch ?? 0) > 0 ? <i class="skill-aura is-kampfrausch" aria-hidden="true" /> : null}
      {(kit.blutdurst ?? 0) > 0 ? <i class="skill-aura is-blutdurst" aria-hidden="true" /> : null}
      {kit.mutsprung > 0 ? <i class="skill-aura is-mutsprung" aria-hidden="true" /> : null}
      {kit.spurt || (kit.spurtFight ?? 0) > 0 ? <i class="skill-aura is-spurt" aria-hidden="true" /> : null}
      {(kit.flink ?? 0) > 0 ? <i class="skill-aura is-flinkstich" aria-hidden="true" /> : null}
      {(kit.klingenDodge ?? 0) > 0 ? <i class="skill-aura is-klingensturm" aria-hidden="true" /> : null}
      {(kit.schattenDodge ?? 0) > 0 ? <i class="skill-aura is-schattenhieb" aria-hidden="true" /> : null}
      {(kit.lichtSchildHp ?? 0) > 0 ? <i class="skill-aura is-lichtfunke" aria-hidden="true" /> : null}
      {(kit.notfunkeDr ?? 0) > 0 ? <i class="skill-aura is-notfunke" aria-hidden="true" /> : null}
      {(kit.zwilling ?? 0) > 0 ? <i class="skill-aura is-schattenzwilling" aria-hidden="true" /> : null}
      {(kit.bollwerkHp ?? 0) > 0 ? <i class="skill-aura is-titanenbollwerk" aria-hidden="true" /> : null}
      {(kit.regenTicks ?? 0) > 0 ? <i class="skill-aura is-lebensquell" aria-hidden="true" /> : null}
      {(kit.ruheRegenTicks ?? 0) > 0 ? <i class="skill-aura is-ruhepol" aria-hidden="true" /> : null}
      {(kit.frostpanzer ?? 0) > 0 ? <i class="skill-aura is-frostpanzer" aria-hidden="true" /> : null}
      {(kit.seelenfeuer ?? 0) > 0 ? <i class="skill-aura is-seelenfeuer" aria-hidden="true" /> : null}
      {(kit.berserker ?? 0) > 0 ? <i class="skill-aura is-berserkerzorn" aria-hidden="true" /> : null}
      {(kit.aegis ?? 0) > 0 ? <i class="skill-aura is-aegislicht" aria-hidden="true" /> : null}
      {(kit.weltenDef ?? 0) > 0 ? <i class="skill-aura is-weltenbaum" aria-hidden="true" /> : null}
      {(kit.kraftschub ?? 0) > 0 ? <i class="skill-aura is-kraftschub" aria-hidden="true" /> : null}
      {(kit.nebelTicks ?? 0) > 0 ? <i class="skill-aura is-heilnebel" aria-hidden="true" /> : null}
      {(kit.spiegelwall ?? 0) > 0 ? <i class="skill-aura is-spiegelwall" aria-hidden="true" /> : null}
    </>
  );
}

/** Dauerhafte Debuff-Auren am Gegner (Giftklinge, Scharfblick, Felsblick, Sternen-Komet, Schildstoß). */
export function FoeSkillAuras(props: { kit?: SkillClock }) {
  const kit = props.kit;
  if (!kit) {
    return null;
  }
  return (
    <>
      {(kit.giftTicks ?? 0) > 0 ? (
        <span class="foe-aura is-giftklinge" aria-hidden="true">
          <i class="b1" />
          <i class="b2" />
          <i class="b3" />
        </span>
      ) : null}
      {(kit.scharfblick ?? 0) > 0 ? (
        <svg class="foe-aura is-scharfblick" viewBox="0 0 64 64" aria-hidden="true">
          <circle cx="32" cy="32" r="22" fill="none" stroke="#f59e0b" stroke-width="3" stroke-dasharray="6 5" />
          <path d="M32 4 V14 M32 50 V60 M4 32 H14 M50 32 H60" stroke="#f59e0b" stroke-width="3" stroke-linecap="round" />
        </svg>
      ) : null}
      {(kit.kometDebuff ?? 0) > 0 ? (
        <svg class="foe-aura is-sternenkomet" viewBox="0 0 64 64" aria-hidden="true">
          <polygon points="32,6 38,24 56,24 41,35 47,54 32,42 17,54 23,35 8,24 26,24" fill="rgba(249, 115, 22, 0.28)" stroke="#f97316" stroke-width="2.5" stroke-linejoin="round" />
        </svg>
      ) : null}
      {(kit.schildWeak ?? 0) > 0 ? <i class="foe-aura is-schildstoss" aria-hidden="true" /> : null}
      {(kit.brechDebuff ?? 0) > 0 ? <i class="foe-aura is-brechhieb" aria-hidden="true" /> : null}
      {(kit.frostpanzer ?? 0) > 0 ? <i class="foe-aura is-frostslow" aria-hidden="true" /> : null}
      {kit.miss ? <i class="foe-aura is-felsblick" aria-hidden="true" /> : null}
    </>
  );
}

/** Warn-Plakette über dem Boss während des 1,0s-Ausholens vor einer Fähigkeit. */
export function BossTelegraphBadge(props: { skill: BossSkillId }) {
  const meta = BOSS_SKILL_META[props.skill];
  return (
    <span
      class={`boss-telegraph is-${props.skill}`}
      data-testid="boss-telegraph"
      data-boss-skill={props.skill}
      style={{ "--boss-tint": meta.tint }}
      aria-hidden="true"
    >
      <em class="boss-telegraph-dot" />
      {meta.label}
    </span>
  );
}

/** Sichtbare aktive Boss-Auren (Panzerhaut-Schild und Kriegsruf-Wut). */
export function BossBuffAuras(props: { state: FightState }) {
  const { state } = props;
  if (state.index !== (state.totalWaves ?? 9) || state.phase !== "fight") {
    return null;
  }
  const hasShield = state.tick < (state.bossShieldUntil ?? 0);
  const hasFury = state.tick < (state.bossFuryUntil ?? 0);
  if (!hasShield && !hasFury) {
    return null;
  }
  return (
    <>
      {hasShield ? <i class="boss-aura is-shield" data-testid="boss-aura-shield" aria-hidden="true" /> : null}
      {hasFury ? <i class="boss-aura is-fury" data-testid="boss-aura-fury" aria-hidden="true" /> : null}
    </>
  );
}

/** Bilderbuch-SVG-Effekte für alle 6 Miniboss- und Gebietsboss-Fähigkeiten. */
export function BossSkillFx(props: { skill: BossSkillId }) {
  return (
    <span class={`boss-fx boss-${props.skill}`} data-testid={`boss-fx-${props.skill}`} aria-hidden="true">
      {bossFxSvg(props.skill)}
    </span>
  );
}

function bossFxSvg(skill: BossSkillId) {
  switch (skill) {
    case "wuchtschlag":
      return (
        <svg viewBox="0 0 88 88">
          <path
            d="M18 20 C42 10 66 28 72 64 C56 44 38 30 16 28 Z"
            fill="#e24123"
            stroke="#231a12"
            stroke-width="3"
            stroke-linejoin="round"
          />
          <polygon points="44,58 56,42 52,62 68,68 48,72 38,84 40,68 22,64" fill="#ffd43b" stroke="#231a12" stroke-width="2.5" stroke-linejoin="round" />
        </svg>
      );
    case "panzerhaut":
      return (
        <svg viewBox="0 0 88 88">
          <path
            d="M44 10 L72 22 V46 C72 63 58 74 44 80 C30 74 16 63 16 46 V22 Z"
            fill="rgba(90, 118, 145, 0.34)"
            stroke="#231a12"
            stroke-width="3.5"
            stroke-linejoin="round"
          />
          <path
            d="M44 18 L64 27 V46 C64 58 54 66 44 71 C34 66 24 58 24 46 V27 Z"
            fill="none"
            stroke="#94b8d8"
            stroke-width="3"
            stroke-linejoin="round"
          />
        </svg>
      );
    case "heilschub":
      return (
        <svg viewBox="0 0 88 88">
          <circle cx="44" cy="48" r="24" fill="rgba(47, 158, 68, 0.22)" stroke="#2f9e44" stroke-width="3" />
          <path
            d="M38 22 H50 V38 H66 V50 H50 V66 H38 V50 H22 V38 H38 Z"
            fill="#69db7c"
            stroke="#231a12"
            stroke-width="2.8"
            stroke-linejoin="round"
          />
        </svg>
      );
    case "sturmhieb":
      return (
        <svg viewBox="0 0 88 88">
          <path d="M16 26 C38 14 66 22 76 44" fill="none" stroke="#0e8ca8" stroke-width="7" stroke-linecap="round" />
          <path d="M14 54 C36 40 62 46 74 68" fill="none" stroke="#66d9e8" stroke-width="6" stroke-linecap="round" />
          <path d="M24 22 L70 66 M70 22 L24 66" stroke="#231a12" stroke-width="2.5" stroke-linecap="round" opacity="0.7" />
        </svg>
      );
    case "kriegsruf":
      return (
        <svg viewBox="0 0 88 88">
          <circle cx="44" cy="44" r="18" fill="none" stroke="#c92a2a" stroke-width="4" />
          <circle cx="44" cy="44" r="30" fill="none" stroke="#ff6b6b" stroke-width="3.5" stroke-dasharray="10 6" />
          <polygon points="44,10 50,24 38,24" fill="#ff8787" stroke="#231a12" stroke-width="2" />
          <polygon points="10,44 24,38 24,50" fill="#ff8787" stroke="#231a12" stroke-width="2" />
        </svg>
      );
    case "dornenwelle":
      return (
        <svg viewBox="0 0 88 88">
          <ellipse cx="44" cy="64" rx="34" ry="12" fill="rgba(121, 80, 242, 0.25)" stroke="#7950f2" stroke-width="3.5" />
          <polygon points="22,62 28,36 34,62" fill="#b197fc" stroke="#231a12" stroke-width="2.5" stroke-linejoin="round" />
          <polygon points="38,60 44,24 50,60" fill="#9775fa" stroke="#231a12" stroke-width="2.5" stroke-linejoin="round" />
          <polygon points="54,62 60,36 66,62" fill="#b197fc" stroke="#231a12" stroke-width="2.5" stroke-linejoin="round" />
        </svg>
      );
    case "wurzelbeben":
      return (
        <svg viewBox="0 0 88 88">
          <path d="M12 72 Q26 42 30 22 L42 72 Z" fill="#5c3a1e" stroke="#231a12" stroke-width="3" />
          <path d="M36 74 Q48 26 54 12 L64 74 Z" fill="#7d502d" stroke="#231a12" stroke-width="3" />
          <path d="M56 72 Q68 46 74 30 L80 72 Z" fill="#4c8c3a" stroke="#231a12" stroke-width="3" />
        </svg>
      );
    case "moosbollwerk":
      return (
        <svg viewBox="0 0 88 88">
          <path d="M44 10 L74 22 V48 C74 64 58 75 44 80 C30 75 14 64 14 48 V22 Z" fill="rgba(76, 140, 58, 0.35)" stroke="#231a12" stroke-width="3.5" />
          <circle cx="32" cy="42" r="8" fill="#66b54e" stroke="#231a12" stroke-width="2" />
          <circle cx="56" cy="50" r="9" fill="#4c8c3a" stroke="#231a12" stroke-width="2" />
        </svg>
      );
    case "flutwelle":
      return (
        <svg viewBox="0 0 88 88">
          <path d="M6 68 Q34 18 68 34 Q54 44 76 68 Z" fill="#228be6" stroke="#231a12" stroke-width="3.2" />
          <path d="M16 56 Q38 30 62 42" fill="none" stroke="#e7f5ff" stroke-width="4" stroke-linecap="round" />
        </svg>
      );
    case "tintenwolke":
      return (
        <svg viewBox="0 0 88 88">
          <circle cx="32" cy="48" r="18" fill="rgba(43, 36, 66, 0.85)" stroke="#181229" stroke-width="3" />
          <circle cx="54" cy="40" r="20" fill="rgba(59, 49, 92, 0.85)" stroke="#181229" stroke-width="3" />
          <circle cx="44" cy="60" r="16" fill="rgba(43, 36, 66, 0.9)" stroke="#181229" stroke-width="3" />
        </svg>
      );
    case "donnersturz":
      return (
        <svg viewBox="0 0 88 88">
          <polygon points="44,6 24,42 40,42 26,80 62,36 44,36" fill="#ffd43b" stroke="#231a12" stroke-width="3" stroke-linejoin="round" />
          <polygon points="68,14 54,44 66,44 54,74 78,40 66,40" fill="#74c0fc" stroke="#231a12" stroke-width="2.5" stroke-linejoin="round" />
        </svg>
      );
    case "sturmboe":
      return (
        <svg viewBox="0 0 88 88">
          <path d="M80 28 C54 14 26 24 10 38" fill="none" stroke="#3bc9db" stroke-width="7" stroke-linecap="round" />
          <path d="M80 54 C52 40 24 48 8 64" fill="none" stroke="#a5f3fc" stroke-width="6" stroke-linecap="round" />
        </svg>
      );
    case "giftschwall":
      return (
        <svg viewBox="0 0 88 88">
          <path d="M72 24 C46 18 28 38 18 68" fill="none" stroke="#82c91e" stroke-width="7" stroke-linecap="round" />
          <circle cx="22" cy="68" r="12" fill="#94d82d" stroke="#231a12" stroke-width="3" />
          <circle cx="44" cy="42" r="7" fill="#bef264" stroke="#231a12" stroke-width="2.5" />
        </svg>
      );
    case "wutnachwuchs":
      return (
        <svg viewBox="0 0 88 88">
          <circle cx="44" cy="44" r="28" fill="rgba(224, 49, 49, 0.25)" stroke="#e03131" stroke-width="4" />
          <polygon points="24,56 32,20 42,46 54,16 64,56" fill="#a9e34b" stroke="#231a12" stroke-width="3" stroke-linejoin="round" />
        </svg>
      );
    case "magmaschlag":
      return (
        <svg viewBox="0 0 88 88">
          <circle cx="44" cy="44" r="30" fill="rgba(217, 91, 56, 0.34)" stroke="#ffb833" stroke-width="4" />
          <path d="M22 60 Q32 24 44 16 Q56 26 66 60 Z" fill="#ff7b29" stroke="#231a12" stroke-width="3" stroke-linejoin="round" />
          <path d="M33 58 Q44 30 55 58 Z" fill="#fff3a8" />
        </svg>
      );
    case "lavaruestung":
      return (
        <svg viewBox="0 0 88 88">
          <polygon points="44,12 72,26 66,58 44,76 22,58 16,26" fill="rgba(74, 68, 77, 0.88)" stroke="#ff7b29" stroke-width="4" stroke-linejoin="round" />
          <path d="M28 38 L44 26 L60 38 L52 60 L36 60 Z" fill="#d95b38" stroke="#ffb833" stroke-width="2.5" stroke-linejoin="round" />
        </svg>
      );
  }
}

/** Kristalliner Kälteschild des Nordstern-Umhangs rund um den Helden (ab Missionsstart und bei Bosskämpfen). */
export function FrostShieldAura(props: { active: boolean; ratio: number }) {
  if (!props.active) {
    return null;
  }
  const intensity = Math.max(0.5, Math.min(1, props.ratio));
  return (
    <span
      class="unique-frost-shield"
      data-testid="frost-shield-aura"
      aria-hidden="true"
      style={{ opacity: String(0.7 + 0.3 * intensity) }}
    >
      <svg viewBox="0 0 140 160">
        <defs>
          <radialGradient id="frostDomeGrad" cx="50%" cy="46%" r="52%">
            <stop offset="0%" stop-color="#f0fcff" stop-opacity="0.06" />
            <stop offset="68%" stop-color="#7cd6ff" stop-opacity="0.24" />
            <stop offset="92%" stop-color="#36a8f5" stop-opacity="0.52" />
            <stop offset="100%" stop-color="#1b74bd" stop-opacity="0.65" />
          </radialGradient>
        </defs>
        <ellipse cx="70" cy="84" rx="60" ry="66" fill="url(#frostDomeGrad)" />
        <polygon
          class="frost-hex-ring"
          points="70,12 118,36 130,84 114,132 70,150 26,132 10,84 22,36"
          fill="none"
          stroke="#154d76"
          stroke-width="3.2"
          stroke-linejoin="round"
        />
        <polygon
          points="70,16 115,39 126,84 111,129 70,146 29,129 14,84 25,39"
          fill="none"
          stroke="#c8f2ff"
          stroke-width="2.6"
          stroke-linejoin="round"
        />
        <path
          d="M28 52 L54 24 M34 114 L52 134 M106 42 L116 66 M94 134 L114 110"
          fill="none"
          stroke="#ffffff"
          stroke-width="2.4"
          stroke-linecap="round"
          opacity="0.8"
        />
        <g class="frost-crystals" stroke="#154d76" stroke-width="1.8" stroke-linejoin="round">
          <polygon points="70,2 75,13 85,15 75,18 70,28 65,18 55,15 65,13" fill="#e6fbff" />
          <polygon points="124,62 128,70 136,72 128,75 124,83 120,75 112,72 120,70" fill="#b7ecff" />
          <polygon points="16,66 20,74 28,76 20,79 16,87 12,79 4,76 12,74" fill="#b7ecff" />
          <polygon points="104,126 108,132 114,134 108,136 104,142 100,136 94,134 100,132" fill="#e6fbff" />
          <polygon points="36,126 40,132 46,134 40,136 36,142 32,136 26,134 32,132" fill="#e6fbff" />
        </g>
      </svg>
    </span>
  );
}

/** Kurze Eissplitter-Explosion, sobald das Kälteschild durchbrochen wird. */
export function FrostShieldShatterFx() {
  return (
    <span class="unique-frost-shatter" data-testid="frost-shield-shatter" aria-hidden="true">
      <svg viewBox="0 0 120 120">
        <polygon points="24,26 40,36 30,48" fill="#bfefff" stroke="#154d76" stroke-width="2" />
        <polygon points="94,22 76,34 88,46" fill="#e6fbff" stroke="#154d76" stroke-width="2" />
        <polygon points="18,86 36,78 32,96" fill="#7cd6ff" stroke="#154d76" stroke-width="2" />
        <polygon points="102,84 82,76 88,96" fill="#bfefff" stroke="#154d76" stroke-width="2" />
        <polygon points="60,8 66,24 54,24" fill="#ffffff" stroke="#154d76" stroke-width="2" />
      </svg>
    </span>
  );
}

/** Rutschige Wasserpfütze unter dem Gegner durch den Wellenpanzer (−50 % Trefferchance für 5 s). */
export function WellenPuddleFx(props: { active: boolean; seq: number }) {
  if (!props.active) {
    return null;
  }
  return (
    <span key={props.seq} class="unique-wellen-puddle" data-testid="wellen-puddle-fx" aria-hidden="true">
      <svg viewBox="0 0 160 54">
        <ellipse cx="80" cy="34" rx="68" ry="15" fill="rgba(54, 174, 240, 0.72)" stroke="#144b75" stroke-width="3" />
        <ellipse class="puddle-ripple" cx="80" cy="33" rx="46" ry="9" fill="rgba(165, 232, 255, 0.55)" stroke="#d9f6ff" stroke-width="2" />
        <ellipse cx="72" cy="31" rx="22" ry="4.5" fill="rgba(255, 255, 255, 0.65)" />
        <g class="puddle-drops">
          <path d="M36 22 C39 14 43 18 40 24 C38 26 35 25 36 22 Z" fill="#8ce0ff" stroke="#144b75" stroke-width="1.8" />
          <path d="M122 20 C126 12 130 16 127 23 C125 25 121 24 122 20 Z" fill="#8ce0ff" stroke="#144b75" stroke-width="1.8" />
          <circle cx="56" cy="14" r="3.2" fill="#d9f6ff" stroke="#144b75" stroke-width="1.5" />
          <circle cx="106" cy="15" r="2.8" fill="#d9f6ff" stroke="#144b75" stroke-width="1.5" />
        </g>
      </svg>
    </span>
  );
}

/** Mächtiger Blitz vom Himmel auf den Gegner durch Sturmherz (5 % je Angriff, 10 % max. Gegner-LP). */
export function SturmherzLightningFx() {
  return (
    <span class="unique-sturm-lightning" data-testid="sturmherz-lightning-fx" aria-hidden="true">
      <svg viewBox="0 0 120 260">
        <polygon
          points="72,0 38,94 62,94 26,188 54,188 42,248 94,162 66,162 96,74 70,74"
          fill="#ffe45e"
          stroke="#2a2118"
          stroke-width="3.6"
          stroke-linejoin="round"
        />
        <polyline
          points="69,14 47,86 68,86 40,178 60,178 49,232"
          fill="none"
          stroke="#ffffff"
          stroke-width="4"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
        <polyline points="56,120 22,148" fill="none" stroke="#6ee7ff" stroke-width="3.5" stroke-linecap="round" />
        <polyline points="74,116 104,142" fill="none" stroke="#6ee7ff" stroke-width="3.5" stroke-linecap="round" />
        <ellipse class="lightning-impact" cx="56" cy="242" rx="34" ry="10" fill="rgba(110, 231, 255, 0.72)" stroke="#ffe45e" stroke-width="3" />
      </svg>
    </span>
  );
}

/** Kreisende Cartoon-Sterne über dem Gegner während einer Donnerkeil-Betäubung (1,5 s). */
export function FoeStunFx(props: { active: boolean; seq: number }) {
  if (!props.active) {
    return null;
  }
  return (
    <span key={props.seq} class="unique-foe-stun" data-testid="foe-stun-fx" aria-hidden="true">
      <svg viewBox="0 0 120 46">
        <ellipse cx="60" cy="24" rx="46" ry="13" fill="none" stroke="#ffd84d" stroke-width="2.6" stroke-dasharray="6 5" opacity="0.88" />
        <g class="stun-stars">
          <polygon
            points="22,8 25,16 33,17 26,22 28,30 22,25 16,30 18,22 11,17 19,16"
            fill="#ffe45e"
            stroke="#2a2118"
            stroke-width="2"
            stroke-linejoin="round"
          />
          <polygon
            points="60,2 63,9 70,10 64,15 66,22 60,18 54,22 56,15 50,10 57,9"
            fill="#fff3a8"
            stroke="#2a2118"
            stroke-width="2"
            stroke-linejoin="round"
          />
          <polygon
            points="98,8 101,16 109,17 102,22 104,30 98,25 92,30 94,22 87,17 95,16"
            fill="#ffe45e"
            stroke="#2a2118"
            stroke-width="2"
            stroke-linejoin="round"
          />
        </g>
      </svg>
    </span>
  );
}

/** Golden-türkiser Uhrwerk-Ring um den eingefrorenen Gegner beim Zeitgreifer-Zeitstopp (2,5 s). */
export function TimeFreezeAura(props: { active: boolean }) {
  if (!props.active) {
    return null;
  }
  return (
    <span class="unique-time-freeze" data-testid="time-freeze-aura" aria-hidden="true">
      <svg viewBox="0 0 140 140">
        <circle cx="70" cy="70" r="58" fill="rgba(56, 217, 232, 0.16)" stroke="#ffd54f" stroke-width="3.5" stroke-dasharray="10 6" />
        <circle cx="70" cy="70" r="46" fill="none" stroke="#66f0ff" stroke-width="2.4" stroke-dasharray="4 7" />
        <path d="M70 30 V70 L94 84" fill="none" stroke="#ffd54f" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" />
        <circle cx="70" cy="70" r="4.5" fill="#fff4b8" stroke="#2a2118" stroke-width="2" />
      </svg>
    </span>
  );
}

/** Expansionswelle der Sanduhr beim Auslösen von Zeitsprung. */
export function TimeFreezeWaveFx() {
  return (
    <span class="unique-time-wave" data-testid="time-freeze-wave" aria-hidden="true">
      <svg viewBox="0 0 160 160">
        <circle cx="80" cy="80" r="62" fill="rgba(94, 240, 255, 0.16)" stroke="#ffe066" stroke-width="4" />
        <circle cx="80" cy="80" r="44" fill="none" stroke="#7cf2ff" stroke-width="3" />
      </svg>
    </span>
  );
}

/** Dramatischer Arena-Effekt für Spezialattacken des wöchentlichen Familienbosses. */
export function FamilyBossArenaFx(props: { cast: BossSkillCast }) {
  const { skill } = props.cast;
  return (
    <span class={`fboss-arena-fx is-${skill}`} data-testid={`fboss-arena-${skill}`} aria-hidden="true">
      {skill === "flutwelle" ? (
        <svg viewBox="0 0 400 220" preserveAspectRatio="none">
          <path d="M400 40 Q280 10 180 65 Q90 110 0 70 V220 H400 Z" fill="rgba(25, 113, 194, 0.62)" stroke="#1864ab" stroke-width="4" />
          <path d="M400 85 Q260 55 150 108 Q60 148 0 115 V220 H400 Z" fill="rgba(51, 154, 240, 0.72)" />
          <path d="M360 55 Q270 30 190 75 M220 95 Q130 120 30 92" fill="none" stroke="#e7f5ff" stroke-width="6" stroke-linecap="round" />
        </svg>
      ) : skill === "wurzelbeben" ? (
        <svg viewBox="0 0 400 180">
          <path d="M55 178 Q72 88 94 42 Q108 112 118 178 Z" fill="#6b4426" stroke="#231a12" stroke-width="4" />
          <path d="M126 178 Q144 68 164 24 Q180 102 190 178 Z" fill="#8b5a34" stroke="#231a12" stroke-width="4" />
          <path d="M210 178 Q228 96 246 58 Q258 118 268 178 Z" fill="#4c8c3a" stroke="#231a12" stroke-width="4" />
          <ellipse cx="145" cy="170" rx="115" ry="10" fill="rgba(107, 68, 38, 0.45)" />
        </svg>
      ) : skill === "donnersturz" ? (
        <svg viewBox="0 0 400 260">
          <polygon points="108,0 74,98 104,98 76,220 144,104 110,104" fill="#ffe066" stroke="#231a12" stroke-width="4" stroke-linejoin="round" />
          <polygon points="154,18 128,96 150,96 126,196 184,100 156,100" fill="#74c0fc" stroke="#231a12" stroke-width="3.5" stroke-linejoin="round" />
          <ellipse cx="108" cy="224" rx="68" ry="16" fill="rgba(255, 224, 102, 0.58)" stroke="#f59f00" stroke-width="3" />
        </svg>
      ) : skill === "sturmboe" ? (
        <svg viewBox="0 0 400 200">
          <path d="M380 48 C270 18 150 38 20 82" fill="none" stroke="#3bc9db" stroke-width="10" stroke-linecap="round" />
          <path d="M390 102 C265 68 140 94 12 132" fill="none" stroke="#cffafe" stroke-width="8" stroke-linecap="round" />
          <path d="M360 152 C240 122 135 148 34 176" fill="none" stroke="#22b8cf" stroke-width="7" stroke-linecap="round" />
        </svg>
      ) : skill === "giftschwall" ? (
        <svg viewBox="0 0 400 220">
          <path d="M296 72 Q196 18 96 176" fill="none" stroke="#82c91e" stroke-width="9" stroke-linecap="round" stroke-dasharray="16 10" />
          <ellipse cx="102" cy="186" rx="74" ry="18" fill="rgba(130, 201, 30, 0.65)" stroke="#365314" stroke-width="3.5" />
          <circle cx="76" cy="164" r="9" fill="#bef264" stroke="#365314" stroke-width="2.5" />
          <circle cx="128" cy="158" r="11" fill="#a3e635" stroke="#365314" stroke-width="2.5" />
        </svg>
      ) : skill === "tintenwolke" ? (
        <svg viewBox="0 0 400 220">
          <circle cx="104" cy="130" r="52" fill="rgba(34, 24, 58, 0.72)" stroke="#181229" stroke-width="3.5" />
          <circle cx="144" cy="108" r="44" fill="rgba(54, 38, 89, 0.68)" />
          <circle cx="72" cy="112" r="36" fill="rgba(34, 24, 58, 0.65)" />
        </svg>
      ) : skill === "moosbollwerk" ? (
        <svg viewBox="0 0 400 220">
          <circle cx="292" cy="132" r="74" fill="rgba(76, 140, 58, 0.25)" stroke="#559c41" stroke-width="6" stroke-dasharray="14 8" />
          <circle cx="292" cy="132" r="54" fill="none" stroke="#b2f2bb" stroke-width="3.5" />
        </svg>
      ) : skill === "magmaschlag" ? (
        <svg viewBox="0 0 400 220">
          <ellipse cx="116" cy="158" rx="92" ry="30" fill="rgba(217, 91, 56, 0.42)" stroke="#ffb833" stroke-width="5" />
          <path d="M54 156 Q88 64 116 42 Q144 68 178 156 Z" fill="rgba(255, 123, 41, 0.65)" stroke="#231a12" stroke-width="3.5" stroke-linejoin="round" />
          <path d="M84 152 Q116 82 148 152 Z" fill="rgba(255, 243, 168, 0.75)" />
        </svg>
      ) : skill === "lavaruestung" ? (
        <svg viewBox="0 0 400 220">
          <circle cx="292" cy="132" r="78" fill="rgba(74, 68, 77, 0.36)" stroke="#ff7b29" stroke-width="6" stroke-dasharray="18 8" />
          <circle cx="292" cy="132" r="56" fill="none" stroke="#ffb833" stroke-width="4" />
        </svg>
      ) : (
        <svg viewBox="0 0 400 220">
          <circle cx="292" cy="132" r="78" fill="rgba(201, 42, 42, 0.24)" stroke="#e03131" stroke-width="6" />
          <polygon points="246,164 268,68 292,130 318,62 342,164" fill="rgba(169, 227, 75, 0.55)" stroke="#e03131" stroke-width="3.5" />
        </svg>
      )}
    </span>
  );
}

/** Sichtbarer Unterstützungs-Funke der Familien-Gefährten Richtung Wochenboss. */
export function CompanionAssistFx() {
  return (
    <span class="fboss-companion-spark" data-testid="fboss-companion-spark" aria-hidden="true">
      <svg viewBox="0 0 48 48">
        <polygon points="24,2 29,17 45,18 32,27 37,43 24,33 11,43 16,27 3,18 19,17" fill="#ffe066" stroke="#231a12" stroke-width="2.5" stroke-linejoin="round" />
      </svg>
    </span>
  );
}

/** Grüner Blubber-Sprung unter den Moorläufer-Stiefeln (Moor-Sprung alle 8 s). */
export function MoorJumpFx() {
  return (
    <span class="unique-moor-jump" data-testid="moor-jump-fx" aria-hidden="true">
      <svg viewBox="0 0 140 76">
        <ellipse cx="70" cy="60" rx="54" ry="12" fill="rgba(116, 209, 76, 0.72)" stroke="#234d18" stroke-width="3" />
        <ellipse class="moor-jump-ring" cx="70" cy="60" rx="34" ry="7" fill="rgba(217, 255, 158, 0.65)" stroke="#234d18" stroke-width="2" />
        <g class="moor-jump-bubbles">
          <circle cx="32" cy="40" r="6" fill="#a7eb5a" stroke="#234d18" stroke-width="2.2" />
          <circle cx="52" cy="24" r="7.5" fill="#d9ff9e" stroke="#234d18" stroke-width="2.2" />
          <circle cx="72" cy="14" r="5.5" fill="#88e05a" stroke="#234d18" stroke-width="2" />
          <circle cx="92" cy="26" r="7" fill="#d9ff9e" stroke="#234d18" stroke-width="2.2" />
          <circle cx="110" cy="42" r="5.5" fill="#a7eb5a" stroke="#234d18" stroke-width="2.2" />
        </g>
      </svg>
    </span>
  );
}

/** Blaue Kristall-Schockwelle am Gegner beim Bruch oder Ablauf des Titanen-Bollwerks. */
export function BollwerkBlastFx() {
  return (
    <span class="skill-bollwerk-blast" data-testid="bollwerk-blast-fx" aria-hidden="true">
      <svg viewBox="0 0 124 124">
        <circle cx="62" cy="62" r="46" fill="rgba(56, 189, 248, 0.24)" stroke="#0284c7" stroke-width="4.5" />
        <circle cx="62" cy="62" r="30" fill="none" stroke="#bae6fd" stroke-width="3" stroke-dasharray="10 6" />
        <polygon points="62,8 70,32 54,32" fill="#e0f2fe" stroke="#2a2118" stroke-width="2" />
        <polygon points="62,116 70,92 54,92" fill="#e0f2fe" stroke="#2a2118" stroke-width="2" />
        <polygon points="8,62 32,54 32,70" fill="#7dd3fc" stroke="#2a2118" stroke-width="2" />
        <polygon points="116,62 92,54 92,70" fill="#7dd3fc" stroke="#2a2118" stroke-width="2" />
      </svg>
    </span>
  );
}

export type LeapFlightPose = {
  readonly progress: number;
  readonly arcHeightPx: number;
  readonly xPx: number;
  readonly yPx: number;
  readonly rotateDeg: number;
  readonly scaleX: number;
  readonly scaleY: number;
  readonly shadowScale: number;
};

/** Berechnet die aktuelle Position im distanzproportionalen Halbkreis-Bogen für Mutsprung aus dem Lauf. */
export function computeLeapFlightPose(gap: number, startGap: number, maxArcPx = 138): LeapFlightPose {
  const denom = Math.max(1, startGap);
  const progress = Math.max(0, Math.min(1, 1 - gap / denom));
  const arcHeightPx = Math.min(maxArcPx, Math.max(48, denom * 0.46));
  const sinArc = Math.sin(Math.PI * progress);
  const rawY = Math.round(sinArc * arcHeightPx * 10);
  const yPx = rawY === 0 ? 0 : -rawY / 10;
  const xPx = Math.round(Math.sin(Math.PI * progress * 0.5) * 48 * 10) / 10;
  const rotateDeg = Math.round((progress - 0.45) * 32 * 10) / 10;
  const stretch = Math.abs(2 * progress - 1);
  const scaleX = Math.round((1 - 0.04 * stretch) * 1000) / 1000;
  const scaleY = Math.round((1 + 0.06 * stretch) * 1000) / 1000;
  const shadowScale = Math.round(Math.max(0.45, 1 - sinArc * 0.52) * 1000) / 1000;
  return { progress, arcHeightPx, xPx, yPx, rotateDeg, scaleX, scaleY, shadowScale };
}

/** Sofortige Krater-Schockwelle beim Aufsetzen eines weiten Mutsprungs direkt auf dem Gegner. */
export function LeapImpactFx() {
  return (
    <span class="skill-fx is-mutsprung-impact" data-testid="skill-fx-mutsprung-impact" aria-hidden="true">
      <svg viewBox="0 0 180 120">
        <g class="leap-impact">
          <ellipse cx="126" cy="96" rx="42" ry="13" fill="rgba(255, 195, 25, 0.34)" stroke="#ff9f1c" stroke-width="4" />
          <ellipse cx="126" cy="96" rx="24" ry="7.5" fill="rgba(255, 243, 191, 0.55)" stroke="#ffd43b" stroke-width="3.2" />
          <path
            d="M126 92 L92 78 M126 92 L106 62 M126 92 L126 54 M126 92 L148 64 M126 92 L162 80"
            stroke="#ffe066"
            stroke-width="4"
            stroke-linecap="round"
          />
          <path
            d="M100 96 L84 103 M114 102 L106 111 M138 102 L148 111 M150 95 L168 102"
            stroke="#2a2118"
            stroke-width="3.2"
            stroke-linecap="round"
          />
          <polygon points="88,74 96,68 94,78" fill="#d97706" stroke="#2a2118" stroke-width="2" />
          <polygon points="164,75 156,69 158,79" fill="#d97706" stroke="#2a2118" stroke-width="2" />
        </g>
      </svg>
    </span>
  );
}

/** Feuerwelle des Vulkanbrechers beim 4. Treffer direkt auf dem Gegner. */
export function VulkanWaveFx() {
  return (
    <span class="unique-vulkan-wave" data-testid="vulkan-wave-fx" aria-hidden="true">
      <svg viewBox="0 0 140 120">
        <ellipse cx="70" cy="88" rx="54" ry="18" fill="rgba(217, 91, 56, 0.36)" stroke="#ff7b29" stroke-width="3.5" />
        <path d="M24 88 Q44 30 70 16 Q96 32 116 88 Z" fill="rgba(255, 123, 41, 0.68)" stroke="#2c160c" stroke-width="3" stroke-linejoin="round" />
        <path d="M46 86 Q70 36 94 86 Z" fill="rgba(255, 243, 168, 0.85)" />
      </svg>
    </span>
  );
}

/** Spiegelnder Block-Gegenangriff des Spiegelbollwerks über dem Helden. */
export function SpiegelBashFx() {
  return (
    <span class="unique-spiegel-bash" data-testid="spiegel-bash-fx" aria-hidden="true">
      <svg viewBox="0 0 110 110">
        <polygon points="55,10 92,28 84,78 55,100 26,78 18,28" fill="rgba(255, 216, 117, 0.35)" stroke="#ffb833" stroke-width="4" stroke-linejoin="round" />
        <path d="M30 55 L52 34 L48 52 L82 44 L56 76 L60 58 Z" fill="#fff3a8" stroke="#2a2118" stroke-width="2.5" stroke-linejoin="round" />
      </svg>
    </span>
  );
}

/** Glutherz-Heilfunke bei kritischem Treffer auf dem Helden. */
export function GlutherzHealFx() {
  return (
    <span class="unique-glutherz-heal" data-testid="glutherz-heal-fx" aria-hidden="true">
      <svg viewBox="0 0 100 100">
        <circle cx="50" cy="54" r="32" fill="rgba(255, 107, 43, 0.25)" stroke="#ff7b29" stroke-width="3.5" />
        <path d="M50 78 C28 64 22 42 36 32 C44 26 50 34 50 38 C50 34 56 26 64 32 C78 42 72 64 50 78 Z" fill="#ff7b29" stroke="#2a160c" stroke-width="2.8" stroke-linejoin="round" />
        <circle cx="50" cy="48" r="7" fill="#fff3a8" />
      </svg>
    </span>
  );
}

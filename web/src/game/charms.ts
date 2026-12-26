import { CHARM_IDS, envelopeAccepted, type CharmId, type GameEvent } from "../engine";
import { eventsForPerson, memoFrozen } from "../engine/memo";
import type { CompanionAuraBonus } from "./companions";

export type CharmAura = CompanionAuraBonus;

export type CharmBadge = {
  readonly icon: string;
  readonly text: string;
};

export type CharmDef = {
  readonly id: CharmId;
  readonly name: string;
  readonly oracle: string;
  readonly shortBonus: string;
  readonly badges: readonly CharmBadge[];
  readonly aura: CharmAura;
  readonly critSparks?: boolean;
};

export const CHARMS: readonly CharmDef[] = [
  {
    id: "kleeblatt",
    name: "Glücksklee",
    oracle: "Dieses Jahr findest du Glitzer, wo andere nur Steine sehen!",
    shortBonus: "+6 % Gold · +6 % Beute",
    badges: [
      { icon: "🪙", text: "+6 % Goldfund" },
      { icon: "🍀", text: "+6 % Beuteglück" },
    ],
    aura: { gold: 6, magicFind: 6 },
  },
  {
    id: "rakete",
    name: "Funkenrakete",
    oracle: "Dieses Jahr flitzt du allen mit Funken davon!",
    shortBonus: "+10 % Lauf · +3 % Geschw.",
    badges: [
      { icon: "💨", text: "+10 % Lauftempo" },
      { icon: "⚡", text: "+3 % Angriffsgeschw." },
      { icon: "✨", text: "Bunte Krit-Funken" },
    ],
    aura: { runSpeed: 10, hit: 3 },
    critSparks: true,
  },
  {
    id: "krone",
    name: "Sternenkrone",
    oracle: "Dieses Jahr meisterst du jeden Bosskampf mit einem Lächeln!",
    shortBonus: "+4 % Schaden · +2 % Krit",
    badges: [
      { icon: "⚔️", text: "+4 % Schaden" },
      { icon: "✨", text: "+2 % Krit. Chance" },
    ],
    aura: { dmg: 4, critChance: 2 },
  },
  {
    id: "schildkroete",
    name: "Glückspanzer",
    oracle: "Nichts bringt dich dieses Jahr aus der Ruhe!",
    shortBonus: "+6 % Leben · +3 % Schutz",
    badges: [
      { icon: "❤️", text: "+6 % Leben" },
      { icon: "🛡️", text: "+3 % Schutz" },
    ],
    aura: { life: 6, armor: 3 },
  },
  {
    id: "hufeisen",
    name: "Goldhufeisen",
    oracle: "Jede Truhe hat dieses Jahr ein Extra-Lächeln für dich!",
    shortBonus: "+10 % Beute · +2 % Ausw.",
    badges: [
      { icon: "🍀", text: "+10 % Beuteglück" },
      { icon: "🪽", text: "+2 % Ausweichen" },
    ],
    aura: { magicFind: 10, dodge: 2 },
  },
  {
    id: "stern",
    name: "Wunschstern",
    oracle: "Deine Kräfte sind dieses Jahr schneller zurück als der Wind!",
    shortBonus: "−4 % Abkl. · +4 % Gold",
    badges: [
      { icon: "⏳", text: "−4 % Abklingzeit" },
      { icon: "🪙", text: "+4 % Goldfund" },
    ],
    aura: { cdr: 4, gold: 4 },
  },
];

const CHARM_MAP = new Map<string, CharmDef>(CHARMS.map((entry) => [entry.id, entry]));

export function charmById(id: string | null | undefined): CharmDef | undefined {
  if (!id) {
    return undefined;
  }
  return CHARM_MAP.get(id);
}

export type OwnedCharm = {
  readonly charmId: CharmId;
  readonly source: string;
  readonly year: number;
};

export type SettledCharms = {
  readonly owned: readonly OwnedCharm[];
  readonly ownedIds: ReadonlySet<CharmId>;
  readonly activeId: CharmId | null;
  readonly awardedSources: ReadonlyMap<string, OwnedCharm>;
};

export type ActiveCharmCombat = {
  readonly charm: CharmDef;
  readonly aura: CharmAura;
  readonly runSpeedPct: number;
  readonly critSparks: boolean;
};

function compareTimeId(leftMs: number, leftId: string, rightMs: number, rightId: string): number {
  const a = Number.isFinite(leftMs) ? leftMs : 0;
  const b = Number.isFinite(rightMs) ? rightMs : 0;
  if (a !== b) {
    return a - b;
  }
  return leftId < rightId ? -1 : leftId > rightId ? 1 : 0;
}

const settleCharmsCache = new WeakMap<readonly GameEvent[], Map<string, SettledCharms>>();

export function settleCharms(events: readonly GameEvent[], personId: string): SettledCharms {
  return memoFrozen(settleCharmsCache, events, personId, () => {
    const seen = new Set<string>();
    const relevant: GameEvent[] = [];
    for (const event of eventsForPerson(events, personId)) {
      const t = event.payload.type;
      if (t !== "CharmAwarded" && t !== "CharmEquipped") {
        continue;
      }
      if (seen.has(event.id) || !envelopeAccepted(event)) {
        continue;
      }
      seen.add(event.id);
      relevant.push(event);
    }
    relevant.sort((left, right) => compareTimeId(Date.parse(left.createdAt), left.id, Date.parse(right.createdAt), right.id));

    const owned: OwnedCharm[] = [];
    const ownedIds = new Set<CharmId>();
    const awardedSources = new Map<string, OwnedCharm>();
    let activeId: CharmId | null = null;

    for (const event of relevant) {
      if (event.payload.type === "CharmAwarded") {
        const { charmId, source, year } = event.payload;
        if (!CHARM_MAP.has(charmId) || awardedSources.has(source)) {
          continue;
        }
        const entry: OwnedCharm = { charmId, source, year };
        awardedSources.set(source, entry);
        ownedIds.add(charmId);
        if (!owned.some((existing) => existing.charmId === charmId)) {
          owned.push(entry);
        }
      }
    }
    for (const event of relevant) {
      if (event.payload.type === "CharmEquipped") {
        const nextId = event.payload.charmId;
        if (nextId === null) {
          activeId = null;
        } else if (ownedIds.has(nextId)) {
          activeId = nextId;
        }
      }
    }

    return {
      owned,
      ownedIds,
      activeId,
      awardedSources,
    };
  });
}

export function activeCharmCombat(events: readonly GameEvent[], personId: string): ActiveCharmCombat | null {
  const settled = settleCharms(events, personId);
  if (settled.activeId === null) {
    return null;
  }
  const charm = charmById(settled.activeId);
  if (charm === undefined) {
    return null;
  }
  return {
    charm,
    aura: charm.aura,
    runSpeedPct: Math.max(0, Math.min(100, charm.aura.runSpeed ?? 0)),
    critSparks: charm.critSparks === true,
  };
}

const AURA_KEYS: readonly (keyof CompanionAuraBonus)[] = [
  "dmg",
  "life",
  "armor",
  "dodge",
  "block",
  "cdr",
  "thorns",
  "hit",
  "critChance",
  "critDmg",
  "gold",
  "magicFind",
  "runSpeed",
];

function r1(n: number): number {
  return Math.round(n * 10) / 10;
}

/** Kombiniert Begleiter-Aura und Glücksbringer-Aura verlustfrei für Kampf, Loot & UI. */
export function combineCompanionAndCharmAura(
  companionAura: CompanionAuraBonus | null | undefined,
  charmAura: CharmAura | null | undefined,
): CompanionAuraBonus | null {
  if (!charmAura) {
    return companionAura ?? null;
  }
  if (!companionAura) {
    return charmAura;
  }
  const combined: { -readonly [K in keyof CompanionAuraBonus]?: number } = {};
  for (const key of AURA_KEYS) {
    const val = r1((companionAura[key] ?? 0) + (charmAura[key] ?? 0));
    if (val !== 0) {
      combined[key] = val;
    }
  }
  return combined;
}

/** Wählt beim Bleigießen bevorzugt eine noch nicht besessene Figur. */
export function pickNewYearCharm(ownedIds: ReadonlySet<CharmId>, seed: number): CharmId {
  const remaining = CHARM_IDS.filter((id) => !ownedIds.has(id));
  const pool: readonly CharmId[] = remaining.length > 0 ? remaining : CHARM_IDS;
  const safeSeed = Number.isFinite(seed) ? Math.abs(Math.trunc(seed)) : 0;
  return pool[safeSeed % pool.length] ?? "kleeblatt";
}

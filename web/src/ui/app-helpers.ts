import { projectPerson, today, type GameEvent, type PersonId } from "../engine";
import { berlinDate, epochDay } from "../engine/time";
import type { LootItem } from "../engine/types";
import { activeCompanionCombat, mergeCompanionAura } from "../game/companions";
import { activeCharmCombat, combineCompanionAndCharmAura } from "../game/charms";
import { isWinterMonth } from "../game/events";
import { wallLoadout } from "../game/fight-skills";
import { boostHero, heroStats } from "../game/hero";
import { idleOffer, idleSpan } from "../game/idle";
import { loadoutOf, passiveLoadoutOf, totalGoldBonus } from "../game/skills";
import { activeBonus, activeEffectiveSkillLevels, activeUniqueIds, activeWeaponProfile, idleLootFor, wornItems } from "../game/worn";
import type { BackupSummary } from "../store";
import type { Destination } from "./app-types";

export const PIN_AUTOLOCK_MS = 5 * 60 * 1000;

/**
 * Trennt das bürgerliche Kalenderdatum (`localDate`) vom monotonen `safeNowMs`-Zeitstempel:
 * Solange `wallDay` im gültigen 1-Tages-Fenster (`diff === 0 || diff === 1`) zu `safeNowMs` liegt, bleibt `wallDay` erhalten
 * (kein Mitternachts-Sprung nach kurzem Uhr-Versatz); andernfalls fällt es sicher auf den Tag von `safeNowMs` zurück,
 * damit Events in `project.ts` / `entries.ts` (`age <= 1`) niemals still verworfen werden.
 */
export function safeEventLocalDate(wallNowMs: number, safeNowMs: number): string {
  const wallDay = berlinDate(wallNowMs);
  const createdDay = berlinDate(safeNowMs);
  const diff = epochDay(createdDay) - epochDay(wallDay);
  return diff === 0 || diff === 1 ? wallDay : createdDay;
}

export function isProtectedDestination(destination: Destination): boolean {
  return (
    destination === "members" ||
    destination === "profile" ||
    destination === "sync" ||
    destination === "reset" ||
    destination === "export" ||
    destination === "requests"
  );
}

export function recomputeIdleBooking(
  events: readonly GameEvent[],
  person: PersonId,
  safeNowMs: number,
): { readonly fromMs: number; readonly toMs: number; readonly goldDelta: number; readonly loot: readonly LootItem[] } | null {
  const day = today({ now: () => safeNowMs });
  const view = projectPerson(person, events, day);
  const bonus = activeBonus({ events, personId: person, level: view.level });
  const companion = activeCompanionCombat(events, person, day, view.level);
  const charm = activeCharmCombat(events, person);
  const combinedAura = combineCompanionAndCharmAura(companion?.aura, charm?.aura);
  const hasShield = wornItems(events, person, view.level).nebenhand?.slot === "schild";
  const effectiveBonus = mergeCompanionAura(bonus, combinedAura, hasShield);
  const weaponProfile = activeWeaponProfile({ events, personId: person, level: view.level });
  const effSkillLevels = activeEffectiveSkillLevels({ events, personId: person, level: view.level });
  const hero = boostHero(heroStats(view), {
    ...effectiveBonus,
    weaponSpeed: weaponProfile.speedMult,
    weaponDamage: weaponProfile.damageMult,
    weaponSkillMult: weaponProfile.skillDamageMult,
    weaponFlat: weaponProfile.baseDamage,
    weaponMin: weaponProfile.baseMin,
    weaponMax: weaponProfile.baseMax,
  });
  const slots = loadoutOf(events, person);
  const passiveSlots = passiveLoadoutOf(events, person, view.level);
  const uniqueIds = activeUniqueIds({ events, personId: person, level: view.level });
  const companionConfig = companion
    ? {
        id: companion.companionId,
        stage: companion.stage,
        runSpeedPct: companion.runSpeedPct,
        spell: companion.spell,
      }
    : null;
  const reached = wallLoadout(hero, slots, effSkillLevels, {
    uniques: uniqueIds,
    winterSeason: isWinterMonth(day),
    companion: companionConfig,
    extraRunSpeedPct: charm?.runSpeedPct ?? 0,
    passiveSlots,
  });
  const goldBonus = totalGoldBonus(bonus.gold + (combinedAura?.gold ?? 0), passiveSlots, effSkillLevels, hero);
  const offer = idleOffer(events, person, reached, safeNowMs, goldBonus, uniqueIds);
  if (offer.stage < 1 || offer.fromMs === null || offer.toMs <= offer.fromMs) {
    return null;
  }
  const span = idleSpan(offer.fromMs, offer.toMs);
  const loot = idleLootFor({
    events,
    personId: person,
    day,
    fromMs: span.fromMs,
    toMs: span.toMs,
    stage: offer.stage,
  });
  if (offer.gold < 1 && loot.length === 0) {
    return null;
  }
  return { fromMs: span.fromMs, toMs: span.toMs, goldDelta: offer.gold, loot };
}

export function mergeBackupLists(
  local: readonly BackupSummary[],
  cloud: readonly BackupSummary[],
): BackupSummary[] {
  const combined = [...local, ...cloud];
  combined.sort((a, b) => b.createdAtMs - a.createdAtMs || b.id.localeCompare(a.id));
  return combined;
}

const BACKUP_TIME_FMT = new Intl.DateTimeFormat("de-DE", {
  timeZone: "Europe/Berlin",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

export function formatBackupTime(createdAtMs: number): string {
  if (!Number.isFinite(createdAtMs) || createdAtMs <= 0) {
    return "Unbekannt";
  }
  return `${BACKUP_TIME_FMT.format(new Date(createdAtMs))} Uhr`;
}

export function backupReasonLabel(reason: BackupSummary["reason"]): string {
  switch (reason) {
    case "pre-reset":
      return "Vor Reset";
    case "pre-restore":
      return "Vor Laden";
    case "manual":
      return "Manuell";
    default:
      return "Stündlich";
  }
}

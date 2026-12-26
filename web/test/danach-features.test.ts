import { describe, expect, it } from "vitest";
import { canonicalEventJson, parseEventJson, type GameEvent } from "../src/engine";
import { newUlid } from "../src/engine/ulid";
import { skillBonusKey, skillIdFromBonusKey } from "../src/game/bonus-keys";
import {
  activeEventGoals,
  activeEventLootPool,
  activeEventMissions,
  activeEvents,
  eventItemById,
  isEventActive,
  type SeasonalEventDef,
} from "../src/game/events";
import { DT, startFight } from "../src/game/fight";
import { fightStepLoadout, simulateLoadout, wallLoadout } from "../src/game/fight-skills";
import { gearStyle } from "../src/bilderbuch/gear/art";
import { boostHero, heroDps, heroStats } from "../src/game/hero";
import { goldOf, planSkillUpgrade, planUnlock, skillNudge } from "../src/game/project-game";
import {
  SKILLS,
  canUnlockSkill,
  effectiveSkillLevels,
  skillCdMult,
  skillLevelsOf,
  skillPowerMult,
  skillSpend,
  skillTierStatus,
  skillUpgradeCost,
} from "../src/game/skills";
import { wall } from "../src/game/fight";
import { uniqueById } from "../src/game/uniques";
import { WEAPON_ARCHETYPES, itemStyleIndex, weaponArchetypeOf, weaponBaseDamage, weaponBaseDpsFactor } from "../src/game/weapons";
import { activeEffectiveSkillLevels, inventory, skillBonusFromGear, weaponSpeedProfile } from "../src/game/worn";
import { missionEvent, skillUnlockEvent, skillUpgradeEvent } from "../src/ui/journal";

const DEVICE = "01ADMNADMNADMNADMNADMNADMN";
const NOW = Date.parse("2026-12-07T08:00:00Z");

function mkHero(lv: number, str: number, dex: number, def: number, end: number) {
  return heroStats({
    level: lv,
    attributes: {
      STR: { total: str },
      DEX: { total: dex },
      DEF: { total: def },
      END: { total: end },
    },
  });
}

describe("Danach-Paket: Vorbeischleichen, Skill-Tiers/Leveling/+X, Angriffsgeschwindigkeit & Events", () => {
  it("Vorbeischleichen überspringt einen regulären Mob kampflos (1× pro Mission), blockt beim Boss und gewährt Erstschlag-Buff", () => {
    const hero = mkHero(20, 26, 26, 26, 26);
    const state = startFight(hero, 15, true);
    state.index = 4;
    state.phase = "fight";
    state.gap = 0;
    state.hp = 100;
    state.maxHp = 200;

    // Erster Einsatz auf regulärem Mob überspringt Gegner kampflos und setzt sneakBuff
    const res1 = fightStepLoadout(
      state,
      DT,
      { auto: false, slots: ["charge", "breath", "schleichen", null], pressed: [false, false, true, false] },
      () => 0.5,
    );
    expect(res1.state.phase).toBe("fade");
    expect(res1.state.defeated).toBe(1);
    expect(res1.state.skippedMobs).toBe(1);
    expect(res1.state.kit?.sneakUsed).toBe(true);
    expect(res1.state.kit?.sneakBuff).toBeGreaterThan(0);

    // Zweiter Versuch in derselben Mission schlägt fehl
    const again = { ...res1.state, phase: "fight" as const, index: 6, foeHp: 200, heroAt: 99_999, foeAt: 99_999 };
    const res2 = fightStepLoadout(
      again,
      DT,
      { auto: false, slots: ["charge", "breath", "schleichen", null], pressed: [false, false, true, false] },
      () => 0.5,
    );
    expect(res2.state.skippedMobs).toBe(1);
    expect(res2.state.foeHp).toBe(200);

    // Gegen Boss (index === 9) bleibt Vorbeischleichen gesperrt, auch wenn sneakUsed false ist
    const atBoss = startFight(hero, 15, true);
    atBoss.index = 9;
    atBoss.phase = "fight";
    atBoss.gap = 0;
    const bossTry = fightStepLoadout(
      atBoss,
      DT,
      { auto: false, slots: ["charge", "breath", "schleichen", null], pressed: [false, false, true, false] },
      () => 0.5,
    );
    expect(bossTry.state.phase).toBe("fight");
    expect(bossTry.state.skippedMobs ?? 0).toBe(0);

    // wallLoadout mit schleichen ist besser oder mindestens so gut wie ohne
    const base = wall(hero);
    expect(wallLoadout(hero, ["charge", "breath", "schleichen", null])).toBeGreaterThanOrEqual(base);
  });

  it("erzwingt 5 Skill-Tiers bis Stufe 50 (Stufe & Vorgänger-Anzahl), Leveling 1..10 und degressives +X auf Skill", () => {
    const bag = missionEvent({ personId: "Held1", deviceId: DEVICE, nowMs: NOW, stage: 20, won: true, durationS: 12, goldDelta: 50_000, keyUsed: true });

    // Tier II ist auf Heldenstufe 5 noch gesperrt
    expect(canUnlockSkill("schleichen", 5, new Set(["charge", "breath", "spurt", "standfest"]))).toBe(false);
    // Selbst auf Stufe 10 braucht Tier II mindestens 2 gekaufte Tier-I-Skills
    expect(canUnlockSkill("schleichen", 10, new Set(["charge", "breath", "spurt"]))).toBe(false);
    expect(planUnlock([bag], "Held1", "schleichen", 10)).toBeNull();

    // Nach 2 gekauften Tier-I-Skills auf Stufe 10 ist Tier II offen
    const u1 = skillUnlockEvent({ personId: "Held1", deviceId: DEVICE, nowMs: NOW + 1, skillId: "spurt", goldSpent: 350 });
    const u2 = skillUnlockEvent({ personId: "Held1", deviceId: DEVICE, nowMs: NOW + 2, skillId: "standfest", goldSpent: 450 });
    const eventsAfterT1: GameEvent[] = [bag, u1, u2];
    expect(skillTierStatus(2, 10, new Set(["charge", "breath", "spurt", "standfest"])).unlocked).toBe(true);
    expect(planUnlock(eventsAfterT1, "Held1", "schleichen", 10)?.goldSpent).toBe(1600);
    expect(skillNudge(eventsAfterT1, "Held1", new Set(), 10)).toBe(true);

    // Tier III..V bleiben auf Stufe 15 noch gesperrt
    expect(planUnlock(eventsAfterT1, "Held1", "notfunke", 15)).toBeNull();
    expect(canUnlockSkill("sternenkomet", 49, new Set(["charge", "breath", "spurt", "standfest", "lichtfunke", "felsblick", "ruhepol", "scharfblick", "giftklinge", "brechhieb"]))).toBe(false);
    expect(canUnlockSkill("sternenkomet", 50, new Set(["charge", "breath", "spurt", "standfest", "lichtfunke", "felsblick", "ruhepol", "scharfblick", "giftklinge", "brechhieb"]))).toBe(true);

    // Skill-Aufwertung Lv 1 -> 2 -> 3 und JSONL-Roundtrip
    const upPlan = planSkillUpgrade(eventsAfterT1, "Held1", "charge");
    expect(upPlan).toEqual({ skillId: "charge", toLevel: 2, goldSpent: 250 });
    const upEv = skillUpgradeEvent({ personId: "Held1", deviceId: DEVICE, nowMs: NOW + 3, skillId: "charge", toLevel: 2, goldSpent: 250 });
    const roundtrip = parseEventJson(canonicalEventJson(upEv));
    expect(roundtrip?.payload).toEqual(upEv.payload);

    // Doppeltes oder übersprungenes Level-Event wird sicher ignoriert (idempotent)
    const dupUp = skillUpgradeEvent({ personId: "Held1", deviceId: DEVICE, nowMs: NOW + 4, skillId: "charge", toLevel: 2, goldSpent: 250 });
    const skipUp = skillUpgradeEvent({ personId: "Held1", deviceId: DEVICE, nowMs: NOW + 5, skillId: "charge", toLevel: 4, goldSpent: 500 });
    const levels = skillLevelsOf([bag, u1, u2, upEv, dupUp, skipUp], "Held1");
    expect(levels.charge).toBe(2);
    expect(skillSpend([bag, u1, u2, upEv, dupUp, skipUp], "Held1")).toBe(350 + 450 + 250);
    expect(goldOf([bag, u1, u2, upEv], "Held1")).toBe(50_000 - 350 - 450 - 250);
    expect(skillUpgradeCost("notfunke", 10)).toBeNull();

    // +X auf Skill Affix auf Ausrüstung deckelt auf +3 und wirkt nur auf gelernte Skills bis effektiv Lv 13
    const helm = {
      itemId: newUlid(NOW + 10),
      slot: "ruestung" as const,
      ilvl: 25,
      quality: 3 as const,
      bonus: { life: 10, [skillBonusKey("charge")]: 2, [skillBonusKey("goldregen")]: 3 },
    };
    const amu = {
      itemId: newUlid(NOW + 11),
      slot: "amulett" as const,
      ilvl: 25,
      quality: 3 as const,
      bonus: { dmg: 8, [skillBonusKey("charge")]: 2, [skillBonusKey("wirbel")]: 1 },
    };
    expect(skillIdFromBonusKey("skillCharge")).toBe("charge");
    expect(skillIdFromBonusKey("life")).toBeNull();
    expect(skillBonusFromGear([helm, amu])).toEqual({ charge: 3, goldregen: 3, wirbel: 1 });

    const eff = effectiveSkillLevels([bag, u1, u2, upEv], "Held1", { charge: 3, goldregen: 3 });
    expect(eff.charge).toBe(5); // 2 + 3
    expect(eff.goldregen).toBe(0); // nicht gelernt -> bleibt 0

    // Degressive Skalierung & Cooldown-Cap
    expect(skillPowerMult(1)).toBe(1);
    expect(skillPowerMult(13)).toBeGreaterThan(skillPowerMult(10));
    expect(skillPowerMult(13)).toBeLessThan(1.5);
    expect(skillCdMult(1)).toBe(1);
    expect(skillCdMult(13)).toBeGreaterThan(0.85);

    // Höheres Skill-Level steigert die Simulation
    const low = simulateLoadout(mkHero(18, 22, 22, 22, 22), 20, 42, true, ["charge", "breath", "wirbel", null], { wirbel: 1 });
    const high = simulateLoadout(mkHero(18, 22, 22, 22, 22), 20, 42, true, ["charge", "breath", "wirbel", null], { wirbel: 10 });
    expect(high.elapsed).toBeLessThanOrEqual(low.elapsed + 1);
  });

  it("hält alle 4 Grundattribute im Gleichgewicht und differenziert Waffentypen beim Angriffstempo", () => {
    for (const [lv, base, spike] of [
      [15, 12, 30],
      [50, 40, 89],
      [80, 60, 140],
    ] as const) {
      const walls = [
        wall(mkHero(lv, spike, base, base, base)),
        wall(mkHero(lv, base, spike, base, base)),
        wall(mkHero(lv, base, base, spike, base)),
        wall(mkHero(lv, base, base, base, spike)),
      ];
      const spread = Math.max(...walls) - Math.min(...walls);
      expect(spread, `Lv ${lv} spread=${spread}`).toBeLessThanOrEqual(12);
    }

    const baseHero = mkHero(25, 30, 30, 30, 30);
    const blankWorn = {
      waffe: null,
      nebenhand: null,
      umhang: null,
      ruestung: null,
      beine: null,
      schuhe: null,
      handschuhe: null,
      ring1: null,
      ring2: null,
      amulett: null,
    };

    // Alle 6 Waffengattungen finden und optischen Stil (gearStyle) deckungsgleich abbilden
    const findIdForStyle = (slot: "waffe" | "zweihand", style: 0 | 1 | 2): string => {
      for (let i = 0; i < 200; i += 1) {
        const id = `wp-${slot}-${i}`;
        if (itemStyleIndex(id) === style) {
          expect(gearStyle({ id })).toBe(style);
          return id;
        }
      }
      throw new Error(`No id found for style ${style}`);
    };

    const schwertId = findIdForStyle("waffe", 0);
    const axtId = findIdForStyle("waffe", 1);
    const morgenId = findIdForStyle("waffe", 2);
    const grossId = findIdForStyle("zweihand", 0);
    const hammerId = findIdForStyle("zweihand", 1);
    const doppelId = findIdForStyle("zweihand", 2);

    expect(weaponArchetypeOf({ itemId: schwertId, slot: "waffe" })?.id).toBe("schwert");
    expect(weaponArchetypeOf({ itemId: axtId, slot: "waffe" })?.id).toBe("streitaxt");
    expect(weaponArchetypeOf({ itemId: morgenId, slot: "waffe" })?.id).toBe("morgenstern");
    expect(weaponArchetypeOf({ itemId: grossId, slot: "zweihand" })?.id).toBe("grossschwert");
    expect(weaponArchetypeOf({ itemId: hammerId, slot: "zweihand" })?.id).toBe("kriegshammer");
    expect(weaponArchetypeOf({ itemId: doppelId, slot: "zweihand" })?.id).toBe("doppelaxt");
    expect(weaponArchetypeOf({ itemId: "ring", slot: "ring" })).toBeNull();
    expect(WEAPON_ARCHETYPES.waffe.every((a) => weaponBaseDpsFactor(a) > 0.95)).toBe(true);

    const grossLv3 = { itemId: grossId, slot: "zweihand" as const, ilvl: 3, quality: 2 as const, bonus: { dmg: 7 } };
    const hammerItem = { itemId: hammerId, slot: "zweihand" as const, ilvl: 25, quality: 2 as const, bonus: { dmg: 10 } };
    const schwertA = { itemId: schwertId, slot: "waffe" as const, ilvl: 25, quality: 2 as const, bonus: { dmg: 5 } };
    const schwertB = { itemId: findIdForStyle("waffe", 0) + "-2", slot: "waffe" as const, ilvl: 25, quality: 2, bonus: { dmg: 5 } };
    const schwertBId = weaponArchetypeOf(schwertB)?.style === 0 ? schwertB.itemId : schwertId;
    const schwertBItem = { ...schwertA, itemId: schwertBId };

    expect(weaponBaseDamage(grossLv3, 5)).toBeGreaterThanOrEqual(4);
    expect(weaponBaseDamage(hammerItem, 25)).toBeGreaterThanOrEqual(20);
    expect(weaponBaseDamage(hammerItem, 25)).toBeGreaterThan(weaponBaseDamage({ ...hammerItem, ilvl: 5 }, 25));
    expect(weaponBaseDamage(hammerItem, 25)).toBeGreaterThan(weaponBaseDamage(schwertA, 25));

    const hammerProf = weaponSpeedProfile({ ...blankWorn, waffe: hammerItem }, 25);
    const dualProf = weaponSpeedProfile({ ...blankWorn, waffe: schwertA, nebenhand: schwertBItem }, 25);
    expect(hammerProf.shortLabel).toBe("Kriegshammer");
    expect(hammerProf.speedMult).toBe(0.74);
    expect(hammerProf.damageMult).toBe(1.44);
    expect(dualProf.shortLabel).toBe("2× Schwert");
    expect(dualProf.speedMult).toBeGreaterThan(hammerProf.speedMult);

    const hHammer = boostHero(baseHero, {
      dmg: 10,
      life: 0,
      weaponSpeed: hammerProf.speedMult,
      weaponDamage: hammerProf.damageMult,
      weaponFlat: hammerProf.baseDamage,
    });
    const hDual = boostHero(baseHero, {
      dmg: 10,
      life: 0,
      weaponSpeed: dualProf.speedMult,
      weaponDamage: dualProf.damageMult,
      weaponFlat: dualProf.baseDamage,
    });
    const hPlain = boostHero(baseHero, { dmg: 10, life: 0 });
    expect(hDual.rate).toBeGreaterThan(hHammer.rate);
    expect(hHammer.damage).toBeGreaterThan(hDual.damage);
    expect(hHammer.damage).toBeGreaterThan(hPlain.damage);
    expect(heroDps(hHammer)).toBeGreaterThan(heroDps(hPlain));
    expect(heroDps(hDual)).toBeGreaterThan(heroDps(hPlain));
  });

  it("verwaltet Entwickler-Events per Schalter & Datum, während Event-Belohnungen nach Event-Ende erhalten bleiben", () => {
    const winter: SeasonalEventDef = {
      id: "winter-2026",
      name: "Winterwunderland",
      theme: "winter",
      enabled: true,
      startDate: "2026-12-01",
      endDate: "2026-12-31",
      missions: [{ id: "win-1", eventId: "winter-2026", name: "Schneepfad", stage: 1, bossName: "Eisriese" }],
      goals: [{ id: "event-win-pushup", eventId: "winter-2026", scope: "daily", title: "Schneesturm", target: 20, gold: 50, keys: 1 }],
      items: [{ uniqueId: "wintermuetze", eventId: "winter-2026", name: "Wintermütze", slot: "umhang", ilvl: 10, quality: 4, bonus: { life: 8, gold: 5 } }],
    };

    expect(isEventActive(winter, "2026-12-15")).toBe(true);
    expect(isEventActive(winter, "2027-01-01")).toBe(false);
    expect(activeEvents("2026-12-15", [winter])).toHaveLength(1);
    expect(activeEventMissions("2026-12-15", [winter])).toHaveLength(1);
    expect(activeEventGoals("2026-12-15", "daily", [winter])).toHaveLength(1);
    expect(activeEventLootPool("2026-12-15", [winter])).toHaveLength(1);

    // Event wird vom Entwickler abgeschaltet: Welt/Missionen/Ziele verschwinden, aber archiviertes Item bleibt auffindbar
    const disabled: SeasonalEventDef = { ...winter, enabled: false };
    expect(activeEvents("2026-12-15", [disabled])).toHaveLength(0);
    expect(activeEventMissions("2026-12-15", [disabled])).toHaveLength(0);

    const archived = eventItemById("wintermuetze", [], winter.items);
    expect(archived?.name).toBe("Wintermütze");
    expect(uniqueById("laubwacht")?.name).toBe("Laubwacht");

    // Ein während des Events erspieltes Event-Item bleibt auch im echten Inventar-Eventlog gültig & rundtrippbar
    const wonEv = missionEvent({
      personId: "Held1",
      deviceId: DEVICE,
      nowMs: NOW,
      stage: 1,
      won: true,
      durationS: 10,
      goldDelta: 40,
      keyUsed: true,
      loot: [{ itemId: newUlid(NOW + 1), slot: "umhang", ilvl: 10, quality: 4, uniqueId: "wintermuetze", bonus: { life: 8, gold: 5 } }],
    });
    const parsed = parseEventJson(canonicalEventJson(wonEv));
    expect(parsed).not.toBeNull();
    expect(inventory([parsed!], "Held1", 10).map((i) => i.uniqueId)).toContain("wintermuetze");
    expect(SKILLS.some((s) => s.id === "schleichen")).toBe(true);
    expect(activeEffectiveSkillLevels({ events: [], personId: "Held1", level: 1 }).charge).toBe(1);
  });
});

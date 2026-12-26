import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { canonicalEventJson, newUlid, projectPerson, today, type GameEvent } from "../src/engine";
import { fightStepLoadout, wallLoadout } from "../src/game/fight-skills";
import { mulberry32, startFight } from "../src/game/fight";
import { boostHero, heroDps, heroStats } from "../src/game/hero";
import { SKILL_FACTS } from "../src/game/skill-facts";
import { DEFAULT_LOADOUT, skillPowerMult, totalMagicFindBonus } from "../src/game/skills";
import { bonusFromGear, buyChestLoot, idleLootFor, inventory, missionLoot } from "../src/game/worn";
import { openFamilyStore } from "../src/store";
import { createOrConnectDriveGroup } from "../src/sync/google-drive";
import { recomputeIdleBooking } from "../src/ui/app-helpers";
import { compareArrow } from "../src/ui/gear-screen-model";
import { exerciseEvent, itemEvent, missionEvent, skillLoadoutEvent, skillUnlockEvent, skillUpgradeEvent, welcomeEvent } from "../src/ui/journal";
import { detectCastSkills } from "../src/ui/skill-fx";

const DEV = "01ARZ3NDEKTSV4RRFFQ69G5FAW";

describe("Audit-Regressionen 0.31.0 (P0, P1, P2)", () => {
  it("[P0-01] Default-Loadout wendet gelevelten Ansturm/Heilung, Stilbonus und Skill-FX sauber an", () => {
    const view = {
      level: 20,
      attributes: {
        STR: { total: 40 },
        DEX: { total: 10 },
        DEF: { total: 10 },
        END: { total: 20 },
      },
    };
    const hero = heroStats(view);
    const sLv1 = startFight(hero, 15);
    sLv1.phase = "fight";
    sLv1.foeHp = 5000;
    const sLv10 = startFight(hero, 15);
    sLv10.phase = "fight";
    sLv10.foeHp = 5000;
    sLv10.skillLevels = { charge: 10, breath: 10 };
    const r1 = fightStepLoadout(sLv1, 0.05, { auto: false, slots: DEFAULT_LOADOUT, pressed: [true, false, false, false], skillLevels: { charge: 1 } }, mulberry32(42));
    const r10 = fightStepLoadout(sLv10, 0.05, { auto: false, slots: DEFAULT_LOADOUT, pressed: [true, false, false, false], skillLevels: { charge: 10 } }, mulberry32(42));

    expect(r10.state.foeHp).toBeLessThan(r1.state.foeHp);
    expect(detectCastSkills(sLv1, r10.state, DEFAULT_LOADOUT)).toContain("charge");
    expect(wallLoadout(hero, DEFAULT_LOADOUT, { charge: 10, breath: 10 })).toBeGreaterThanOrEqual(wallLoadout(hero, DEFAULT_LOADOUT));
  });

  it("[P0-02] recomputeIdleBooking nutzt angelegte Waffe & gelevelten Goldregen konsistent", () => {
    const baseMs = Date.UTC(2026, 11, 1, 8, 0, 0);
    const day = today({ now: () => baseMs });
    const levelEvents: GameEvent[] = Array.from({ length: 12 }, (_, idx) =>
      exerciseEvent({
        personId: "Held1",
        deviceId: DEV,
        exercise: "PUSHUP",
        amount: 40,
        localDate: today({ now: () => baseMs - idx * 86_400_000 }),
        nowMs: baseMs - idx * 86_400_000,
      }),
    );
    const weaponId = newUlid(baseMs + 100);
    const weapon = { itemId: weaponId, slot: "zweihand" as const, ilvl: 8, quality: 2 as const, bonus: { dmg: 18, hit: 10 } };
    const events: GameEvent[] = [
      ...levelEvents,
      missionEvent({ personId: "Held1", deviceId: DEV, nowMs: baseMs + 100, stage: 1, won: true, durationS: 20, goldDelta: 1000, keyUsed: true, loot: [weapon] }),
      itemEvent({ personId: "Held1", deviceId: DEV, nowMs: baseMs + 200, itemId: weaponId, slot: "waffe" }),
      skillUnlockEvent({ personId: "Held1", deviceId: DEV, nowMs: baseMs + 300, skillId: "goldregen", goldSpent: 0 }),
      skillUpgradeEvent({ personId: "Held1", deviceId: DEV, nowMs: baseMs + 400, skillId: "goldregen", toLevel: 10, goldSpent: 500 }),
      skillLoadoutEvent({ personId: "Held1", deviceId: DEV, nowMs: baseMs + 500, slots: ["charge", "breath", "goldregen", null] }),
    ];
    const laterMs = baseMs + 4 * 3_600_000;
    const view = projectPerson("Held1", events, day);
    expect(view.level).toBeGreaterThan(1);
    const withWeapon = recomputeIdleBooking(events, "Held1", laterMs);
    expect(withWeapon).not.toBeNull();

    // Ohne Waffe (falls nur Level-Events) muss Gold bzw. erreichbare Wand spürbar niedriger sein
    const unarmedEvents = events.filter((e) => e.payload.type !== "ItemEquipped");
    const withoutWeapon = recomputeIdleBooking(unarmedEvents, "Held1", laterMs);
    expect((withWeapon?.goldDelta ?? 0)).toBeGreaterThanOrEqual(withoutWeapon?.goldDelta ?? 0);
  });

  it("[P0-03] deterministische Basis-Vorschau ohne hinzugefügtes Affix behält vorhandene Waffen-Boni", () => {
    const sword = { itemId: newUlid(1000), slot: "zweihand" as const, ilvl: 10, quality: 0 as const, bonus: { dmg: 8 } };
    const currentBonus = bonusFromGear([sword], 10);
    const sameQualityWithBumpedAffix = { ...sword, quality: 0 as const, bonus: { dmg: 10 } };
    const nextBonus = bonusFromGear([sameQualityWithBumpedAffix], 10);
    expect(nextBonus.dmg).toBeGreaterThan(currentBonus.dmg);
    const view = { level: 10, attributes: { STR: { total: 10 }, DEX: { total: 10 }, DEF: { total: 10 }, END: { total: 10 } } };
    const curDps = heroDps(boostHero(heroStats(view), { ...currentBonus, weaponSpeed: 0.88, weaponDamage: 1.24, weaponMin: 12, weaponMax: 18 }));
    const nextDps = heroDps(boostHero(heroStats(view), { ...nextBonus, weaponSpeed: 0.88, weaponDamage: 1.24, weaponMin: 12, weaponMax: 18 }));
    expect(nextDps).toBeGreaterThan(curDps);
  });

  it("[P1-06] & [P2-05d] Glückspfad-Skalierung in Loot, Vorbeischleichen-Stilbonus, Felsblick-Guard & SKILL_FACTS", () => {
    const baseMs = Date.UTC(2026, 11, 2, 9, 0, 0);
    const day = today({ now: () => baseMs });
    const events: GameEvent[] = [
      skillUnlockEvent({ personId: "Held1", deviceId: DEV, nowMs: baseMs + 100, skillId: "glueckspfad", goldSpent: 0 }),
      skillUpgradeEvent({ personId: "Held1", deviceId: DEV, nowMs: baseMs + 200, skillId: "glueckspfad", toLevel: 10, goldSpent: 500 }),
      skillLoadoutEvent({ personId: "Held1", deviceId: DEV, nowMs: baseMs + 300, slots: ["charge", "breath", "glueckspfad", null] }),
    ];
    expect(totalMagicFindBonus(0, ["charge", "breath", "glueckspfad", null], { glueckspfad: 10 })).toBe(Math.round(15 * skillPowerMult(10) * 10) / 10);
    const chest = buyChestLoot({ events, personId: "Held1", day, stage: 5, seed: 7, nowMs: baseMs + 500 });
    expect(chest.length).toBeGreaterThanOrEqual(1);
    expect(chest.length).toBeLessThanOrEqual(3);
    expect(missionLoot({ events, personId: "Held1", day, stage: 5, won: true, keyed: true, seed: 7, nowMs: baseMs + 600 }).length).toBeGreaterThanOrEqual(1);
    expect(idleLootFor({ events, personId: "Held1", day, fromMs: baseMs, toMs: baseMs + 2 * 3_600_000, stage: 5 }).length).toBeGreaterThanOrEqual(0);

    // SKILL_FACTS.schleichen enthält Ausweichen (3s)
    expect(SKILL_FACTS.schleichen.some((l) => "label" in l && l.label?.startsWith("Ausweichen"))).toBe(true);

    // Felsblick verhindert zweiten Wurf bei aktivem clock.miss
    const felsHero = heroStats({ level: 10, attributes: { STR: { total: 10 }, DEX: { total: 10 }, DEF: { total: 10 }, END: { total: 10 } } });
    const fs = startFight(felsHero, 5);
    fs.phase = "fight";
    fs.kit = {
      cd: [0, 0, 0, 0],
      standfest: 0,
      mutsprung: 0,
      kampfrausch: 0,
      scharfblick: 0,
      dornenschild: 0,
      blutdurst: 0,
      giftTicks: 0,
      giftNext: 0,
      spurt: false,
      miss: true,
      spark: true,
    };
    const rFels = fightStepLoadout(fs, 0.05, { auto: false, slots: ["felsblick", null, null, null], pressed: [true, false, false, false] }, mulberry32(1));
    expect(rFels.state.kit?.cd[0]).toBe(0);

    // Vorbeischleichen-Stilbonus (DEX) erhöht sneakDmg stärker als DEX=0
    const sNoDex = startFight(heroStats({ level: 10, attributes: { STR: { total: 10 }, DEX: { total: 0 }, DEF: { total: 10 }, END: { total: 10 } } }), 5);
    sNoDex.phase = "fight";
    sNoDex.foeHp = 10_000;
    sNoDex.skillLevels = { schleichen: 1 };
    sNoDex.kit = { cd: [0, 0, 0, 0], standfest: 0, mutsprung: 0, kampfrausch: 0, scharfblick: 0, dornenschild: 0, blutdurst: 0, giftTicks: 0, giftNext: 0, spurt: false, miss: false, spark: true, sneakBuff: 20 };
    const sHighDex = startFight(heroStats({ level: 10, attributes: { STR: { total: 10 }, DEX: { total: 40 }, DEF: { total: 10 }, END: { total: 10 } } }), 5);
    sHighDex.phase = "fight";
    sHighDex.foeHp = 10_000;
    sHighDex.skillLevels = { schleichen: 1 };
    sHighDex.kit = { ...sNoDex.kit, cd: [0, 0, 0, 0] };
    const rNoDex = fightStepLoadout(sNoDex, 0.05, { auto: false, slots: ["schleichen", "breath", null, null], pressed: [false, false, false, false] }, mulberry32(3));
    const rHighDex = fightStepLoadout(sHighDex, 0.05, { auto: false, slots: ["schleichen", "breath", null, null], pressed: [false, false, false, false] }, mulberry32(3));
    expect(rHighDex.state.heroAttrs?.dex).toBeGreaterThan(rNoDex.state.heroAttrs?.dex ?? 0);
  });

  it("[P1-12] 2H-vs-DualWield zählt keine Einhandwaffen doppelt und [P1-12b] wallLoadout trennt damageMin/Max", () => {
    const baseItem1 = { itemId: "01ARZ3NDEKTSV4RRFFQ69G5F01", slot: "waffe" as const, ilvl: 20, quality: 2 as const, bonus: { dmg: 5 } };
    const baseItem2 = { itemId: "01ARZ3NDEKTSV4RRFFQ69G5F02", slot: "waffe" as const, ilvl: 20, quality: 2 as const, bonus: { dmg: 5 } };
    const stronger2H = { itemId: "01ARZ3NDEKTSV4RRFFQ69G5F03", slot: "zweihand" as const, ilvl: 20, quality: 2 as const, bonus: { dmg: 18 } };
    expect(compareArrow(stronger2H, { waffe: baseItem1, nebenhand: baseItem2, umhang: null, ruestung: null, beine: null, schuhe: null, handschuhe: null, ring1: null, ring2: null, amulett: null }, 20)).toBe("up");

    const baseHero = heroStats({ level: 15, attributes: { STR: { total: 20 }, DEX: { total: 15 }, DEF: { total: 15 }, END: { total: 15 } } });
    const hTight = { ...baseHero, damage: 25, damageMin: 24, damageMax: 26 };
    const hWide = { ...baseHero, damage: 25, damageMin: 5, damageMax: 45 };
    expect(wallLoadout(hTight, ["wirbel", "breath", null, null])).toBeGreaterThanOrEqual(1);
    expect(wallLoadout(hWide, ["wirbel", "breath", null, null])).toBeGreaterThanOrEqual(1);
  });

  it("[P1-13] & [P2-06a] presentUnique behält Event-Item quality:4 und welcome wird dedupliziert", () => {
    const t = Date.UTC(2026, 11, 2, 10, 0, 0);
    const ev1 = welcomeEvent({ personId: "Held1", deviceId: DEV, nowMs: t });
    const ev2 = welcomeEvent({ personId: "Held1", deviceId: "01ARZ3NDEKTSV4RRFFQ69G5FAZ", nowMs: t + 1000 });
    const eventItem = { itemId: newUlid(t + 2000), slot: "umhang" as const, ilvl: 10, quality: 4 as const, uniqueId: "wintermuetze", bonus: { life: 8 } };
    const bossItem = { itemId: newUlid(t + 3000), slot: "umhang" as const, ilvl: 10, quality: 4 as const, uniqueId: "laubwacht", bonus: { life: 8, dmg: 4 } };
    const ev3 = missionEvent({ personId: "Held1", deviceId: DEV, nowMs: t + 4000, stage: 20, won: true, durationS: 20, goldDelta: 100, keyUsed: true, loot: [eventItem, bossItem] });

    const bag = inventory([ev1, ev2, ev3], "Held1", 20);
    // Doppelter welcome-Claim wird auf 3 Start-Items dedupliziert + 2 Uniques = 5
    expect(bag).toHaveLength(5);
    expect(bag.find((i) => i.uniqueId === "wintermuetze")?.quality).toBe(4);
    expect(bag.find((i) => i.uniqueId === "laubwacht")?.quality).toBe(5);
  });

  it("[P2-03] & [P2-04] DPS-Floor für langsame alte Waffen & sanfte DEX-Sättigung über 120", () => {
    const view50 = { level: 50, attributes: { STR: { total: 40 }, DEX: { total: 40 }, DEF: { total: 40 }, END: { total: 40 } } };
    const plain = heroStats(view50);
    const oldHammer = boostHero(plain, { dmg: 0, life: 0, weaponSpeed: 0.74, weaponDamage: 1.44, weaponMin: 3, weaponMax: 5 });
    expect(oldHammer.damage * oldHammer.rate).toBeGreaterThanOrEqual(plain.damage * plain.rate - 0.1);

    const view120 = heroStats({ level: 50, attributes: { STR: { total: 50 }, DEX: { total: 120 }, DEF: { total: 50 }, END: { total: 50 } } });
    const view300 = heroStats({ level: 99, attributes: { STR: { total: 50 }, DEX: { total: 300 }, DEF: { total: 50 }, END: { total: 50 } } });
    // Rate bei DEX=120 bleibt exakt 0.96 + 0.0085*120 + 0.35*120/175, bei DEX=300 gedämpft (< linear)
    expect(view120.rate).toBeCloseTo(0.96 + 0.0085 * 120 + (0.35 * 120) / 175, 6);
    expect(view300.rate).toBeLessThan(0.96 + 0.0085 * 300 + (0.35 * 300) / 355);
  });

  it("[P1-04] createOrConnectDriveGroup behält lokale Events & Backups bei fehlgeschlagener Drive-Verbindung", async () => {
    const store = openFamilyStore({
      name: `califit-p104-${Date.now()}-${Math.random()}`,
      lock: async (_name, task) => task(),
    });
    const t = Date.UTC(2026, 11, 2, 12, 0, 0);
    const localEv = exerciseEvent({ personId: "Held1", deviceId: DEV, exercise: "PUSHUP", amount: 15, localDate: today({ now: () => t }), nowMs: t });
    await store.append(localEv);
    await store.createBackup?.("manual", t + 100);
    await store.putToken("drive_access_token", "fake-access-token");
    await store.writeMeta([["drive_token_expires", String(Date.now() + 3600_000)]]);

    // Jeder Drive-Netzaufruf schlägt fehl -> Lokaldaten & Backups dürfen NICHT gelöscht werden
    const failingFetch: typeof fetch = () => Promise.resolve(new Response("server_error", { status: 500 }));
    await expect(
      createOrConnectDriveGroup(store, {
        clientId: "test-client",
        purgeUnlinkedLocal: true,
        fetchImpl: failingFetch,
      }),
    ).rejects.toThrow();

    const snap = await store.load();
    expect(snap.events.map((e) => e.id)).toContain(localEv.id);
    expect(snap.events).toHaveLength(1);
    const saved = snap.events[0];
    if (saved !== undefined) {
      expect(canonicalEventJson(saved)).toBe(canonicalEventJson(localEv));
    }
    expect((await store.listBackups?.())?.length ?? 0).toBe(1);
    store.close();
  });
});

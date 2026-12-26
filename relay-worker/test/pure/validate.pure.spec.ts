import { describe, expect, it } from "vitest";
import { checkEvent, eventByteLength } from "../../src/validate";

describe("validate (node)", () => {
  it("rejects non-objects", () => {
    expect(checkEvent(null).ok).toBe(false);
    expect(checkEvent("x").ok).toBe(false);
  });

  it("measures event bytes", () => {
    expect(eventByteLength({ a: 1 })).toBeGreaterThan(0);
  });

  it("prüft LookChosen auf exakte Indizes", () => {
    const raw = {
      id: "01AAAAAAAAAAAAAAAAAAAAAAAA",
      type: "LookChosen",
      personId: "Held1",
      deviceId: "01BBBBBBBBBBBBBBBBBBBBBBBB",
      createdAt: "2026-11-26T08:00:00Z",
      localDate: "2026-11-26",
      schemaVersion: 1,
      payload: { sex: "w", hair: 4, hairColor: 5, eyeColor: 4, top: 7, pants: 0, shoes: 7 },
    };
    expect(checkEvent(raw).ok).toBe(true);
    expect(checkEvent({ ...raw, payload: { ...raw.payload, hair: 5 } }).ok).toBe(false);
    expect(checkEvent({ ...raw, payload: { ...raw.payload, hairColor: 6 } }).ok).toBe(false);
    expect(checkEvent({ ...raw, payload: { ...raw.payload, eyeColor: 5 } }).ok).toBe(false);
    expect(checkEvent({ ...raw, payload: { ...raw.payload, top: 8 } }).ok).toBe(false);
    expect(checkEvent({ ...raw, payload: { ...raw.payload, shoes: 1.2 } }).ok).toBe(false);
    expect(checkEvent({ ...raw, payload: { ...raw.payload, cape: 0 } }).ok).toBe(false);
    expect(checkEvent({ ...raw, payload: { ...raw.payload, sex: "x" } }).ok).toBe(false);
  });

  it("prüft MissionCompleted und IdleCollected", () => {
    const now = Date.parse("2026-11-26T18:00:00Z");
    const mission = {
      id: "01AAAAAAAAAAAAAAAAAAAAAAAA",
      type: "MissionCompleted",
      personId: "Held1",
      deviceId: "01BBBBBBBBBBBBBBBBBBBBBBBB",
      createdAt: "2026-11-26T18:00:00Z",
      localDate: "2026-11-26",
      schemaVersion: 1,
      payload: {
        durationS: 30,
        goldDelta: 62,
        keyUsed: true,
        loot: [{ ilvl: 4, itemId: "01CCCCCCCCCCCCCCCCCCCCCCCC", quality: 0, slot: "waffe" }],
        missionId: "w1",
        rulesVersion: 1,
        stage: 1,
        stars: 1,
        won: true,
      },
    };
    expect(checkEvent(mission, now).ok).toBe(true);
    const lost = { ...mission, payload: { ...mission.payload, loot: [] } as Record<string, unknown> };
    delete lost.payload.keyUsed;
    lost.payload.won = false;
    expect(checkEvent(lost, now).ok).toBe(true);
    expect(checkEvent({ ...mission, payload: { ...mission.payload, won: "ja" } }, now).ok).toBe(false);
    expect(checkEvent({ ...mission, payload: { ...mission.payload, extra: 1 } }, now).ok).toBe(false);
    expect(checkEvent({ ...mission, payload: { ...mission.payload, stars: 2 } }, now).ok).toBe(false);
    expect(checkEvent({ ...mission, payload: { ...mission.payload, durationS: 0 } }, now).ok).toBe(false);
    expect(checkEvent({ ...mission, payload: { ...mission.payload, goldDelta: 999999 } }, now).ok).toBe(false);
    expect(checkEvent({ ...mission, payload: { ...mission.payload, keyUsed: "ja" } }, now).ok).toBe(false);
    expect(checkEvent({ ...mission, payload: { ...mission.payload, loot: {} } }, now).ok).toBe(false);
    expect(checkEvent({ ...mission, payload: { ...mission.payload, loot: [{ ilvl: 4, itemId: "01CCCCCCCCCCCCCCCCCCCCCCCC", quality: 0 }] } }, now).ok).toBe(false);
    expect(checkEvent({ ...mission, payload: { ...mission.payload, loot: [{ ilvl: 4, itemId: "kurz", quality: 0, slot: "hut" }] } }, now).ok).toBe(false);
    const idle = {
      ...mission,
      type: "IdleCollected",
      payload: {
        fromTs: "2026-11-26T16:00:00Z",
        toTs: "2026-11-26T18:00:00Z",
        rulesVersion: 1,
        goldDelta: 4,
        materials: { holz: 1 },
      },
    };
    expect(checkEvent(idle, now).ok).toBe(true);
    expect(checkEvent({ ...idle, payload: { ...idle.payload, extra: 1 } }, now).ok).toBe(false);
    expect(checkEvent({ ...idle, payload: { ...idle.payload, fromTs: "gestern" } }, now).ok).toBe(false);
    expect(checkEvent({ ...idle, payload: { ...idle.payload, goldDelta: -1 } }, now).ok).toBe(false);
    expect(checkEvent({ ...idle, payload: { ...idle.payload, toTs: "2026-11-26T16:00:00Z" } }, now).ok).toBe(false);
    expect(checkEvent({ ...idle, payload: { ...idle.payload, toTs: "2026-11-26T18:10:00Z" } }, now).ok).toBe(false);
    expect(checkEvent({ ...idle, payload: { ...idle.payload, goldDelta: 999999999 } }, now).ok).toBe(false);
    expect(checkEvent({ ...idle, payload: { ...idle.payload, materials: [] } }, now).ok).toBe(false);
    expect(checkEvent({ ...idle, payload: { ...idle.payload, materials: { holz: -1 } } }, now).ok).toBe(false);
  });

  it("nimmt Bonusformat, Gebietswahl und Anlegen an", () => {
    const now = Date.parse("2026-11-26T18:00:00Z");
    const item = "01CCCCCCCCCCCCCCCCCCCCCCCC";
    const mission = {
      id: "01AAAAAAAAAAAAAAAAAAAAAAAA",
      type: "MissionCompleted",
      personId: "Held1",
      deviceId: "01BBBBBBBBBBBBBBBBBBBBBBBB",
      createdAt: "2026-11-26T18:00:00Z",
      localDate: "2026-11-26",
      schemaVersion: 1,
      payload: {
        durationS: 30,
        goldDelta: 62,
        keyUsed: true,
        loot: [{ ilvl: 4, itemId: item, quality: 4, slot: "zweihand", bonus: { dmg: 4, nochNicht: 1 }, uniqueId: "klingenRing" }],
        missionId: "w1",
        rulesVersion: 2,
        stage: 1,
        stars: 1,
        won: true,
      },
    };
    expect(checkEvent(mission, now).ok).toBe(true);
    expect(checkEvent({ ...mission, payload: { ...mission.payload, rulesVersion: 3 } }, now).ok).toBe(false);
    // quality 4 (Episch) mit >= 2 Boni ist regulär gültig; quality 6 oder quality 5 mit nur 1 Bonus ist ungültig!
    expect(checkEvent({ ...mission, payload: { ...mission.payload, loot: [{ ilvl: 4, itemId: item, quality: 4, slot: "waffe", bonus: { dmg: 4, life: 2 } }] } }, now).ok).toBe(true);
    expect(checkEvent({ ...mission, payload: { ...mission.payload, loot: [{ ilvl: 4, itemId: item, quality: 6, slot: "waffe", bonus: { dmg: 4, life: 2 } }] } }, now).ok).toBe(false);
    expect(checkEvent({ ...mission, payload: { ...mission.payload, loot: [{ ilvl: 4, itemId: item, quality: 5, slot: "waffe", bonus: {} }] } }, now).ok).toBe(false);
    expect(checkEvent({ ...mission, payload: { ...mission.payload, goldDelta: Math.ceil(220 * 1.03) + 1 } }, now).ok).toBe(false);
    const welcome = { ...mission.payload, missionId: "welcome", goldDelta: 300, loot: [{ ilvl: 1, itemId: item, quality: 0, slot: "ring" }], rulesVersion: 1 };
    expect(checkEvent({ ...mission, payload: welcome }, now).ok).toBe(true);
    expect(checkEvent({ ...mission, payload: { ...welcome, goldDelta: 301 } }, now).ok).toBe(false);
    const area = { ...mission, type: "IdleAreaChosen", payload: { areaId: 3 } };
    expect(checkEvent(area, now).ok).toBe(true);
    expect(checkEvent({ ...area, payload: { areaId: 3, extra: 1 } }, now).ok).toBe(false);
    const worn = { ...mission, type: "ItemEquipped", payload: { itemId: item, slot: "ring1" } };
    expect(checkEvent(worn, now).ok).toBe(true);
    expect(checkEvent({ ...worn, payload: { itemId: item, slot: "ring" } }, now).ok).toBe(false);
    const sold = { ...mission, type: "ItemSold", payload: { itemId: item, stage: 1, tier: 1 } };
    expect(checkEvent(sold, now).ok).toBe(true);
    expect(checkEvent({ ...sold, payload: { itemId: item, stage: 500, tier: 5 } }, now).ok).toBe(true);
    for (const bad of [{ stage: 1, tier: 0 }, { stage: 1, tier: 6 }, { stage: 0, tier: 1 }, { stage: 501, tier: 1 }, { stage: 1, tier: 1.5 }, { stage: 1 }, { tier: 1 }, { stage: 1, tier: 1, goldGained: 3 }]) {
      expect(checkEvent({ ...sold, payload: { itemId: item, ...bad } }, now).ok).toBe(false);
    }
    expect(checkEvent({ ...sold, payload: { itemId: "nicht-ulid", stage: 1, tier: 1 } }, now).ok).toBe(false);
    expect(checkEvent({ ...sold, payload: { stage: 1, tier: 1 } }, now).ok).toBe(false);
    const upgraded = {
      ...mission,
      type: "ItemUpgraded",
      payload: { itemId: item, kind: "rarity", ilvl: 4, quality: 2, bonus: { dmg: 3, critChance: 2 }, goldSpent: 320 },
    };
    expect(checkEvent(upgraded, now).ok).toBe(true);
    expect(checkEvent({ ...upgraded, payload: { ...upgraded.payload, kind: "other" } }, now).ok).toBe(false);
    expect(checkEvent({ ...upgraded, payload: { ...upgraded.payload, goldSpent: -1 } }, now).ok).toBe(false);
    const bought = {
      ...mission,
      type: "ChestBought",
      payload: { stage: 5, goldSpent: 250, loot: [{ ilvl: 3, itemId: item, quality: 1, slot: "waffe", bonus: { dmg: 2, critChance: 2 } }] },
    };
    expect(checkEvent(bought, now).ok).toBe(true);
    expect(checkEvent({ ...bought, payload: { ...bought.payload, stage: 0 } }, now).ok).toBe(false);
    const idle = {
      ...mission,
      type: "IdleCollected",
      payload: {
        fromTs: "2026-11-26T16:00:00Z",
        toTs: "2026-11-26T18:00:00Z",
        rulesVersion: 2,
        goldDelta: 4,
        materials: {},
        loot: [{ ilvl: 2, itemId: item, quality: 2, slot: "schuhe", bonus: { life: 3 } }],
      },
    };
    expect(checkEvent(idle, now).ok).toBe(true);
    // Unterstündiges Abholen mit Übertrag aus Vorfenster darf max. 1 Item enthalten (ceil(0.75h) = 1), aber niemals 2!
    const subHourIdle = {
      ...idle,
      payload: {
        ...idle.payload,
        fromTs: "2026-11-26T17:15:00Z",
        toTs: "2026-11-26T18:00:00Z",
        goldDelta: 2,
        loot: [{ ilvl: 2, itemId: item, quality: 1, slot: "schuhe", bonus: { life: 3 } }],
      },
    };
    expect(checkEvent(subHourIdle, now).ok).toBe(true);
    expect(
      checkEvent(
        {
          ...subHourIdle,
          payload: { ...subHourIdle.payload, loot: [...subHourIdle.payload.loot, { ilvl: 2, itemId: "01DDDDDDDDDDDDDDDDDDDDDDDD", quality: 1, slot: "ring", bonus: { dmg: 2 } }] },
        },
        now,
      ).ok,
    ).toBe(false);
    expect(checkEvent({ ...idle, payload: { ...idle.payload, loot: [{ ilvl: 2, itemId: item, quality: 4, slot: "schuhe", bonus: { life: 3 }, uniqueId: "x" }] } }, now).ok).toBe(false);
  });

  it("prüft SkillUnlocked und SkillLoadoutChosen", () => {
    const raw = {
      id: "01AAAAAAAAAAAAAAAAAAAAAAAA",
      type: "SkillUnlocked",
      personId: "Held1",
      deviceId: "01BBBBBBBBBBBBBBBBBBBBBBBB",
      createdAt: "2026-11-26T08:00:00Z",
      localDate: "2026-11-26",
      schemaVersion: 1,
      payload: { skillId: "spurt", goldSpent: 400 },
    };
    expect(checkEvent(raw).ok).toBe(true);
    expect(checkEvent({ ...raw, payload: { skillId: "Spurt", goldSpent: 400 } }).ok).toBe(false);
    expect(checkEvent({ ...raw, payload: { skillId: "spurt", goldSpent: -1 } }).ok).toBe(false);
    expect(checkEvent({ ...raw, payload: { skillId: "spurt" } }).ok).toBe(false);
    const slots = { ...raw, type: "SkillLoadoutChosen", payload: { slots: ["charge", "breath", null, "spurt"] } };
    expect(checkEvent(slots).ok).toBe(true);
    expect(checkEvent({ ...slots, payload: { slots: ["spurt", "spurt", null, null] } }).ok).toBe(false);
    expect(checkEvent({ ...slots, payload: { slots: ["charge", "breath", null] } }).ok).toBe(false);
    // 0.30.0: Kalenderdatum, bekannte Skill-IDs & ChestBought-Grenzen
    expect(checkEvent({ ...raw, localDate: "2026-02-30" }).ok).toBe(false);
    expect(checkEvent({ ...raw, payload: { skillId: "unknownSkill", goldSpent: 400 } }).ok).toBe(false);
    expect(checkEvent({ ...slots, payload: { slots: ["charge", "unknownSkill", null, null] } }).ok).toBe(false);
  });
});
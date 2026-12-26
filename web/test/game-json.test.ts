import { describe, expect, it } from "vitest";
import { canonicalEventJson, parseEventJson, project } from "../src/engine";

const DEVICE = "01ADMNADMNADMNADMNADMNADMN";
const ITEM = "01ARZ3NDEKTSV4RRFFQ69G5FB1";

function raw(id: string, type: string, payload: Record<string, unknown>, createdAt = "2026-11-26T18:00:00Z"): string {
  return JSON.stringify({
    id,
    type,
    personId: "Held1",
    deviceId: DEVICE,
    createdAt,
    localDate: createdAt.slice(0, 10),
    schemaVersion: 1,
    payload,
  });
}

const win = {
  durationS: 30,
  goldDelta: 62,
  keyUsed: true,
  loot: [{ ilvl: 4, itemId: ITEM, quality: 2, slot: "ruestung" }],
  missionId: "w1",
  rulesVersion: 1,
  stage: 1,
  stars: 1,
  won: true,
};

const loss = {
  durationS: 30,
  goldDelta: 8,
  loot: [],
  missionId: "w2",
  rulesVersion: 1,
  stage: 2,
  stars: 1,
  won: false,
};

describe("Spielereignisse", () => {
  it("geht verlustfrei durch die kanonische Form", () => {
    for (const [id, payload] of [
      ["01ARZ3NDEKTSV4RRFFQ69G5FB3", win],
      ["01ARZ3NDEKTSV4RRFFQ69G5FB4", loss],
    ] as const) {
      const event = parseEventJson(raw(id, "MissionCompleted", payload));
      expect(event).not.toBeNull();
      expect(parseEventJson(canonicalEventJson(event!))).toEqual(event);
    }
    const idle = parseEventJson(
      raw("01ARZ3NDEKTSV4RRFFQ69G5FB5", "IdleCollected", {
        fromTs: "2026-11-26T08:00:00Z",
        toTs: "2026-11-26T10:00:00Z",
        rulesVersion: 1,
        goldDelta: 3,
        materials: { holz: 2 },
      }),
    );
    expect(idle).not.toBeNull();
    expect(parseEventJson(canonicalEventJson(idle!))).toEqual(idle);
    expect(canonicalEventJson(idle!)).not.toContain("keyUsed");
  });

  it("weist jede ungültige Mission und jede ungültige Idle-Spanne ab", () => {
    const reject = [
      raw("01ARZ3NDEKTSV4RRFFQ69G5FB6", "MissionCompleted", { ...win, won: "ja" }),
      raw("01ARZ3NDEKTSV4RRFFQ69G5FB6", "MissionCompleted", { ...win, extra: 1 }),
      raw("01ARZ3NDEKTSV4RRFFQ69G5FB6", "MissionCompleted", { ...win, stars: 2 }),
      raw("01ARZ3NDEKTSV4RRFFQ69G5FB6", "MissionCompleted", { ...win, stage: 0, missionId: "w0" }),
      raw("01ARZ3NDEKTSV4RRFFQ69G5FB6", "MissionCompleted", { ...win, keyUsed: "nein" }),
      raw("01ARZ3NDEKTSV4RRFFQ69G5FB6", "MissionCompleted", { ...loss, keyUsed: true }),
      raw("01ARZ3NDEKTSV4RRFFQ69G5FB6", "MissionCompleted", { ...win, loot: "keins" }),
      raw("01ARZ3NDEKTSV4RRFFQ69G5FB6", "MissionCompleted", { ...win, loot: [{}, {}, {}, {}] }),
      raw("01ARZ3NDEKTSV4RRFFQ69G5FB6", "MissionCompleted", { ...win, loot: ["x"] }),
      raw("01ARZ3NDEKTSV4RRFFQ69G5FB6", "MissionCompleted", { ...win, loot: [{ ...win.loot[0], extra: 1 }] }),
      raw("01ARZ3NDEKTSV4RRFFQ69G5FB6", "MissionCompleted", { ...win, loot: [{ ...win.loot[0], itemId: "kurz" }] }),
      raw("01ARZ3NDEKTSV4RRFFQ69G5FB6", "MissionCompleted", { ...win, loot: [{ ...win.loot[0], slot: "hut" }] }),
      raw("01ARZ3NDEKTSV4RRFFQ69G5FB6", "MissionCompleted", { ...win, loot: [{ ...win.loot[0], ilvl: 0 }] }),
      raw("01ARZ3NDEKTSV4RRFFQ69G5FB6", "MissionCompleted", { ...win, loot: [{ ...win.loot[0], quality: 6 }] }),
      raw("01ARZ3NDEKTSV4RRFFQ69G5FB6", "MissionCompleted", { ...win, rulesVersion: 3 }),
      raw("01ARZ3NDEKTSV4RRFFQ69G5FB6", "IdleCollected", { fromTs: "2026-11-26T08:00:00Z", extra: 1 }),
      raw("01ARZ3NDEKTSV4RRFFQ69G5FB6", "IdleCollected", {
        fromTs: "gestern",
        toTs: "2026-11-26T10:00:00Z",
        rulesVersion: 1,
        goldDelta: 1,
        materials: {},
      }),
      raw("01ARZ3NDEKTSV4RRFFQ69G5FB6", "IdleCollected", {
        fromTs: "2026-11-26T08:00:00Z",
        toTs: "2026-11-26T10:00:00Z",
        rulesVersion: 1,
        goldDelta: -1,
        materials: {},
      }),
      raw("01ARZ3NDEKTSV4RRFFQ69G5FB6", "IdleCollected", {
        fromTs: "2026-11-26T10:00:00Z",
        toTs: "2026-11-26T08:00:00Z",
        rulesVersion: 1,
        goldDelta: 1,
        materials: {},
      }),
      raw("01ARZ3NDEKTSV4RRFFQ69G5FB6", "IdleCollected", {
        fromTs: "2026-11-01T00:00:00Z",
        toTs: "2026-11-20T00:00:00Z",
        rulesVersion: 1,
        goldDelta: 1,
        materials: {},
      }),
      raw("01ARZ3NDEKTSV4RRFFQ69G5FB6", "IdleCollected", {
        fromTs: "2026-11-26T08:00:00Z",
        toTs: "2026-11-26T10:00:00Z",
        rulesVersion: 1,
        goldDelta: 9_999_999_999,
        materials: {},
      }),
      raw("01ARZ3NDEKTSV4RRFFQ69G5FB6", "IdleCollected", {
        fromTs: "2026-11-26T08:00:00Z",
        toTs: "2026-11-26T10:00:00Z",
        rulesVersion: 1,
        goldDelta: 1,
        materials: [],
      }),
      raw("01ARZ3NDEKTSV4RRFFQ69G5FB6", "IdleCollected", {
        fromTs: "2026-11-26T08:00:00Z",
        toTs: "2026-11-26T10:00:00Z",
        rulesVersion: 1,
        goldDelta: 1,
        materials: { holz: -1 },
      }),
    ];
    for (const body of reject) {
      expect(parseEventJson(body)).toBeNull();
    }
  });

  it("nimmt das Bonusformat von 0.7.4 an und weist die falsche Form ab", () => {
    const base = { ...win, keyUsed: true, rulesVersion: 2 as const };
    const plain = { ilvl: 4, itemId: ITEM, quality: 3, slot: "ring" };
    const rich = { ...plain, quality: 4, bonus: { dmg: 4, nochNicht: 2 }, uniqueId: "klingenRing" };
    expect(parseEventJson(raw("01ARZ3NDEKTSV4RRFFQ69G5FC1", "MissionCompleted", { ...win, loot: [plain] }))).not.toBeNull();
    const parsed = parseEventJson(raw("01ARZ3NDEKTSV4RRFFQ69G5FC2", "MissionCompleted", { ...base, loot: [rich] }));
    expect(parsed?.payload).toMatchObject({ type: "MissionCompleted", rulesVersion: 2 });
    expect(parseEventJson(canonicalEventJson(parsed!))).toEqual(parsed);
    const cap = 220;
    expect(parseEventJson(raw("01ARZ3NDEKTSV4RRFFQ69G5FC3", "MissionCompleted", { ...win, goldDelta: cap, loot: [] }))).not.toBeNull();
    const welcome = { ...win, missionId: "welcome", goldDelta: 300, loot: [{ ilvl: 1, itemId: ITEM, quality: 0, slot: "amulett" }] };
    expect(parseEventJson(raw("01ARZ3NDEKTSV4RRFFQ69G5FC4", "MissionCompleted", welcome))).not.toBeNull();
    const idle = parseEventJson(
      raw("01ARZ3NDEKTSV4RRFFQ69G5FC5", "IdleCollected", {
        fromTs: "2026-11-26T08:00:00Z",
        toTs: "2026-11-26T10:00:00Z",
        rulesVersion: 2,
        goldDelta: 1,
        materials: {},
        loot: [{ ilvl: 2, itemId: ITEM, quality: 1, slot: "beine", bonus: { life: 2 } }],
      }),
    );
    expect(idle).not.toBeNull();
    expect(parseEventJson(raw("01ARZ3NDEKTSV4RRFFQ69G5FC6", "IdleAreaChosen", { areaId: 2 }))).not.toBeNull();
    expect(parseEventJson(raw("01ARZ3NDEKTSV4RRFFQ69G5FC7", "ItemEquipped", { itemId: ITEM, slot: "nebenhand" }))).not.toBeNull();
    const rejected = [
      raw("01ARZ3NDEKTSV4RRFFQ69G5FC8", "MissionCompleted", { ...base, loot: [{ ...rich, quality: 6 }] }),
      raw("01ARZ3NDEKTSV4RRFFQ69G5FC8", "MissionCompleted", { ...base, loot: [{ ...rich, bonus: { dmg: -1 } }] }),
      raw("01ARZ3NDEKTSV4RRFFQ69G5FC8", "MissionCompleted", { ...base, loot: [{ ...rich, bonus: { dmg: 101 } }] }),
      raw("01ARZ3NDEKTSV4RRFFQ69G5FC8", "MissionCompleted", { ...base, loot: [{ ...rich, bonus: { "1dmg": 1 } }] }),
      raw("01ARZ3NDEKTSV4RRFFQ69G5FC8", "MissionCompleted", {
        ...base,
        loot: [{ ...rich, bonus: { a: 1, b: 1, c: 1, d: 1, e: 1, f: 1, g: 1 } }],
      }),
      raw("01ARZ3NDEKTSV4RRFFQ69G5FC8", "MissionCompleted", { ...win, goldDelta: cap + 1, loot: [] }),
      raw("01ARZ3NDEKTSV4RRFFQ69G5FC8", "MissionCompleted", { ...welcome, goldDelta: 301 }),
      raw("01ARZ3NDEKTSV4RRFFQ69G5FC8", "MissionCompleted", { ...loss, loot: [plain] }),
      raw("01ARZ3NDEKTSV4RRFFQ69G5FC8", "MissionCompleted", { ...win, keyUsed: false, loot: [plain] }),
      raw("01ARZ3NDEKTSV4RRFFQ69G5FC8", "IdleCollected", {
        fromTs: "2026-11-26T08:00:00Z",
        toTs: "2026-11-26T10:00:00Z",
        rulesVersion: 2,
        goldDelta: 1,
        materials: {},
      }),
      raw("01ARZ3NDEKTSV4RRFFQ69G5FC8", "IdleCollected", {
        fromTs: "2026-11-26T08:00:00Z",
        toTs: "2026-11-26T09:00:00Z",
        rulesVersion: 2,
        goldDelta: 1,
        materials: {},
        loot: [
          { ilvl: 2, itemId: ITEM, quality: 1, slot: "beine", bonus: { life: 2 } },
          { ilvl: 2, itemId: ITEM, quality: 1, slot: "schuhe", bonus: { life: 1 } },
        ],
      }),
      raw("01ARZ3NDEKTSV4RRFFQ69G5FC8", "ItemEquipped", { itemId: ITEM, slot: "zweihand" }),
      raw("01ARZ3NDEKTSV4RRFFQ69G5FC8", "IdleAreaChosen", { areaId: 0, extra: 1 }),
      raw("01ARZ3NDEKTSV4RRFFQ69G5FC8", "MissionCompleted", { ...base, loot: [{ ...plain, quality: 2, bonus: { dmg: 2 }, uniqueId: "klingenRing" }] }),
      raw("01ARZ3NDEKTSV4RRFFQ69G5FC8", "MissionCompleted", { ...base, loot: [{ ...plain, quality: 2, bonus: [] }] }),
    ];
    for (const body of rejected) {
      expect(parseEventJson(body)).toBeNull();
    }
    const chosen = parseEventJson(raw("01ARZ3NDEKTSV4RRFFQ69G5FD1", "IdleAreaChosen", { areaId: 1 }));
    const other = parseEventJson(raw("01ARZ3NDEKTSV4RRFFQ69G5FD1", "IdleAreaChosen", { areaId: 2 }));
    const worn = parseEventJson(raw("01ARZ3NDEKTSV4RRFFQ69G5FD2", "ItemEquipped", { itemId: ITEM, slot: "ring2" }));
    expect(chosen).not.toBeNull();
    expect(other).not.toBeNull();
    expect(worn).not.toBeNull();
    expect(project([worn!], "2026-11-26").Held1.view.level).toBe(1);
    expect(() => project([chosen!, other!], "2026-11-26")).toThrow(/widerspricht/);
    expect(project([chosen!, chosen!], "2026-11-26").Held1.view.level).toBe(1);
  });
});

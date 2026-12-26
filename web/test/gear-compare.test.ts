import { describe, expect, it } from "vitest";
import { capBonus, BONUS_KEYS, type BonusName } from "../src/game/bonus-keys";
import { mulberry32 } from "../src/game/fight";
import { rollTierStat } from "../src/game/drops";
import { heroStats } from "../src/game/hero";
import type { EquipSlot, LootItem } from "../src/engine/types";
import type { Worn } from "../src/game/worn";
import { bonusFromGear } from "../src/game/worn";
import { compareArrow, compareSlot, compareStats, computeWornDeltas, simulateEquipWorn, simulateUnequipWorn } from "../src/ui/gear-screen-model";

const SLOTS: EquipSlot[] = ["waffe", "nebenhand", "umhang", "ruestung", "beine", "schuhe", "handschuhe", "ring1", "ring2", "amulett"];

function piece(slot: LootItem["slot"], bonus: Record<string, number>, extra: Partial<LootItem> = {}): LootItem {
  return { itemId: extra.itemId ?? `${slot}-${Object.keys(bonus).join("-")}`, slot, ilvl: extra.ilvl ?? 10, quality: extra.quality ?? 0, bonus, ...extra };
}

function blank(): Worn {
  return Object.fromEntries(SLOTS.map((slot) => [slot, null])) as Worn;
}

describe("compareStats", () => {
  it("rechnet gegen einen leeren Platz als Verbesserung von 0", () => {
    const rows = compareStats(piece("waffe", { dmg: 8 }), blank(), 10);
    expect(rows).toEqual([{ key: "dmg", mine: 8, rawMine: 8, theirs: 0, delta: 8, asleep: false, tone: "up" }]);
  });

  it("unterscheidet besser, schlechter und gleich", () => {
    const worn = blank();
    worn.waffe = piece("waffe", { dmg: 5 }, { itemId: "liegt" });
    worn.nebenhand = piece("schild", { life: 1 }, { itemId: "hand" });
    expect(compareStats(piece("waffe", { dmg: 8 }), worn, 10)[0]).toMatchObject({ delta: 3, tone: "up" });
    expect(compareStats(piece("waffe", { dmg: 2 }), worn, 10)[0]).toMatchObject({ delta: -3, tone: "down" });
    expect(compareStats(piece("waffe", { dmg: 5 }), worn, 10)[0]).toMatchObject({ delta: 0, tone: "same" });
  });

  it("zählt einen fehlenden Schlüssel als 0", () => {
    const worn = blank();
    worn.amulett = piece("amulett", { dmg: 4 }, { itemId: "alt" });
    const rows = compareStats(piece("amulett", { life: 6 }), worn, 10);
    expect(rows.find((row) => row.key === "life")).toMatchObject({ mine: 6, theirs: 0, tone: "up" });
    expect(rows.find((row) => row.key === "dmg")).toMatchObject({ mine: 0, theirs: 4, tone: "down" });
  });

  it("vergleicht Sturmherz mit einem einfacheren Amulett", () => {
    const worn = blank();
    worn.amulett = piece("amulett", { life: 6 }, { itemId: "einfach", ilvl: 20 });
    const rows = compareStats(piece("amulett", { dmg: 8, life: 5, magicFind: 6 }, { itemId: "sturm", uniqueId: "sturmherz", quality: 4, ilvl: 20 }), worn, 20);
    expect(rows.find((row) => row.key === "dmg")).toMatchObject({ tone: "up", delta: 8 });
    expect(rows.find((row) => row.key === "life")).toMatchObject({ tone: "down", delta: -1 });
    expect(rows.find((row) => row.key === "magicFind")).toMatchObject({ tone: "up", delta: 6 });
  });

  it("gibt einem unbekannten Schlüssel keinen Vergleichspfeil und aktiviert Goldfund", () => {
    const rows = compareStats(piece("ring", { gold: 4, dmg: 2, nochNicht: 3 }), blank(), 10);
    const gold = rows.find((row) => row.key === "gold");
    expect(gold?.asleep).toBe(false);
    const unknown = rows.find((row) => row.key === "nochNicht");
    expect(unknown?.asleep).toBe(true);
    expect(unknown && !unknown.asleep && unknown.tone !== "same").toBe(false);
    expect(rows.find((row) => row.key === "dmg")?.asleep).toBe(false);
  });

  it("rechnet Zweihand gegen Waffe und Nebenhand zusammen", () => {
    const worn = blank();
    worn.waffe = piece("waffe", { dmg: 10 }, { itemId: "schwert" });
    worn.nebenhand = piece("schild", { life: 4 }, { itemId: "schild" });
    const rows = compareStats(piece("zweihand", { dmg: 16 }), worn, 10);
    expect(rows.find((row) => row.key === "dmg")).toMatchObject({ theirs: 10, delta: 6, tone: "up" });
    expect(rows.find((row) => row.key === "life")).toMatchObject({ mine: 0, theirs: 4, tone: "down" });
  });

  it("wählt Ring 1 oder Ring 2", () => {
    const worn = blank();
    const first = piece("ring", { dmg: 3 }, { itemId: "eins" });
    expect(compareSlot(first, worn)).toBe("ring1");
    worn.ring1 = first;
    const second = piece("ring", { dmg: 1 }, { itemId: "zwei" });
    expect(compareSlot(second, worn)).toBe("ring2");
    expect(compareStats(second, worn, 10)[0]).toMatchObject({ theirs: 0, tone: "up" });
    worn.ring2 = second;
    expect(compareSlot(second, worn)).toBe("ring2");
  });

  it("vergleicht auch einen gesperrten Gegenstand", () => {
    const worn = blank();
    worn.ruestung = piece("ruestung", { life: 9 }, { itemId: "alt", ilvl: 3 });
    const rows = compareStats(piece("ruestung", { life: 4 }, { ilvl: 40 }), worn, 3);
    expect(rows[0]).toMatchObject({ mine: 4, theirs: 9, tone: "down" });
  });

  it("P0-06: skaliert Vergleiche sanft nach itemLevelScale und berücksichtigt Neben-Affixe", () => {
    const worn = blank();
    worn.waffe = piece("waffe", { dmg: 5, hit: 4 }, { itemId: "lv20-schwert", ilvl: 20, quality: 1 });
    worn.nebenhand = piece("schild", { block: 12 }, { itemId: "lv20-schild", ilvl: 20, quality: 0 });
    const weakOld = piece("waffe", { dmg: 6 }, { itemId: "lv2-schwert", ilvl: 2, quality: 0 });
    const rows = compareStats(weakOld, worn, 20);
    expect(rows.find((r) => r.key === "dmg")).toMatchObject({ mine: 2.4, theirs: 5, delta: -2.6, tone: "down" });
    expect(compareArrow(weakOld, worn, 20)).toBe("down");

    // Lila 4-Affix-Item gewinnt gegen einfaches weißes Item mit leicht höherem Hauptwert
    const wornWhite = blank();
    wornWhite.ruestung = piece("ruestung", { life: 4 }, { itemId: "weiss", ilvl: 20, quality: 0 });
    const epic = piece("ruestung", { life: 3, dmg: 4, critChance: 4, hit: 4 }, { itemId: "lila", ilvl: 20, quality: 3 });
    expect(compareArrow(epic, wornWhite, 20)).toBe("up");
  });

  it("wendet weiche Diminishing-Returns-Deckel ab dem Soft-Cap an", () => {
    expect(capBonus({ dmg: 40, life: 40, magicFind: 60 }).dmg).toBe(40);
    expect(capBonus({ dmg: 50, life: 50, magicFind: 80 }).dmg).toBe(48.9);
    expect(capBonus({ dmg: 50, life: 50, magicFind: 80 }).magicFind).toBe(75);
    expect(capBonus({ dmg: 10_000 }).dmg).toBeLessThanOrEqual(120);
    expect(capBonus({ gold: 10 }).gold).toBe(10);
  });

  it("computeWornDeltas berechnet komplette Vorher/Nachher-Abweichungen inkl. 2H-/Schildwechsel", () => {
    const baseHero = heroStats({
      level: 12,
      attributes: { STR: { total: 18 }, DEX: { total: 16 }, DEF: { total: 14 }, END: { total: 15 } },
    });
    const worn = blank();
    worn.waffe = piece("waffe", { dmg: 6 }, { itemId: "schwert", ilvl: 12, quality: 0 });
    worn.nebenhand = piece("schild", { block: 12, life: 5 }, { itemId: "schild", ilvl: 12, quality: 1 });

    const twoHand = piece("zweihand", { dmg: 14, critChance: 6 }, { itemId: "zweihaender", ilvl: 12, quality: 1 });
    const afterTwoHand = simulateEquipWorn(twoHand, worn, "waffe");
    expect(afterTwoHand.nebenhand).toBeNull();
    const deltas = computeWornDeltas({
      baseHero,
      beforeWorn: worn,
      afterWorn: afterTwoHand,
      level: 12,
      skillSlots: ["charge", "breath", null, null],
    });
    expect(deltas.find((d) => d.stat === "dps")?.tone).toBe("up");
    expect(deltas.find((d) => d.stat === "critChance")).toMatchObject({ tone: "up", text: "+6 %" });
    expect(deltas.find((d) => d.stat === "block")).toMatchObject({ tone: "down", text: "−12 %" });
    expect(deltas.find((d) => d.stat === "life")?.tone).toBe("down");

    const afterUnequip = simulateUnequipWorn(worn, "nebenhand");
    const unequipDeltas = computeWornDeltas({
      baseHero,
      beforeWorn: worn,
      afterWorn: afterUnequip,
      level: 12,
      skillSlots: ["charge", "breath", null, null],
    });
    expect(unequipDeltas.find((d) => d.stat === "block")).toMatchObject({ tone: "down", text: "−12 %" });
  });

  it("liefert für eigene Gegenstands-Zeilen nie 0 % trotz Vergleichs-Verlust", () => {
    const worn = blank();
    worn.ruestung = piece("ruestung", { life: 8, gold: 9 }, { itemId: "alt", ilvl: 10, quality: 1 });
    const lila = piece("ruestung", { life: 9, armor: 5, dodge: 4, cdr: 3 }, { itemId: "neu", ilvl: 10, quality: 3 });
    const rows = compareStats(lila, worn, 10);
    const ownRows = rows.filter((r) => (r.rawMine ?? 0) > 0 || r.mine > 0);
    expect(ownRows.some((r) => r.key === "gold")).toBe(false);
    expect(ownRows).toHaveLength(4);
    expect(rows.find((r) => r.key === "gold")).toMatchObject({ mine: 0, theirs: 9, tone: "down" });

    const rng = mulberry32(99);
    for (let t = 1; t <= 25; t += 1) {
      for (const k of Object.keys(BONUS_KEYS) as BonusName[]) {
        expect(rollTierStat(t, k, false, rng)).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it("wertet Doppel-Roll-Items in compareArrow, bonusFromGear und computeWornDeltas korrekt", () => {
    const baseHero = heroStats({
      level: 30,
      attributes: { STR: { total: 40 }, DEX: { total: 35 }, DEF: { total: 30 }, END: { total: 35 } },
    });

    // Epischer Doppel-Roll-Schaden-Ring (3 Zeilen) schlägt regulären 4-Zeilen-Ring mit kleinerem Schaden + Gold
    const ringNormal = piece("ring", { dmg: 11, critChance: 8, life: 9, gold: 10 }, { itemId: "r-norm", ilvl: 30, quality: 4 });
    const ringDouble = piece("ring", { dmg: 22, critChance: 8, life: 9 }, { itemId: "r-dbl", ilvl: 30, quality: 4 });
    const dummyRing2 = piece("ring", { hit: 5 }, { itemId: "r-other", ilvl: 30, quality: 0 });
    const wornNormRing = blank();
    wornNormRing.ring1 = ringNormal;
    wornNormRing.ring2 = dummyRing2;
    expect(compareArrow(ringDouble, wornNormRing, 30, "ring1", baseHero)).toBe("up");
    const wornDblRing = blank();
    wornDblRing.ring1 = ringDouble;
    wornDblRing.ring2 = dummyRing2;
    expect(compareArrow(ringNormal, wornDblRing, 30, "ring1", baseHero)).toBe("down");

    // Gelbe Doppel-Roll-Waffe mit nur 2 Schlüsseln (quality: 3) wird über countOk mitgezählt (nicht 0!)
    const yellowDouble = piece("waffe", { dmg: 18, critChance: 7 }, { itemId: "w-yel-dbl", ilvl: 30, quality: 3 });
    const yellowWeak = piece("waffe", { dmg: 9, critChance: 7, gold: 6 }, { itemId: "w-yel-weak", ilvl: 30, quality: 3 });
    const shield = piece("schild", { block: 12 }, { itemId: "s-off", ilvl: 30, quality: 0 });
    expect(bonusFromGear([yellowDouble], 30).dmg).toBe(18);
    const wornWeakW = blank();
    wornWeakW.waffe = yellowWeak;
    wornWeakW.nebenhand = shield;
    expect(compareArrow(yellowDouble, wornWeakW, 30, "waffe", baseHero)).toBe("up");
    const deltas = computeWornDeltas({
      baseHero,
      beforeWorn: wornWeakW,
      afterWorn: simulateEquipWorn(yellowDouble, wornWeakW, "waffe"),
      level: 30,
      skillSlots: ["charge", "breath", null, null],
    });
    expect(deltas.find((d) => d.stat === "dps")?.tone).toBe("up");
    const wornDblW = blank();
    wornDblW.waffe = yellowDouble;
    wornDblW.nebenhand = shield;
    expect(compareArrow(yellowWeak, wornDblW, 30, "waffe", baseHero)).toBe("down");

    // Bereits hart am CDR-Cap (35 %): weiterer Doppel-Roll in CDR bringt nichts mehr und verliert gegen echte Kampfstats
    const wornCdrCap = blank();
    wornCdrCap.umhang = piece("umhang", { cdr: 20, armor: 10 }, { itemId: "c1", ilvl: 30, quality: 3 });
    wornCdrCap.amulett = piece("amulett", { cdr: 20, dmg: 10 }, { itemId: "a1", ilvl: 30, quality: 3 });
    wornCdrCap.schuhe = piece("schuhe", { life: 12, dodge: 8, dmg: 10 }, { itemId: "s-good", ilvl: 30, quality: 3 });
    const doubleCdrShoes = piece("schuhe", { life: 6, cdr: 20 }, { itemId: "s-cdr", ilvl: 30, quality: 3 });
    expect(compareArrow(doubleCdrShoes, wornCdrCap, 30, "schuhe", baseHero)).toBe("down");

    // Niedriger Doppel-Roll, der starke Kampfstats aufgibt, zeigt klar nach unten
    const strongRing = piece("ring", { dmg: 11, critChance: 8, hit: 6, life: 9 }, { itemId: "r-strong", ilvl: 30, quality: 3 });
    const weakDoubleRing = piece("ring", { dmg: 11, hit: 6 }, { itemId: "r-weak-dbl", ilvl: 30, quality: 3 });
    const wornStrong = blank();
    wornStrong.ring1 = strongRing;
    wornStrong.ring2 = dummyRing2;
    expect(compareArrow(weakDoubleRing, wornStrong, 30, "ring1", baseHero)).toBe("down");
  });
});

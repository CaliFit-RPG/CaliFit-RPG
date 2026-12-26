import { describe, expect, it } from "vitest";
import { attributePointDelta, heroStats, type StatView } from "../src/game/hero";
import { skillLineText, skillUpgradePreview } from "../src/game/skill-facts";
import { SKILLS } from "../src/game/skills";
import { formatAttributePointEffect } from "../src/ui/werte-origin";

function mkView(level: number, val: number): StatView {
  return {
    level,
    attributes: {
      STR: { total: val },
      DEX: { total: val },
      DEF: { total: val },
      END: { total: val },
    },
  };
}

describe("Upgrade-Vorschau & Attribut-Klarheit", () => {
  it("liefert für alle 19 Fähigkeiten eine präzise Vorher→Nachher-Vorschau ohne Fehler", () => {
    for (const skill of SKILLS) {
      const preview = skillUpgradePreview(skill.id, 1);
      expect(preview.length).toBeGreaterThan(0);
      for (const row of preview) {
        expect(row.label.length).toBeGreaterThan(0);
        expect(row.current.length).toBeGreaterThan(0);
        expect(row.next.length).toBeGreaterThan(0);
      }
      if (skill.cdS !== null) {
        expect(preview.some((row) => row.changed)).toBe(true);
      }
    }

    // Giftklinge skaliert Giftschaden hoch, während die feste Dauer (4,5s) NICHT schrumpft
    const gift = skillUpgradePreview("giftklinge", 1);
    const giftPoison = gift.find((r) => r.line.icon === "poison");
    const giftDuration = gift.find((r) => r.line.icon === "hourglass");
    expect(giftPoison?.changed).toBe(true);
    expect(giftPoison?.current).toBe("×7,1");
    expect(giftPoison?.next).toBe("×7,8");
    expect(giftDuration?.current).toBe("4,5s");
    expect(giftDuration?.next).toBe("4,5s");
    expect(giftDuration?.changed).toBe(false);

    // Notfunke: ab St. 1 prozentuale Wiederbelebung (15 % -> 16,3 % auf St. 2) + feste 50 %-Not-Barriere
    const spark = skillUpgradePreview("notfunke", 1);
    const sparkHp = spark.find((r) => r.line.icon === "heart");
    expect(sparkHp?.current).toBe("15%");
    expect(sparkHp?.next).toBe("16,3%");
    expect(sparkHp?.changed).toBe(true);
    expect(spark.find((r) => r.line.icon === "shield")?.current).toBe("−50%");

    // Standfest skaliert Dauer & Schadensreduktion; Schleichen skaliert Hinterhalt & Dauer
    const standfest = skillUpgradePreview("standfest", 1);
    expect(standfest.find((r) => r.line.icon === "shield")?.changed).toBe(true);
    expect(standfest.find((r) => r.line.icon === "hourglass")?.changed).toBe(true);

    const schleichen = skillUpgradePreview("schleichen", 1);
    expect(schleichen.find((r) => r.label === "Nächster Schlag")?.current).toBe("+50%");
    expect(schleichen.find((r) => r.label === "Nächster Schlag")?.next).toBe("+54,2%");
    expect(schleichen.find((r) => r.line.icon === "hourglass")).toBeUndefined();

    // Caps/Endwerte bei Schleichen (+45% Ausweichen) & Scharfblick (+64,5% Krit-Chance bei St. 13)
    expect(skillLineText({ icon: "swoosh", form: "plus", n: 20 }, null, 13, "schleichen")).toBe("+45%");
    expect(skillLineText({ icon: "crit", form: "plus", n: 45 }, 11, 13, "scharfblick")).toBe("+64,5%");
  });

  it("berechnet exakte +1-Punkt-Auswirkungen für alle 4 Basisattribute mit und ohne Waffe", () => {
    for (const [lv, attrVal] of [
      [1, 5],
      [30, 35],
    ] as const) {
      const view = mkView(lv, attrVal);
      const plain = heroStats(view);
      const gearBonus = { dmg: 15, life: 12, weaponSpeed: 0.88, weaponDamage: 1.2, weaponMin: 18, weaponMax: 24 };

      const dStr = attributePointDelta(view, "STR");
      const dStrGear = attributePointDelta(view, "STR", gearBonus);
      expect(dStr.damage).toBeCloseTo(0.57, 5);
      expect(dStrGear.damage).toBeGreaterThan(dStr.damage);
      expect(dStr.life).toBe(0);

      const dDex = attributePointDelta(view, "DEX");
      expect(dDex.ratePct).toBeGreaterThan(0);
      expect(dDex.dodgePct).toBeGreaterThan(0);
      expect(dDex.critChancePct).toBeGreaterThan(0);

      const dDef = attributePointDelta(view, "DEF");
      expect(dDef.armorPct).toBeGreaterThan(0);
      expect(dDef.life).toBe(4);

      const dEnd = attributePointDelta(view, "END");
      expect(dEnd.life).toBe(10);
      expect(attributePointDelta(view, "END", gearBonus).life).toBeCloseTo(11.2, 5);

      for (const attr of ["STR", "DEX", "DEF", "END"] as const) {
        const text = formatAttributePointEffect(attr, attributePointDelta(view, attr, gearBonus));
        expect(text.length).toBeGreaterThan(3);
        expect(text).toContain("+");
      }
      expect(plain.life).toBeGreaterThan(0);
    }
  });
});

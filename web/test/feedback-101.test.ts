import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { itemArt } from "../src/bilderbuch/gear/art";
import { FIST } from "../src/bilderbuch/parts/arme";
import type { LootItem } from "../src/engine/types";
import { DROP_CELLS, dropWeights, rollBoughtChest, rollFamilyBossLoot } from "../src/game/drops";
import { mulberry32, startFight } from "../src/game/fight";
import { advanceSkills } from "../src/game/fight-skills";
import { boostHero, heroDps, heroStats } from "../src/game/hero";
import { WEAPON_ARCHETYPES, weaponArchetypeOf } from "../src/game/weapons";
import { buyChestLoot, weaponSpeedProfile, type Worn } from "../src/game/worn";
import { APP_VERSION } from "../src/version";

describe("v1.1.7 User-Feedback-Fixes", () => {
  it("hält APP_VERSION auf 1.7.0", () => {
    expect(APP_VERSION).toBe("1.7.0");
  });

  it("buyChestLoot garantiert über 2000 Seeds 1–3 Gegenstände (~30 % / 55 % / 15 %)", () => {
    const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0 };
    const now = Date.parse("2026-12-08T18:00:00Z");
    const runs = 2000;
    for (let seed = 1; seed <= runs; seed += 1) {
      const items = buyChestLoot({
        events: [],
        personId: "Held1",
        day: "2026-12-08",
        stage: 3,
        seed,
        nowMs: now,
      });
      expect(items.length).toBeGreaterThanOrEqual(1);
      expect(items.length).toBeLessThanOrEqual(3);
      counts[items.length] = (counts[items.length] ?? 0) + 1;
    }
    expect(Math.abs((counts[1] ?? 0) / runs - 0.3)).toBeLessThan(0.035);
    expect(Math.abs((counts[2] ?? 0) / runs - 0.55)).toBeLessThan(0.035);
    expect(Math.abs((counts[3] ?? 0) / runs - 0.15)).toBeLessThan(0.035);
  });

  it("rollFamilyBossLoot liefert 65 % Blau, 30 % Selten und 5 % Episch über 2000 Seeds", () => {
    const qualities: Record<number, number> = { 2: 0, 3: 0, 4: 0 };
    const runs = 2000;
    const now = Date.parse("2026-12-08T18:00:00Z");
    for (let seed = 1; seed <= runs; seed += 1) {
      const item = rollFamilyBossLoot({ ilvl: 10, seed, nowMs: now });
      expect([2, 3, 4]).toContain(item.quality);
      expect(item.uniqueId).toBeUndefined();
      qualities[item.quality] = (qualities[item.quality] ?? 0) + 1;
    }
    expect(Math.abs((qualities[2] ?? 0) / runs - 0.65)).toBeLessThan(0.035);
    expect(Math.abs((qualities[3] ?? 0) / runs - 0.3)).toBeLessThan(0.035);
    expect(Math.abs((qualities[4] ?? 0) / runs - 0.05)).toBeLessThan(0.035);
  });

  it("rollBoughtChest respektiert ilvl und erhöht mit Magic Find blaue/seltene Chancen", () => {
    const plain = rollBoughtChest({ magicFindPercent: 0, ilvl: 3, seed: 42, nowMs: 1000 });
    expect(plain.length).toBeGreaterThanOrEqual(1);
    expect(plain.length).toBeLessThanOrEqual(3);
    for (const item of plain) {
      expect(item.ilvl).toBe(3);
    }
    const wBase = dropWeights(false, 0);
    const wBoosted = dropWeights(false, 40);
    const sumQuality = (weights: readonly number[], q: number) =>
      DROP_CELLS.reduce((sum, cell, idx) => (cell.quality === q ? sum + (weights[idx] ?? 0) : sum), 0);
    // Ohne Beuteglück: Normal 60 %, Ungewöhnlich 25 %, Magisch (Blau) 10,0 %, Selten 4,5 %, Episch 0,4 %, Legendär 0,1 %
    expect(sumQuality(wBase, 0)).toBe(6000);
    expect(sumQuality(wBase, 1)).toBe(2500);
    expect(sumQuality(wBase, 2)).toBe(1000);
    expect(sumQuality(wBase, 3)).toBe(450);
    expect(sumQuality(wBase, 4)).toBe(40);
    expect(sumQuality(wBase, 5)).toBe(10);
    expect(sumQuality(wBoosted, 2)).toBeGreaterThan(sumQuality(wBase, 2));
    expect(sumQuality(wBoosted, 3)).toBeGreaterThan(sumQuality(wBase, 3));
  });

  it("Dual-Wield-Einhandwaffen drehen nach außen (±28°), Handaxt schneidet nach außen und Kacheln bleiben aufrecht", () => {
    const mainSword = itemArt({ slot: "waffe", style: 0, ilvl: 5 }, "m", { hand: "main" });
    const offSword = itemArt({ slot: "waffe", style: 0, ilvl: 5 }, "m", { hand: "off" });
    expect(mainSword.figur).toContain(`translate(${FIST.left} ${FIST.y}) rotate(-28) scale(1 1)`);
    expect(offSword.figur).toContain(`translate(${FIST.right} ${FIST.y}) rotate(28) scale(-1 1)`);
    expect(mainSword.kachel).toContain(`translate(${FIST.left} ${FIST.y}) rotate(-14) scale(1 1)`);
    expect(offSword.kachel).toContain(`translate(${FIST.left} ${FIST.y}) rotate(-14) scale(1 1)`);

    const offAxe = itemArt({ slot: "waffe", style: 1, ilvl: 14 }, "w", { hand: "off" });
    expect(offAxe.figur).toContain("M-3,-76 C-16,-84 -28,-76 -29,-54");
    expect(offAxe.figur).toContain("rotate(28) scale(-1 1)");

    const mainMace = itemArt({ slot: "waffe", style: 2, ilvl: 22 }, "m", { hand: "main" });
    const offMace = itemArt({ slot: "waffe", style: 2, ilvl: 22 }, "m", { hand: "off" });
    expect(mainMace.figur).toContain("L21,-56");
    expect(offMace.figur).toContain("rotate(28) scale(-1 1)");

    const donnerMain = itemArt({ slot: "waffe", uniqueId: "donnerkeil", ilvl: 22 }, "m", { hand: "main" });
    const donnerOff = itemArt({ slot: "waffe", uniqueId: "donnerkeil", ilvl: 22 }, "m", { hand: "off" });
    expect(donnerMain.figur).toContain(`translate(${FIST.left} ${FIST.y}) rotate(-26) scale(0.86)`);
    expect(donnerOff.figur).toContain(`translate(200 0) scale(-1 1) translate(${FIST.left} ${FIST.y}) rotate(-26) scale(0.86)`);
    expect(donnerMain.kachel).not.toContain("rotate(-26)");
  });

  it("Wochenboss nennt Gefährten, Winter-Modal zeigt Sterne-Beiträge und Gear-Screen hat kein Seltenheits-Upgrade", () => {
    const uiDir = resolve(import.meta.dirname, "../src/ui");
    const bossSrc = readFileSync(resolve(uiDir, "family-boss-modal.tsx"), "utf8");
    const winterSrc = readFileSync(resolve(uiDir, "winter-event-modal.tsx"), "utf8");
    const gearSrc = readFileSync(resolve(uiDir, "gear-screen.tsx"), "utf8");
    expect(bossSrc).toContain("Gefährte");
    expect(bossSrc).toContain("Gefährten");
    expect(winterSrc).toContain("winter-contributors");
    expect(gearSrc).not.toContain("gear-upgrade-rarity");
  });

  it("Boss-Todesszene überschreibt nicht mit strike-Animation und Geschenkeregen leert alte Floats vor Welle 4", () => {
    const uiDir = resolve(import.meta.dirname, "../src/ui");
    const css = readFileSync(resolve(uiDir, "mission.css"), "utf8");
    const missionSrc = readFileSync(resolve(uiDir, "mission-screen.tsx"), "utf8");
    expect(css.indexOf(".mission-foe.gone")).toBeGreaterThan(css.indexOf(".mission-foe.strike-b"));
    expect(css).toContain('.mission-foe[data-kind="goldschneemann"]:not(.gone)');
    expect(missionSrc).toContain('state.phase === "fight" && fx.foeStrike > 0');
    expect(missionSrc).toContain("current.index < 4 && next.index >= 4");
    expect(missionSrc).toContain("if (born.length > 0 && !rainActiveRef.current)");
  });

  it("beseitigt tote Waffen-Upgrade-Zonen (streng monoton ilvl 1..Stufe inkl. Held3s Dual-Wield-Setup)", () => {
    const findId = (slot: "waffe" | "zweihand", style: 0 | 1 | 2) => {
      for (let i = 0; i < 500; i += 1) {
        const id = `T${slot}${style}_${i}`;
        if (weaponArchetypeOf({ itemId: id, slot })?.style === style) return id;
      }
      throw new Error("missing archetype id");
    };
    const emptyWorn: Worn = {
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

    const held3Base = heroStats({
      level: 6,
      attributes: { STR: { total: 10 }, DEX: { total: 11 }, DEF: { total: 10 }, END: { total: 10 } },
    });
    const evalDual = (swIlvl: number, axIlvl: number) => {
      const sword: LootItem = { itemId: findId("waffe", 0), slot: "waffe", ilvl: swIlvl, quality: 2, bonus: { dmg: 3 } };
      const axe: LootItem = { itemId: findId("waffe", 1), slot: "waffe", ilvl: axIlvl, quality: 0, bonus: { dmg: 3 } };
      const prof = weaponSpeedProfile({ ...emptyWorn, waffe: sword, nebenhand: axe }, 6);
      return heroDps(
        boostHero(held3Base, {
          dmg: 15.9,
          life: 0,
          hit: 3,
          critDmg: 6,
          weaponSpeed: prof.speedMult,
          weaponDamage: prof.damageMult,
          weaponSkillMult: prof.skillDamageMult,
          weaponFlat: prof.baseDamage,
          weaponMin: prof.baseMin,
          weaponMax: prof.baseMax,
        }),
      );
    };
    const j4 = evalDual(2, 4);
    const j5 = evalDual(2, 5);
    const j6 = evalDual(2, 6);
    expect(j5 - j4).toBeGreaterThanOrEqual(0.2);
    expect(j5 - j4).toBeLessThanOrEqual(0.45);
    expect(j6 - j4).toBeGreaterThanOrEqual(2 * (j5 - j4) * 0.9);

    for (const lv of [6, 30, 50]) {
      const attr = Math.round(5 + lv * 1.1);
      const base = heroStats({
        level: lv,
        attributes: { STR: { total: attr }, DEX: { total: attr }, DEF: { total: attr }, END: { total: attr } },
      });
      const styles: readonly ((ilvl: number) => Worn)[] = [
        (ilvl) => ({
          ...emptyWorn,
          waffe: { itemId: findId("waffe", 0), slot: "waffe", ilvl, quality: 1, bonus: {} },
          nebenhand: { itemId: "SH", slot: "schild", ilvl, quality: 1, bonus: {} },
        }),
        (ilvl) => ({
          ...emptyWorn,
          waffe: { itemId: findId("waffe", 0), slot: "waffe", ilvl, quality: 1, bonus: {} },
          nebenhand: { itemId: findId("waffe", 1), slot: "waffe", ilvl, quality: 1, bonus: {} },
        }),
        (ilvl) => ({
          ...emptyWorn,
          waffe: { itemId: findId("zweihand", 1), slot: "zweihand", ilvl, quality: 1, bonus: {} },
        }),
      ];
      for (const mkWorn of styles) {
        let prevDps = 0;
        for (let ilvl = 1; ilvl <= lv; ilvl += 1) {
          const prof = weaponSpeedProfile(mkWorn(ilvl), lv);
          const dps = heroDps(
            boostHero(base, {
              dmg: 15,
              life: 0,
              weaponSpeed: prof.speedMult,
              weaponDamage: prof.damageMult,
              weaponSkillMult: prof.skillDamageMult,
              weaponFlat: prof.baseDamage,
              weaponMin: prof.baseMin,
              weaponMax: prof.baseMax,
            }),
          );
          expect(dps).toBeGreaterThan(prevDps);
          prevDps = dps;
        }
      }
    }
  });

  it("gleicht schnelle vs. langsame Waffengattungen im Skill-Kampf an und prüft UI-Klarheit", () => {
    const emptyWorn: Worn = {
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
    const findId = (slot: "waffe" | "zweihand", style: 0 | 1 | 2) => {
      for (let i = 0; i < 500; i += 1) {
        const id = `P${slot}${style}_${i}`;
        if (weaponArchetypeOf({ itemId: id, slot })?.style === style) return id;
      }
      throw new Error("missing archetype id");
    };

    const expectedSkill: Record<string, number> = {
      schwert: 1.1,
      streitaxt: 1.03,
      morgenstern: 1,
      grossschwert: 1.1,
      doppelaxt: 1.04,
      kriegshammer: 1,
    };
    for (const slot of ["waffe", "zweihand"] as const) {
      for (const arch of WEAPON_ARCHETYPES[slot]) {
        expect(arch.skillMult).toBe(expectedSkill[arch.id]);
        const prof = weaponSpeedProfile(
          { ...emptyWorn, waffe: { itemId: findId(slot, arch.style), slot, ilvl: 30, quality: 2, bonus: {} } },
          30,
        );
        expect(prof.skillDamageMult).toBe(expectedSkill[arch.id]);
      }
    }

    const sim120s = (worn: Worn) => {
      const base = heroStats({
        level: 30,
        attributes: { STR: { total: 40 }, DEX: { total: 40 }, DEF: { total: 40 }, END: { total: 40 } },
      });
      const prof = weaponSpeedProfile(worn, 30);
      const h = boostHero(base, {
        dmg: 45,
        life: 20,
        hit: 15,
        critChance: 16,
        critDmg: 35,
        weaponSpeed: prof.speedMult,
        weaponDamage: prof.damageMult,
        weaponSkillMult: prof.skillDamageMult,
        weaponFlat: prof.baseDamage,
        weaponMin: prof.baseMin,
        weaponMax: prof.baseMax,
      });
      const st = startFight(h, 1, true);
      st.phase = "fight";
      st.foeHp = 1e9;
      st.foeMax = 1e9;
      st.foeDmg = 0;
      st.hp = 1e9;
      st.maxHp = 1e9;
      st.heroAt = 0;
      st.foeAt = 1e9;
      st.skillLevels = { wuchthieb: 6, wirbel: 6, donnerschlag: 6, kampfrausch: 6 };
      const rng = mulberry32(99);
      const quiet = [false, false, false, false] as const;
      for (let t = 0; t < 2400; t += 1) {
        advanceSkills(st, ["wuchthieb", "wirbel", "donnerschlag", "kampfrausch"], quiet, true, rng, null);
      }
      return (1e9 - st.foeHp) / 120;
    };

    const dps2h = ([0, 1, 2] as const).map((s) =>
      sim120s({ ...emptyWorn, waffe: { itemId: findId("zweihand", s), slot: "zweihand", ilvl: 30, quality: 2, bonus: {} } }),
    );
    expect((Math.max(...dps2h) - Math.min(...dps2h)) / Math.min(...dps2h)).toBeLessThan(0.08);

    const dpsDualSword = sim120s({
      ...emptyWorn,
      waffe: { itemId: findId("waffe", 0), slot: "waffe", ilvl: 30, quality: 2, bonus: {} },
      nebenhand: { itemId: findId("waffe", 0), slot: "waffe", ilvl: 30, quality: 2, bonus: {} },
    });
    const dpsDualMace = sim120s({
      ...emptyWorn,
      waffe: { itemId: findId("waffe", 2), slot: "waffe", ilvl: 30, quality: 2, bonus: {} },
      nebenhand: { itemId: findId("waffe", 2), slot: "waffe", ilvl: 30, quality: 2, bonus: {} },
    });
    expect(Math.abs(dpsDualSword - dpsDualMace) / Math.min(dpsDualSword, dpsDualMace)).toBeLessThan(0.08);

    const uiDir = resolve(import.meta.dirname, "../src/ui");
    const gearSrc = readFileSync(resolve(uiDir, "gear-screen.tsx"), "utf8");
    const werteSrc = readFileSync(resolve(uiDir, "werte-origin.tsx"), "utf8");
    expect(gearSrc).toContain("rawDiff.toFixed(2)");
    expect(gearSrc).toContain('same ? "Gesamt-Schaden/s" : "Schaden/s"');
    expect(werteSrc).toContain("Fähigkeiten +${Math.round((props.weaponProfile.skillDamageMult - 1) * 100)} %");
  });

  it("Dornen-Schadenszahl nutzt im Kampf denselben grünen Dornenzweig-SVG statt Kaktus-Emoji", () => {
    const uiDir = resolve(import.meta.dirname, "../src/ui");
    const missionSrc = readFileSync(resolve(uiDir, "mission-screen.tsx"), "utf8");
    const missionCss = readFileSync(resolve(uiDir, "mission.css"), "utf8");
    const gearIconsSrc = readFileSync(resolve(uiDir, "gear-bonus-icons.tsx"), "utf8");
    expect(missionSrc).not.toContain("🌵");
    expect(missionSrc).toContain("<ThornsTwig />");
    expect(missionSrc).toContain("M6 26 C11 21 18 15 26 7");
    expect(missionSrc).toContain("#9ef048");
    expect(missionSrc).toContain("#2f6a38");
    expect(gearIconsSrc).toContain("M6 26 C11 21 18 15 26 7");
    expect(gearIconsSrc).toContain("#9ef048");
    expect(missionCss).toContain(".mission-thorns-icon");
  });

  it("SkillBoard hebt aufwertbare Fähigkeiten in Slots und Raster grün und unterscheidbar von Kauf/Einlegen hervor", () => {
    const uiDir = resolve(import.meta.dirname, "../src/ui");
    const boardSrc = readFileSync(resolve(uiDir, "skill-board.tsx"), "utf8");
    const boardCss = readFileSync(resolve(uiDir, "skill-board.css"), "utf8");
    expect(boardSrc).toContain("skillUpgradeCost(id, slotLv)");
    expect(boardSrc).toContain("skillUpgradeCost(item.id, lv)");
    expect(boardSrc).toContain('data-upgradeable={slotUpgradeable ? "1" : "0"}');
    expect(boardSrc).toContain('data-upgradeable={upgradeable ? "1" : "0"}');
    expect(boardSrc).toContain("skill-upgrade-tag-");
    expect(boardSrc).toContain("skill-slot-up-");
    expect(boardCss).toContain(".skill-offer.is-upgrade:not(.is-ready) .skill-face");
    expect(boardCss).toContain(".skill-place:not(.is-empty).is-upgrade .skill-face");
    expect(boardCss).toContain(".skill-tag.is-upgrade");
    expect(boardCss).toContain(".skill-slot-up");
  });
});

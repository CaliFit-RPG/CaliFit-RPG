import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { findKotlinProtocolPath } from "./kotlin-protocol-path";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";
import { foeMarkup } from "../src/bilderbuch/foe-draw";
import { itemArt } from "../src/bilderbuch/gear/art";
import { CONTACT_THEMES } from "../src/bilderbuch/ausruestung-sheet-model";
import { areaById, monsterLevel } from "../src/game/areas";
import { bossSkillForCycle, isAreaBossFight } from "../src/game/boss-skills";
import { rollFamilyBossLoot } from "../src/game/drops";
import { FAMILY_BOSSES, familyBossById } from "../src/game/family-boss";
import {
  DT,
  FAMILY_BOSS_ENRAGE_TICKS,
  GLUTHERZ_CRIT_HEAL_FRAC,
  GLUTHERZ_ICD_TICKS,
  SPIEGEL_BASH_MULT,
  SPIEGEL_NEXT_HIT_MULT,
  VULKAN_BURN_INTERVAL,
  VULKAN_BURN_TICKS,
  VULKAN_EVERY_HITS,
  fightStep,
  mulberry32,
  startFamilyBossFight,
  startFight,
  triggerSpiegelBlockCounter,
} from "../src/game/fight";
import { fightStepLoadout } from "../src/game/fight-skills";
import { boostHero, heroStats, type HeroStats } from "../src/game/hero";
import { AREA_MONSTERS, kindFor } from "../src/game/monsters";
import { skillIdFromBonusKey } from "../src/game/bonus-keys";
import { skillById } from "../src/game/skills";
import { ALL_STANDARD_UNIQUES, uniqueById } from "../src/game/uniques";
import { weaponArchetypeOf } from "../src/game/weapons";
import { areaArt } from "../src/ui/area-art";
import { sceneTheme } from "../src/ui/area-scene";
import { combatActiveBuffs } from "../src/ui/combat-hud-model";
import { compareArrow, sellableJunk } from "../src/ui/gear-screen-model";

const VISUAL_DIR = process.env.CALIFIT_AREA5_DIR ?? join(tmpdir(), "califit-area5-visual");

function heroLv(level: number, stat = 65): HeroStats {
  return heroStats({
    level,
    attributes: {
      STR: { total: stat },
      DEX: { total: stat },
      DEF: { total: stat },
      END: { total: stat },
    },
  });
}

describe("Gebiet 5 Glutkamm, 3 neue Uniques & Familienboss Magma-Koloss (v1.2.0)", () => {
  it("schaltet Gebiet 5 (Glutkamm, Etappen 81–100, St. 29–32) inkl. Schmiedekönig Glutbart frei", () => {
    const glutkamm = areaById(5);
    expect(glutkamm).toMatchObject({ id: 5, name: "Glutkamm", art: "vulkan", first: 81, last: 100, lMin: 29, lMax: 32, boss: 100 });
    expect(monsterLevel(81)).toBe(29);
    expect(monsterLevel(100)).toBe(32);
    expect(sceneTheme(5)).toBe("vulkan");
    expect(areaArt("vulkan")).toContain('data-theme="vulkan"');
    expect(CONTACT_THEMES.find((t) => t.id === 5)).toMatchObject({ id: 5, ilvl: 30, name: "Glutkamm" });
    expect(itemArt({ slot: "waffe", ilvl: 29 }, "m").figur).toContain("#d95b38");
    expect(itemArt({ slot: "schild", ilvl: 32 }, "m").figur).toContain("#d95b38");

    expect(AREA_MONSTERS.find((p) => p.areaId === 5)?.species).toHaveLength(7);
    expect(kindFor(81, 1)?.kindId).toBe("funkenfloh");
    expect(kindFor(100, 9)).toMatchObject({ kindId: "schmiedekoenig-glutbart", role: "boss" });
    expect(isAreaBossFight(100, true)).toBe(true);
    expect(bossSkillForCycle(100, true, 0)).toBe("wuchtschlag");
    expect(bossSkillForCycle(100, true, 1)).toBe("kriegsruf");
    expect(bossSkillForCycle(100, true, 2)).toBe("dornenwelle");
    expect(bossSkillForCycle(100, true, 3)).toBe("wuchtschlag");
  });

  it("deckt alle 3 neuen Uniques inkl. Zweihand, Schild & Beine (mit Vulkanschlag, Konter & Krit-Raub) deterministisch ab", () => {
    expect(ALL_STANDARD_UNIQUES).toHaveLength(10);
    expect(uniqueById("vulkanbrecher")?.slot).toBe("zweihand");
    expect(uniqueById("spiegelbollwerk")?.slot).toBe("schild");
    expect(uniqueById("glutherz")?.slot).toBe("beine");

    const vArch = weaponArchetypeOf({
      itemId: "u1",
      slot: "zweihand",
      uniqueId: "vulkanbrecher",
    });
    expect(vArch).not.toBeNull();
    expect(vArch?.speedMult).toBeLessThan(1);
    expect(vArch?.damageMult).toBeGreaterThan(1.3);

    // 1. Vulkanbrecher: jeder 4. Treffer löst Magma-Welle + 3s Verbrennung aus
    const baseHero = { ...heroLv(32, 70), critChance: 0, block: 0, dodge: 0 };
    let vState = startFight(baseHero, 85, false, { uniques: ["vulkanbrecher"], waves: 1 });
    vState.phase = "fight";
    vState.gap = 0;
    vState.foeHp = 50_000;
    vState.foeMax = 50_000;
    vState.foeAt = 9999;

    let waves = 0;
    for (let hit = 1; hit <= VULKAN_EVERY_HITS; hit += 1) {
      vState.heroAt = vState.tick + 1;
      const step = fightStep(vState, DT, { skill1: false, skill2: false, auto: false }, mulberry32(hit + 3));
      vState = step.state;
      if (step.floats.some((f) => f.kind === "vulkanWave")) {
        waves += 1;
      }
    }
    expect(waves).toBe(1);
    expect(vState.vulkanWaveSeq).toBe(1);
    expect(vState.vulkanBurnTicks).toBe(VULKAN_BURN_TICKS);

    const buffs = combatActiveBuffs({
      kit: undefined,
      frostShield: 0,
      puddleTicks: 0,
      stunTicks: 0,
      timeFreezeTicks: 0,
      spiegelCounter: true,
      vulkanBurnTicks: vState.vulkanBurnTicks,
    });
    expect(buffs.map((b) => b.label)).toContain("🪞 Konter +25%");
    expect(buffs.some((b) => b.label.startsWith("🔥 Brennt "))).toBe(true);

    let burnFloats = 0;
    vState.heroAt = 9999;
    for (let t = 0; t < VULKAN_BURN_TICKS; t += 1) {
      const step = fightStep(vState, DT, { skill1: false, skill2: false, auto: false }, mulberry32(99));
      vState = step.state;
      burnFloats += step.floats.filter((f) => f.kind === "burn").length;
    }
    expect(burnFloats).toBe(VULKAN_BURN_TICKS / VULKAN_BURN_INTERVAL);
    expect(vState.vulkanBurnTicks).toBe(0);

    // 2. Spiegelbollwerk: Block löst 70%-Konter aus & verstärkt nächsten Treffer im Loadout-Pfad
    const shieldHero = boostHero(heroLv(32, 70), { dmg: 0, life: 0, block: 100, dodge: 0, critChance: 0 });
    let sState = startFight({ ...shieldHero, block: 1, dodge: 0, critChance: 0 }, 85, false, { uniques: ["spiegelbollwerk"], waves: 1 });
    sState.phase = "fight";
    sState.gap = 0;
    sState.foeHp = 50_000;
    sState.foeMax = 50_000;
    sState.heroAt = 9999;
    sState.foeAt = sState.tick + 1;
    const blockRes = fightStepLoadout(sState, DT, { auto: false, slots: ["wuchthieb", null, null, null], pressed: [false, false, false, false] }, mulberry32(5));
    sState = blockRes.state;
    expect(blockRes.floats.some((f) => f.kind === "spiegelBash" && f.amount >= Math.round(shieldHero.damage * SPIEGEL_BASH_MULT * 0.9))).toBe(true);
    expect(sState.spiegelCounter).toBe(true);

    const hpBeforeCounter = sState.foeHp;
    const counterRes = fightStepLoadout(sState, DT, { auto: false, slots: ["wuchthieb", null, null, null], pressed: [true, false, false, false] }, mulberry32(5));
    expect(counterRes.state.spiegelCounter).toBe(false);
    const boostedDmg = hpBeforeCounter - counterRes.state.foeHp;
    expect(boostedDmg).toBeGreaterThan(shieldHero.damage * 2 * SPIEGEL_NEXT_HIT_MULT * 0.9);

    // 3. Glutherz: garantierter Krit heilt 5% Max-LP, bei Raid-Enrage gedämpft
    const critHero = { ...heroLv(32, 70), critChance: 1, block: 0, dodge: 0 };
    const gState = startFight(critHero, 85, false, { uniques: ["glutherz"], waves: 1 });
    gState.phase = "fight";
    gState.gap = 0;
    gState.foeHp = 50_000;
    gState.foeMax = 50_000;
    gState.hp = Math.round(gState.maxHp * 0.5);
    gState.foeAt = 9999;
    gState.heroAt = gState.tick + 1;
    const beforeHeal = gState.hp;
    const critRes = fightStep(gState, DT, { skill1: false, skill2: false, auto: false }, mulberry32(13));
    expect(critRes.floats.some((f) => f.kind === "glutherzHeal")).toBe(true);
    expect(critRes.state.hp - beforeHeal).toBe(Math.round(gState.maxHp * GLUTHERZ_CRIT_HEAL_FRAC));

    // Raid-Enrage Dämpfung
    const gRaid = startFamilyBossFight(critHero, { bossId: "magmakoloss", bossMaxHp: 100_000, bossRemainingHp: 100_000, teamCount: 0, uniques: ["glutherz"] });
    gRaid.phase = "fight";
    gRaid.gap = 0;
    gRaid.hp = Math.round(gRaid.maxHp * 0.5);
    gRaid.raidTicksElapsed = 4 * FAMILY_BOSS_ENRAGE_TICKS;
    gRaid.foeAt = 9999;
    gRaid.heroAt = gRaid.tick + 1;
    const beforeRaidHeal = gRaid.hp;
    const raidCritRes = fightStep(gRaid, DT, { skill1: false, skill2: false, auto: false }, mulberry32(13));
    expect(raidCritRes.state.hp - beforeRaidHeal).toBeLessThan(Math.round(gRaid.maxHp * GLUTHERZ_CRIT_HEAL_FRAC));

    // Glutherz ICD (24 Ticks) & tatsächlicher Float-Wert bei Fast-Max-LP
    const icdState = raidCritRes.state;
    const hpAfterFirst = icdState.hp;
    icdState.heroAt = icdState.tick + 1;
    const blockedIcd = fightStep(icdState, DT, { skill1: false, skill2: false, auto: false }, mulberry32(13));
    expect(blockedIcd.floats.some((f) => f.kind === "glutherzHeal")).toBe(false);
    expect(blockedIcd.state.hp).toBe(hpAfterFirst);

    const nearFull = startFight(critHero, 85, false, { uniques: ["glutherz"], waves: 1 });
    nearFull.phase = "fight";
    nearFull.gap = 0;
    nearFull.hp = nearFull.maxHp - 5;
    nearFull.heroAt = nearFull.tick + 1;
    nearFull.foeAt = 9999;
    const cappedRes = fightStep(nearFull, DT, { skill1: false, skill2: false, auto: false }, mulberry32(13));
    expect(cappedRes.floats.find((f) => f.kind === "glutherzHeal")?.amount).toBe(5);
    expect(GLUTHERZ_ICD_TICKS).toBe(24);

    // Overkill beim 4. Treffer hält vulkanHits auf 3; im Raid nur einfaches raidTeamMult
    const ovState = startFight(baseHero, 85, false, { uniques: ["vulkanbrecher"], waves: 2 });
    ovState.phase = "fight";
    ovState.gap = 0;
    ovState.foeHp = 1;
    ovState.vulkanHits = 3;
    ovState.heroAt = ovState.tick + 1;
    ovState.foeAt = 9999;
    const ovRes = fightStep(ovState, DT, { skill1: false, skill2: false, auto: false }, mulberry32(5));
    expect(ovRes.state.vulkanHits).toBe(3);

    const vRaid = startFamilyBossFight(baseHero, { bossId: "magmakoloss", bossMaxHp: 200_000, bossRemainingHp: 200_000, teamCount: 5, uniques: ["vulkanbrecher"] });
    vRaid.phase = "fight";
    vRaid.gap = 0;
    vRaid.vulkanHits = 3;
    vRaid.heroAt = vRaid.tick + 1;
    vRaid.foeAt = 9999;
    const vRaidRes = fightStep(vRaid, DT, { skill1: false, skill2: false, auto: false }, mulberry32(7));
    const hitAmt = vRaidRes.floats.find((f) => f.kind === "hit")?.amount ?? 1;
    const waveAmt = vRaidRes.floats.find((f) => f.kind === "vulkanWave")?.amount ?? 0;
    expect(waveAmt / hitAmt).toBeLessThan(0.58);

    // Spiegelbollwerk setzt spiegelCounter auch wenn Dornen den Gegner beim Block töten
    const thornsDead = startFight(baseHero, 85, false, { uniques: ["spiegelbollwerk"], waves: 2 });
    thornsDead.phase = "fade";
    thornsDead.foeHp = 0;
    triggerSpiegelBlockCounter(thornsDead, null);
    expect(thornsDead.spiegelCounter).toBe(true);

    // compareArrow zeigt bei allen 3 neuen Uniques gegen Lv-32-Gelb-Teile kein "down"
    const lv32Worn = {
      waffe: { itemId: "w0", slot: "waffe" as const, ilvl: 32, quality: 3 as const, bonus: { dmg: 14, critChance: 6, hit: 6, life: 10 } },
      nebenhand: { itemId: "s0", slot: "schild" as const, ilvl: 32, quality: 3 as const, bonus: { armor: 16, life: 12, dodge: 5, gold: 10 } },
      beine: { itemId: "b0", slot: "beine" as const, ilvl: 32, quality: 3 as const, bonus: { armor: 12, life: 12, dodge: 5, dmg: 10 } },
      ruestung: null, handschuhe: null, schuhe: null, umhang: null, ring1: null, ring2: null, amulett: null,
    };
    const lv32TwoHandWorn = {
      ...lv32Worn,
      waffe: { itemId: "w2h", slot: "zweihand" as const, ilvl: 32, quality: 3 as const, bonus: { dmg: 22, critDmg: 16, critChance: 8, life: 14 } },
      nebenhand: null,
    };
    const uVulkan = uniqueById("vulkanbrecher")!;
    const uSpiegel = uniqueById("spiegelbollwerk")!;
    const uGlut = uniqueById("glutherz")!;
    expect(compareArrow({ itemId: "uv", slot: "zweihand", ilvl: 32, quality: 5, uniqueId: "vulkanbrecher", bonus: uVulkan.bonus }, lv32TwoHandWorn, 32)).toBe("up");
    expect(compareArrow({ itemId: "us", slot: "schild", ilvl: 22, quality: 5, uniqueId: "spiegelbollwerk", bonus: uSpiegel.bonus }, lv32Worn, 32)).toBe("up");
    expect(compareArrow({ itemId: "ug", slot: "beine", ilvl: 28, quality: 5, uniqueId: "glutherz", bonus: uGlut.bonus }, lv32Worn, 32)).toBe("up");

    // sellableJunk schützt höhere ilvl-Waffen für unterlevelten Helden; rollFamilyBossLoot begrenzt +Skill auf heroLevel
    const lowWorn = {
      ...lv32Worn,
      waffe: { itemId: "lw", slot: "waffe" as const, ilvl: 8, quality: 2 as const, bonus: { dmg: 12 } },
      nebenhand: null,
      beine: null,
    };
    const futureWeapon = { itemId: "fw", slot: "waffe" as const, ilvl: 28, quality: 2 as const, bonus: { hit: 2 } };
    expect(sellableJunk([futureWeapon], lowWorn, 8)).toEqual([]);

    for (let s = 1; s <= 40; s += 1) {
      const fbLoot = rollFamilyBossLoot({ ilvl: 32, level: 5, seed: s, nowMs: 1_000_000 });
      for (const k of Object.keys(fbLoot.bonus ?? {})) {
        const sid = skillIdFromBonusKey(k);
        if (sid !== null) {
          expect(skillById(sid)?.tier ?? 1).toBe(1);
        }
      }
    }
  });

  it("hält Familienboss Magma-Koloss & KNOWN_FAMILY_BOSS_IDS in allen 3 Codebases synchron", () => {
    expect(FAMILY_BOSSES).toHaveLength(5);
    const koloss = familyBossById("magmakoloss");
    expect(koloss).toMatchObject({ id: "magmakoloss", name: "Magma-Koloss", theme: "vulkan", skills: ["magmaschlag", "lavaruestung"] });
    expect((foeMarkup("magmakoloss", 0, "boss") ?? "").length).toBeGreaterThan(200);

    const raid = startFamilyBossFight(heroLv(32, 70), {
      bossId: "magmakoloss",
      bossMaxHp: 250_000,
      bossRemainingHp: 250_000,
      teamCount: 1,
      uniques: ["vulkanbrecher", "spiegelbollwerk", "glutherz"],
    });
    expect(raid.familyBossId).toBe("magmakoloss");
    let state = raid;
    const rng = mulberry32(7);
    for (let i = 0; i < 400 && state.phase !== "won" && state.phase !== "lost"; i += 1) {
      state = fightStepLoadout(state, DT, { auto: true, slots: ["wuchthieb", "standfest", null, null], pressed: [false, false, false, false] }, rng).state;
    }
    expect(state.foeHp).toBeLessThan(250_000);

    const root = resolve(import.meta.dirname, "../..");
    const webJson = readFileSync(resolve(root, "web/src/engine/json.ts"), "utf8");
    const workerValidate = readFileSync(resolve(root, "relay-worker/src/validate.ts"), "utf8");
    const parseBossIds = (src: string, re: RegExp) => {
      const m = re.exec(src);
      return [...(m?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((x) => x[1]).sort();
    };
    const expectedIds = FAMILY_BOSSES.map((b) => b.id).sort();
    expect(parseBossIds(webJson, /KNOWN_FAMILY_BOSS_IDS\s*=\s*new Set\(\[([^\]]+)\]\)/)).toEqual(expectedIds);
    expect(parseBossIds(workerValidate, /KNOWN_FAMILY_BOSS_IDS\s*=\s*new Set\(\[([^\]]+)\]\)/)).toEqual(expectedIds);
    const ktPath = findKotlinProtocolPath(root);
    if (ktPath && existsSync(ktPath)) {
      const kotlinProtocol = readFileSync(ktPath, "utf8");
      expect(parseBossIds(kotlinProtocol, /KNOWN_FAMILY_BOSS_IDS\s*=\s*setOf\(([^)]+)\)/)).toEqual(expectedIds);
    }
  });

  it.skipIf(process.env.CALIFIT_AREA5_FRAMES !== "1")("rendert Gebiet 5, 3 Uniques, Etappe 100 Boss & Magma-Koloss visuell sauber in Chromium", async () => {
    mkdirSync(VISUAL_DIR, { recursive: true });
    const probeDir = resolve(import.meta.dirname, "../dist-probe");
    expect(existsSync(resolve(probeDir, "monster-bogen.html"))).toBe(true);

    const mime: Record<string, string> = {
      ".html": "text/html; charset=utf-8",
      ".js": "application/javascript; charset=utf-8",
      ".css": "text/css; charset=utf-8",
      ".svg": "image/svg+xml",
    };
    const server = createServer((req, res) => {
      const pathOnly = (req.url ?? "/").split("?")[0] ?? "/";
      const rel = pathOnly === "/" ? "index.html" : pathOnly.replace(/^\/+/, "");
      const target = resolve(probeDir, rel);
      if (!target.startsWith(probeDir) || !existsSync(target)) {
        res.statusCode = 404;
        res.end("Not found");
        return;
      }
      res.setHeader("Content-Type", mime[extname(target)] ?? "application/octet-stream");
      res.end(readFileSync(target));
    });
    await new Promise<void>((ok) => server.listen(0, "127.0.0.1", () => ok()));
    const addr = server.address();
    const port = typeof addr === "object" && addr ? addr.port : 0;

    const bundled = await build({
      stdin: {
        contents: `
          import { render } from "preact";
          import { useState } from "preact/hooks";
          import { MissionScreen } from "./mission-screen";
          import { areaEvent, exerciseEvent, itemEvent, lookEvent, missionEvent, skillLoadoutEvent, skillUnlockEvent } from "./journal";
          import { familyBossById, familyBossStatus } from "../game/family-boss";
          const DAY = "2026-12-12";
          const DEV = "01ARZ3NDEKTSV4RRFFQ69G5FAV";
          const events = [
            lookEvent({ personId: "Held1", deviceId: DEV, nowMs: 1_000, choice: { sex: "m", hair: 1, hairColor: "#7a4a24" } }),
          ];
          for (let d = 1; d <= 25; d += 1) {
            const iso = "2026-11-" + String(d).padStart(2, "0");
            const ms = 2_000 + d * 10_000;
            events.push(
              exerciseEvent({ personId: "Held1", deviceId: DEV, nowMs: ms + 100, exercise: "PUSHUP", amount: 400, localDate: iso }),
              exerciseEvent({ personId: "Held1", deviceId: DEV, nowMs: ms + 200, exercise: "SQUAT", amount: 400, localDate: iso }),
              exerciseEvent({ personId: "Held1", deviceId: DEV, nowMs: ms + 300, exercise: "PLANK", amount: 400, localDate: iso }),
              exerciseEvent({ personId: "Held1", deviceId: DEV, nowMs: ms + 400, exercise: "PULL", amount: 400, localDate: iso }),
            );
          }
          events.push(
            missionEvent({
              personId: "Held1",
              deviceId: DEV,
              nowMs: 500_000,
              stage: 99,
              won: true,
              durationS: 20,
              goldDelta: 100,
              keyUsed: false,
              loot: [
                { itemId: "01ARZ3NDEKTSV4RRFFQ69G5VUL", slot: "zweihand", ilvl: 32, quality: 5, uniqueId: "vulkanbrecher", bonus: { dmg: 16, critDmg: 14, life: 12 } },
                { itemId: "01ARZ3NDEKTSV4RRFFQ69G5GLU", slot: "beine", ilvl: 25, quality: 5, uniqueId: "glutherz", bonus: { dmg: 10, critChance: 6, life: 8 } },
              ],
            }),
            itemEvent({ personId: "Held1", deviceId: DEV, nowMs: 500_050, itemId: "01ARZ3NDEKTSV4RRFFQ69G5VUL", slot: "waffe" }),
            itemEvent({ personId: "Held1", deviceId: DEV, nowMs: 500_060, itemId: "01ARZ3NDEKTSV4RRFFQ69G5GLU", slot: "beine" }),
            areaEvent({ personId: "Held1", deviceId: DEV, nowMs: 500_100, areaId: 5 }),
            skillUnlockEvent({ personId: "Held1", deviceId: DEV, nowMs: 500_200, skillId: "wuchthieb", goldSpent: 250 }),
            skillUnlockEvent({ personId: "Held1", deviceId: DEV, nowMs: 500_300, skillId: "standfest", goldSpent: 450 }),
            skillLoadoutEvent({ personId: "Held1", deviceId: DEV, nowMs: 500_400, slots: ["wuchthieb", "breath", "standfest", null] }),
          );
          const fbBase = familyBossStatus({ events, personId: "Held1", day: DAY, memberIds: ["Held1"], nameById: { Held1: "Held1" } });
          const fboss = {
            ...fbBase,
            boss: familyBossById("magmakoloss"),
            hpPercent: 74,
            remainingHp: Math.round(fbBase.maxHp * 0.74),
          };
          window.__califitFightSeed = 7;
          const strongView = {
            level: 48,
            attributes: {
              STR: { total: 110 },
              DEX: { total: 110 },
              DEF: { total: 110 },
              END: { total: 110 },
            },
          };
          render(
            <MissionScreen
              person="Held1"
              look={{ sex: "m", hair: 1, hairColor: "#7a4a24" }}
              events={events}
              day={DAY}
              view={strongView}
              familyBoss={fboss}
              onMission={async () => null}
              onIdle={async () => null}
              onArea={() => {}}
            />,
            document.getElementById("root"),
          );
        `,
        resolveDir: fileURLToPath(new URL("../src/ui/", import.meta.url)),
        loader: "tsx",
      },
      bundle: true,
      format: "iife",
      write: false,
      jsx: "automatic",
      jsxImportSource: "preact",
      define: { "import.meta.env.MODE": '"probe"' },
      plugins: [{ name: "css-leer", setup(r) { r.onLoad({ filter: /\.css$/ }, () => ({ contents: "", loader: "js" })); } }],
    });
    const bilderbuchCss = readFileSync(new URL("../src/bilderbuch/bilderbuch.css", import.meta.url), "utf8");
    const appCss = readFileSync(new URL("../src/ui/app.css", import.meta.url), "utf8");
    const idleCss = readFileSync(new URL("../src/ui/idle-scene.css", import.meta.url), "utf8");
    const missionCss = readFileSync(new URL("../src/ui/mission.css", import.meta.url), "utf8");
    const fxCss = readFileSync(new URL("../src/ui/skill-fx.css", import.meta.url), "utf8");

    const browser = await chromium.launch();
    try {
      const errors: string[] = [];
      const attach = (page: Awaited<ReturnType<typeof browser.newPage>>) => {
        page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
        page.on("console", (msg) => {
          if (msg.type() === "error") errors.push(`console.error: ${msg.text()}`);
        });
      };

      // 1. Probe Monster-Bogen (Gebiet 5 Abschnitt)
      const p1 = await browser.newPage({ viewport: { width: 412, height: 900 } });
      attach(p1);
      await p1.goto(`http://127.0.0.1:${port}/monster-bogen.html`, { waitUntil: "networkidle" });
      const overflowMonster = await p1.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      expect(overflowMonster).toBe(false);
      await p1.locator("#gebiet-5").scrollIntoViewIfNeeded();
      await p1.locator("#gebiet-5").screenshot({ path: `${VISUAL_DIR}/monster-gebiet5.png` });
      await p1.close();

      // 2. Probe Uniques-Bogen (alle 3 neuen Uniques einzeln)
      const p2 = await browser.newPage({ viewport: { width: 412, height: 900 } });
      attach(p2);
      await p2.goto(`http://127.0.0.1:${port}/uniques-bogen.html`, { waitUntil: "networkidle" });
      const overflowUniques = await p2.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      expect(overflowUniques).toBe(false);
      for (const uid of ["vulkanbrecher", "spiegelbollwerk", "glutherz"] as const) {
        const sec = p2.locator(`#${uid}`);
        await sec.scrollIntoViewIfNeeded();
        await sec.screenshot({ path: `${VISUAL_DIR}/unique-${uid}.png` });
      }
      await p2.close();

      const htmlDoc = `<!doctype html><style>html,body,#root{height:100%;margin:0}#root{display:flex;flex-direction:column}${bilderbuchCss}${appCss}${idleCss}${missionCss}${fxCss}</style><div id="root"></div><script>${bundled.outputFiles[0]?.text ?? ""}</script>`;

      // 3. Idle + Stage 100 Boss (412x800)
      const p3 = await browser.newPage({ viewport: { width: 412, height: 800 } });
      attach(p3);
      await p3.setContent(htmlDoc);
      await p3.getByTestId("mission-go").waitFor({ state: "visible" });
      const overflowIdle = await p3.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      expect(overflowIdle).toBe(false);
      await p3.screenshot({ path: `${VISUAL_DIR}/idle-gebiet5-412x800.png` });

      await p3.evaluate(() => {
        (window as unknown as Record<string, unknown>).__califitFightScale = 20;
      });
      await p3.getByTestId("mission-go").click();
      await p3.waitForFunction(
        () => {
          const foe = document.querySelector('[data-testid="mission-foe"]');
          const stage = document.querySelector('[data-testid="mission-stage"]');
          if (foe?.getAttribute("data-kind") === "schmiedekoenig-glutbart" && stage?.getAttribute("data-phase") === "fight") {
            (window as unknown as Record<string, unknown>).__califitFightHold = 1;
            return true;
          }
          return false;
        },
        null,
        { timeout: 20000 },
      );
      await p3.waitForTimeout(150);
      expect(await p3.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
      await p3.screenshot({ path: `${VISUAL_DIR}/boss-stage100-412x800.png` });
      await p3.close();

      // 4. Stage 100 Boss at tight 360x640
      const p4 = await browser.newPage({ viewport: { width: 360, height: 640 } });
      attach(p4);
      await p4.setContent(htmlDoc);
      await p4.evaluate(() => {
        (window as unknown as Record<string, unknown>).__califitFightScale = 20;
      });
      await p4.getByTestId("mission-go").click();
      await p4.waitForFunction(
        () => {
          const foe = document.querySelector('[data-testid="mission-foe"]');
          const stage = document.querySelector('[data-testid="mission-stage"]');
          if (foe?.getAttribute("data-kind") === "schmiedekoenig-glutbart" && stage?.getAttribute("data-phase") === "fight") {
            (window as unknown as Record<string, unknown>).__califitFightHold = 1;
            return true;
          }
          return false;
        },
        null,
        { timeout: 20000 },
      );
      await p4.waitForTimeout(150);
      expect(await p4.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
      await p4.screenshot({ path: `${VISUAL_DIR}/boss-stage100-360x640.png` });
      await p4.close();

      // 5. Family Boss Magma-Koloss at 412x800 (inkl. Check, dass .boss-fx sauber animiert)
      const p5 = await browser.newPage({ viewport: { width: 412, height: 800 } });
      attach(p5);
      await p5.setContent(htmlDoc);
      await p5.evaluate(() => {
        (window as unknown as Record<string, unknown>).__califitFightScale = 6;
      });
      await p5.getByTestId("family-boss-banner").click();
      await p5.getByTestId("fboss-start").click();
      await p5.waitForFunction(
        () =>
          document.querySelector('[data-testid="mission-foe"]')?.getAttribute("data-kind") === "magmakoloss" &&
          document.querySelector('[data-testid="mission-stage"]')?.getAttribute("data-phase") === "fight" &&
          document.querySelector(".boss-fx") !== null,
        null,
        { timeout: 10000 },
      );
      const bossFxAnim = await p5.evaluate(() => {
        const el = document.querySelector(".boss-fx");
        return el ? getComputedStyle(el).animationName : "";
      });
      expect(bossFxAnim).not.toBe("");
      expect(bossFxAnim).not.toBe("none");
      await p5.evaluate(() => {
        (window as unknown as Record<string, unknown>).__califitFightHold = 1;
      });
      await p5.waitForTimeout(700);
      expect(await p5.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
      await p5.screenshot({ path: `${VISUAL_DIR}/family-boss-magmakoloss.png` });
      await p5.close();

      expect(errors).toEqual([]);
    } finally {
      await browser.close();
      await new Promise<void>((ok) => server.close(() => ok()));
    }
  }, 60_000);
});

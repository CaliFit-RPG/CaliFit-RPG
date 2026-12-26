import { mkdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";
import { startFight } from "../src/game/fight";
import { advanceSkills } from "../src/game/fight-skills";
import { heroStats } from "../src/game/hero";
import { SKILLS, type SkillId } from "../src/game/skills";
import { combatActiveBuffs, hasActiveCombatShield } from "../src/ui/combat-hud-model";
import {
  BollwerkBlastFx,
  computeLeapFlightPose,
  detectCastSkills,
  FoeSkillAuras,
  HeroSkillAuras,
  pickHeroDollAnim,
  resolveHeroDollAnim,
  SKILL_FX_TARGET,
} from "../src/ui/skill-fx";

const HERO = heroStats({
  level: 10,
  attributes: { STR: { total: 14 }, DEX: { total: 14 }, DEF: { total: 14 }, END: { total: 14 } },
});

describe("Individuelle Skill-Animationen (0.27.0)", () => {
  it("deckt alle 40 aktiven Kampffähigkeiten plus Notfunke & Phönix-Herz mit eigenem Ziel-Anker ab", () => {
    const combatSkills = SKILLS.filter(
      (s) => s.cdS !== null || s.id === "notfunke" || s.id === "phoenixherz" || s.id === "schleichen",
    );
    expect(combatSkills).toHaveLength(42);
    for (const skill of combatSkills) {
      const target = SKILL_FX_TARGET[skill.id];
      expect(target === "hero" || target === "foe", `Ziel fehlt für ${skill.id}`).toBe(true);
    }
  });

  it("erkennt ausgelöste Skills über Cooldown-Übergänge und Notfunke ohne Kampfmathe zu verändern", () => {
    const base = startFight(HERO, 5);
    const meleeBase = { ...base, phase: "fight" as const };
    const defaultSlots: readonly (SkillId | null)[] = ["charge", "breath", null, null];
    // Ansturm aus dem Lauf heraus noch nicht am Gegner auslösen, erst beim Aufprall
    expect(detectCastSkills(base, { ...base, cd1: 120, charge: true }, defaultSlots)).toEqual([]);
    expect(
      detectCastSkills(
        { ...base, cd1: 118, charge: true },
        { ...meleeBase, cd1: 117, charge: false, foeHp: base.foeHp - 15 },
        defaultSlots,
      ),
    ).toEqual(["charge"]);
    expect(detectCastSkills(meleeBase, { ...meleeBase, cd1: 120 }, defaultSlots)).toEqual(["charge"]);
    expect(detectCastSkills(base, { ...base, cd2: 240 }, defaultSlots)).toEqual(["breath"]);
    expect(detectCastSkills({ ...meleeBase, cd1: 120 }, { ...meleeBase, cd1: 119 }, defaultSlots)).toEqual([]);

    const customSlots: readonly (SkillId | null)[] = ["donnerschlag", "giftklinge", "dornenschild", "notfunke"];
    const chargeSlots: readonly (SkillId | null)[] = ["charge", "breath", "goldregen", null];
    const kitBase = {
      cd: [0, 0, 0, 0] as [number, number, number, number],
      standfest: 0,
      mutsprung: 0,
      spurt: false,
      miss: false,
      spark: true,
    };
    expect(detectCastSkills({ ...base, kit: kitBase }, { ...base, charge: true, kit: { ...kitBase, cd: [120, 0, 0, 0] } }, chargeSlots)).toEqual([]);
    expect(
      detectCastSkills(
        { ...base, charge: true, kit: { ...kitBase, cd: [118, 0, 0, 0] } },
        { ...meleeBase, charge: false, foeHp: base.foeHp - 15, kit: { ...kitBase, cd: [117, 0, 0, 0] } },
        chargeSlots,
      ),
    ).toEqual(["charge"]);
    expect(
      detectCastSkills({ ...meleeBase, kit: kitBase }, { ...meleeBase, kit: { ...kitBase, cd: [120, 0, 0, 0] } }, chargeSlots),
    ).toEqual(["charge"]);
    const kitBefore = {
      ...kitBase,
    };
    const kitAfter = {
      ...kitBefore,
      cd: [200, 0, 280, 0] as [number, number, number, number],
      spark: false,
    };
    expect(
      detectCastSkills({ ...meleeBase, kit: kitBefore }, { ...meleeBase, kit: kitAfter }, customSlots),
    ).toEqual(["donnerschlag", "dornenschild", "notfunke"]);

    const legendSlots: readonly (SkillId | null)[] = ["sternenkomet", "schattenzwilling", "titanenbollwerk", "phoenixherz"];
    expect(
      detectCastSkills(
        { ...meleeBase, kit: { ...kitBase, phoenixReady: true } },
        { ...meleeBase, kit: { ...kitBase, cd: [280, 0, 320, 0], phoenixReady: false } },
        legendSlots,
      ),
    ).toEqual(["sternenkomet", "titanenbollwerk", "phoenixherz"]);

    // Mutsprung löst über Cooldown-Anstieg sauber aus ("hero"-Ziel für Vorwärts-Sprung)
    const leapSlots: readonly (SkillId | null)[] = ["mutsprung", null, null, null];
    expect(
      detectCastSkills(
        { ...meleeBase, kit: { ...kitBase, mutsprung: 0, cd: [0, 0, 0, 0] } },
        { ...meleeBase, kit: { ...kitBase, mutsprung: 80, cd: [240, 0, 0, 0] } },
        leapSlots,
      ),
    ).toEqual(["mutsprung"]);
    expect(SKILL_FX_TARGET.mutsprung).toBe("hero");
  });

  it("ordnet allen aktiven Skills passende Körper-Animationen, fehlende Auren und BollwerkBlastFx zu", () => {
    expect(pickHeroDollAnim([], true)).toBe("moor");
    expect(pickHeroDollAnim(["mutsprung"], false)).toBe("leap");
    expect(pickHeroDollAnim(["klingensturm", "erdbeben"], false)).toBe("whirl");
    expect(pickHeroDollAnim(["erdbeben", "spurt"], false)).toBe("smash");
    expect(pickHeroDollAnim(["schattenhieb", "standfest"], false)).toBe("dash");
    expect(pickHeroDollAnim(["frostpanzer", "breath"], false)).toBe("guard");
    expect(pickHeroDollAnim(["weltenbaum"], false)).toBe("channel");
    expect(pickHeroDollAnim([], false)).toBeNull();

    const aurasHtml = JSON.stringify(
      HeroSkillAuras({
        kit: {
          cd: [0, 0, 0, 0],
          standfest: 0,
          mutsprung: 0,
          spurt: false,
          spurtFight: 40,
          flink: 30,
          klingenDodge: 30,
          schattenDodge: 30,
          lichtSchildHp: 25,
          lichtSchildTicks: 40,
          notfunkeDr: 40,
          ruheRegenTicks: 4,
          miss: false,
          spark: true,
        },
      }),
    );
    for (const cls of [
      "is-spurt",
      "is-flinkstich",
      "is-klingensturm",
      "is-schattenhieb",
      "is-lichtfunke",
      "is-notfunke",
      "is-ruhepol",
    ]) {
      expect(aurasHtml).toContain(cls);
    }

    const foeHtml = JSON.stringify(
      FoeSkillAuras({
        kit: {
          cd: [0, 0, 0, 0],
          standfest: 0,
          mutsprung: 0,
          spurt: false,
          miss: false,
          spark: true,
          schildWeak: 40,
          frostpanzer: 40,
        },
      }),
    );
    expect(foeHtml).toContain("is-schildstoss");
    expect(foeHtml).toContain("is-frostslow");
    expect(JSON.stringify(BollwerkBlastFx())).toContain("bollwerk-blast-fx");

    // Titanen-Bollwerk Bruch erhöht bollwerkBlastSeq und setzt Combat-HUD-Buffs sauber
    const s = startFight(HERO, 5);
    s.phase = "fight";
    s.hp = 100;
    s.maxHp = 100;
    s.foeDmg = 60;
    s.armor = 0;
    s.dodge = 0;
    s.heroAt = 99_999;
    s.foeAt = 99_999;
    s.foeHp = 10_000;
    advanceSkills(s, ["titanenbollwerk", null, null, null], [true, false, false, false], false, () => 0.5, null);
    expect(s.kit?.bollwerkHp).toBeGreaterThan(0);
    expect(hasActiveCombatShield(s.kit)).toBe(true);
    s.foeAt = s.tick;
    advanceSkills(s, ["titanenbollwerk", null, null, null], [false, false, false, false], false, () => 0.5, null);
    expect(s.kit?.bollwerkBlastSeq).toBe(1);
    const buffs = combatActiveBuffs({
      kit: {
        cd: [0, 0, 0, 0],
        standfest: 0,
        mutsprung: 0,
        spurt: false,
        miss: false,
        spark: true,
        lichtSchildHp: 14,
        notfunkeDr: 40,
        ruheRegenTicks: 4,
      },
      frostShield: 0,
      puddleTicks: 0,
      stunTicks: 0,
      timeFreezeTicks: 0,
    });
    expect(buffs.map((b) => b.key)).toEqual(expect.arrayContaining(["lichtschild", "notfunkeDr", "ruheRegen"]));

    // Jeder der 40 aktiven Skills besitzt eine passende Körper-Animation (keine Lücke mehr)
    const activeSkills = SKILLS.filter((s) => s.kind === "active");
    expect(activeSkills).toHaveLength(40);
    for (const skill of activeSkills) {
      expect(pickHeroDollAnim([skill.id], false), `dollAnim fehlt für ${skill.id}`).not.toBeNull();
    }

    // Animations-Priorität: Laufendes Mutsprung-leap darf nicht durch channel/guard/dash/smash abgebrochen werden
    const startLeap = resolveHeroDollAnim(null, 0, "leap", 10);
    expect(startLeap).toEqual({ anim: "leap", untilTick: 26, triggered: true });
    const blockedHeal = resolveHeroDollAnim(startLeap.anim, startLeap.untilTick, "channel", 12);
    expect(blockedHeal).toEqual({ anim: "leap", untilTick: 26, triggered: false });
    const afterLeap = resolveHeroDollAnim(startLeap.anim, startLeap.untilTick, "channel", 26);
    expect(afterLeap).toEqual({ anim: "channel", untilTick: 36, triggered: true });

    // Distanzabhängiger Halbkreisbogen: Start/Ziel am Boden, Scheitel wächst proportional zur Entfernung, Bodenschatten schrumpft
    const farApex = computeLeapFlightPose(140, 280);
    const shortApex = computeLeapFlightPose(45, 90);
    const groundStart = computeLeapFlightPose(280, 280);
    const groundEnd = computeLeapFlightPose(0, 280);
    expect(groundStart.yPx).toBe(0);
    expect(groundEnd.yPx).toBe(0);
    expect(farApex.arcHeightPx).toBeGreaterThan(shortApex.arcHeightPx);
    expect(farApex.yPx).toBeLessThan(-100);
    expect(shortApex.yPx).toBeLessThan(-40);
    expect(farApex.shadowScale).toBeLessThan(0.6);
  });

  it("fliegt bei Mutsprung aus großer Distanz im Halbkreisbogen (ohne Abbruch durch Heilung) und schlägt beim Gegner ein", async () => {
    const bundled = await build({
      stdin: {
        contents: `
          import { render } from "preact";
          import { MissionScreen } from "./mission-screen";
          import { exerciseEvent, skillLoadoutEvent, skillUnlockEvent } from "./journal";
          const DAY = "2026-12-11";
          const DEV = "01ARZ3NDEKTSV4RRFFQ69G5FAV";
          const events = [
            exerciseEvent({ personId: "Held1", deviceId: DEV, nowMs: 1_000, exercise: "PUSHUP", amount: 80, localDate: DAY }),
            exerciseEvent({ personId: "Held1", deviceId: DEV, nowMs: 1_100, exercise: "SQUAT", amount: 80, localDate: DAY }),
            skillUnlockEvent({ personId: "Held1", deviceId: DEV, nowMs: 1_200, skillId: "mutsprung", goldSpent: 750 }),
            skillUnlockEvent({ personId: "Held1", deviceId: DEV, nowMs: 1_300, skillId: "lichtfunke", goldSpent: 1100 }),
            skillUnlockEvent({ personId: "Held1", deviceId: DEV, nowMs: 1_400, skillId: "standfest", goldSpent: 450 }),
            skillLoadoutEvent({ personId: "Held1", deviceId: DEV, nowMs: 1_500, slots: ["mutsprung", "breath", "lichtfunke", "standfest"] }),
          ];
          window.__califitFightSeed = 7;
          window.__califitStage = 4;
          window.__califitManual = 1;
          render(
            <MissionScreen
              person="Held1"
              look={null}
              events={events}
              day={DAY}
              onMission={() => {}}
              onIdle={() => {}}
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
      define: { "import.meta.env.MODE": '"test"' },
      plugins: [
        {
          name: "css-leer",
          setup(result) {
            result.onLoad({ filter: /\.css$/ }, () => ({ contents: "", loader: "js" }));
          },
        },
      ],
    });
    const appCss = readFileSync(new URL("../src/ui/app.css", import.meta.url), "utf8");
    const missionCss = readFileSync(new URL("../src/ui/mission.css", import.meta.url), "utf8");
    const fxCss = readFileSync(new URL("../src/ui/skill-fx.css", import.meta.url), "utf8");
    const frameDir =
      process.env.CALIFIT_LEAP_FRAMES === "1"
        ? (process.env.CALIFIT_FRAME_DIR || join(tmpdir(), "califit-leap-arc-frames"))
        : null;
    if (frameDir !== null) {
      mkdirSync(frameDir, { recursive: true });
    }
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    try {
      await page.setContent(`<!doctype html><style>
        ${appCss}
        body { margin: 0; }
        ${missionCss}
        ${fxCss}
      </style><div id="root"></div><script>${bundled.outputFiles[0]?.text ?? ""}</script>`);
      await page.getByTestId("mission-go").click();
      await page.getByTestId("skill-1").waitFor({ state: "visible" });
      expect(await page.getByTestId("mission-stage").getAttribute("data-phase")).toBe("run");
      const readSnap = () =>
        page.evaluate(() => {
          const world = document.querySelector(".mission-world");
          const runner = document.querySelector(".mission-runner");
          const host = document.querySelector(".mission-runner .doll-host");
          const shadow = document.querySelector('[data-testid="leap-flight-shadow"]');
          const stunFx = document.querySelector('[data-testid="foe-stun-fx"]');
          const impactFx = document.querySelector('[data-testid="skill-fx-mutsprung-impact"]');
          const hostTx = host ? getComputedStyle(host).transform : "none";
          const match = /^matrix\(([^)]+)\)$/.exec(hostTx);
          const parts = match ? match[1].split(",").map((s) => Number(s.trim())) : [];
          const runnerZ = runner ? Number(getComputedStyle(runner).zIndex) : 0;
          const stagePhase = document.querySelector('[data-testid="mission-stage"]')?.getAttribute("data-phase");
          return {
            worldClass: world?.className ?? "",
            runnerClass: runner?.className ?? "",
            tx: parts[4] ?? 0,
            ty: parts[5] ?? 0,
            runnerZ,
            stagePhase,
            hasShadow: shadow !== null,
            hasStunFx: stunFx !== null,
            hasImpactFx: impactFx !== null,
          };
        });
      const worldBox = await page.locator(".mission-world").boundingBox();
      const clip = worldBox
        ? {
            x: Math.max(0, Math.floor(worldBox.x)),
            y: Math.max(0, Math.floor(worldBox.y - 30)),
            width: Math.ceil(worldBox.width),
            height: Math.ceil(worldBox.height + 50),
          }
        : { x: 0, y: 200, width: 390, height: 420 };
      if (frameDir !== null) {
        await page.screenshot({ path: `${frameDir}/01-before-jump.png`, clip });
      }
      await page.getByTestId("skill-1").click();
      await page.locator(".mission-runner.is-leap-flight").waitFor({ state: "attached" });
      await page.getByTestId("skill-2").click();
      const takeoff = await readSnap();
      let minTy = 0;
      let maxRunnerZ = takeoff.runnerZ;
      for (let step = 1; step <= 6; step += 1) {
        await page.waitForTimeout(frameDir !== null ? 240 : 280);
        const snap = await readSnap();
        if (snap.stagePhase === "run") {
          minTy = Math.min(minTy, snap.ty);
          maxRunnerZ = Math.max(maxRunnerZ, snap.runnerZ);
        }
        if (frameDir !== null) {
          await page.screenshot({ path: `${frameDir}/0${step + 1}-flight-${step}.png`, clip });
        }
      }
      await page.waitForFunction(
        () => document.querySelector('[data-testid="mission-stage"]')?.getAttribute("data-phase") === "fight",
        null,
        { timeout: 5000 },
      );
      const impact = await readSnap();
      if (frameDir !== null) {
        await page.screenshot({ path: `${frameDir}/08-touchdown.png`, clip });
        await page.waitForTimeout(320);
        await page.screenshot({ path: `${frameDir}/09-settled.png`, clip });
      }
      expect(takeoff.stagePhase).toBe("run");
      expect(takeoff.runnerClass).toContain("is-leap-flight");
      expect(takeoff.runnerClass).toContain("is-body-anim");
      expect(takeoff.runnerClass).not.toMatch(/\bhop\b/);
      expect(takeoff.runnerClass).not.toMatch(/\bchannel-[ab]\b/);
      expect(takeoff.hasShadow).toBe(true);
      expect(minTy).toBeLessThan(-60);
      expect(maxRunnerZ).toBeGreaterThanOrEqual(8);
      expect(impact.stagePhase).toBe("fight");
      expect(impact.hasImpactFx).toBe(true);
      expect(impact.hasStunFx).toBe(true);
      expect(impact.worldClass).toMatch(/\bleap-shake-now-[ab]\b/);
    } finally {
      await browser.close();
    }
  });
});

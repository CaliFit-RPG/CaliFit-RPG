import { mkdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";
import { companionSvg } from "../src/bilderbuch/companions";
import { COMPANIONS, COMPANION_SKILLS, activeCompanionCombat, companionSkillCost } from "../src/game/companions";
import { DOUBLE_ROLL_CHANCE, rollPiece } from "../src/game/drops";
import { familyBossStatus } from "../src/game/family-boss";
import { startFight, type FloatText } from "../src/game/fight";
import { advanceSkills } from "../src/game/fight-skills";
import { heroStats } from "../src/game/hero";
import { SKILL_FACTS } from "../src/game/skill-facts";
import { planLevelUpgrade, type Worn } from "../src/game/worn";
import { sceneTile } from "../src/ui/area-scene";
import { combatActiveBuffs } from "../src/ui/combat-hud-model";
import { compareArrow, computeWornDeltas } from "../src/ui/gear-screen-model";
import {
  companionChosenEvent,
  companionSkillUpgradedEvent,
  exerciseEvent,
  missionEvent,
} from "../src/ui/journal";
import { computeLeapFlightPose, pickHeroDollAnim } from "../src/ui/skill-fx";

const DEV = "01ARZ3NDEKTSV4RRFFQ69G5FAV";
const DAY = "2026-12-12"; // Samstag
const DAY_MS = Date.parse(`${DAY}T10:00:00Z`);

const HERO = heroStats({
  level: 50,
  attributes: { STR: { total: 60 }, DEX: { total: 60 }, DEF: { total: 60 }, END: { total: 60 } },
});

function emptyWorn(): Worn {
  return {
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
}

describe("Audit v1.1.12 — Kampf, Begleiter, Loot, Familie & Visuelle Parität", () => {
  it("unterdrückt Betäubt-Float/Stun-Ticks bei tödlichem Mutsprung, respektiert CD-Boden bei Spurt/Zeitklinge, skaliert Bollwerk mit Enrage & hebt Phönix-Lauftempo-Cap auf 100 %", () => {
    // 1. Tödlicher Nahkampf- & Distanz-Mutsprung sendet keinen Stun über besiegtem Gegner
    const meleeKill = startFight(HERO, 5, false);
    meleeKill.phase = "fight";
    meleeKill.gap = 0;
    meleeKill.damage = 200;
    meleeKill.foeHp = 10;
    const meleeFloats: FloatText[] = [];
    advanceSkills(meleeKill, ["mutsprung", null, null, null], [true, false, false, false], false, () => 0.5, meleeFloats);
    expect(meleeKill.foeHp).toBe(0);
    expect(meleeKill.stunTicks ?? 0).toBe(0);
    expect(meleeFloats.some((f) => f.kind === "stun")).toBe(false);

    const farKill = startFight(HERO, 5, false);
    farKill.phase = "run";
    farKill.gap = 50;
    farKill.damage = 200;
    farKill.foeHp = 10;
    const farFloats: FloatText[] = [];
    advanceSkills(farKill, ["mutsprung", null, null, null], [true, false, false, false], false, () => 0.5, farFloats);
    for (let i = 0; i < 15 && farKill.phase === "run"; i += 1) {
      advanceSkills(farKill, ["mutsprung", null, null, null], [false, false, false, false], false, () => 0.5, farFloats);
    }
    expect(farKill.foeHp).toBe(0);
    expect(farKill.stunTicks ?? 0).toBe(0);
    expect(farFloats.some((f) => f.kind === "stun")).toBe(false);

    // 2. zeitklinge & spurt halten CDs strikt monoton >= floor
    const mono = startFight(HERO, 5, false);
    mono.phase = "fight";
    mono.kit = {
      cd: [10, 40, 0, 0],
      minReadyTick: [mono.tick + 120, mono.tick + 10, 0, 0],
      standfest: 0,
      mutsprung: 0,
      spurt: true,
      miss: false,
      spark: true,
    };
    advanceSkills(mono, ["wirbel", "zeitklinge", null, null], [false, true, false, false], false, () => 0.5, null);
    expect(mono.kit.cd[0]).toBeLessThanOrEqual(9); // kein Zurückspringen auf den höheren minReady-Floor!

    const runSpurt = startFight(HERO, 5, false);
    runSpurt.phase = "run";
    runSpurt.gap = 200;
    runSpurt.kit = {
      cd: [20, 0, 0, 0],
      minReadyTick: [runSpurt.tick + 21, 0, 0, 0],
      standfest: 0,
      mutsprung: 0,
      spurt: true,
      miss: false,
      spark: true,
    };
    advanceSkills(runSpurt, ["wirbel", "spurt", null, null], [false, false, false, false], false, () => 0.5, null);
    expect(runSpurt.kit.cd[0]).toBe(19); // kein Extra-Abzug unterhalb minReadyTick

    // 3. Titanen-Bollwerk wird im Familienboss-Enrage mit enrageHealMult gedämpft
    const enrageFight = startFight(HERO, 5, false);
    enrageFight.familyBossId = "borkengolem";
    enrageFight.raidTicksElapsed = 1200;
    enrageFight.raidTicksLeft = 100;
    enrageFight.phase = "fight";
    enrageFight.maxHp = 1000;
    advanceSkills(enrageFight, ["titanenbollwerk", null, null, null], [true, false, false, false], false, () => 0.5, null);
    expect(enrageFight.kit?.bollwerkMax).toBeLessThan(200);

    // 4. Phönix-Küken pk_lauf + pk_sonne erlaubt 100 % runSpeedPct & Lauftempo-HUD-Pill
    const pkEvents = [
      ...Array.from({ length: 120 }, (_, i) =>
        exerciseEvent({ personId: "Held1", deviceId: DEV, nowMs: DAY_MS + i, exercise: "JOG", amount: 60, localDate: DAY }),
      ),
      companionChosenEvent({ personId: "Held1", deviceId: DEV, nowMs: DAY_MS + 2_000, companionId: "phoenixkueken" }),
      ...Array.from({ length: 5 }, (_, k) =>
        companionSkillUpgradedEvent({
          personId: "Held1",
          deviceId: DEV,
          nowMs: DAY_MS + 2_100 + k,
          companionId: "phoenixkueken",
          skillId: "pk_lauf",
          toLevel: k + 1,
          goldSpent: companionSkillCost(3, k + 1) ?? 5000,
        }),
      ),
      ...Array.from({ length: 5 }, (_, k) =>
        companionSkillUpgradedEvent({
          personId: "Held1",
          deviceId: DEV,
          nowMs: DAY_MS + 2_200 + k,
          companionId: "phoenixkueken",
          skillId: "pk_sonne",
          toLevel: k + 1,
          goldSpent: companionSkillCost(4, k + 1) ?? 5000,
        }),
      ),
    ];
    const pkCombat = activeCompanionCombat(pkEvents, "Held1", DAY, 99);
    expect(pkCombat?.runSpeedPct).toBe(100);
    expect(
      combatActiveBuffs({
        kit: undefined,
        frostShield: 0,
        puddleTicks: 0,
        stunTicks: 0,
        timeFreezeTicks: 0,
        companionRunBuff: 40,
      }).some((b) => b.key === "compRun" && b.label.includes("Lauftempo")),
    ).toBe(true);

    // 5. pickHeroDollAnim bevorzugt mutsprung vor moorJump; computeLeapFlightPose skaliert mit maxArcPx
    expect(pickHeroDollAnim(["mutsprung"], true)).toBe("leap");
    expect(computeLeapFlightPose(140, 280, 96).arcHeightPx).toBe(96);
  });

  it("berücksichtigt companionAura in compareArrow + computeWornDeltas, deckelt +Skill auf +3, erzwingt Headroom & Affix-Kostenboden", () => {
    // 1. CDR-Cap über Sternen-Eule verhindert falschen grünen ↑-Pfeil
    const worn = {
      ...emptyWorn(),
      schuhe: { itemId: "s-cur", slot: "schuhe" as const, ilvl: 50, quality: 3 as const, bonus: { cdr: 10, life: 4 } },
    };
    const cand = { itemId: "s-cand", slot: "schuhe" as const, ilvl: 50, quality: 3 as const, bonus: { cdr: 16 } };
    expect(compareArrow(cand, worn, 50, "schuhe", HERO, { cdr: 25 })).toBe("down");

    // 2. Negative Ausweichen-Aura verhindert falschen ↑-Pfeil auf 0 %-Gewinn (St. 1: 1,8 % - 7 % + 3 % bleibt 0 % Ausweichen!)
    const lowHero = heroStats({ level: 1, attributes: { STR: { total: 5 }, DEX: { total: 5 }, DEF: { total: 5 }, END: { total: 5 } } });
    const dodgeItem = { itemId: "b-dodge", slot: "schuhe" as const, ilvl: 1, quality: 2 as const, bonus: { dodge: 3 } };
    expect(compareArrow(dodgeItem, emptyWorn(), 1, "schuhe", lowHero, { dodge: -7 })).toBeNull();

    // 2b. +3-Skill-Cap wird in evalLoadout/compareArrow respektiert (kein Phantom-Bonus über +3 hinaus)
    const skillCapWorn = {
      ...emptyWorn(),
      ruestung: { itemId: "r-sk", slot: "ruestung" as const, ilvl: 50, quality: 3 as const, bonus: { life: 10, skill_charge: 2 } },
      beine: { itemId: "l-sk", slot: "beine" as const, ilvl: 50, quality: 3 as const, bonus: { life: 10, skill_charge: 2 } },
      amulett: { itemId: "a-dmg", slot: "amulett" as const, ilvl: 50, quality: 2 as const, bonus: { dmg: 8 } },
    };
    const overcapAmulett = { itemId: "a-over", slot: "amulett" as const, ilvl: 50, quality: 3 as const, bonus: { skill_charge: 3 } };
    expect(compareArrow(overcapAmulett, skillCapWorn, 50, "amulett", HERO)).toBe("down");

    // 3. computeWornDeltas mit companionAura respektiert aktiven Schild-Bonus & zeigt korrekte Differenz
    const shieldWorn = emptyWorn();
    const afterShield = {
      ...shieldWorn,
      nebenhand: { itemId: "sh1", slot: "schild" as const, ilvl: 20, quality: 2 as const, bonus: { block: 12, life: 5 } },
    };
    const deltas = computeWornDeltas({
      baseHero: HERO,
      beforeWorn: shieldWorn,
      afterWorn: afterShield,
      level: 20,
      skillSlots: ["charge", "breath", null, null],
      companionAura: { block: 6 },
    });
    expect(deltas.find((d) => d.stat === "block")?.text).toBe("+18 %");

    // 4. Zweihand-Doppel-Rolls ab T10–T25 bleiben unter statUpperBound mit echtem Headroom & Episch/Legendär haben keinen Preis-Rabatt
    for (let s = 1; s <= 400; s += 1) {
      const it = rollPiece(s, "zweihand", 4, 5, 100);
      for (const [k, v] of Object.entries(it.bonus ?? {})) {
        expect(v).toBeLessThanOrEqual(100);
        expect(v).toBeGreaterThan(0);
        if (k === "cdr") expect(v).toBeLessThanOrEqual(35);
      }
    }
    const epicDouble = { itemId: "ep1", slot: "ruestung" as const, ilvl: 10, quality: 4 as const, bonus: { life: 20, armor: 10 } };
    const epicFour = { itemId: "ep2", slot: "ruestung" as const, ilvl: 10, quality: 4 as const, bonus: { life: 10, armor: 5, dodge: 5, thorns: 5 } };
    expect(planLevelUpgrade(epicDouble, 25, 25)?.goldSpent).toBe(planLevelUpgrade(epicFour, 25, 25)?.goldSpent);
    expect(DOUBLE_ROLL_CHANCE).toBe(0.06);
  });

  it("wählt chronologisch erstes Wochenboss-Loot & hält Begriffe/SVGs sauber", () => {
    const firstLoot = { itemId: "it-first", slot: "amulett" as const, ilvl: 12, quality: 3 as const, bonus: { life: 12 } };
    const secondLoot = { itemId: "it-second", slot: "amulett" as const, ilvl: 12, quality: 4 as const, bonus: { dmg: 18 } };
    const evEarly = {
      ...missionEvent({
        personId: "Held1",
        deviceId: DEV,
        nowMs: Date.UTC(2026, 11, 12, 10, 0, 0),
        stage: 10,
        won: true,
        durationS: 1,
        goldDelta: 0,
        keyUsed: false,
        missionId: "event-fboss-loot",
        loot: [firstLoot],
      }),
      localDate: DAY,
    };
    const evLate = {
      ...missionEvent({
        personId: "Held1",
        deviceId: DEV,
        nowMs: Date.UTC(2026, 11, 12, 11, 0, 0),
        stage: 10,
        won: true,
        durationS: 1,
        goldDelta: 0,
        keyUsed: false,
        missionId: "event-fboss-loot",
        loot: [secondLoot],
      }),
      localDate: DAY,
    };
    // Umgekehrte Eingangsreihenfolge (Multi-Device-Sync): erstes chronologisches Claim muss gewinnen
    const status = familyBossStatus({
      events: [evLate, evEarly],
      personId: "Held1",
      day: DAY,
      memberIds: ["Held1"],
      nameById: { Held1: "Held1" },
    });
    expect(status.winLoot?.itemId).toBe("it-first");
    expect(status.daysLeftInWeek).toBe(1);

    // Turtle Stage 4 SVG rendert Stirn-Edelstein NACH dem Kopfkreis
    const turtle4 = companionSvg("schildkroete", 4);
    expect(turtle4.indexOf('points="89,49 92,45 95,49 92,53"')).toBeGreaterThan(turtle4.indexOf('<circle cx="91" cy="59" r="14"'));

    // Keine verbotenen "Tempo"- oder "Kampf-Geschw."-Begriffe
    for (const c of COMPANIONS) expect(c.roleLabel).not.toMatch(/\bTempo\b/);
    for (const s of COMPANION_SKILLS) expect(s.effectSummary(3)).not.toMatch(/\bTempo\b/);
    expect(JSON.stringify(SKILL_FACTS.spurt)).not.toContain("Kampf-Geschw.");

    // Küsten-Leuchtturm hat keine negativen Y-Werte
    const coastBack = sceneTile(2, "hillBack");
    expect(coastBack).not.toContain("332,-1");
  });

  it("prüft Schildkröte-St.-4-Gem, Küsten-IdleScene mit fliegendem Phönix, WERTE, Samstags-Modal & gesperrte Companion-Reihen visuell in Chromium", async () => {
    const bundled = await build({
      stdin: {
        contents: `
          import { render } from "preact";
          import { useState } from "preact/hooks";
          import { CompanionBoard } from "./companion-board";
          import { FamilyBossModal } from "./family-boss-modal";
          import { IdleScene } from "./idle-scene";
          import { CombatStatsPanel } from "./werte-origin";
          import { companionSvg } from "../bilderbuch/companions";
          import { familyBossStatus } from "../game/family-boss";
          import { heroStats } from "../game/hero";
          import { bonusRawFromGear } from "../game/worn";
          import { companionChosenEvent, companionSkillUpgradedEvent, exerciseEvent, missionEvent } from "./journal";
          const DAY = "2026-12-12";
          const DAY_MS = Date.parse(\`\${DAY}T10:00:00Z\`);
          const DEV = "01ARZ3NDEKTSV4RRFFQ69G5FAV";
          const HERO = heroStats({ level: 10, attributes: { STR: { total: 14 }, DEX: { total: 14 }, DEF: { total: 14 }, END: { total: 14 } } });
          const events = [
            exerciseEvent({ personId: "Held1", deviceId: DEV, nowMs: DAY_MS + 100, exercise: "PUSHUP", amount: 350, localDate: DAY }),
            missionEvent({ personId: "Held1", deviceId: DEV, nowMs: DAY_MS + 150, stage: 15, won: true, durationS: 10, goldDelta: 900, keyUsed: false, missionId: "m1", loot: [] }),
            companionChosenEvent({ personId: "Held1", deviceId: DEV, nowMs: DAY_MS + 200, companionId: "glutloewe" }),
            companionSkillUpgradedEvent({ personId: "Held1", deviceId: DEV, nowMs: DAY_MS + 300, companionId: "glutloewe", skillId: "gl_bruellen", toLevel: 1, goldSpent: 420 }),
          ];
          const fbStatus = familyBossStatus({ events, personId: "Held1", day: DAY, memberIds: ["Held1"], nameById: { Held1: "Held1" } });
          const defeatedFbStatus = {
            ...fbStatus,
            defeated: true,
            remainingHp: 0,
            hpPercent: 0,
            dealtPercent: 100,
            damageDealt: fbStatus.maxHp,
            totalHits: 1,
          };
          function Harness() {
            const [showBoss, setShowBoss] = useState(true);
            return (
              <div style={{ display: "grid", gap: "12px", padding: "12px", background: "#efe1c4" }}>
                <div data-testid="turtle4-wrap" style={{ width: "120px", height: "110px", background: "#fff" }} dangerouslySetInnerHTML={{ __html: companionSvg("schildkroete", 4) }} />
                <div class="mission-page" style={{ height: "260px" }}>
                  <div class="mission-scene idle" data-area="2" style={{ height: "240px" }}>
                    <IdleScene stage={25} mapOpen={false} paused={false} companion={{ id: "phoenixkueken", stage: 3 }} />
                  </div>
                </div>
                <CombatStatsPanel
                  baseHero={HERO}
                  boosted={HERO}
                  bonus={bonusRawFromGear([], 10)}
                  skillBonus={{ goldregen: 5 }}
                  magicFund={0}
                  goldFund={25}
                />
                <CombatStatsPanel
                  baseHero={HERO}
                  boosted={HERO}
                  bonus={bonusRawFromGear([], 10)}
                  nordsternShieldPct={18}
                  magicFund={0}
                  goldFund={0}
                  testId="werte-nordstern"
                />
                <CompanionBoard
                  events={events}
                  person="Held1"
                  day={DAY}
                  heroLevel={12}
                  onChooseCompanion={async () => true}
                  onUpgradeCompanionSkill={async () => true}
                  onSelectCompanionSkill={async () => true}
                />
                {showBoss ? (
                  <FamilyBossModal status={defeatedFbStatus} sex="m" winLoot={null} onStartRaid={() => {}} onClaim50={() => {}} onClaimWin={() => {}} onClose={() => setShowBoss(false)} />
                ) : null}
              </div>
            );
          }
          render(<Harness />, document.getElementById("root"));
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
      plugins: [{ name: "css-leer", setup(r) { r.onLoad({ filter: /\.css$/ }, () => ({ contents: "", loader: "js" })); } }],
    });
    const appCss = readFileSync(new URL("../src/ui/app.css", import.meta.url), "utf8");
    const idleCss = readFileSync(new URL("../src/ui/idle-scene.css", import.meta.url), "utf8");
    const shotDir =
      process.env.CALIFIT_V1112_FRAMES === "1"
        ? (process.env.CALIFIT_FRAME_DIR || join(tmpdir(), "califit-v1112-visual"))
        : null;
    if (shotDir !== null) {
      mkdirSync(shotDir, { recursive: true });
    }
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 390, height: 1100 } });
    try {
      await page.setContent(`<!doctype html><style>${appCss}${idleCss}body{margin:0}</style><div id="root"></div><script>${bundled.outputFiles[0]?.text ?? ""}</script>`);
      const modalText = await page.getByTestId("family-boss-modal").innerText();
      expect(modalText).toContain("in 2 Tagen");
      expect(modalText).not.toContain("Morgen erscheint der nächste Wochenboss");
      await page.locator('[aria-label="Schließen"]').first().click();
      const nodeText = await page.getByTestId("companion-skill-gl_bruellen").innerText();
      expect(nodeText).toContain("Pausiert");
      expect(nodeText).not.toContain("Aktiv ✓");
      expect(await page.getByTestId("idle-companion").evaluate((el) => el.classList.contains("is-flying"))).toBe(true);
      await page.getByTestId("derived-gold").first().click();
      const tipText = await page.getByTestId("werte-tip-gold").innerText();
      expect(tipText).toContain("Kriegsbeute");
      expect(tipText).not.toContain("Goldregen");
      // Ohne Nordstern kein Schild-Hinweis unter Leben
      expect(await page.getByTestId("werte-derived").getByTestId("derived-life").innerText()).not.toContain("Schild");
      // Mit Nordstern (18 %) konkreter Schildwert in Kachel & Tipp
      const nordLife = page.getByTestId("werte-nordstern").getByTestId("derived-life");
      expect(await nordLife.innerText()).toMatch(/❄️ \+\d+ Schild \(18 %\)/);
      await nordLife.click();
      const nordTip = await page.getByTestId("werte-nordstern").getByTestId("werte-tip-life").innerText();
      expect(nordTip).toMatch(/Nordstern-Kälteschild \(Start & Boss\): \+\d+ LP \(18 %\)/);
      if (shotDir !== null) {
        await page.getByTestId("turtle4-wrap").screenshot({ path: `${shotDir}/turtle-stage4.png` });
        await page.locator(".mission-scene.idle").screenshot({ path: `${shotDir}/coast-idle-phoenix.png` });
        await page.getByTestId("companion-row-2").screenshot({ path: `${shotDir}/companion-row2-paused.png` });
      }
    } finally {
      await browser.close();
    }
  });
});

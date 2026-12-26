import { createHash } from "node:crypto";
import { chromium } from "@playwright/test";
import { describe, expect, it } from "vitest";
import { heroStats, type HeroStats } from "../src/game/hero";
import { DT, RUN, startFight, type FightState, type Rng } from "../src/game/fight";
import { advanceSkills } from "../src/game/fight-skills";
import { SKILL_FACTS, skillCardState, skillLineText, type SkillIconName, type SkillLine } from "../src/game/skill-facts";
import { SKILLS, luckyChest, type SkillId } from "../src/game/skills";
import { missionEvent, skillLoadoutEvent, skillUnlockEvent } from "../src/ui/journal";
import { skillIconSvg } from "../src/ui/skill-icons";

const quiet = [false, false, false, false] as const;
const mid: Rng = () => 0.5;
const person = "Held1" as const;
const device = "geraet";
const ICONS: SkillIconName[] = ["clock", "tempo", "sword", "heart", "shield", "hourglass", "swoosh", "eye", "pause", "chest", "crossed", "coin", "lock"];

function pinned(level: number): HeroStats {
  const stat = 4 + level;
  return heroStats({
    level,
    attributes: { STR: { total: stat }, DEX: { total: stat }, DEF: { total: stat }, END: { total: stat } },
  });
}

function run(): FightState {
  const state = startFight(pinned(10), 1, false);
  state.gap = 5_000;
  return state;
}

function fight(damage = 10): FightState {
  const state = run();
  state.phase = "fight";
  state.gap = 0;
  state.heroAt = 99_999;
  state.foeAt = 99_999;
  state.foeHp = 10_000;
  state.damage = damage;
  return state;
}

function press(state: FightState, id: SkillId, rng: Rng = mid): void {
  advanceSkills(state, [id, null, null, null], [true, false, false, false], false, rng, null);
}

function line(id: SkillId, icon: SkillLine["icon"]): SkillLine {
  const found = SKILL_FACTS[id].find((item) => item.icon === icon);
  if (found === undefined) {
    throw new Error(`${id} ${icon}`);
  }
  return found;
}

function gold(amount: number) {
  return missionEvent({ personId: person, deviceId: device, nowMs: 1_000, stage: 1, won: true, durationS: 10, goldDelta: amount, keyUsed: false });
}

function bought(id: SkillId, nowMs: number) {
  return skillUnlockEvent({ personId: person, deviceId: device, nowMs, skillId: id, goldSpent: 1 });
}

describe("Fähigkeiten-Karte", () => {
  it("hat für jede Fähigkeit Zeilen und liest Preis und Abklingzeit aus SKILLS", () => {
    expect(Object.keys(SKILL_FACTS).sort()).toEqual(SKILLS.map((skill) => skill.id).sort());
    for (const skill of SKILLS) {
      const rows = SKILL_FACTS[skill.id];
      expect(rows.length).toBeGreaterThan(0);
      const clock = rows.find((item) => item.icon === "clock");
      if (skill.cdS === null) {
        expect(clock).toBeUndefined();
      } else {
        expect(skillLineText({ icon: "clock" }, skill.cdS)).toBe(`${skill.cdS}s`);
        expect(clock).toEqual({ icon: "clock" });
      }
      expect(JSON.stringify(rows)).not.toContain(`"gold"`);
    }
  });

  it("leitet Tempo, Schlag und Heilung aus dem Kampftakt ab", () => {
    const plain = run();
    advanceSkills(plain, [null, null, null, null], quiet, false, mid, null);
    const charge = run();
    press(charge, "charge");
    const tempo = line("charge", "tempo");
    expect(tempo).toMatchObject({ form: "mul", n: charge.travel / plain.travel });
    expect(charge.travel / plain.travel).toBe(4);
    expect(plain.travel).toBeCloseTo(RUN * DT);

    const burst = fight();
    press(burst, "charge");
    const sword = line("charge", "sword");
    expect(sword).toMatchObject({ form: "mul", n: (10_000 - burst.foeHp) / burst.damage });

    const spurt = run();
    press(spurt, "spurt");
    expect(line("spurt", "tempo")).toMatchObject({ form: "mul", n: spurt.travel / plain.travel });

    const heal = run();
    heal.hp = 50;
    heal.maxHp = 100;
    press(heal, "breath");
    expect(line("breath", "heart")).toMatchObject({ form: "plus", n: ((heal.hp - 50) / heal.maxHp) * 100 });

    const calm = run();
    calm.hp = 300;
    calm.maxHp = 1000;
    press(calm, "ruhepol");
    const calmImmediate = ((calm.hp - 300) / calm.maxHp) * 100;
    expect(SKILL_FACTS.ruhepol.find((item) => item.icon === "heart" && item.label === "Sofort")).toMatchObject({ form: "plus", n: calmImmediate });
    for (let t = 0; t < 100; t += 1) {
      advanceSkills(calm, ["ruhepol", null, null, null], quiet, false, mid, null);
    }
    const calmHot = Math.round(((calm.hp - 300 - calm.maxHp * (calmImmediate / 100)) / calm.maxHp) * 100);
    expect(SKILL_FACTS.ruhepol.find((item) => item.icon === "heart" && item.label === "Über 4s")).toMatchObject({ form: "plus", n: calmHot });

    const spark = fight();
    spark.hp = 50;
    spark.maxHp = 100;
    press(spark, "lichtfunke");
    expect(line("lichtfunke", "sword")).toMatchObject({ form: "mul", n: (10_000 - spark.foeHp) / spark.damage });
    expect(line("lichtfunke", "shield")).toMatchObject({ form: "plus", n: Math.round(((spark.kit?.lichtSchildHp ?? 0) / spark.maxHp) * 100) });
  });

  it("leitet Wirbel, Donnerschlag, Standfest, Mutsprung, Felsblick, Notfunke und Glückspfad ab", () => {
    const spin = fight();
    press(spin, "wirbel");
    const hits = line("wirbel", "sword");
    expect(hits).toMatchObject({ form: "hits" });
    if (hits.icon === "sword" && hits.form === "hits") {
      expect((10_000 - spin.foeHp) / spin.damage).toBeCloseTo((hits.n * hits.pct) / 100);
    }

    const bolt = fight();
    const foeAt = bolt.foeAt;
    press(bolt, "donnerschlag");
    expect(line("donnerschlag", "sword")).toMatchObject({ form: "mul", n: (10_000 - bolt.foeHp) / bolt.damage });
    const pauseS = ((bolt.foeAt - foeAt) / (bolt.kit?.cd[0] ?? 1)) * (SKILLS.find((skill) => skill.id === "donnerschlag")?.cdS ?? 0);
    expect(line("donnerschlag", "pause")).toMatchObject({ form: "sec", n: pauseS });

    const guard = run();
    press(guard, "standfest");
    const guardS = ((guard.kit?.standfest ?? 0) / (guard.kit?.cd[0] ?? 1)) * (SKILLS.find((skill) => skill.id === "standfest")?.cdS ?? 0);
    expect(line("standfest", "hourglass")).toMatchObject({ form: "sec", n: guardS });
    const sure: Rng = () => 1;
    const open = fight();
    open.hp = 80;
    open.maxHp = 100;
    open.foeDmg = 20;
    open.armor = 0;
    open.foeAt = 0;
    const bare = fight();
    bare.hp = 80;
    bare.maxHp = 100;
    bare.foeDmg = 20;
    bare.armor = 0;
    bare.foeAt = 0;
    advanceSkills(bare, [null, null, null, null], quiet, false, sure, null);
    advanceSkills(open, ["standfest", null, null, null], [true, false, false, false], false, sure, null);
    const full = 80 - bare.hp;
    const halved = 80 - open.hp;
    expect(line("standfest", "shield")).toMatchObject({ form: "minus", n: ((full - halved) / full) * 100 });

    const leap = fight(10);
    const foeBeforeLeap = leap.foeAt;
    press(leap, "mutsprung");
    const leapS = ((leap.kit?.mutsprung ?? 0) / (leap.kit?.cd[0] ?? 1)) * (SKILLS.find((skill) => skill.id === "mutsprung")?.cdS ?? 0);
    expect(line("mutsprung", "hourglass")).toMatchObject({ form: "sec", n: leapS });
    const leapImpact = (10_000 - leap.foeHp) / leap.damage;
    const leapPauseS = ((leap.foeAt - foeBeforeLeap) / (leap.kit?.cd[0] ?? 1)) * (SKILLS.find((skill) => skill.id === "mutsprung")?.cdS ?? 0);
    expect(SKILL_FACTS.mutsprung.find((item) => item.icon === "sword" && item.form === "mul")).toMatchObject({ form: "mul", n: leapImpact });
    const mutPause = line("mutsprung", "pause");
    expect(mutPause.icon === "pause" && mutPause.form === "sec" ? mutPause.n : 0).toBeCloseTo(leapPauseS, 6);
    expect(SKILL_FACTS.mutsprung.find((item) => item.icon === "sword" && item.form === "plus")).toMatchObject({ form: "plus", n: 25 });

    const blocked = fight();
    blocked.hp = 80;
    blocked.maxHp = 100;
    blocked.foeDmg = 10;
    blocked.foeAt = 0;
    blocked.kit = { cd: [0, 0, 0, 0], standfest: 0, mutsprung: 0, spurt: false, miss: true, missCharges: 2, spark: true };
    advanceSkills(blocked, ["felsblick", null, null, null], quiet, false, sure, null);
    expect(blocked.hp).toBe(80);
    blocked.foeAt = 0;
    advanceSkills(blocked, ["felsblick", null, null, null], quiet, false, sure, null);
    expect(blocked.hp).toBe(80);
    blocked.foeAt = 0;
    advanceSkills(blocked, ["felsblick", null, null, null], quiet, false, sure, null);
    expect(blocked.hp).toBeLessThan(80);
    expect(line("felsblick", "eye")).toMatchObject({ form: "count", n: 2 });

    const saved = fight();
    saved.hp = 40;
    saved.maxHp = 100;
    saved.foeDmg = 1_000;
    saved.armor = 0;
    press(saved, "notfunke");
    saved.foeAt = 0;
    advanceSkills(saved, ["notfunke", null, null, null], quiet, false, sure, null);
    expect(saved.hp).toBe(15);
    expect(line("notfunke", "heart")).toMatchObject({ form: "count", n: saved.hp });
    expect(saved.kit?.notfunkeDr).toBeGreaterThan(0);
    saved.foeAt = 0;
    advanceSkills(saved, ["notfunke", null, null, null], quiet, false, sure, null);
    expect(saved.hp).toBe(0);
    expect(line("notfunke", "crossed")).toMatchObject({ form: "count", n: 1 });

    const chest = 100;
    const extra = luckyChest(chest, ["glueckspfad", null, null, null]);
    expect(luckyChest(chest, ["charge", null, null, null])).toBe(0);
    expect((extra / chest) * 100).toBe(10);
    expect(line("glueckspfad", "chest")).toMatchObject({ form: "plus", n: 15 });
  });

  it("wirkt alle 4 Legende-Fähigkeiten exakt wie auf der Karte beschrieben", () => {
    const sure: Rng = () => 1;
    const comet = fight(10);
    press(comet, "sternenkomet", mid);
    expect(10_000 - comet.foeHp).toBeCloseTo(48);
    expect(comet.kit?.kometDebuff).toBeGreaterThan(0);

    const twin = fight(10);
    twin.heroAt = 0;
    press(twin, "schattenzwilling", () => 0.5);
    expect(10_000 - twin.foeHp).toBeCloseTo(15);

    const guard = fight(10);
    guard.hp = 100;
    guard.maxHp = 100;
    guard.foeDmg = 20;
    guard.armor = 0;
    guard.foeAt = 0;
    press(guard, "titanenbollwerk", () => 0.5);
    expect(guard.hp).toBe(100);
    expect(guard.kit?.bollwerkAbsorbed).toBeCloseTo(20);

    const phoenix = fight(10);
    phoenix.hp = 40;
    phoenix.maxHp = 100;
    phoenix.foeDmg = 1_000;
    phoenix.armor = 0;
    press(phoenix, "phoenixherz", sure);
    phoenix.foeAt = 0;
    advanceSkills(phoenix, ["phoenixherz", null, null, null], quiet, false, sure, null);
    expect(phoenix.hp).toBe(35);
    expect(10_000 - phoenix.foeHp).toBeCloseTo(25);
    phoenix.foeAt = 0;
    advanceSkills(phoenix, ["phoenixherz", null, null, null], quiet, false, sure, null);
    expect(phoenix.hp).toBe(0);

    // Prüft zentrale neue Kampf-Skills über die Stufen 1–5
    const iron = fight(10);
    iron.hp = 100;
    iron.maxHp = 100;
    iron.foeDmg = 20;
    iron.armor = 0;
    iron.foeAt = 0;
    advanceSkills(iron, ["eisenhaut", null, null, null], quiet, false, () => 0.5, null);
    expect(iron.hp).toBeCloseTo(82);

    const breathe2 = fight(10);
    advanceSkills(breathe2, ["zweiteratem", null, null, null], quiet, false, () => 0.5, null);
    expect(breathe2.maxHp).toBeGreaterThan(fight(10).maxHp);

    const critSmash = fight(10);
    press(critSmash, "wuchthieb", () => 0.5);
    expect(line("wuchthieb", "sword")).toBeDefined();
    expect(10_000 - critSmash.foeHp).toBeCloseTo(10 * 2.3 * critSmash.critMult);

    const exec = fight(10);
    exec.foeMax = 1000;
    exec.foeHp = 400;
    press(exec, "spaltklinge", () => 0.5);
    expect(400 - exec.foeHp).toBeCloseTo(48);

    const frost = fight(10);
    frost.hp = 100;
    frost.maxHp = 100;
    frost.foeDmg = 20;
    frost.armor = 0;
    frost.foeAt = 0;
    press(frost, "frostpanzer", () => 0.5);
    expect(frost.hp).toBeCloseTo(88);
  });

  it("kennt die Zustände tier, poor, buy, slot, swap und placed", () => {
    const tier1Prereqs = [bought("spurt", 1_500), bought("standfest", 1_600), bought("eisenhaut", 1_650)];
    const tier2Prereqs = [...tier1Prereqs, bought("kraftschub", 1_700), bought("felsblick", 1_800), bought("glueckspfad", 1_850)];
    const tier3Prereqs = [...tier2Prereqs, bought("ruhepol", 1_900), bought("scharfblick", 2_000), bought("zweiteratem", 2_050)];
    const tier4Prereqs = [...tier3Prereqs, bought("giftklinge", 2_100), bought("brechhieb", 2_200), bought("notfunke", 2_250)];
    for (const skill of SKILLS) {
      const broke = skillCardState([], person, skill.id);
      const rich = skillCardState([gold(25_000)], person, skill.id);
      if (skill.ownedByDefault) {
        expect(broke.kind).toBe("placed");
        expect(rich.kind).toBe("placed");
      } else if (skill.tier === 1) {
        expect(broke.kind).toBe("poor");
        expect(rich.kind).toBe("buy");
      } else if (skill.tier === 2) {
        expect(broke.kind).toBe("tier");
        expect(rich.kind).toBe("tier");
        expect(skillCardState([...tier1Prereqs, gold(25_000)], person, skill.id).kind).toBe("buy");
        expect(skillCardState([...tier1Prereqs, gold(25_000)], person, skill.id, 1).kind).toBe("tier");
      } else if (skill.tier === 3) {
        expect(broke.kind).toBe("tier");
        expect(rich.kind).toBe("tier");
        expect(skillCardState([...tier2Prereqs, gold(25_000)], person, skill.id).kind).toBe("buy");
        expect(skillCardState([...tier2Prereqs, gold(25_000)], person, skill.id, 15).kind).toBe("tier");
      } else if (skill.tier === 4) {
        expect(broke.kind).toBe("tier");
        expect(rich.kind).toBe("tier");
        expect(skillCardState([...tier3Prereqs, gold(25_000)], person, skill.id).kind).toBe("buy");
        expect(skillCardState([...tier3Prereqs, gold(25_000)], person, skill.id, 25).kind).toBe("tier");
      } else {
        expect(broke.kind).toBe("tier");
        expect(rich.kind).toBe("tier");
        expect(skillCardState([...tier4Prereqs, gold(25_000)], person, skill.id).kind).toBe("buy");
        expect(skillCardState([...tier4Prereqs, gold(25_000)], person, skill.id, 49).kind).toBe("tier");
      }
    }
    const owned = bought("spurt", 2_000);
    expect(skillCardState([owned], person, "spurt")).toEqual({ kind: "slot", aim: 2 });
    const full = skillLoadoutEvent({
      personId: person,
      deviceId: device,
      nowMs: 3_000,
      slots: ["charge", "breath", "wirbel", "standfest"],
    });
    expect(skillCardState([owned, bought("wirbel", 2_100), bought("standfest", 2_200), full], person, "spurt")).toEqual({ kind: "swap", aim: 0 });
    const slotted = skillLoadoutEvent({
      personId: person,
      deviceId: device,
      nowMs: 4_000,
      slots: ["charge", "breath", "spurt", null],
    });
    expect(skillCardState([owned, slotted], person, "spurt")).toEqual({ kind: "placed", aim: 2 });
    expect(skillCardState([slotted, owned], person, "spurt")).toEqual({ kind: "placed", aim: 2 });
  });

  it("zeichnet jedes Symbol und keines doppelt", async () => {
    const seen = new Set(ICONS.map((name) => skillIconSvg(name)));
    expect(seen.size).toBe(ICONS.length);
    expect(() => skillIconSvg("fremd" as SkillIconName)).toThrow(/kein Symbol/);
    const html = ICONS.map(
      (name) =>
        `<div data-key="${name}" style="width:16px;height:16px">${skillIconSvg(name)}</div><div data-key="${name}" data-big="1" style="width:32px;height:32px">${skillIconSvg(name)}</div>`,
    ).join("");
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 200, height: 800 }, deviceScaleFactor: 1 });
    try {
      await page.setContent(
        `<style>:root{--ink:#2b1d12;--lp:#e0302a;--xp-gold:#f0a91a;--gold:#b8893f;--parchment:#efe1c4} svg{width:100%;height:100%;display:block}</style>${html}`,
      );
      for (const size of [16, 32]) {
        const hashes = new Set<string>();
        for (const name of ICONS) {
          const shot = await page.locator(`[data-key="${name}"]${size === 32 ? "[data-big]" : ":not([data-big])"}`).screenshot();
          hashes.add(createHash("sha256").update(shot).digest("hex"));
        }
        expect(hashes.size).toBe(ICONS.length);
      }
    } finally {
      await browser.close();
    }
  });
});

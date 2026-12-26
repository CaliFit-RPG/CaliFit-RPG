import { describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { build } from "esbuild";
import { canonicalEventJson, parseEventJson } from "../src/engine";
import {
  EVENT_ITEM_ARCHIVE,
  NORDSTERN_ITEM,
  SEASONAL_EVENTS,
  WINTER_2026,
  WINTER_DAILY_RUN_LIMIT,
  WINTER_GIFT_MISSION_ID,
  WINTER_MISSION_ID,
  WINTER_PERIOD_KEY,
  WINTER_RAIN_KEY_GOAL_ID,
  WINTER_RAIN_KEY_THRESHOLD,
  WINTER_TREE_GOAL_ID,
  WINTER_WIN_STARS,
  activeEvents,
  daysUntilWinterGift,
  eventItemById,
  isEventActive,
  isWinterGiftWindow,
  winterEventStage,
  winterRainGold,
  winterRainKeyClaimedToday,
  winterRunsLeftToday,
  winterRunsToday,
  winterSurpriseForSeed,
  winterTreeProgress,
} from "../src/game/events";
import { startFight, mulberry32 } from "../src/game/fight";
import { fightStepLoadout } from "../src/game/fight-skills";
import { heroStats, payout } from "../src/game/hero";
import { wonStage } from "../src/game/idle";
import { stageOf } from "../src/game/project-game";
import { missionLoot, nordsternLootItem } from "../src/game/worn";
import { drawWinter } from "../src/bilderbuch/foe-winter";
import { uniqueDrawing } from "../src/bilderbuch/gear/uniques";
import { szeneWinter } from "../src/bilderbuch/parts/szene";
import { sceneTileByTheme } from "../src/ui/area-scene";
import { winterFoeFigure } from "../src/ui/foe-figure";
import { exerciseEvent, goalClaimedEvent, memberAddedEvent, missionEvent, voidEvent, welcomeEvent } from "../src/ui/journal";

const DEVICE = "01ADMNADMNADMNADMNADMNADMN";

describe("Winterwacht im Tannental (Weihnachts-Event)", () => {
  it("aktiviert WINTER_2026 exakt vom 01.12.2026 bis 26.12.2026 und bewahrt Nordstern im Dauerarchiv", () => {
    expect(SEASONAL_EVENTS).toContain(WINTER_2026);
    expect(EVENT_ITEM_ARCHIVE).toContain(NORDSTERN_ITEM);
    expect(eventItemById("nordstern")).toEqual(NORDSTERN_ITEM);

    expect(isEventActive(WINTER_2026, "2026-11-30")).toBe(false);
    expect(isEventActive(WINTER_2026, "2026-12-01")).toBe(true);
    expect(isEventActive(WINTER_2026, "2026-12-24")).toBe(true);
    expect(isEventActive(WINTER_2026, "2026-12-26")).toBe(true);
    expect(isEventActive(WINTER_2026, "2026-12-27")).toBe(false);
    expect(activeEvents("2026-12-07")).toHaveLength(1);
    expect(isEventActive({ ...WINTER_2026, enabled: false }, "2026-12-24")).toBe(false);

    expect(isWinterGiftWindow("2026-12-23")).toBe(false);
    expect(isWinterGiftWindow("2026-12-24")).toBe(true);
    expect(isWinterGiftWindow("2026-12-25")).toBe(true);
    expect(isWinterGiftWindow("2026-12-26")).toBe(true);
    expect(isWinterGiftWindow("2026-12-27")).toBe(false);
    expect(daysUntilWinterGift("2026-12-20")).toBe(4);
    expect(daysUntilWinterGift("2026-12-24")).toBe(0);
  });

  it("zählt Familien-Sterne und öffnet das Weihnachtspaket erst am 24.–26.12.", () => {
    const baseMs = Date.UTC(2026, 11, 7, 10, 0, 0);
    const e1 = exerciseEvent({ personId: "Held1", deviceId: DEVICE, exercise: "PUSHUP", amount: 20, localDate: "2026-12-07", nowMs: baseMs });
    const e2 = exerciseEvent({ personId: "Held2", deviceId: DEVICE, exercise: "SQUAT", amount: 20, localDate: "2026-12-07", nowMs: baseMs + 1000 });
    const eVoidTarget = exerciseEvent({ personId: "Held1", deviceId: DEVICE, exercise: "SITUP", amount: 20, localDate: "2026-12-07", nowMs: baseMs + 2000 });
    const eVoid = voidEvent({ personId: "Held1", deviceId: DEVICE, targetId: eVoidTarget.id, nowMs: baseMs + 3000 });
    const preWindow = exerciseEvent({ personId: "Held1", deviceId: DEVICE, exercise: "PUSHUP", amount: 20, localDate: "2026-11-30", nowMs: baseMs - 86_400_000 * 7 });
    const wWin = missionEvent({ personId: "Held3", deviceId: DEVICE, nowMs: baseMs + 4000, stage: 1, won: true, durationS: 20, goldDelta: 40, keyUsed: false, missionId: WINTER_MISSION_ID });

    const tinyPush = exerciseEvent({ personId: "Held1", deviceId: DEVICE, exercise: "PUSHUP", amount: 4, localDate: "2026-12-07", nowMs: baseMs + 5000 });
    const tinyPlank = exerciseEvent({ personId: "Held1", deviceId: DEVICE, exercise: "PLANK", amount: 9, localDate: "2026-12-07", nowMs: baseMs + 5500 });
    const tinyJog = exerciseEvent({ personId: "Held1", deviceId: DEVICE, exercise: "JOG", amount: 2, localDate: "2026-12-07", nowMs: baseMs + 6000 });
    const okMinPush = exerciseEvent({ personId: "Held1", deviceId: DEVICE, exercise: "PUSHUP", amount: 5, localDate: "2026-12-07", nowMs: baseMs + 6500 });
    const okMinPlank = exerciseEvent({ personId: "Held1", deviceId: DEVICE, exercise: "PLANK", amount: 10, localDate: "2026-12-07", nowMs: baseMs + 7000 });
    const okMinJog = exerciseEvent({ personId: "Held1", deviceId: DEVICE, exercise: "JOG", amount: 3, localDate: "2026-12-07", nowMs: baseMs + 7500 });

    const mHeld1 = memberAddedEvent({ personId: "Held1", deviceId: DEVICE, memberId: "Held1", name: "Held1", role: "admin", nowMs: baseMs - 4000 });
    const mHeld2 = memberAddedEvent({ personId: "Held1", deviceId: DEVICE, memberId: "Held2", name: "Held2", role: "member", nowMs: baseMs - 3000 });
    const mHeld3 = memberAddedEvent({ personId: "Held1", deviceId: DEVICE, memberId: "Held3", name: "Held3", role: "member", nowMs: baseMs - 2000 });
    const mJon = memberAddedEvent({ personId: "Held1", deviceId: DEVICE, memberId: "Held4", name: "Held4", role: "member", nowMs: baseMs - 1000 });

    const tree = winterTreeProgress(
      [mHeld1, mHeld2, mHeld3, mJon, e1, e2, eVoidTarget, eVoid, preWindow, wWin, tinyPush, tinyPlank, tinyJog, okMinPush, okMinPlank, okMinJog],
      "Held1",
      "2026-12-07",
    );
    expect(WINTER_DAILY_RUN_LIMIT).toBe(3);
    expect(WINTER_WIN_STARS).toBe(2);
    expect(tree.target).toBe(660);
    expect(tree.thresholds).toEqual([140, 300, 480, 660]);
    expect(tree.sportSets).toBe(5);
    expect(tree.winterWins).toBe(1);
    expect(tree.stars).toBe(7);
    expect(tree.stage).toBe(0);
    expect(tree.contributors.map((c) => ({ id: c.personId, stars: c.stars, sport: c.sportSets, wins: c.winterWins }))).toEqual([
      { id: "Held1", stars: 4, sport: 4, wins: 0 },
      { id: "Held3", stars: 2, sport: 0, wins: 1 },
      { id: "Held2", stars: 1, sport: 1, wins: 0 },
      { id: "Held4", stars: 0, sport: 0, wins: 0 },
    ]);
    expect(tree.contributors.find((c) => c.personId === "Held1")?.sharePercent).toBe(57);
    expect(tree.contributors.find((c) => c.personId === "Held3")?.sharePercent).toBe(29);
    expect(tree.contributors.find((c) => c.personId === "Held2")?.sharePercent).toBe(14);

    // Event-Siege allein (160 × 2★ + 1 = 321★) reichen nicht mehr für den vollen Baum — Sport bleibt der Hauptmotor
    const membersPool = ["Held1", "Held2", "Held3", "Held4"] as const;
    const manyWins = Array.from({ length: 160 }, (_, idx) => {
      const personId = membersPool[idx % membersPool.length] ?? "Held1";
      const memberIdx = Math.floor(idx / membersPool.length);
      const dayOffset = Math.floor(memberIdx / 3); // 3 Läufe pro Tag pro Mitglied -> 14 Tage (2026-12-01..2026-12-14)
      const dayBaseMs = Date.UTC(2026, 11, 1 + dayOffset, 9, 0, 0);
      return missionEvent({
        personId,
        deviceId: DEVICE,
        nowMs: dayBaseMs + (idx % 12) * 1000,
        stage: 1,
        won: true,
        durationS: 15,
        goldDelta: 40,
        keyUsed: false,
        missionId: WINTER_MISSION_ID,
      });
    });
    const winsOnlyTree = winterTreeProgress([e1, ...manyWins], "Held1", "2026-12-20");
    expect(winsOnlyTree.stars).toBe(321);
    expect(winsOnlyTree.stage).toBe(2);

    // Mit gemeinsamem Sport (560 weitere Trainingssätze -> 881★) ist Stufe 4 erreicht, vor 24.12. aber noch gesperrt
    const manySports = Array.from({ length: 560 }, (_, idx) => {
      const personId = membersPool[idx % membersPool.length] ?? "Held1";
      const memberIdx = Math.floor(idx / membersPool.length);
      const dayOffset = memberIdx % 20;
      const setInDay = Math.floor(memberIdx / 20);
      const dayNum = 1 + dayOffset;
      const localDate = `2026-12-${String(dayNum).padStart(2, "0")}`;
      const nowMs = Date.UTC(2026, 11, dayNum, 10, 0, setInDay * 10 + (idx % 4));
      return exerciseEvent({
        personId,
        deviceId: DEVICE,
        exercise: "PUSHUP",
        amount: 10,
        localDate,
        nowMs,
      });
    });
    const fullBefore = winterTreeProgress([e1, ...manyWins, ...manySports], "Held1", "2026-12-20");
    expect(fullBefore.stars).toBe(881);
    expect(fullBefore.stage).toBe(4);
    expect(fullBefore.giftWindowOpen).toBe(false);
    expect(fullBefore.daysUntilGift).toBe(4);
    expect(fullBefore.canClaim).toBe(false);

    // Am 24.–26.12. abholbar
    const fullChristmas = winterTreeProgress([e1, ...manyWins, ...manySports], "Held1", "2026-12-24");
    expect(fullChristmas.giftWindowOpen).toBe(true);
    expect(fullChristmas.canClaim).toBe(true);
    expect(fullChristmas.keyReward).toBe(2);

    const claim = goalClaimedEvent({
      personId: "Held1",
      deviceId: DEVICE,
      goalId: WINTER_TREE_GOAL_ID,
      periodKey: WINTER_PERIOD_KEY,
      goldDelta: fullChristmas.goldReward,
      keyDelta: 2,
      nowMs: Date.UTC(2026, 11, 24, 10, 0, 0),
    });
    expect(parseEventJson(canonicalEventJson(claim))?.payload).toEqual(claim.payload);

    const gift = missionEvent({
      personId: "Held1",
      deviceId: DEVICE,
      nowMs: Date.UTC(2026, 11, 24, 10, 0, 1),
      stage: 1,
      won: true,
      durationS: 1,
      goldDelta: 0,
      keyUsed: false,
      missionId: WINTER_GIFT_MISSION_ID,
      loot: [nordsternLootItem(8, Date.UTC(2026, 11, 24, 10, 0, 1))],
    });
    expect(parseEventJson(canonicalEventJson(gift))?.payload).toEqual(gift.payload);

    const afterClaim = winterTreeProgress([e1, ...manyWins, ...manySports, claim, gift], "Held1", "2026-12-24");
    expect(afterClaim.claimed).toBe(true);
    expect(afterClaim.canClaim).toBe(false);
    expect(afterClaim.ownsNordstern).toBe(true);
  });

  it("begrenzt Versuche auf 3/Tag (Siege und Niederlagen zählen, Baum-Sterne nur bei Sieg), Schlüssel aus Geschenkeregen auf 1/Tag und akzeptiert kein Non-Unique ohne Schlüssel", () => {
    const baseMs = Date.UTC(2026, 11, 7, 10, 0, 0);
    const r1 = missionEvent({ personId: "Held1", deviceId: DEVICE, nowMs: baseMs, stage: 1, won: true, durationS: 15, goldDelta: 40, keyUsed: false, missionId: WINTER_MISSION_ID });
    const loss = missionEvent({ personId: "Held1", deviceId: DEVICE, nowMs: baseMs + 60_000, stage: 1, won: false, durationS: 15, goldDelta: 10, keyUsed: false, missionId: WINTER_MISSION_ID });
    const gabe = missionEvent({ personId: "Held1", deviceId: DEVICE, nowMs: baseMs + 90_000, stage: 1, won: true, durationS: 1, goldDelta: 0, keyUsed: false, missionId: WINTER_GIFT_MISSION_ID, loot: [nordsternLootItem(5, baseMs + 90_000)] });
    expect(winterRunsToday([r1, loss, gabe], "Held1", "2026-12-07")).toBe(2);
    expect(winterRunsLeftToday([r1, loss, gabe], "Held1", "2026-12-07")).toBe(WINTER_DAILY_RUN_LIMIT - 2);

    const r2 = missionEvent({ personId: "Held1", deviceId: DEVICE, nowMs: baseMs + 100_000, stage: 1, won: true, durationS: 12, goldDelta: 10, keyUsed: false, missionId: WINTER_MISSION_ID });
    expect(winterRunsToday([r1, loss, r2, gabe], "Held1", "2026-12-07")).toBe(3);
    expect(winterRunsLeftToday([r1, loss, r2, gabe], "Held1", "2026-12-07")).toBe(0);
    expect(winterTreeProgress([r1, loss, r2, gabe], "Held1", "2026-12-07").winterWins).toBe(2);
    // Nächster Tag wieder voll frei
    expect(winterRunsLeftToday([r1, loss, r2, gabe], "Held1", "2026-12-08")).toBe(3);

    const rainKey = goalClaimedEvent({
      personId: "Held1",
      deviceId: DEVICE,
      goalId: WINTER_RAIN_KEY_GOAL_ID,
      periodKey: "2026-12-07",
      goldDelta: 0,
      keyDelta: 1,
      nowMs: baseMs + 1000,
    });
    expect(WINTER_RAIN_KEY_THRESHOLD).toBe(10);
    expect(parseEventJson(canonicalEventJson(rainKey))?.payload).toEqual(rainKey.payload);
    expect(winterRainKeyClaimedToday([rainKey], "Held1", "2026-12-07")).toBe(true);
    expect(winterRainKeyClaimedToday([rainKey], "Held1", "2026-12-08")).toBe(false);

    // Schema lehnt Non-Unique ohne Schlüssel weiter ab
    const invalidPlain = missionEvent({
      personId: "Held1",
      deviceId: DEVICE,
      nowMs: baseMs + 200_000,
      stage: 1,
      won: true,
      durationS: 10,
      goldDelta: 10,
      keyUsed: false,
      missionId: WINTER_GIFT_MISSION_ID,
      loot: [{ itemId: nordsternLootItem(5, baseMs).itemId, slot: "ring", ilvl: 5, quality: 1, bonus: { life: 2 } }],
    });
    expect(parseEventJson(canonicalEventJson(invalidPlain))).toBeNull();
  });

  it("lässt Event-Siege die reguläre Etappe und wonStage unverändert und skaliert Geschenkeregen-Gold innerhalb des Caps", () => {
    const now = Date.UTC(2026, 11, 7, 12, 0, 0);
    const w5 = missionEvent({ personId: "Held1", deviceId: DEVICE, nowMs: now, stage: 5, won: true, durationS: 25, goldDelta: 45, keyUsed: false });
    const winterStage99 = missionEvent({
      personId: "Held1",
      deviceId: DEVICE,
      nowMs: now + 5000,
      stage: 99,
      won: true,
      durationS: 25,
      goldDelta: 45,
      keyUsed: false,
      missionId: WINTER_MISSION_ID,
    });
    expect(wonStage([w5, winterStage99], "Held1")).toBe(5);
    expect(stageOf([w5, winterStage99], "Held1")).toBe(6);
    expect(winterEventStage([w5, winterStage99], "Held1")).toBe(5);

    const winterBase = payout(1, true, 5, false, true).gold;
    expect(winterBase).toBe(40);
    expect(winterRainGold({ stage: 1, baseWinGold: winterBase, tappedGifts: 0, goldJackpot: false, goldenSnowman: false })).toBe(10);
    expect(winterRainGold({ stage: 1, baseWinGold: winterBase, tappedGifts: 10, goldJackpot: false, goldenSnowman: false })).toBe(15);
    expect(winterRainGold({ stage: 1, baseWinGold: winterBase, tappedGifts: 10, goldJackpot: true, goldenSnowman: false })).toBe(18);
    expect(winterRainGold({ stage: 1, baseWinGold: winterBase, tappedGifts: 15, goldJackpot: true, goldenSnowman: false })).toBe(20);
    expect(winterRainGold({ stage: 1, baseWinGold: winterBase, tappedGifts: 20, goldJackpot: true, goldenSnowman: false })).toBe(23);
    expect(winterRainGold({ stage: 1, baseWinGold: winterBase, tappedGifts: 20, goldJackpot: true, goldenSnowman: true })).toBe(25);

    const baseG = winterRainGold({ stage: 1, baseWinGold: 22, tappedGifts: 0, goldJackpot: false, goldenSnowman: false });
    const tenG = winterRainGold({ stage: 1, baseWinGold: 22, tappedGifts: 10, goldJackpot: true, goldenSnowman: true });
    expect(baseG).toBe(6);
    expect(tenG).toBeGreaterThan(baseG);
    expect(tenG).toBeLessThanOrEqual(220);
    expect(["kakao", "schneeball", "schneemann"]).toContain(winterSurpriseForSeed(42));
  });

  it("führt eine 5-Wellen-Geschenkejagd ohne regulären Loot durch und liefert Winter-Szenen & Goldschneemann", () => {
    const hero = heroStats({ level: 12, attributes: { STR: { total: 22 }, DEX: { total: 22 }, DEF: { total: 20 }, END: { total: 24 } } });
    let state = startFight(hero, 1, true, { waves: 5, eventId: WINTER_MISSION_ID });
    const rng = mulberry32(77);
    let sawGoblin = false;
    let sawBoss = false;
    for (let tick = 0; tick < 3000 && state.phase !== "won" && state.phase !== "lost"; tick += 1) {
      const step = fightStepLoadout(state, 0.05, { auto: true, slots: ["charge", "breath", null, null] }, rng);
      state = step.state;
      if (state.index === 3) sawGoblin = true;
      if (state.index === 5) sawBoss = true;
    }
    expect(sawGoblin).toBe(true);
    expect(sawBoss).toBe(true);
    expect(state.phase).toBe("won");
    expect(state.defeated).toBe(5);

    const welcome = welcomeEvent({ personId: "Held1", deviceId: DEVICE, nowMs: Date.UTC(2026, 11, 7) });
    expect(
      missionLoot({
        events: [welcome],
        personId: "Held1",
        day: "2026-12-07",
        stage: 1,
        won: true,
        keyed: true,
        seed: 7,
        nowMs: Date.UTC(2026, 11, 7),
        missionId: WINTER_MISSION_ID,
      }),
    ).toEqual([]);

    expect(szeneWinter()).toContain('viewBox="0 0 412 520"');
    expect(szeneWinter()).toContain('data-winter="1"');
    expect(sceneTileByTheme("winter", "trees")).toContain('data-theme="winter"');
    expect(drawWinter("goldschneemann", 0)).toContain("0 0 120 100");
    expect(drawWinter("frostbart", 0)).toContain("160 220");
    expect(winterFoeFigure(3).kindId).toBe("geschenkwicht");
    expect(winterFoeFigure(4, true).kindId).toBe("goldschneemann");
    expect(winterFoeFigure(5).role).toBe("boss");
    expect(uniqueDrawing("nordstern", "m")?.kachel).toContain('data-gear="umhang"');
  });

  it("blendet das Winterwacht-Banner individuell aus, sobald das eigene Paket abgeholt wurde", async () => {
    const baseMs = Date.UTC(2026, 11, 24, 10, 0, 0);
    const claimEv = goalClaimedEvent({
      personId: "Held1",
      deviceId: DEVICE,
      goalId: WINTER_TREE_GOAL_ID,
      periodKey: WINTER_PERIOD_KEY,
      goldDelta: 100,
      keyDelta: 2,
      nowMs: baseMs,
    });
    const bundled = await build({
      stdin: {
        contents: `
          import { render } from "preact";
          import { MissionScreen } from "./mission-screen";
          const events = ${JSON.stringify([claimEv])};
          render(
            <div>
              <div data-testid="held1-wrap">
                <MissionScreen person="Held1" look={null} events={events} day="2026-12-26" onMission={() => {}} onIdle={() => {}} onArea={() => {}} />
              </div>
              <div data-testid="held2-wrap">
                <MissionScreen person="Held2" look={null} events={events} day="2026-12-26" onMission={() => {}} onIdle={() => {}} onArea={() => {}} />
              </div>
            </div>,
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
      plugins: [{ name: "css-leer", setup(r) { r.onLoad({ filter: /\.css$/ }, () => ({ contents: "", loader: "js" })); } }],
    });
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    try {
      await page.setContent(`<!doctype html><body><div id="root"></div><script>${bundled.outputFiles[0]?.text ?? ""}</script></body>`);
      await page.getByTestId("held2-wrap").getByTestId("winter-event-banner").waitFor({ state: "visible", timeout: 5000 });
      expect(await page.getByTestId("held1-wrap").getByTestId("winter-event-banner").count()).toBe(0);
      expect(await page.getByTestId("held2-wrap").getByTestId("winter-event-banner").count()).toBe(1);
    } finally {
      await browser.close();
    }
  });
});

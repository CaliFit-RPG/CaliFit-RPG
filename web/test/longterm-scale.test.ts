import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { canonicalEventJson, displayXp, newUlid, project, projectPerson, type Exercise, type GameEvent } from "../src/engine";
import { fromEpochDay, epochDay } from "../src/engine/time";
import { fightStepLoadout } from "../src/game/fight-skills";
import { activeCompanionCombat, companionSpend, hasPersonActivity, settleCompanions } from "../src/game/companions";
import { settleCharms } from "../src/game/charms";
import { silvesterProgress } from "../src/game/silvester-event";
import { projectYearReview } from "../src/game/year-review";
import { mulberry32, startFight } from "../src/game/fight";
import { projectWeeklyGoals } from "../src/game/goals";
import { boostHero, heroStats } from "../src/game/hero";
import { idleOffer } from "../src/game/idle";
import { dayKeyProgress, goldFound, goldOf, projectGame } from "../src/game/project-game";
import { loadoutOf, passiveCombatBonus, passiveLoadoutOf } from "../src/game/skills";
import { familyBossMaxHp, familyBossStatus } from "../src/game/family-boss";
import { activeBonus, activeMarketListings, inventory, marketPrice, marketSalesForSeller, settleGear } from "../src/game/worn";
import { openFamilyStore } from "../src/store";
import { foeFigure } from "../src/ui/foe-figure";
import {
  bossAttackedEvent,
  companionChosenEvent,
  exerciseEvent,
  goalClaimedEvent,
  idleEvent,
  itemEvent,
  itemSoldEvent,
  marketBoughtEvent,
  marketListedEvent,
  marketUnlistedEvent,
  memberAddedEvent,
  missionEvent,
  passiveLoadoutEvent,
  pointEvent,
  skillUnlockEvent,
} from "../src/ui/journal";

const EXERCISES: readonly Exercise[] = ["PUSHUP", "SQUAT", "SITUP", "PLANK", "JOG"];
const AMOUNTS: Record<Exercise, number> = {
  PUSHUP: 22,
  SQUAT: 30,
  SITUP: 25,
  PLANK: 60,
  JOG: 15,
};

function generateFamilyHistory(days: number): { events: readonly GameEvent[]; endDay: string; endMs: number } {
  const endEpoch = epochDay("2026-11-30");
  const startEpoch = endEpoch - (days - 1);
  const startMs = Date.UTC(1970, 0, 1, 8, 0, 0) + startEpoch * 86_400_000;
  const persons = ["Held1", "Held2", "Held3", "Held4"] as const;
  const events: GameEvent[] = [];

  for (const p of persons) {
    events.push(
      memberAddedEvent({
        personId: "Held1",
        deviceId: "dev-held1",
        memberId: p,
        name: p,
        role: p === "Held1" ? "admin" : "member",
        nowMs: startMs + events.length,
      }),
    );
  }

  let seq = 100;
  const stageByPerson: Record<string, number> = { Held1: 1, Held2: 1, Held3: 1, Held4: 1 };

  for (let d = 0; d < days; d += 1) {
    const day = fromEpochDay(startEpoch + d);
    const dayBaseMs = startMs + d * 86_400_000;

    for (let pIdx = 0; pIdx < persons.length; pIdx += 1) {
      const person = persons[pIdx] ?? "Held1";
      const dev = `dev-${person.toLowerCase()}`;
      // Realistische Aktivität: ~5 Trainingstage pro Woche, je 6–10 Events pro aktivem Tag (~65 Events/Tag für die 4er-Familie)
      if ((d + pIdx) % 7 === 6 || (d + pIdx * 2) % 7 === 3) {
        continue;
      }

      // 3 Sätze Sport pro aktivem Tag
      for (let s = 0; s < 3; s += 1) {
        const ex = EXERCISES[(d + pIdx + s) % EXERCISES.length] ?? "PUSHUP";
        events.push(
          exerciseEvent({
            personId: person,
            deviceId: dev,
            exercise: ex,
            amount: AMOUNTS[ex],
            localDate: day,
            nowMs: dayBaseMs + seq * 10,
          }),
        );
        seq += 1;
      }

      // 2 Missionen + Beute + regelmäßiger Verkauf älterer Beute (damit der Rucksack realistisch bleibt)
      for (let m = 0; m < 2; m += 1) {
        const stage = stageByPerson[person] ?? 1;
        const itemMs = dayBaseMs + seq * 10 + 1;
        const dropId = newUlid(itemMs);
        const rawQuality = ((d + m) % 4) as 0 | 1 | 2 | 3;
        const dropQuality = m === 0 && d % 15 === 7 && person === "Held1" && rawQuality < 2 ? 2 : rawQuality;
        events.push(
          missionEvent({
            personId: person,
            deviceId: dev,
            nowMs: dayBaseMs + seq * 10,
            stage,
            won: true,
            durationS: 28,
            goldDelta: 45 + stage * 4,
            keyUsed: m === 0,
            loot:
              m === 0
                ? [
                    {
                      itemId: dropId,
                      slot: m % 2 === 0 ? "waffe" : "ruestung",
                      ilvl: Math.min(99, Math.max(1, Math.floor(stage / 5) + 1)),
                      quality: dropQuality,
                      bonus: { dmg: 4 + dropQuality * 2 },
                    },
                  ]
                : [],
          }),
        );
        seq += 1;
        if (m === 0) {
          if (d % 10 === 0) {
            events.push(
              itemEvent({
                personId: person,
                deviceId: dev,
                nowMs: dayBaseMs + seq * 10,
                itemId: dropId,
                slot: "waffe",
              }),
            );
            seq += 1;
          } else if (d % 15 === 7 && person === "Held1") {
            const listedItem = {
              itemId: dropId,
              slot: m % 2 === 0 ? "waffe" : "ruestung",
              ilvl: Math.min(99, Math.max(1, Math.floor(stage / 5) + 1)),
              quality: dropQuality,
              bonus: { dmg: 4 + dropQuality * 2 },
            } as const;
            const listId = newUlid(dayBaseMs + seq * 10 + 2);
            const price = marketPrice(listedItem) ?? 60;
            events.push(
              marketListedEvent({
                personId: "Held1",
                deviceId: dev,
                nowMs: dayBaseMs + seq * 10,
                listingId: listId,
                item: listedItem,
                price,
              }),
            );
            seq += 1;
            const cycle = Math.floor(d / 15) % 3;
            if (cycle === 1) {
              events.push(
                marketBoughtEvent({
                  personId: "Held3",
                  deviceId: "dev-held3",
                  nowMs: dayBaseMs + seq * 10,
                  listingId: listId,
                  sellerId: "Held1",
                  item: listedItem,
                  price,
                }),
              );
              seq += 1;
            } else if (cycle === 2) {
              events.push(
                marketUnlistedEvent({
                  personId: "Held1",
                  deviceId: dev,
                  nowMs: dayBaseMs + seq * 10,
                  listingId: listId,
                }),
              );
              seq += 1;
            }
          } else {
            events.push(
              itemSoldEvent({
                personId: person,
                deviceId: dev,
                nowMs: dayBaseMs + seq * 10,
                itemId: dropId,
                tier: (dropQuality + 1) as 1 | 2 | 3 | 4,
                stage,
              }),
            );
            seq += 1;
          }
        }
        if (stage < 500 && d % 3 === 0 && m === 1) {
          stageByPerson[person] = stage + 1;
        }
      }

      // 1× täglich Idle-Beutel abholen
      events.push(
        idleEvent({
          personId: person,
          deviceId: dev,
          nowMs: dayBaseMs + 43_200_000 + pIdx * 1000,
          fromMs: dayBaseMs + pIdx * 1000,
          goldDelta: 30,
          loot: [],
        }),
      );

      // Wöchentlich 1 Attributpunkt + 1 Ziel-Abholung + Boss-Schlag
      if (d === 10) {
        events.push(
          skillUnlockEvent({ personId: person, deviceId: dev, nowMs: dayBaseMs + 48_000_000 + pIdx * 100, skillId: "eisenhaut", goldSpent: 600 }),
          skillUnlockEvent({ personId: person, deviceId: dev, nowMs: dayBaseMs + 48_100_000 + pIdx * 100, skillId: "kraftader", goldSpent: 500 }),
          passiveLoadoutEvent({ personId: person, deviceId: dev, nowMs: dayBaseMs + 48_200_000 + pIdx * 100, slots: ["eisenhaut", "kraftader"] }),
          companionChosenEvent({ personId: person, deviceId: dev, nowMs: dayBaseMs + 48_300_000 + pIdx * 100, companionId: "glutloewe" }),
        );
      }
      if (d % 7 === 4) {
        events.push(
          bossAttackedEvent({
            personId: person,
            deviceId: dev,
            bossId: "borkengolem",
            weekKey: "2026-W48",
            damage: 320,
            durationS: 20,
            goldDelta: 60,
            nowMs: dayBaseMs + 49_000_000 + pIdx * 100,
          }),
        );
        events.push(
          pointEvent({
            personId: person,
            deviceId: dev,
            attribute: (["STR", "DEX", "DEF", "END"] as const)[(d + pIdx) % 4] ?? "STR",
            nowMs: dayBaseMs + 50_000_000 + pIdx * 100,
          }),
        );
        events.push(
          goalClaimedEvent({
            personId: person,
            deviceId: dev,
            goalId: "daily-pushup",
            periodKey: day,
            goldDelta: 25,
            keyDelta: 0,
            nowMs: dayBaseMs + 50_100_000 + pIdx * 100,
          }),
        );
      }
    }
  }

  return {
    events: Object.freeze(events),
    endDay: fromEpochDay(startEpoch + days - 1),
    endMs: startMs + days * 86_400_000,
  };
}

describe("Langzeit-Skalierung & Flüssigkeits-Garantie (6 Monate, 2 Jahre, 5 Jahre)", () => {
  it("hält Berechnungen, Store-Append/Load und 20-FPS-Kampf nach 6 Monaten, 2 Jahren und 5 Jahren flüssig", async () => {
    const horizons = [
      { label: "6 Monate", days: 182 },
      { label: "2 Jahre", days: 730 },
      { label: "5 Jahre", days: 1825 },
    ] as const;

    for (const h of horizons) {
      const { events, endDay, endMs } = generateFamilyHistory(h.days);
      const jsonlBytes = events.reduce((sum, ev) => sum + canonicalEventJson(ev).length + 1, 0);

      // 1. Kalter Erstlauf (z. B. einmalig direkt nach App-Start oder neuem Event)
      const tCold0 = performance.now();
      const family = project(events, endDay);
      const view = family.Held3?.view ?? projectPerson("Held3", events, endDay);
      const gear = settleGear(events, "Held3", view.level);
      const game = projectGame(events, "Held3");
      const compSettled = settleCompanions(events, "Held3", endDay, view.level);
      const compCombat = activeCompanionCombat(events, "Held3", endDay, view.level);
      const compSpent = companionSpend(events, "Held3");
      const hasAct = hasPersonActivity(events, "Held3");
      const goals = projectWeeklyGoals(events, "Held3", endDay, {
        level: view.level,
        weekXp: displayXp(family.Held3?.board.weekTenths ?? 0),
        todayXp: 50,
      });
      const keys = dayKeyProgress(events, "Held3", endDay);
      const charmsCold = settleCharms(events, "Held3");
      const silvCold = silvesterProgress(events, "Held3", "2026-12-31");
      const reviewCold = projectYearReview(events, "Held3", 2026, endDay);
      const foundCold = goldFound(events, "Held3", endDay);
      const passivesCold = passiveLoadoutOf(events, "Held3", view.level);
      const passiveBonusCold = passiveCombatBonus(passivesCold);
      const bossMaxCold = familyBossMaxHp(events, ["Held1", "Held2", "Held3", "Held4"], "2026-11-23");
      const bossStatusCold = familyBossStatus({
        events,
        personId: "Held3",
        day: endDay,
        memberIds: ["Held1", "Held2", "Held3", "Held4"],
        nameById: { Held1: "Held1", Held2: "Held2", Held3: "Held3", Held4: "Held4" },
      });
      const offer = idleOffer(events, "Held3", 20, endMs, 0);
      const marketCold = activeMarketListings(events);
      const salesCold = marketSalesForSeller(events, "Held1");
      const coldMs = performance.now() - tCold0;

      // 2. Warmer Lauf (Tab-Wechsel, Modal öffnen, Tippen im Erfassen-Feld -> WeakMap-Memoisierung!)
      const tWarm0 = performance.now();
      const warmView = projectPerson("Held3", events, endDay);
      const warmGear = settleGear(events, "Held3", warmView.level);
      const warmMarket = activeMarketListings(events);
      const warmSales = marketSalesForSeller(events, "Held1");
      const warmGold = goldOf(events, "Held3");
      const warmGoldFound = goldFound(events, "Held3", endDay);
      const warmPassives = passiveLoadoutOf(events, "Held3", warmView.level);
      const warmBossStatus = familyBossStatus({
        events,
        personId: "Held3",
        day: endDay,
        memberIds: ["Held1", "Held2", "Held3", "Held4"],
        nameById: { Held1: "Held1", Held2: "Held2", Held3: "Held3", Held4: "Held4" },
      });
      const warmBag = inventory(events, "Held3", warmView.level);
      const warmGame = projectGame(events, "Held3");
      const warmCompSettled = settleCompanions(events, "Held3", endDay, warmView.level);
      const warmCharms = settleCharms(events, "Held3");
      const warmSilv = silvesterProgress(events, "Held3", "2026-12-31");
      const warmReview = projectYearReview(events, "Held3", 2026, endDay);
      const warmCompCombat = activeCompanionCombat(events, "Held3", endDay, warmView.level);
      const warmCompSpent = companionSpend(events, "Held3");
      const warmHasAct = hasPersonActivity(events, "Held3");
      const warmGoals = projectWeeklyGoals(events, "Held3", endDay, {
        level: warmView.level,
        weekXp: displayXp(family.Held3?.board.weekTenths ?? 0),
        todayXp: 50,
      });
      const warmMs = performance.now() - tWarm0;

      expect(warmView.level).toBe(view.level);
      expect(warmGear.gold).toBe(gear.gold);
      expect(warmGold).toBeGreaterThan(0);
      expect(warmGoldFound).toBe(foundCold);
      expect(warmBag.length).toBeGreaterThanOrEqual(0);
      expect(warmGame.stage).toBe(game.stage);
      expect(warmCompSettled).toBe(compSettled);
      expect(warmCharms).toBe(charmsCold);
      expect(warmSilv).toBe(silvCold);
      expect(warmReview).toBe(reviewCold);
      expect(warmCompCombat).toBe(compCombat);
      expect(warmPassives).toBe(passivesCold);
      expect(passiveBonusCold.drPct).toBeGreaterThanOrEqual(10);
      expect(bossMaxCold).toBeGreaterThan(0);
      expect(warmBossStatus).toBe(bossStatusCold);
      expect(warmCompSpent).toBe(compSpent);
      expect(warmHasAct).toBe(hasAct);
      expect(warmGoals.personal.length).toBe(goals.personal.length);
      expect(keys.totalToday).toBeGreaterThanOrEqual(0);
      expect(offer.toMs).toBe(endMs);
      expect(marketCold.length).toBeGreaterThan(0);
      expect(salesCold.length).toBeGreaterThan(0);
      expect(warmMarket).toBe(marketCold);
      expect(warmSales).toBe(salesCold);

      // 3. 20-FPS-Kampfschritt (Budget: 50 ms pro Frame!)
      const bonus = activeBonus({ events, personId: "Held3", level: view.level });
      const hero = boostHero(heroStats(view), bonus);
      const slots = loadoutOf(events, "Held3");
      let fightState = startFight(hero, game.stage);
      const rng = mulberry32(42);
      const tFight0 = performance.now();
      for (let tick = 0; tick < 20; tick += 1) {
        fightState = fightStepLoadout(fightState, 0.05, { auto: false, slots }, rng).state;
        foeFigure(fightState.stage, fightState.index);
      }
      const avgFightTickMs = (performance.now() - tFight0) / 20;

      console.info(
        `[longterm-scale] ${h.label}: events=${events.length} jsonlMB=${(jsonlBytes / (1024 * 1024)).toFixed(2)} coldMs=${coldMs.toFixed(2)} warmMs=${warmMs.toFixed(3)} fightTickMs=${avgFightTickMs.toFixed(3)}`,
      );

      // Strenge Obergrenzen für flüssige 60-Hz/20-FPS-UI:
      expect(warmMs).toBeLessThan(10); // Warmer Tab-Wechsel < 10 ms (typisch < 0,2 ms!)
      expect(coldMs).toBeLessThan(800); // Selbst 5 Jahre Kalt-Projektion weit unter 1 Sekunde!
      expect(avgFightTickMs).toBeLessThan(5); // < 5 ms von 50 ms Frame-Budget!
    }

    // 4. Store In-Memory-Cache: O(1) store.load() & schnelles append() bei großem Bestand prüfen
    const store = openFamilyStore({ name: `scale-store-${newUlid()}`, lock: async (_n, fn) => fn() });
    try {
      const { events, endDay, endMs } = generateFamilyHistory(730); // 2 Jahre!
      await store.putRemoteBodies!(events.map(canonicalEventJson));
      const snap0 = await store.load();
      expect(Object.isFrozen(snap0.events)).toBe(true);
      expect(snap0.events.length).toBe(events.length);

      const tLoad0 = performance.now();
      const snapCached = await store.load();
      const cachedLoadMs = performance.now() - tLoad0;
      expect(snapCached.events).toBe(snap0.events);
      expect(cachedLoadMs).toBeLessThan(5);

      const tAppend0 = performance.now();
      await store.append(
        exerciseEvent({
          personId: "Held3",
          deviceId: snap0.deviceId,
          exercise: "PUSHUP",
          amount: 25,
          localDate: endDay,
          nowMs: endMs + 1000,
        }),
      );
      const snapAfter = await store.load();
      const appendAndLoadMs = performance.now() - tAppend0;
      expect(snapAfter.events.length).toBe(events.length + 1);
      console.info(`[longterm-scale] 2-Jahre Store: cachedLoadMs=${cachedLoadMs.toFixed(3)} appendAndLoadMs=${appendAndLoadMs.toFixed(2)}`);
      expect(appendAndLoadMs).toBeLessThan(150);
    } finally {
      store.close();
    }
  });
});

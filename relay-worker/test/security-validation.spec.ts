import { beforeEach, describe, expect, it } from "vitest";
import { exchangeDriveCode, logoutDriveToken, refreshDriveToken, resetOAuthRateLimit, sealRefreshCookie } from "../src/oauth";
import type { Env } from "../src/types";
import { checkEvent } from "../src/validate";

const OAUTH_ENV = {
  GOOGLE_CLIENT_ID: "client-id-test",
  GOOGLE_CLIENT_SECRET: "client-secret-test-32chars-minimum",
} as unknown as Env;

const BASE_EVENT = {
  id: "01ARZ3NDEKTSV4RRFFQ69G5FAV",
  personId: "Held1",
  deviceId: "01ARZ3NDEKTSV4RRFFQ69G5FAW",
  createdAt: "2026-12-06T08:00:00.000Z",
  localDate: "2026-12-06",
  schemaVersion: 1,
};

describe("OAuth-Proxy Hardening (P0-09)", () => {
  beforeEach(() => {
    resetOAuthRateLimit();
  });

  it("lehnt Anfragen ohne Origin-Header ab", async () => {
    const req = new Request("https://califit.example/v1/oauth/exchange", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: "abc" }),
    });
    const res = await exchangeDriveCode(req, OAUTH_ENV);
    expect(res.status).toBe(403);
  });

  it("lehnt fremden Origin oder Cross-Site Sec-Fetch-Site ab", async () => {
    const crossOrigin = new Request("https://califit.example/v1/oauth/refresh", {
      method: "POST",
      headers: {
        Origin: "https://evil.example",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ refreshToken: "rt" }),
    });
    expect((await refreshDriveToken(crossOrigin, OAUTH_ENV)).status).toBe(403);

    const crossSite = new Request("https://califit.example/v1/oauth/exchange", {
      method: "POST",
      headers: {
        Origin: "https://califit.example",
        "Sec-Fetch-Site": "cross-site",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ code: "abc" }),
    });
    expect((await exchangeDriveCode(crossSite, OAUTH_ENV)).status).toBe(403);

    const missingFetchSite = new Request("https://califit.example/v1/oauth/exchange", {
      method: "POST",
      headers: {
        Origin: "https://califit.example",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ code: "abc" }),
    });
    expect((await exchangeDriveCode(missingFetchSite, OAUTH_ENV)).status).toBe(403);
  });

  it("lässt Rate-Limit nicht durch Eviction-Wipe zurücksetzen (P0-4)", async () => {
    const sealed = await sealRefreshCookie(OAUTH_ENV.GOOGLE_CLIENT_SECRET!, "1//rt");
    const mockFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ access_token: "at", expires_in: 3600, scope: "drive.file" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    const makeReq = (ip: string) =>
      new Request("https://califit.example/v1/oauth/refresh", {
        method: "POST",
        headers: {
          Origin: "https://califit.example",
          "Sec-Fetch-Site": "same-origin",
          "CF-Connecting-IP": ip,
          "Content-Type": "application/json",
          Cookie: `califit_rt=${sealed}`,
        },
        body: JSON.stringify({}),
      });
    for (let i = 0; i < 30; i += 1) {
      expect((await refreshDriveToken(makeReq("198.51.100.9"), OAUTH_ENV, mockFetch)).status).toBe(200);
    }
    expect((await refreshDriveToken(makeReq("198.51.100.9"), OAUTH_ENV, mockFetch)).status).toBe(429);
    // 100 andere IPs dürfen aktive Einträge nicht wegwischen
    for (let i = 0; i < 100; i += 1) {
      await refreshDriveToken(makeReq(`198.51.102.${i}`), OAUTH_ENV, mockFetch);
    }
    expect((await refreshDriveToken(makeReq("198.51.100.9"), OAUTH_ENV, mockFetch)).status).toBe(429);
  });

  it("erlaubt same-origin Anfragen und drosselt bei Spam (429)", async () => {
    const sealed = await sealRefreshCookie(OAUTH_ENV.GOOGLE_CLIENT_SECRET!, "1//rt");
    const mockFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ access_token: "at", expires_in: 3600, scope: "drive.file" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });

    for (let i = 0; i < 30; i += 1) {
      const req = new Request("https://califit.example/v1/oauth/refresh", {
        method: "POST",
        headers: {
          Origin: "https://califit.example",
          "Sec-Fetch-Site": "same-origin",
          "CF-Connecting-IP": "203.0.113.10",
          "Content-Type": "application/json",
          Cookie: `califit_rt=${sealed}`,
        },
        body: JSON.stringify({}),
      });
      const res = await refreshDriveToken(req, OAUTH_ENV, mockFetch);
      expect(res.status).toBe(200);
    }

    const throttled = new Request("https://califit.example/v1/oauth/refresh", {
      method: "POST",
      headers: {
        Origin: "https://califit.example",
        "Sec-Fetch-Site": "same-origin",
        "CF-Connecting-IP": "203.0.113.10",
        "Content-Type": "application/json",
        Cookie: `califit_rt=${sealed}`,
      },
      body: JSON.stringify({}),
    });
    expect((await refreshDriveToken(throttled, OAUTH_ENV, mockFetch)).status).toBe(429);
  });
});

describe("Relay-Event-Validierung (P0-05 & P0-07)", () => {
  it("setzt polynomiale Obergrenzen für IdleCollected & MissionCompleted durch und blockiert exponentielle Legacy-Fälschungen (P0-4)", () => {
    const nowMs = Date.parse("2026-12-06T08:00:00.000Z");
    const stage500Day = checkEvent(
      {
        ...BASE_EVENT,
        type: "IdleCollected",
        payload: {
          fromTs: "2026-12-05T08:00:00.000Z",
          toTs: "2026-12-06T08:00:00.000Z",
          rulesVersion: 2,
          goldDelta: 32_132,
          materials: {},
          loot: [],
        },
      },
      nowMs,
    );
    expect(stage500Day.ok).toBe(true);

    const stage500Week = checkEvent(
      {
        ...BASE_EVENT,
        type: "IdleCollected",
        payload: {
          fromTs: "2026-11-29T08:00:00.000Z",
          toTs: "2026-12-06T08:00:00.000Z",
          rulesVersion: 2,
          goldDelta: 224_924,
          materials: {},
          loot: [],
        },
      },
      nowMs,
    );
    expect(stage500Week.ok).toBe(true);

    const legacyExploit = checkEvent(
      {
        ...BASE_EVENT,
        type: "IdleCollected",
        payload: {
          fromTs: "2026-11-29T08:00:00.000Z",
          toTs: "2026-12-06T08:00:00.000Z",
          rulesVersion: 2,
          goldDelta: 1_000_000,
          materials: {},
          loot: [],
        },
      },
      nowMs,
    );
    expect(legacyExploit.ok).toBe(false);

    expect(
      checkEvent(
        {
          ...BASE_EVENT,
          type: "MissionCompleted",
          payload: {
            missionId: "w500",
            stage: 500,
            stars: 1,
            won: true,
            keyUsed: true,
            durationS: 30,
            rulesVersion: 2,
            goldDelta: 56_000,
            loot: [],
          },
        },
        nowMs,
      ).ok,
    ).toBe(true);
    expect(
      checkEvent(
        {
          ...BASE_EVENT,
          type: "MissionCompleted",
          payload: {
            missionId: "w500",
            stage: 500,
            stars: 1,
            won: true,
            keyUsed: true,
            durationS: 30,
            rulesVersion: 2,
            goldDelta: 500_000,
            loot: [],
          },
        },
        nowMs,
      ).ok,
    ).toBe(false);
  });

  it("gleicht ExerciseLogged hardMax je Übung an die Engine an und blockiert 0-Gold-Upgrades", () => {
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "ExerciseLogged",
        payload: { exercise: "PUSHUP", amount: 300 },
      }).ok,
    ).toBe(true);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "ExerciseLogged",
        payload: { exercise: "PUSHUP", amount: 301 },
      }).ok,
    ).toBe(false);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "ExerciseLogged",
        payload: { exercise: "PLANK", amount: 600 },
      }).ok,
    ).toBe(true);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "ExerciseLogged",
        payload: { exercise: "PLANK", amount: 601 },
      }).ok,
    ).toBe(false);

    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "ItemUpgraded",
        payload: {
          itemId: "01ARZ3NDEKTSV4RRFFQ69G5FAX",
          kind: "level",
          ilvl: 10,
          quality: 1,
          bonus: { dmg: 5 },
          goldSpent: 0,
        },
      }).ok,
    ).toBe(false);

    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "ChestBought",
        payload: {
          stage: 10,
          goldSpent: 0,
          loot: [],
        },
      }).ok,
    ).toBe(false);
  });

  it("validiert PointsReset-Events für Attribut-Respec (Etappe 4 / D3)", () => {
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "PointsReset",
        payload: {},
      }).ok,
    ).toBe(true);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "PointsReset",
        payload: { extra: 1 },
      }).ok,
    ).toBe(false);
  });

  it("validiert GoalClaimed-Events (0.24.0) für Tages- & Wochenziele gegen Gold-/Schlüssel-Inflation", () => {
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "GoalClaimed",
        payload: { goalId: "family-days", periodKey: "2026-W49", goldDelta: 80, keyDelta: 3 },
      }).ok,
    ).toBe(true);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "GoalClaimed",
        payload: { goalId: "daily-all", periodKey: "2026-12-06", goldDelta: 20, keyDelta: 1 },
      }).ok,
    ).toBe(true);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "GoalClaimed",
        payload: { goalId: "daily-squat", periodKey: "2026-12-06", goldDelta: 20, keyDelta: 0 },
      }).ok,
    ).toBe(true);
    // Tagesziel darf niemals >= 2 Schlüssel oder Wochen-PeriodKey haben; persönliches Wochenziel vergibt keinen Schlüssel
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "GoalClaimed",
        payload: { goalId: "daily-squat", periodKey: "2026-12-06", goldDelta: 20, keyDelta: 2 },
      }).ok,
    ).toBe(false);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "GoalClaimed",
        payload: { goalId: "personal-days", periodKey: "2026-W49", goldDelta: 40, keyDelta: 1 },
      }).ok,
    ).toBe(false);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "GoalClaimed",
        payload: { goalId: "personal-days", periodKey: "2026-W49", goldDelta: 40, keyDelta: 0 },
      }).ok,
    ).toBe(true);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "GoalClaimed",
        payload: { goalId: "family-days", periodKey: "2026-W49", goldDelta: 100_000, keyDelta: 3 },
      }).ok,
    ).toBe(false);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "GoalClaimed",
        payload: { goalId: "family-days", periodKey: "2026-W49", goldDelta: 80, keyDelta: 4 },
      }).ok,
    ).toBe(false);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "GoalClaimed",
        payload: { goalId: "family-days", periodKey: "2026/12/06", goldDelta: 80, keyDelta: 1 },
      }).ok,
    ).toBe(false);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "SkillUnlocked",
        payload: { skillId: "schleichen", goldSpent: 1600 },
      }).ok,
    ).toBe(true);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "SkillUpgraded",
        payload: { skillId: "schleichen", toLevel: 2, goldSpent: 700 },
      }).ok,
    ).toBe(true);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "SkillUpgraded",
        payload: { skillId: "schleichen", toLevel: 11, goldSpent: 700 },
      }).ok,
    ).toBe(false);

    // [P0-04] ChestBought akzeptiert 2..11 Items & [P2-07b] Gold-Spanne [minPrice, minPrice*4]
    const items11 = Array.from({ length: 11 }, (_, idx) => ({
      itemId: `01ARZ3NDEKTSV4RRFFQ69G5FB${idx.toString(36).toUpperCase()}`,
      slot: "waffe",
      ilvl: 10,
      quality: 1,
      bonus: { dmg: 5 },
    }));
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "ChestBought",
        payload: { stage: 10, goldSpent: 200, loot: items11 },
      }).ok,
    ).toBe(true);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "ChestBought",
        payload: { stage: 10, goldSpent: 500_000, loot: items11 },
      }).ok,
    ).toBe(false);

    // [P1-13] Event-Missionen und Event-Ziele (event-*) werden im Relay-Validator akzeptiert
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "MissionCompleted",
        payload: {
          missionId: "event-winter-1",
          stage: 5,
          stars: 1,
          won: true,
          durationS: 30,
          rulesVersion: 2,
          goldDelta: 60,
          keyUsed: true,
          loot: [],
        },
      }).ok,
    ).toBe(true);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "GoalClaimed",
        payload: { goalId: "event-win-pushup", periodKey: "2026-W49", goldDelta: 120, keyDelta: 1 },
      }).ok,
    ).toBe(true);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "GoalClaimed",
        payload: { goalId: "event-winter-regen", periodKey: "2026-12-07", goldDelta: 0, keyDelta: 1 },
      }).ok,
    ).toBe(true);

    // Schlüsselfreies Event-Erinnerungsitem (1 Unique) wird akzeptiert; Non-Unique / 2 Teile / reguläres w1 ohne Schlüssel abgelehnt
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "MissionCompleted",
        payload: {
          missionId: "event-winter-gabe",
          stage: 1,
          stars: 1,
          won: true,
          durationS: 1,
          rulesVersion: 2,
          goldDelta: 0,
          keyUsed: false,
          loot: [
            {
              itemId: "01ARZ3NDEKTSV4RRFFQ69G5FB1",
              slot: "umhang",
              ilvl: 8,
              quality: 5,
              uniqueId: "nordstern",
              bonus: { life: 9, dmg: 6, magicFind: 6 },
            },
          ],
        },
      }).ok,
    ).toBe(true);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "MissionCompleted",
        payload: {
          missionId: "event-winter-gabe",
          stage: 1,
          stars: 1,
          won: true,
          durationS: 1,
          rulesVersion: 2,
          goldDelta: 0,
          keyUsed: false,
          loot: [
            {
              itemId: "01ARZ3NDEKTSV4RRFFQ69G5FB2",
              slot: "ring",
              ilvl: 8,
              quality: 1,
              bonus: { life: 3 },
            },
          ],
        },
      }).ok,
    ).toBe(false);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "MissionCompleted",
        payload: {
          missionId: "w1",
          stage: 1,
          stars: 1,
          won: true,
          durationS: 10,
          rulesVersion: 2,
          goldDelta: 10,
          keyUsed: false,
          loot: [
            {
              itemId: "01ARZ3NDEKTSV4RRFFQ69G5FB3",
              slot: "umhang",
              ilvl: 8,
              quality: 5,
              uniqueId: "nordstern",
              bonus: { life: 9, dmg: 6, magicFind: 6 },
            },
          ],
        },
      }).ok,
    ).toBe(false);

    // Seelenfinder: leeres bonus: {} nur für marked Unique erlaubt; ring-drop schlüssellos mit genau 1 Nicht-Unique
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "MissionCompleted",
        payload: {
          missionId: "w12",
          stage: 12,
          stars: 1,
          won: true,
          durationS: 30,
          rulesVersion: 2,
          goldDelta: 20,
          keyUsed: true,
          loot: [
            {
              itemId: "01ARZ3NDEKTSV4RRFFQ69G5FB4",
              slot: "ring",
              ilvl: 12,
              quality: 5,
              uniqueId: "seelenfinder",
              bonus: {},
            },
          ],
        },
      }).ok,
    ).toBe(true);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "MissionCompleted",
        payload: {
          missionId: "w12",
          stage: 12,
          stars: 1,
          won: true,
          durationS: 30,
          rulesVersion: 2,
          goldDelta: 20,
          keyUsed: true,
          loot: [
            {
              itemId: "01ARZ3NDEKTSV4RRFFQ69G5FB5",
              slot: "ring",
              ilvl: 12,
              quality: 1,
              bonus: {},
            },
          ],
        },
      }).ok,
    ).toBe(false);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "MissionCompleted",
        payload: {
          missionId: "ring-drop",
          stage: 5,
          stars: 1,
          won: true,
          durationS: 1,
          rulesVersion: 2,
          goldDelta: 0,
          keyUsed: false,
          loot: [
            {
              itemId: "01ARZ3NDEKTSV4RRFFQ69G5FB6",
              slot: "ring",
              ilvl: 10,
              quality: 2,
              bonus: { life: 4, magicFind: 5 },
            },
          ],
        },
      }).ok,
    ).toBe(true);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "MissionCompleted",
        payload: {
          missionId: "ring-drop",
          stage: 5,
          stars: 1,
          won: true,
          durationS: 1,
          rulesVersion: 2,
          goldDelta: 10,
          keyUsed: false,
          loot: [
            {
              itemId: "01ARZ3NDEKTSV4RRFFQ69G5FB7",
              slot: "ring",
              ilvl: 10,
              quality: 2,
              bonus: { life: 4, magicFind: 5 },
            },
          ],
        },
      }).ok,
    ).toBe(false);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "MissionCompleted",
        payload: {
          missionId: "ring-drop",
          stage: 5,
          stars: 1,
          won: true,
          durationS: 1,
          rulesVersion: 2,
          goldDelta: 0,
          keyUsed: false,
          loot: [
            {
              itemId: "01ARZ3NDEKTSV4RRFFQ69G5FB8",
              slot: "ring",
              ilvl: 12,
              quality: 5,
              uniqueId: "seelenfinder",
              bonus: {},
            },
          ],
        },
      }).ok,
    ).toBe(false);

    // Familienboss: BossAttacked + schlüsselloser Schatzdrop event-fboss-loot + Event-Meilensteine
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "BossAttacked",
        payload: {
          bossId: "borkengolem",
          weekKey: "2026-W50",
          damage: 4250,
          durationS: 20,
          goldDelta: 120,
        },
      }).ok,
    ).toBe(true);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "BossAttacked",
        payload: {
          bossId: "unbekannt",
          weekKey: "2026-W50",
          damage: 4250,
          durationS: 20,
          goldDelta: 120,
        },
      }).ok,
    ).toBe(false);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "BossAttacked",
        payload: {
          bossId: "flutkrake",
          weekKey: "2026-12-07",
          damage: 4250,
          durationS: 20,
          goldDelta: 120,
        },
      }).ok,
    ).toBe(false);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "BossAttacked",
        payload: {
          bossId: "donnergreif",
          weekKey: "2026-W50",
          damage: 0,
          durationS: 20,
          goldDelta: 10,
        },
      }).ok,
    ).toBe(false);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "BossAttacked",
        payload: {
          bossId: "magmakoloss",
          weekKey: "2026-W50",
          damage: 5000,
          durationS: 20,
          goldDelta: 25,
        },
      }).ok,
    ).toBe(true);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "BossAttacked",
        payload: {
          bossId: "sumpfhydra",
          weekKey: "2026-W50",
          damage: 25_000_000,
          durationS: 20,
          goldDelta: 10,
        },
      }).ok,
    ).toBe(false);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "BossAttacked",
        payload: {
          bossId: "sumpfhydra",
          weekKey: "2026-W50",
          damage: 5000,
          durationS: 0,
          goldDelta: 25,
        },
      }).ok,
    ).toBe(false);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "BossAttacked",
        payload: {
          bossId: "sumpfhydra",
          weekKey: "2026-W50",
          damage: 5000,
          durationS: 61,
          goldDelta: 25,
        },
      }).ok,
    ).toBe(false);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "BossAttacked",
        payload: {
          bossId: "sumpfhydra",
          weekKey: "2026-W50",
          damage: 5000,
          durationS: 20,
          goldDelta: -1,
        },
      }).ok,
    ).toBe(false);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "BossAttacked",
        payload: {
          bossId: "sumpfhydra",
          weekKey: "2026-W99",
          damage: 5000,
          durationS: 20,
          goldDelta: 25,
        },
      }).ok,
    ).toBe(false);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "BossAttacked",
        payload: {
          bossId: "sumpfhydra",
          weekKey: "2026-W50",
          damage: 5000,
          durationS: 20,
          goldDelta: 500_000,
        },
      }).ok,
    ).toBe(false);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "MissionCompleted",
        payload: {
          missionId: "event-fboss-loot",
          stage: 12,
          stars: 1,
          won: true,
          durationS: 1,
          rulesVersion: 2,
          goldDelta: 0,
          keyUsed: false,
          loot: [
            {
              itemId: "01ARZ3NDEKTSV4RRFFQ69G5FB9",
              slot: "ruestung",
              ilvl: 15,
              quality: 4,
              bonus: { life: 9, block: 5, dodge: 4 },
            },
          ],
        },
      }).ok,
    ).toBe(true);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "MissionCompleted",
        payload: {
          missionId: "event-fboss-loot",
          stage: 12,
          stars: 1,
          won: true,
          durationS: 1,
          rulesVersion: 2,
          goldDelta: 50,
          keyUsed: false,
          loot: [
            {
              itemId: "01ARZ3NDEKTSV4RRFFQ69G5FBA",
              slot: "ruestung",
              ilvl: 15,
              quality: 4,
              bonus: { life: 9, block: 5, dodge: 4 },
            },
          ],
        },
      }).ok,
    ).toBe(false);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "MissionCompleted",
        payload: {
          missionId: "event-fboss-loot",
          stage: 12,
          stars: 1,
          won: true,
          durationS: 1,
          rulesVersion: 2,
          goldDelta: 0,
          keyUsed: true,
          loot: [
            {
              itemId: "01ARZ3NDEKTSV4RRFFQ69G5FBB",
              slot: "ruestung",
              ilvl: 15,
              quality: 4,
              bonus: { life: 9, block: 5, dodge: 4 },
            },
          ],
        },
      }).ok,
    ).toBe(false);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "MissionCompleted",
        payload: {
          missionId: "event-fboss-loot",
          stage: 12,
          stars: 1,
          won: true,
          durationS: 1,
          rulesVersion: 2,
          goldDelta: 0,
          keyUsed: false,
          loot: [
            {
              itemId: "01ARZ3NDEKTSV4RRFFQ69G5FBC",
              slot: "umhang",
              ilvl: 15,
              quality: 5,
              uniqueId: "nordstern",
              bonus: { life: 9, dmg: 6, magicFind: 6 },
            },
          ],
        },
      }).ok,
    ).toBe(false);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "MissionCompleted",
        payload: {
          missionId: "event-fboss-loot",
          stage: 12,
          stars: 1,
          won: true,
          durationS: 1,
          rulesVersion: 2,
          goldDelta: 0,
          keyUsed: false,
          loot: [],
        },
      }).ok,
    ).toBe(false);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "GoalClaimed",
        payload: { goalId: "event-fboss-win", periodKey: "2026-W50", goldDelta: 100, keyDelta: 2 },
      }).ok,
    ).toBe(true);
    // eventKeepsake lehnt non-zero goldDelta, keyUsed=true oder durationS != 1 ab
    const baseGift = {
      ...BASE_EVENT,
      type: "MissionCompleted",
      payload: {
        missionId: "event-winter-gabe",
        stage: 1,
        stars: 1,
        won: true,
        keyUsed: false,
        durationS: 1,
        goldDelta: 0,
        rulesVersion: 2,
        loot: [{ itemId: "01J9G1FT000000000000000001", slot: "umhang", ilvl: 10, quality: 5, uniqueId: "nordstern", bonus: { life: 9 } }],
      },
    };
    expect(checkEvent(baseGift).ok).toBe(true);
    expect(checkEvent({ ...baseGift, payload: { ...baseGift.payload, goldDelta: 100 } }).ok).toBe(false);
    expect(checkEvent({ ...baseGift, payload: { ...baseGift.payload, durationS: 10 } }).ok).toBe(false);
  });

  it("akzeptiert JOG mit unit: 's' (1..18000) und lehnt Missbrauch ab (v0.30.7)", () => {
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "ExerciseLogged",
        payload: { exercise: "JOG", amount: 750, unit: "s" },
      }).ok,
    ).toBe(true);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "ExerciseLogged",
        payload: { exercise: "JOG", amount: 18_000, unit: "s" },
      }).ok,
    ).toBe(true);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "ExerciseLogged",
        payload: { exercise: "JOG", amount: 18_001, unit: "s" },
      }).ok,
    ).toBe(false);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "ExerciseLogged",
        payload: { exercise: "PUSHUP", amount: 30, unit: "s" },
      }).ok,
    ).toBe(false);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "EntryCorrected",
        payload: { targetId: "01ARZ3NDEKTSV4RRFFQ69G5FAB", amount: 750, unit: "s" },
      }).ok,
    ).toBe(true);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "EntryCorrected",
        payload: { targetId: "01ARZ3NDEKTSV4RRFFQ69G5FAB", amount: 18_001, unit: "s" },
      }).ok,
    ).toBe(false);
  });

  it("drosselt /v1/oauth/logout nach 30 Anfragen pro Minute (P2-07c)", async () => {
    resetOAuthRateLimit();
    const makeLogoutReq = () =>
      new Request("https://califit.example/v1/oauth/logout", {
        method: "POST",
        headers: {
          Origin: "https://califit.example",
          "Sec-Fetch-Site": "same-origin",
          "Content-Type": "application/json",
        },
      });
    for (let i = 0; i < 30; i += 1) {
      expect((await logoutDriveToken(makeLogoutReq(), OAUTH_ENV)).status).toBe(200);
    }
    expect((await logoutDriveToken(makeLogoutReq(), OAUTH_ENV)).status).toBe(429);
  });

  it("validiert CharmAwarded & CharmEquipped strikt mit IDs, Source und Jahr", () => {
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "CharmAwarded",
        payload: { charmId: "kleeblatt", source: "silvester-2026", year: 2027 },
      }).ok,
    ).toBe(true);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "CharmAwarded",
        payload: { charmId: "fakeslug", source: "silvester-2026", year: 2027 },
      }).ok,
    ).toBe(false);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "CharmAwarded",
        payload: { charmId: "kleeblatt", source: "bad space", year: 2027 },
      }).ok,
    ).toBe(false);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "CharmAwarded",
        payload: { charmId: "kleeblatt", source: "silvester-2026", year: 2025 },
      }).ok,
    ).toBe(false);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "CharmAwarded",
        payload: { charmId: "kleeblatt", source: "silvester-2026", year: 2201 },
      }).ok,
    ).toBe(false);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "CharmAwarded",
        payload: { charmId: "kleeblatt", source: "silvester-2026", year: 2027, extra: 1 },
      }).ok,
    ).toBe(false);

    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "CharmEquipped",
        payload: { charmId: "rakete" },
      }).ok,
    ).toBe(true);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "CharmEquipped",
        payload: { charmId: null },
      }).ok,
    ).toBe(true);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "CharmEquipped",
        payload: { charmId: "unbekannt" },
      }).ok,
    ).toBe(false);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "CharmEquipped",
        payload: { charmId: "rakete", extra: true },
      }).ok,
    ).toBe(false);

    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "MissionCompleted",
        payload: {
          missionId: "event-silvester-raketen",
          stage: 5,
          stars: 1,
          won: true,
          durationS: 1,
          rulesVersion: 2,
          goldDelta: 0,
          keyUsed: false,
          loot: [
            {
              itemId: "01ARZ3NDEKTSV4RRFFQ69G5FB9",
              slot: "ring",
              ilvl: 5,
              quality: 5,
              uniqueId: "nordstern",
              bonus: { life: 10 },
            },
          ],
        },
      }).ok,
    ).toBe(false);
  });

  it("validiert PassiveLoadoutChosen (2 Passiv-Plätze) und alle 60 Skill-IDs strikt", () => {
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "PassiveLoadoutChosen",
        payload: { slots: ["kraftader", "quellherz"] },
      }).ok,
    ).toBe(true);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "PassiveLoadoutChosen",
        payload: { slots: [null, null] },
      }).ok,
    ).toBe(true);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "PassiveLoadoutChosen",
        payload: { slots: ["charge", null] },
      }).ok,
    ).toBe(false);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "PassiveLoadoutChosen",
        payload: { slots: ["kraftader"] },
      }).ok,
    ).toBe(false);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "PassiveLoadoutChosen",
        payload: { slots: ["kraftader", "kraftader"] },
      }).ok,
    ).toBe(false);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "SkillUnlocked",
        payload: { skillId: "sonnensturm", goldSpent: 20_000 },
      }).ok,
    ).toBe(true);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "SkillUnlocked",
        payload: { skillId: "titanenkraft", goldSpent: 17_000 },
      }).ok,
    ).toBe(true);
  });

  it("validiert MarketListed, MarketUnlisted und MarketBought strikt", () => {
    const blueItem = {
      itemId: "01ARZ3NDEKTSV4RRFFQ69G5FB0",
      slot: "waffe",
      ilvl: 10,
      quality: 2,
      bonus: { dmg: 6 },
    };
    const uniqueItem = {
      itemId: "01ARZ3NDEKTSV4RRFFQ69G5FB1",
      slot: "umhang",
      ilvl: 10,
      quality: 5,
      uniqueId: "nordstern",
      bonus: {},
    };
    const listingId = "01ARZ3NDEKTSV4RRFFQ69G5FB2";

    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "MarketListed",
        payload: { listingId, item: blueItem, price: 60 },
      }).ok,
    ).toBe(true);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "MarketListed",
        payload: { listingId, item: uniqueItem, price: 375 },
      }).ok,
    ).toBe(true);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "MarketUnlisted",
        payload: { listingId },
      }).ok,
    ).toBe(true);
    expect(
      checkEvent({
        ...BASE_EVENT,
        personId: "Held3",
        type: "MarketBought",
        payload: { listingId, sellerId: "Held1", item: blueItem, price: 60 },
      }).ok,
    ).toBe(true);

    // Akzeptiert: Grau (quality 0) und Grün (quality 1) mit Bonus bei MarketListed & MarketBought
    const greyItem = { ...blueItem, itemId: "01ARZ3NDEKTSV4RRFFQ69G5FC1", quality: 0, bonus: { dmg: 3 } };
    const greenItem = { ...blueItem, itemId: "01ARZ3NDEKTSV4RRFFQ69G5FC2", quality: 1, bonus: { dmg: 4, critChance: 2 } };
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "MarketListed",
        payload: { listingId, item: greyItem, price: 10 },
      }).ok,
    ).toBe(true);
    expect(
      checkEvent({
        ...BASE_EVENT,
        personId: "Held3",
        type: "MarketBought",
        payload: { listingId, sellerId: "Held1", item: greenItem, price: 25 },
      }).ok,
    ).toBe(true);

    // Abgelehnt: Ungültige Qualität, falscher Preis, Extra-Schlüssel, Selbstkauf
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "MarketListed",
        payload: { listingId, item: { ...blueItem, quality: 6 }, price: 60 },
      }).ok,
    ).toBe(false);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "MarketListed",
        payload: { listingId, item: blueItem, price: 5 },
      }).ok,
    ).toBe(false);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "MarketListed",
        payload: { listingId, item: blueItem, price: 60, extra: 1 },
      }).ok,
    ).toBe(false);
    expect(
      checkEvent({
        ...BASE_EVENT,
        personId: "Held1",
        type: "MarketBought",
        payload: { listingId, sellerId: "Held1", item: blueItem, price: 60 },
      }).ok,
    ).toBe(false);

    // Zusätzliche Randfälle: Seelenfinder (leerer Bonus erlaubt), regulär mit leerem Bonus, Preis > 5M, ilvl > 99, ItemSold tier 5, MarketSettled
    const seelenfinder = {
      itemId: "01ARZ3NDEKTSV4RRFFQ69G5FB3",
      slot: "ring",
      ilvl: 12,
      quality: 5,
      uniqueId: "seelenfinder",
      bonus: {},
    };
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "MarketListed",
        payload: { listingId, item: seelenfinder, price: 375 },
      }).ok,
    ).toBe(true);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "MarketListed",
        payload: { listingId, item: { ...blueItem, bonus: {} }, price: 60 },
      }).ok,
    ).toBe(false);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "MarketListed",
        payload: { listingId, item: blueItem, price: 5_000_001 },
      }).ok,
    ).toBe(false);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "MarketListed",
        payload: { listingId, item: { ...blueItem, ilvl: 100 }, price: 60 },
      }).ok,
    ).toBe(false);
    expect(
      checkEvent({
        ...BASE_EVENT,
        type: "ItemSold",
        payload: { itemId: seelenfinder.itemId, tier: 5, stage: 1 },
      }).ok,
    ).toBe(true);
    expect(
      checkEvent({
        ...BASE_EVENT,
        personId: "Held1",
        type: "MarketSettled",
        payload: { listingId, buyerId: "Held3", price: 60 },
      }).ok,
    ).toBe(true);
    expect(
      checkEvent({
        ...BASE_EVENT,
        personId: "Held1",
        type: "MarketSettled",
        payload: { listingId, buyerId: "Held1", price: 60 },
      }).ok,
    ).toBe(false);
    expect(
      checkEvent({
        ...BASE_EVENT,
        personId: "Held1",
        type: "MarketSettled",
        payload: { listingId, buyerId: "Held3", price: 5_000_001 },
      }).ok,
    ).toBe(false);
  });
});

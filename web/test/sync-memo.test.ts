import { describe, expect, it } from "vitest";
import { MemorySyncMemo, lastSyncSentence, syncResultToKeep } from "../src/sync/memo";
import { STATUS_NOT_SYNCED, STATUS_SYNCHRON, bannerLabel, statusOffline, STATUS_FEHLER, STATUS_APP_UPDATE, STATUS_NEW_CODE } from "../src/sync/status";
import { appVersionOlder, updateRequired } from "../src/sync/version";

describe("Sync-Merkzettel ohne Token", () => {
  it("lastSyncSurvivesANewStoreAndHidesTheToken", () => {
    const at = Date.parse("2026-11-26T13:02:00Z");
    const token = "nicht-der-echte-wert";
    const tokens = new Map<string, string>([["family_token", token]]);
    const memo = new MemorySyncMemo();
    memo.write({ atMs: at, result: STATUS_SYNCHRON });
    const again = memo.read();
    expect(again).toEqual({ atMs: at, result: STATUS_SYNCHRON });
    expect(lastSyncSentence(again!)).toBe("Zuletzt abgeglichen 26.11. 14:02, synchron");
    expect(again?.result.includes(token)).toBe(false);
    expect(memo.values().some((value) => value.includes(token))).toBe(false);
    expect(memo.keys().some((key) => key.includes("token"))).toBe(false);
    expect(tokens.get("family_token")).toBe(token);
  });

  it("memoRejectsALinkOrABearer", () => {
    const store = new MemorySyncMemo();
    expect(syncResultToKeep("califit://join#t=x")).toBe(false);
    for (const result of ["califit://setup", "Bearer geheimnis", "a".repeat(41)]) {
      expect(() => store.write({ atMs: 1, result })).toThrow(/unbrauchbar/);
    }
    expect(store.read()).toBeNull();
  });
});

describe("Version und Statuszeile", () => {
  it("vergleicht Semver und zeigt vor dem ersten Erfolg nicht synchron", () => {
    expect(appVersionOlder("0.2.1", "0.3.0")).toBe(true);
    expect(appVersionOlder("0.3.0", "0.3.0")).toBe(false);
    expect(appVersionOlder("0.3.1", "0.3.0")).toBe(false);
    expect(appVersionOlder("0.10.0", "0.9.0")).toBe(false);
    expect(appVersionOlder("0.2", "0.2.1")).toBe(true);
    expect(appVersionOlder("0.2.1-beta", "0.2.1")).toBe(true);
    expect(appVersionOlder("0.9.0", "0.9.0.1")).toBe(true);
    expect(appVersionOlder("0.9.0.1", "0.9.0")).toBe(false);
    expect(appVersionOlder("0.9.0.1", "0.9.1")).toBe(true);
    expect(appVersionOlder("0.9.1", "0.9.0.1")).toBe(false);
    expect(updateRequired("0.9.0.1", "0.8.0")).toBe(false);
    expect(updateRequired("0.3.0", "0.3.0")).toBe(false);
    expect(updateRequired("", "0.3.0")).toBe(false);
    expect(updateRequired("0.3.1", "0.4.0")).toBe(true);
    expect(updateRequired("", "0.4.0")).toBe(true);
    expect(updateRequired("0.4.0", "0.4.0")).toBe(false);
    expect(bannerLabel("", 0)).toBe(STATUS_NOT_SYNCED);
    expect(bannerLabel(STATUS_SYNCHRON, 0)).toBe(STATUS_SYNCHRON);
    expect(bannerLabel("", 2)).toBe(statusOffline(2));
    expect(bannerLabel(STATUS_SYNCHRON, 1)).toBe(statusOffline(1));
    expect(bannerLabel(STATUS_FEHLER, 3)).toBe(STATUS_FEHLER);
    expect(bannerLabel(STATUS_APP_UPDATE, 1)).toBe(STATUS_APP_UPDATE);
    expect(bannerLabel(STATUS_NEW_CODE, 1)).toBe(STATUS_NEW_CODE);
  });
});

import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { newUlid } from "../src/engine";
import { openFamilyStore } from "../src/store";
import { StaleResetWriteError } from "../src/store";
import {
  backupReasonLabel,
  formatBackupTime,
  isProtectedDestination,
  mergeBackupLists,
  recomputeIdleBooking,
  safeEventLocalDate,
} from "../src/ui/app-helpers";
import { exerciseEvent, missionEvent } from "../src/ui/journal";
import { hashPin, verifyPin } from "../src/ui/pin";

describe("0.30.0 App-Helpers, StaleResetWriteError & PIN-Crypto-Härtung", () => {
  it("safeEventLocalDate hält das reale Berliner Datum auch nach einem Mitternachts-safeNowMs-Sprung im 7-Tage-Fenster", () => {
    const wallBeforeMidnight = Date.parse("2026-12-06T22:59:55Z"); // 23:59:55 Berlin (2026-12-06)
    const safeBumpedPastMidnight = Date.parse("2026-12-06T23:00:05Z"); // 00:00:05 Berlin (2026-12-07)
    expect(safeEventLocalDate(wallBeforeMidnight, safeBumpedPastMidnight)).toBe("2026-12-06");

    // Liegt safeNowMs > 7 Tage in der Zukunft (extremer Uhrsprung), fällt es sicher auf den Tag von safeNowMs zurück:
    const farFuture = Date.parse("2026-12-20T12:00:00Z");
    expect(safeEventLocalDate(wallBeforeMidnight, farFuture)).toBe("2026-12-20");
  });

  it("recomputeIdleBooking begrenzt Idle-Spanne garantiert auf <= 7 Tage und verhindert Outbound-Vergiftung", () => {
    const t0 = Date.parse("2026-12-01T08:00:00Z");
    const m1 = missionEvent({
      personId: "Held1",
      deviceId: "d1",
      nowMs: t0,
      stage: 5,
      won: true,
      durationS: 25,
      goldDelta: 80,
      keyUsed: false,
    });
    const safeTenDaysLater = t0 + 10 * 86_400_000;
    const booking = recomputeIdleBooking([m1], "Held1", safeTenDaysLater);
    expect(booking).not.toBeNull();
    expect(booking!.toMs).toBe(safeTenDaysLater);
    expect(booking!.toMs - booking!.fromMs).toBeLessThanOrEqual(7 * 86_400_000);
    expect(booking!.goldDelta).toBeGreaterThan(0);
  });

  it("mergeBackupLists, formatBackupTime, backupReasonLabel und isProtectedDestination arbeiten deterministisch", () => {
    const merged = mergeBackupLists(
      [{ id: "b_1", createdAt: "2026-12-06T10:00:00Z", createdAtMs: 1000, reason: "hourly", eventCount: 5, byteLength: 200, source: "local" }],
      [{ id: "c_2", createdAt: "2026-12-06T11:00:00Z", createdAtMs: 2000, reason: "pre-reset", eventCount: 0, byteLength: 400, source: "drive" }],
    );
    expect(merged.map((m) => m.id)).toEqual(["c_2", "b_1"]);
    expect(formatBackupTime(Date.parse("2026-12-06T10:30:00Z"))).toContain("Uhr");
    expect(backupReasonLabel("pre-reset")).toBe("Vor Reset");
    expect(backupReasonLabel("pre-restore")).toBe("Vor Laden");
    expect(backupReasonLabel("manual")).toBe("Manuell");
    expect(backupReasonLabel("hourly")).toBe("Stündlich");
    expect(isProtectedDestination("export")).toBe(true);
    expect(isProtectedDestination("requests")).toBe(true);
    expect(isProtectedDestination("reset")).toBe(true);
    expect(isProtectedDestination("character")).toBe(false);
  });

  it("wirft StaleResetWriteError atomar innerhalb von append(), wenn inzwischen ein höherer Reset eingetroffen ist", async () => {
    const store = openFamilyStore({ name: `stale-reset-${newUlid()}`, lock: async (_n, fn) => fn() });
    try {
      const snap = await store.load();
      await store.applyDriveReset!({
        wipeScope: "all",
        resets: { all: 50_000, persons: {} },
      });
      const staleEv = exerciseEvent({
        personId: "Held3",
        deviceId: snap.deviceId,
        exercise: "PUSHUP",
        amount: 20,
        localDate: "2026-12-06",
        nowMs: 60_000,
      });
      await expect(store.append(staleEv, { expectedResets: { all: 0, persons: {} } })).rejects.toBeInstanceOf(
        StaleResetWriteError,
      );
      expect((await store.load()).events).toHaveLength(0);
    } finally {
      store.close();
    }
  });

  it("hashPin erzeugt ausschließlich PBKDF2-SHA256-Hashes und verweigert unsicheren Fallback ohne Web Crypto", async () => {
    const hashed = await hashPin("1234");
    expect(hashed.startsWith("pbkdf2-v1:")).toBe(true);
    expect(await verifyPin("1234", hashed)).toBe(true);
    expect(await verifyPin("9999", hashed)).toBe(false);

    const origSubtle = globalThis.crypto.subtle;
    Object.defineProperty(globalThis.crypto, "subtle", { value: undefined, configurable: true });
    try {
      await expect(hashPin("1234")).rejects.toThrow("webcrypto_unavailable");
    } finally {
      Object.defineProperty(globalThis.crypto, "subtle", { value: origSubtle, configurable: true });
    }
  });
});

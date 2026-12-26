import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { deleteLocalDatabase, openFamilyStore } from "../src/store";
import { exerciseEvent } from "../src/ui/journal";

function installLifecycleDom() {
  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevDocument = (globalThis as Record<string, unknown>).document;
  const winTarget = new EventTarget();
  const docTarget = new EventTarget() as EventTarget & { visibilityState: "visible" | "hidden" };
  docTarget.visibilityState = "visible";

  (globalThis as Record<string, unknown>).window = winTarget;
  (globalThis as Record<string, unknown>).document = docTarget;

  return {
    winTarget,
    docTarget,
    restore() {
      if (prevWindow === undefined) {
        delete (globalThis as Record<string, unknown>).window;
      } else {
        (globalThis as Record<string, unknown>).window = prevWindow;
      }
      if (prevDocument === undefined) {
        delete (globalThis as Record<string, unknown>).document;
      } else {
        (globalThis as Record<string, unknown>).document = prevDocument;
      }
    },
  };
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe("IDB Lifecycle-Freigabe v0.30.6", () => {
  it("gibt die IDB-Verbindung bei freeze sofort frei (deleteLocalDatabase nicht blockiert) und öffnet nach resume neu", async () => {
    const dbName = `califit-life-freeze-${Date.now()}`;
    const env = installLifecycleDom();
    const store = openFamilyStore({ name: dbName });
    try {
      const snap0 = await store.load();
      await store.append(
        exerciseEvent({
          personId: "Held3",
          deviceId: snap0.deviceId,
          exercise: "PUSHUP",
          amount: 15,
          localDate: "2026-12-08",
          nowMs: Date.now(),
        }),
      );

      // Während Verbindung offen ist, schließt freeze das Handle sofort -> deleteLocalDatabase blockiert nicht
      env.docTarget.dispatchEvent(new Event("freeze"));
      const outcome = await deleteLocalDatabase(dbName, 1_000);
      expect(outcome).toBe("deleted");

      // Nach resume liest store.load() sauber aus neuer frischer DB
      env.docTarget.dispatchEvent(new Event("resume"));
      const after = await store.load();
      expect(after.events).toHaveLength(0);
    } finally {
      store.close();
      env.restore();
      await deleteLocalDatabase(dbName, 1_000);
    }
  });

  it("gibt die IDB-Verbindung bei pagehide sofort frei", async () => {
    const dbName = `califit-life-pagehide-${Date.now()}`;
    const env = installLifecycleDom();
    const store = openFamilyStore({ name: dbName });
    try {
      await store.load();
      env.winTarget.dispatchEvent(new Event("pagehide"));
      const outcome = await deleteLocalDatabase(dbName, 1_000);
      expect(outcome).toBe("deleted");
    } finally {
      store.close();
      env.restore();
      await deleteLocalDatabase(dbName, 1_000);
    }
  });

  it("wartet bei visibilitychange=hidden auf laufende Schreibvorgänge und funktioniert nach visible weiter", async () => {
    const dbName = `califit-life-vis-${Date.now()}`;
    const env = installLifecycleDom();
    const store = openFamilyStore({ name: dbName, hiddenReleaseDelayMs: 20 });
    try {
      const snap0 = await store.load();
      const pendingWrite = store.append(
        exerciseEvent({
          personId: "Held3",
          deviceId: snap0.deviceId,
          exercise: "SQUAT",
          amount: 20,
          localDate: "2026-12-08",
          nowMs: Date.now(),
        }),
      );
      env.docTarget.visibilityState = "hidden";
      env.docTarget.dispatchEvent(new Event("visibilitychange"));
      await pendingWrite;
      await waitMs(45);

      // Verifizieren, dass der laufende Schreibvorgang sauber auf Disk beendet wurde
      const verifier = openFamilyStore({ name: dbName });
      try {
        const onDisk = await verifier.load();
        expect(onDisk.events).toHaveLength(1);
      } finally {
        verifier.close();
      }

      // Nach Ablauf des Hidden-Timers blockiert store die DB nicht mehr
      const outcome = await deleteLocalDatabase(dbName, 1_000);
      expect(outcome).toBe("deleted");

      env.docTarget.visibilityState = "visible";
      env.docTarget.dispatchEvent(new Event("visibilitychange"));
      await store.append(
        exerciseEvent({
          personId: "Held3",
          deviceId: snap0.deviceId,
          exercise: "PLANK",
          amount: 30,
          localDate: "2026-12-08",
          nowMs: Date.now() + 1000,
        }),
      );
      const reloaded = await store.load();
      expect(reloaded.events.some((e) => e.payload.type === "ExerciseLogged" && e.payload.exercise === "PLANK")).toBe(true);
    } finally {
      store.close();
      env.restore();
      await deleteLocalDatabase(dbName, 1_000);
    }
  });

  it("meldet beim close() alle Lifecycle-Listener sauber ab", async () => {
    const dbName = `califit-life-close-${Date.now()}`;
    const env = installLifecycleDom();
    const winCounts = { add: 0, remove: 0 };
    const docCounts = { add: 0, remove: 0 };
    const origWinAdd = env.winTarget.addEventListener.bind(env.winTarget);
    const origWinRem = env.winTarget.removeEventListener.bind(env.winTarget);
    const origDocAdd = env.docTarget.addEventListener.bind(env.docTarget);
    const origDocRem = env.docTarget.removeEventListener.bind(env.docTarget);
    env.winTarget.addEventListener = (...args: Parameters<EventTarget["addEventListener"]>) => {
      winCounts.add += 1;
      origWinAdd(...args);
    };
    env.winTarget.removeEventListener = (...args: Parameters<EventTarget["removeEventListener"]>) => {
      winCounts.remove += 1;
      origWinRem(...args);
    };
    env.docTarget.addEventListener = (...args: Parameters<EventTarget["addEventListener"]>) => {
      docCounts.add += 1;
      origDocAdd(...args);
    };
    env.docTarget.removeEventListener = (...args: Parameters<EventTarget["removeEventListener"]>) => {
      docCounts.remove += 1;
      origDocRem(...args);
    };

    const store = openFamilyStore({ name: dbName, hiddenReleaseDelayMs: 20 });
    try {
      await store.load();
      expect(winCounts.add).toBe(1);
      expect(docCounts.add).toBe(3);
      store.close();
      expect(winCounts.remove).toBe(1);
      expect(docCounts.remove).toBe(3);

      // Späte Lifecycle-Events nach close() dürfen keinen Fehler werfen
      env.docTarget.visibilityState = "hidden";
      env.docTarget.dispatchEvent(new Event("visibilitychange"));
      env.docTarget.dispatchEvent(new Event("freeze"));
      env.winTarget.dispatchEvent(new Event("pagehide"));
      await waitMs(35);
    } finally {
      env.restore();
      await deleteLocalDatabase(dbName, 1_000);
    }
  });
});

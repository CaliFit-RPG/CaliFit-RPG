import { APP_VERSION } from "../version";
import { originSyncApi } from "./api";
import { MemoryTokenStore } from "./memory";
import { FamilyCodeRotation } from "./rotation";
import type { FamilyStore } from "../store";

type Probe = {
  prepare: () => Promise<void>;
  renew: (seed: number) => Promise<number>;
  waiters: () => number;
};

declare global {
  interface Window {
    __califit?: Probe;
    __both?: Promise<unknown>;
  }
}

/** Nur mit ?probe=1. Kein Einrichten-Knopf, nur die Rotation für den Test. */
export function attachProbe(store: FamilyStore): void {
  if (!new URLSearchParams(window.location.search).has("probe")) {
    return;
  }
  let rotation: FamilyCodeRotation | null = null;
  let memory: MemoryTokenStore | null = null;
  const api = originSyncApi(() => ({
    family: memory?.familyToken ?? "",
    admin: memory?.adminToken ?? "",
  }), APP_VERSION);
  window.__califit = {
    async prepare() {
      const current = await store.readTokens();
      const snap = await store.load();
      memory = new MemoryTokenStore(current.family, current.pending, current.admin, snap.deviceId, snap.personId ?? "");
      rotation = new FamilyCodeRotation(memory, api);
    },
    renew(seed: number) {
      if (!rotation) {
        return Promise.reject(new Error("prepare"));
      }
      const bytes = new Uint8Array(32);
      bytes.fill(seed);
      return rotation.renew(bytes).then((response) => response.status);
    },
    waiters() {
      return rotation?.joinedWaiters ?? 0;
    },
  };
}

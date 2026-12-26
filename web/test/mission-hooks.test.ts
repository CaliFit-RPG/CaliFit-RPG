import { describe, expect, it } from "vitest";
import { readFightHook, readFightHooks } from "../src/ui/mission-hooks";

describe("Kampfschalter", () => {
  it("liest nur endliche Zahlen", () => {
    expect(readFightHook(4)).toBe(4);
    expect(readFightHook(0)).toBe(0);
    expect(readFightHook(Number.NaN)).toBeNull();
    expect(readFightHook(Number.POSITIVE_INFINITY)).toBeNull();
    expect(readFightHook("4")).toBeNull();
    expect(readFightHook(undefined)).toBeNull();
    expect(
      readFightHooks({
        __califitFightSeed: 7,
        __califitFightScale: 40,
        __califitStage: 3,
      }),
    ).toEqual({ seed: 7, scale: 40, stage: 3, rainMs: null, hold: false, manual: false });
    expect(readFightHooks({})).toEqual({ seed: null, scale: null, stage: null, rainMs: null, hold: false, manual: false });
    expect(readFightHooks({ __califitRainMs: 400 }).rainMs).toBe(400);
    expect(readFightHooks({ __califitManual: 1 }).manual).toBe(true);
    expect(readFightHooks({ __califitFightHold: 1 }).hold).toBe(true);
    expect(readFightHooks({ __califitFightHold: 0 }).hold).toBe(false);
  });
});
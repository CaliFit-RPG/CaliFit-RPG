import { describe, expect, it } from "vitest";
import { canonicalEventJson } from "../src/engine";
import { FakeRelay, sha256Hex } from "../src/sync/fake";
import { itemSoldEvent } from "../src/ui/journal";

const DEVICE = "01ADMNADMNADMNADMNADMNADMN";

describe("Fake-Relay kennt ItemSold wie das echte Relay", () => {
  it("200 für tier/stage, 400 für altes goldGained, 409 für gleiche ID mit anderem Inhalt, 426 für 0.7.9", () => {
    const relay = new FakeRelay("admin-fixture", sha256Hex("family-fixture"));
    relay.handle("POST", "/v1/join", "family-fixture", JSON.stringify({ deviceId: DEVICE, personId: "Held1" }));
    const event = JSON.parse(canonicalEventJson(itemSoldEvent({ personId: "Held1", deviceId: DEVICE, nowMs: Date.parse("2026-12-03T08:00:00Z"), itemId: "01M7YHX301FREQYWH777E4R7D1", tier: 2, stage: 3 }))) as {
      payload: { itemId: string; tier: number; stage: number };
    };
    const post = (body: unknown, app = "0.8.8") => relay.handle("POST", "/v1/events", "family-fixture", JSON.stringify({ events: [body] }), { "CaliFit-App": app }).status;
    expect(post(event, "0.7.9")).toBe(426);
    expect(post(event)).toBe(200);
    expect(post(event)).toBe(200);
    expect(post({ ...event, payload: { ...event.payload, tier: 3 } })).toBe(409);
    expect(post({ ...event, id: "01M7YHX301FREQYWH777E4R7D9", payload: { itemId: event.payload.itemId, goldGained: 2 } })).toBe(400);
    expect(post({ ...event, id: "01M7YHX301FREQYWH777E4R7DA", payload: { ...event.payload, tier: 6 } })).toBe(400);
  });
});

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { jsonResponse, type FamilySyncApi } from "../src/sync/api";
import { FakeRelay, sha256Hex } from "../src/sync/fake";
import { familyRoute, joinUrl, storeJoin } from "../src/sync/join-link";
import { MemoryTokenStore } from "../src/sync/memory";

const TOKEN = "beitritt-test";
const ORIGIN = "https://example.test";

function countingJoin(): { api: FamilySyncApi; joins: () => number } {
  let calls = 0;
  const fail = (): Promise<never> => Promise.reject(new Error("nein"));
  const api: FamilySyncApi = {
    join: () => {
      calls += 1;
      return Promise.resolve(jsonResponse(200, {}));
    },
    postEvents: fail,
    getEventsSince: fail,
    putProfile: fail,
    putFamily: fail,
    revokeDevice: fail,
    bindKey: fail,
    rotate: fail,
    reset: fail,
    health: fail,
  };
  return { api, joins: () => calls };
}

describe("join link", () => {
  it("keeps the token in the fragment", () => {
    const link = joinUrl(ORIGIN, TOKEN);
    expect(link.startsWith(`${ORIGIN}/join#`)).toBe(true);
    expect(link.slice(0, link.indexOf("#")).includes(TOKEN)).toBe(false);
    expect(link.slice(0, link.indexOf("#")).includes("t=")).toBe(false);
    expect(link.includes("u=")).toBe(false);
    const route = familyRoute("/join", link.slice(link.indexOf("#") + 1));
    expect(route).toEqual({ kind: "join", familyToken: TOKEN });
    expect(familyRoute("/join", "")).toEqual({ kind: "none" });
    expect(familyRoute("/join", "v=1&t=geheim&a=admin")).toEqual({ kind: "none" });
    expect(familyRoute("/join", "v=1&t=geheim&adminToken=nein")).toEqual({ kind: "none" });
  });

  it("reads only the setup link as setup", () => {
    expect(familyRoute("/setup", "v=1&t=familie&a=verwaltung")).toEqual({
      kind: "setup",
      familyToken: "familie",
      adminToken: "verwaltung",
    });
    expect(familyRoute("/setup/", "v=1&t=familie&a=verwaltung").kind).toBe("setup");
    const join = familyRoute("/join", "v=1&t=beitritt-test");
    expect(join.kind).toBe("join");
    expect(familyRoute("/setup", "")).toEqual({ kind: "none" });
    expect(familyRoute("/", "")).toEqual({ kind: "none" });
    expect(familyRoute("/", "v=1&t=beitritt-test")).toEqual({ kind: "join", familyToken: "beitritt-test" });
    expect(familyRoute("/setup", "v=1&t=%E0%A4%A")).toEqual({ kind: "none" });
    expect(familyRoute("/join", "v=1&t=%ZZ")).toEqual({ kind: "none" });
  });

  it("does not log the payload", () => {
    for (const name of ["src/sync/join-link.ts", "src/sync/enroll.ts", "src/ui/family-menu.ts", "src/boot/fragment.ts"]) {
      const text = readFileSync(resolve(import.meta.dirname, "..", name), "utf8");
      expect(text.includes("console.log")).toBe(false);
      expect(text.includes("localStorage")).toBe(false);
      expect(text.includes("println")).toBe(false);
    }
    const screen = readFileSync(resolve(import.meta.dirname, "../src/ui/App.tsx"), "utf8");
    expect(screen.includes("leveledUp(")).toBe(true);
    expect(screen.includes('includes("Level ")')).toBe(false);
  });

  it("stores the offer and calls join once", async () => {
    const tokens = new MemoryTokenStore();
    const counted = countingJoin();
    const response = await storeJoin(tokens, counted.api, "Held3", { familyToken: TOKEN });
    expect(response.status).toBe(200);
    expect(counted.joins()).toBe(1);
    expect(tokens.familyToken).toBe(TOKEN);
    expect(tokens.personId).toBe("Held3");
    expect(tokens.deviceId.length).toBe(26);
    expect(tokens.adminToken).toBe("");
  });
});

describe("join rules", () => {
  const family = "family-fixture";

  function api(): FamilySyncApi {
    return new FakeRelay("admin-fixture", sha256Hex(family)).asApi(family);
  }

  it("accepts the same device and person twice", async () => {
    const relay = api();
    const device = "00000000000000000000000011";
    expect((await relay.join(device, "Held1")).status).toBe(200);
    expect((await relay.join(device, "Held1")).status).toBe(200);
  });

  it("rejects the same device for another person", async () => {
    const relay = api();
    const device = "00000000000000000000000012";
    expect((await relay.join(device, "Held3")).status).toBe(200);
    expect((await relay.join(device, "Held2")).status).toBe(409);
  });

  it("accepts a fifth device", async () => {
    const relay = api();
    for (let index = 1; index <= 5; index += 1) {
      const device = `0000000000000000000000002${index}`;
      expect((await relay.join(device, "Held4")).status).toBe(200);
    }
  });
});

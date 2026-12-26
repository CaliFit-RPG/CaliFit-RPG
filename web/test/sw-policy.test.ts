import { describe, expect, it } from "vitest";
import { isShellNavigation, isUncachedApi, NAV_TIMEOUT_MS } from "../src/sw-policy";

describe("service worker navigation policy", () => {
  it("fetches the start page from the network and leaves the API uncached", () => {
    expect(NAV_TIMEOUT_MS).toBe(3_000);
    expect(isShellNavigation("navigate", "/index.html")).toBe(true);
    expect(isShellNavigation("same-origin", "/")).toBe(true);
    expect(isShellNavigation("same-origin", "/assets/app.js")).toBe(false);
    expect(isUncachedApi("/v1/events")).toBe(true);
    expect(isUncachedApi("/v1/")).toBe(true);
    expect(isUncachedApi("/")).toBe(false);
    expect(isUncachedApi("/precache.json")).toBe(false);
  });
});

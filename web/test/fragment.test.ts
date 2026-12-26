import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const bootPath = resolve(import.meta.dirname, "../src/boot/fragment.ts");
const mainPath = resolve(import.meta.dirname, "../src/main.tsx");

describe("fragment module", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("is the first import and clears the address before any other module", () => {
    const main = readFileSync(mainPath, "utf8");
    const imports = [...main.matchAll(/^import\s.+$/gm)].map((match) => match[0]);
    expect(imports[0]).toBe('import "./boot/fragment";');
    const boot = readFileSync(bootPath, "utf8");
    expect(boot.includes("import ")).toBe(false);
    expect(boot.includes("window")).toBe(false);
    expect(boot.includes("localStorage")).toBe(false);
    expect(boot.includes("sessionStorage")).toBe(false);
    expect(boot.includes("__familyBoot")).toBe(false);
    const replaceAt = boot.indexOf("history.replaceState");
    expect(replaceAt).toBeGreaterThan(-1);
    expect(replaceAt).toBeLessThan(boot.indexOf("export function take"));
  });

  it("yields the fragment once and replaceState runs while the module evaluates", async () => {
    const order: string[] = [];
    const loc = {
      pathname: "/setup",
      search: "?x=1",
      hash: "#v=1&t=family-fixture&a=admin-fixture",
    };
    vi.stubGlobal("location", loc);
    vi.stubGlobal("history", {
      replaceState: (_data: unknown, _title: string, url?: string | URL | null) => {
        order.push(`replaceState:${String(url)}`);
        loc.hash = "";
      },
    });
    vi.resetModules();
    const loaded = await import("../src/boot/fragment");
    expect(order).toEqual(["replaceState:/?x=1"]);
    expect(loc.hash).toBe("");
    expect(loaded.take()).toEqual({
      path: "/setup",
      fragment: "v=1&t=family-fixture&a=admin-fixture",
    });
    expect(loaded.take()).toBeNull();
    expect(order).toEqual(["replaceState:/?x=1"]);
  });

  it("takeFromHash clears the hash onto the root url", async () => {
    const order: string[] = [];
    const loc = {
      pathname: "/",
      search: "",
      hash: "",
    };
    vi.stubGlobal("location", loc);
    vi.stubGlobal("history", {
      replaceState: (_data: unknown, _title: string, url?: string | URL | null) => {
        order.push(`replaceState:${String(url)}`);
        loc.hash = "";
      },
    });
    vi.resetModules();
    const loaded = await import("../src/boot/fragment");
    loc.hash = "#v=1&t=neu";
    expect(loaded.takeFromHash()).toEqual({ path: "/", fragment: "v=1&t=neu" });
    expect(order).toEqual(["replaceState:/"]);
    expect(loc.hash).toBe("");
    expect(loaded.takeFromHash()).toBeNull();
  });
});

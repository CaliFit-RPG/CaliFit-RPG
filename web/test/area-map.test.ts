import { describe, expect, it } from "vitest";
import { areaById } from "../src/game/areas";
import { AreaMap } from "../src/ui/area-map";

type Node = {
  props?: {
    children?: unknown;
    "data-testid"?: string;
    disabled?: boolean;
    "data-open"?: string;
  } | null;
};

function cards(won: number): Map<string, Node> {
  const found = new Map<string, Node>();
  walk(AreaMap({ won, chosen: null, onChoose() {}, onClose() {} }), found);
  return found;
}

function walk(node: unknown, found: Map<string, Node>): void {
  if (Array.isArray(node)) {
    for (const item of node) {
      walk(item, found);
    }
    return;
  }
  if (!node || typeof node !== "object" || !("props" in node)) {
    return;
  }
  const vnode = node as Node;
  const id = vnode.props?.["data-testid"];
  if (id?.startsWith("area-") && id !== "area-map" && id !== "area-close") {
    found.set(id, vnode);
  }
  walk(vnode.props?.children, found);
}

describe("Gebietskarte", () => {
  it("zeigt Gebiete 1 bis 5 und ab Etappe 100 den Hinweis", () => {
    const fresh = cards(0);
    expect([...fresh.keys()]).toEqual(["area-1", "area-2", "area-3", "area-4", "area-5"]);
    expect(fresh.get("area-1")?.props?.disabled).toBe(false);
    expect(fresh.get("area-2")?.props?.["data-open"]).toBe("0");
    expect(fresh.get("area-2")?.props?.disabled).toBe(true);
    expect(fresh.get("area-3")?.props?.disabled).toBe(true);
    expect(fresh.get("area-4")?.props?.disabled).toBe(true);
    expect(fresh.get("area-5")?.props?.disabled).toBe(true);
    expect(fresh.has("area-soon")).toBe(false);
    expect(fresh.has("area-6")).toBe(false);
    expect(fresh.has("area-25")).toBe(false);

    const second = cards(20);
    expect(second.get("area-2")?.props?.disabled).toBe(false);
    expect(second.get("area-2")?.props?.["data-open"]).toBe("1");
    expect(second.get("area-3")?.props?.disabled).toBe(true);

    const done = cards(100);
    expect(done.get("area-1")?.props?.disabled).toBe(false);
    expect(done.get("area-2")?.props?.disabled).toBe(false);
    expect(done.get("area-3")?.props?.disabled).toBe(false);
    expect(done.get("area-4")?.props?.disabled).toBe(false);
    expect(done.get("area-5")?.props?.disabled).toBe(false);
    expect(done.has("area-soon")).toBe(true);
    expect(done.has("area-6")).toBe(false);

    const later = cards(120);
    expect([...later.keys()]).toEqual(["area-1", "area-2", "area-3", "area-4", "area-5", "area-soon"]);
    expect(areaById(4)?.first).toBe(61);
  });
});

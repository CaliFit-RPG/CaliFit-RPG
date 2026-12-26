import { describe, expect, it } from "vitest";
import { areaById } from "../src/game/areas";
import { areaArt } from "../src/ui/area-art";
import { SCENE_LAYERS, sceneTheme, sceneTile } from "../src/ui/area-scene";

describe("Gebietsoptik", () => {
  it("legt Wald, Küste, Gebirge und Moor auf die ersten vier Gebiete", () => {
    expect(areaById(1)?.art).toBe("wald");
    expect(areaById(2)?.art).toBe("kueste");
    expect(areaById(3)?.art).toBe("gebirge");
    expect(areaById(4)?.art).toBe("moor");
    expect(areaById(5)?.art).toBe("vulkan");
    expect(areaById(6)?.art).toBe("huegel");
    expect(areaArt("wald")).toContain('data-theme="wald"');
    expect(areaArt("wald")).not.toContain("#ffd15c");
    expect(areaArt("kueste")).toContain("#4fb3b0");
    expect(areaArt("kueste")).toContain("#e9d49a");
    expect(areaArt("gebirge")).toContain("#6fb3e0");
    expect(areaArt("gebirge")).toContain("#f6f2ea");
    expect(areaArt("moor")).toContain('data-theme="moor"');
    expect(areaArt("moor")).toContain("#9bc9bf");
    expect(areaArt("huegel")).toContain("svg");
    expect(areaArt("wiese")).toContain("#ffd15c");
    for (const kind of ["wald", "kueste", "gebirge", "moor", "vulkan"] as const) {
      expect(reachesBottom(areaArt(kind), 96)).toBe(true);
    }
  });

  it("setzt jede Kampfebene auf den Boden, Wolken bleiben Himmel", () => {
    for (const areaId of [1, 2, 3, 4, 5]) {
      expect(sceneTheme(areaId)).not.toBe("wiese");
      for (const layer of SCENE_LAYERS) {
        const tile = sceneTile(areaId, layer);
        expect(tile).toContain("svg");
        expect(tile).toContain(`data-theme="${sceneTheme(areaId)}"`);
        if (layer === "clouds") {
          expect(tile).not.toContain("data-seat");
          continue;
        }
        expect(reachesBottom(tile, layer === "ground" ? 72 : layer === "trees" ? 150 : layer === "hillFront" ? 116 : 168)).toBe(true);
      }
    }
    expect(sceneTheme(4)).toBe("moor");
    expect(sceneTheme(5)).toBe("vulkan");
    expect(sceneTheme(6)).toBe("wiese");
    expect(sceneTheme(0)).toBe("wiese");
    expect(sceneTile(6, "ground")).toContain("#7eb85a");
    expect(reachesBottom(sceneTile(6, "trees"), 150)).toBe(true);
  });
});

function reachesBottom(svg: string, height: number): boolean {
  const seat = /<[^>]*data-seat="1"[^>]*>/.exec(svg)?.[0] ?? "";
  const y = Number(/\by="([0-9.]+)"/.exec(seat)?.[1] ?? "0");
  const box = Number(/\bheight="([0-9.]+)"/.exec(seat)?.[1] ?? "0");
  if (box > 0) {
    return y + box >= height - 1;
  }
  const path = /\bd="([^"]*)"/.exec(seat)?.[1] ?? "";
  return path.split(/[^0-9.]+/).some((part) => part !== "" && Number(part) >= height - 1);
}

import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { foeMarkup } from "../src/bilderbuch/foe-draw";
import { areaById } from "../src/game/areas";
import { AREA_MONSTERS, areaMonsters, kindFor, speciesById } from "../src/game/monsters";
import { crownPx, foeFigure } from "../src/ui/foe-figure";

const BOSSES = new Set(["hauptmann-rotfeder", "kaeptn-salzbart", "sturmfried", "koenig-quakbart", "schmiedekoenig-glutbart"]);

describe("Gegnerarten", () => {
  it("gibt jedem der fünf Gebiete sieben Arten und einen Boss", () => {
    expect(AREA_MONSTERS).toHaveLength(5);
    const ids = new Set<string>();
    for (const pack of AREA_MONSTERS) {
      expect(pack.species).toHaveLength(7);
      expect(new Set(pack.species.map((item) => item.id)).size).toBe(7);
      for (const item of pack.species) {
        expect(ids.has(item.id)).toBe(false);
        ids.add(item.id);
      }
      expect(ids.has(pack.boss.id)).toBe(false);
      ids.add(pack.boss.id);
    }
    expect(areaById(1)?.name).toBe("Räuberwald");
    expect(areaById(2)?.name).toBe("Piratenküste");
    expect(areaById(3)?.name).toBe("Windgebirge");
    expect(areaById(4)?.name).toBe("Modder-Moor");
    expect(areaById(5)?.name).toBe("Glutkamm");
  });

  it("bestimmt jede Etappe 1 bis 200 (und rotierte Gebiete) eindeutig und ohne Zufall", () => {
    for (let stage = 1; stage <= 200; stage += 1) {
      const seen = new Set<0 | 1>();
      for (let index = 1; index <= 9; index += 1) {
        const first = kindFor(stage, index);
        const again = kindFor(stage, index);
        expect(first, `${stage}/${index}`).not.toBeNull();
        expect(again).toEqual(first);
        expect(speciesById(first?.kindId ?? "")).not.toBeNull();
        if (first) {
          seen.add(first.variant);
        }
      }
      expect(seen).toEqual(new Set([0, 1]));
    }
    expect(kindFor(61, 1)?.kindId).toBe("moorfrosch");
    expect(kindFor(80, 9)?.kindId).toBe("koenig-quakbart");
    expect(kindFor(81, 1)?.kindId).toBe("funkenfloh");
    expect(kindFor(100, 9)?.kindId).toBe("schmiedekoenig-glutbart");
    expect(kindFor(101, 1)?.kindId).toBe("fellknuff");
    expect(kindFor(501, 1)).toBeNull();
    expect(kindFor(0, 1)).toBeNull();
    expect(kindFor(1, 0)).toBeNull();
    expect(foeFigure(61, 1)).toMatchObject({ kindId: "moorfrosch", color: "#5bc95b", role: "normal" });
    expect(foeFigure(280, 9).color).toBe("#7a4bb8");
  });

  it("setzt die Pfade, den Anführer und den Gebietsboss", () => {
    for (const area of [1, 2, 3, 4, 5]) {
      const pack = areaMonsters(area);
      expect(pack).not.toBeNull();
      if (!pack) {
        return;
      }
      const numberOf = (id: string) => pack.species.findIndex((item) => item.id === id) + 1;
      for (let mission = 0; mission < 20; mission += 1) {
        const stage = (area - 1) * 20 + mission + 1;
        const path = Math.floor(mission / 4) + 1;
        const introduced = path + 2;
        const counts = new Map<number, number>();
        for (let index = 1; index <= 8; index += 1) {
          const kind = kindFor(stage, index);
          const number = numberOf(kind?.kindId ?? "");
          expect(number).toBeGreaterThan(0);
          expect(number).toBeLessThanOrEqual(introduced);
          counts.set(number, (counts.get(number) ?? 0) + 1);
        }
        for (const count of counts.values()) {
          expect(count).toBeLessThanOrEqual(3);
        }
        expect(counts.get(introduced) ?? 0).toBeGreaterThanOrEqual(2);
        const leader = kindFor(stage, 9);
        if (mission === 19) {
          expect(leader).toMatchObject({ kindId: pack.boss.id, role: "boss" });
        } else {
          expect(leader?.role).toBe("leader");
          expect(numberOf(leader?.kindId ?? "")).toBe(introduced);
        }
      }
    }
    expect(kindFor(1, 1)?.kindId).toBe("fellknuff");
    expect(kindFor(2, 1)?.kindId).toBe("fellknuff");
    expect(kindFor(2, 3)?.kindId).toBe("pfeilstrolch");
    expect(kindFor(20, 9)?.role).toBe("boss");
    expect(kindFor(40, 9)?.kindId).toBe("kaeptn-salzbart");
    expect(kindFor(60, 9)?.kindId).toBe("sturmfried");
  });

  it("prüft vorhandene Zeichnungen und bleibt unter 80 KB", () => {
    let drawn = 0;
    for (const pack of AREA_MONSTERS) {
      for (const item of [...pack.species, pack.boss]) {
        const boss = BOSSES.has(item.id);
        const first = foeMarkup(item.id, 0, boss ? "boss" : "normal");
        const second = foeMarkup(item.id, 1, boss ? "boss" : "normal");
        if (first === null && second === null) {
          continue;
        }
        expect(first, item.id).not.toBeNull();
        expect(second, item.id).not.toBeNull();
        if (!first || !second) {
          return;
        }
        drawn += 1;
        expect(validMarkup(first, boss), item.id).toBe(true);
        expect(validMarkup(second, boss), `${item.id} v2`).toBe(true);
        expect(shapeOf(first)).toBe(shapeOf(second));
        expect(fills(first)).not.toEqual(fills(second));
        const leader = foeMarkup(item.id, 0, "leader");
        if (!boss && leader) {
          expect(leader.length).toBeGreaterThan(first.length);
        }
      }
    }
    expect(drawn).toBe(40);
    const root = resolve(import.meta.dirname, "../src");
    const files = ["game/monsters.ts", "bilderbuch/foe-kit.ts", "bilderbuch/foe-draw.ts", "bilderbuch/foe-wald.ts", "bilderbuch/foe-kueste.ts", "bilderbuch/foe-wind.ts", "bilderbuch/foe-moor.ts", "bilderbuch/foe-vulkan.ts"];
    const bytes = files.reduce((sum, file) => sum + statSync(resolve(root, file)).size, 0);
    expect(bytes).toBeLessThanOrEqual(80 * 1024);
  });

  it("setzt die Leiste über die Kronenlinie", () => {
    expect(crownPx(8, "normal")).toBe(94);
    expect(crownPx(8, "leader")).toBe(149.2);
    expect(crownPx(16, "boss")).toBe(280.2);
    const leader = foeFigure(1, 9);
    expect(leader.role).toBe("leader");
    expect(leader.kindId).toBe("pfeilstrolch");
    expect(leader.crownPx ?? 0).toBeGreaterThan(crownPx(14, "leader"));
  });
});

function fills(markup: string): string[] {
  return [...markup.matchAll(/fill="(#[0-9a-fA-F]{3,8})"/g)].map((match) => match[1] ?? "");
}

function shapeOf(markup: string): string {
  return markup.replace(/fill="[^"]*"/g, 'fill="*"').replace(/opacity="[^"]*"/g, "");
}

function validMarkup(markup: string, boss: boolean): boolean {
  if (!markup.startsWith("<svg ") || !markup.endsWith("</svg>")) {
    return false;
  }
  if (markup.includes("<image") || markup.includes("<text") || markup.includes("http")) {
    return false;
  }
  const viewBox = boss ? 'viewBox="0 0 160 220"' : 'viewBox="0 0 120 100"';
  if (!markup.includes(viewBox)) {
    return false;
  }
  if (Buffer.byteLength(markup) > (boss ? 8192 : 4096)) {
    return false;
  }
  const strokes = [...markup.matchAll(/stroke-width="([0-9.]+)"/g)].map((match) => Number(match[1]));
  if (strokes.some((width) => width !== 2.3 && (width < 1.5 || width > 2.3))) {
    return false;
  }
  const allowed = new Set([
    "#7aa35a", "#6c874b", "#8a5a36", "#784e2f", "#d4693a", "#b25a32",
    "#4fb3b0", "#4a948e", "#e8735a", "#c2624b", "#e9d49a", "#c3ad7d",
    "#6fb3e0", "#6394b4", "#f6f2ea", "#cdc5bb", "#d9a441", "#b68838", "#a9a39a", "#91877d",
    "#5cb568", "#3c7a43", "#7a5334", "#5b3b22", "#9bc9bf", "#f29cb6", "#ffd452",
    "#4b8a6e", "#2f624d", "#946842", "#6b472b", "#c7f5a6",
    "#74a846", "#4a732a", "#6d5239", "#4b3523", "#8ad4c4", "#f6a9bf", "#ffe066", "#4f8442",
    "#d95b38", "#a83d20", "#564e59", "#3c353f", "#ff7b29", "#ffb833",
    "#c94a38", "#943222", "#6b616e", "#4a444d", "#ff922b", "#fff3a8",
    "#e06d38", "#b24c22", "#4f5666", "#353a47", "#ff6b2b", "#ffcc40", "#fff5b8",
    "#fff", "#ffffff", "#f3907e", "#3a2416", "#2a2118",
  ]);
  for (const color of fills(markup)) {
    if (!allowed.has(color.toLowerCase())) {
      return false;
    }
  }
  const tagged = markup.match(/<[^>]+>/g) ?? [];
  for (const tag of tagged) {
    if (tag.includes("stroke=") && !tag.includes('vector-effect="non-scaling-stroke"')) {
      return false;
    }
    if (tag.includes("stroke=") && !tag.includes(`stroke="#3a2416"`) && !tag.includes("stroke='#3a2416'")) {
      return false;
    }
  }
  return true;
}

describe("Modulgrenzen", () => {
  it("importiert aus den Daten keine Oberfläche", () => {
    const source = readFileSync(resolve(import.meta.dirname, "../src/game/monsters.ts"), "utf8");
    expect(source.includes("bilderbuch")).toBe(false);
    expect(source.includes("mission-screen")).toBe(false);
  });
});

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { FAMILY_IDS } from "../src/engine";
import { createSparks, paintLevelUp, sparkColors } from "../src/bilderbuch/levelup";
import {
  LEVEL_UP_MS,
  PEOPLE,
  artStage,
  formatTenths,
  gearTier,
  heldPose,
  personColor,
  readProbe,
} from "../src/bilderbuch/model";
import { pointsLabel } from "../src/ui/capture";
import { palette, personCape } from "../src/ui/theme";

const ART = resolve(import.meta.dirname, "../public/art/bilderbuch");

describe("Ausrüstung", () => {
  it("ordnet Level auf die vier Stufen", () => {
    expect(gearTier(1)).toBe(1);
    expect(gearTier(9)).toBe(1);
    expect(gearTier(10)).toBe(2);
    expect(gearTier(24)).toBe(2);
    expect(gearTier(25)).toBe(3);
    expect(gearTier(39)).toBe(3);
    expect(gearTier(40)).toBe(4);
    expect(gearTier(80)).toBe(4);
    expect(artStage(1)).toBe(1);
    expect(artStage(2)).toBe(2);
    expect(artStage(3)).toBe(3);
    expect(artStage(4)).toBe(4);
    expect(heldPose("frisch")).toBe("frisch");
    expect(heldPose("muede")).toBe("frisch");
    expect(heldPose("ruht")).toBe("ruht");
  });

  it("nimmt die Personenfarbe aus theme.ts", () => {
    expect(PEOPLE).toEqual([...FAMILY_IDS]);
    expect(personColor("Held1")).toBe(palette.sun);
    expect(personColor("Held2")).toBe(palette.berry);
    expect(personColor("Held3")).toBe(palette.sky);
    expect(personColor("Held4")).toBe(palette.plum);
    expect(personCape.Held1).toBe(personColor("Held1"));
    const css = readFileSync(resolve(import.meta.dirname, "../src/bilderbuch/bilderbuch.css"), "utf8");
    expect(css).toContain("color-mix(in srgb, var(--haar) 78%, #3a2416)");
    expect(css).toContain("color-mix(in srgb, var(--oberteil) 78%, #3a2416)");
    expect(css).toContain("animation: doll-idle 1.6s ease-in-out infinite");
    expect(css).toContain("transform-origin: center bottom");
    expect(css).toContain("scale(1.02, 0.97)");
    expect(css).not.toContain("translateY(-2px)");
    expect(css).toContain("saturate(0.75)");
    const painted = css.slice(css.indexOf(".hero-mini {"), css.indexOf(".look-bilderbuch.tone-Held1"));
    expect(painted).toContain("--haut: #f6d2b4");
    expect(painted).toContain("--kontur: #3a2416");
    expect(css).not.toMatch(/data-state="ruht"[^}]*saturate/);
    expect(css).toContain("prefers-reduced-motion: reduce");
    expect(css).toContain(".zzz");
    expect(css).not.toContain("translate(0, 14px)");
    expect(css).not.toContain("scale(0.96, 0.92)");
    expect(css).not.toContain("rotate(-5deg)");
    expect(css).not.toContain("umhang.webp");
    for (const person of PEOPLE) {
      expect(css.toUpperCase()).toContain(personColor(person).toUpperCase());
    }
  });

  it("schreibt Zehntel-XP wie die Bestenliste", () => {
    for (const tenths of [0, 20, 42, 80, 180, 900, 4000]) {
      expect(formatTenths(tenths)).toBe(pointsLabel(tenths));
    }
  });

  it("liest die Probe-Adresse, leeres t ist keine Mitte", () => {
    const fresh = readProbe("");
    expect(fresh).toMatchObject({ person: "Held1", level: 3, tier: 1, stage: 1, state: "frisch", frozen: null });
    expect(readProbe("?level=15&person=Held3").stage).toBe(2);
    expect(readProbe("?level=30&person=Held4&state=ruht").stage).toBe(3);
    expect(readProbe("?level=30&person=Held4&state=ruht").state).toBe("ruht");
    expect(readProbe("?level=40&person=Held2&state=frisch")).toMatchObject({
      person: "Held2",
      level: 40,
      tier: 4,
      stage: 4,
    });
    expect(readProbe("?fx=levelup").frozen).toBeNull();
    expect(readProbe("?fx=levelup&t=").frozen).toBeNull();
    expect(readProbe("?fx=levelup&t=nope").frozen).toBeNull();
    expect(readProbe("?fx=levelup&t=0.5").frozen).toBe(0.5);
    expect(readProbe("?view=board").view).toBe("board");
    expect(readProbe("?view=frisuren").view).toBe("frisuren");
    expect(readProbe("?state=muede").state).toBe("muede");
    expect(readProbe("?state=ruht").state).toBe("ruht");
    expect(LEVEL_UP_MS).toBe(1200);
  });
});

describe("Level-up", () => {
  it("malt bei reduzierter Bewegung nur den Schein", () => {
    const sparks = createSparks();
    expect(sparks.length).toBeGreaterThan(8);
    for (const spark of sparks) {
      expect(sparkColors()).toContain(spark.color);
    }
    let arcs = 0;
    let fills = 0;
    const ctx = {
      clearRect() {},
      createRadialGradient() {
        return { addColorStop() {} };
      },
      fillRect() {
        fills += 1;
      },
      save() {},
      restore() {},
      beginPath() {},
      arc() {
        arcs += 1;
      },
      fill() {},
      set fillStyle(_value: string) {},
      set globalAlpha(_value: number) {},
    } as unknown as CanvasRenderingContext2D;
    paintLevelUp(ctx, 200, 320, 0.5, sparks, true);
    expect(fills).toBe(1);
    expect(arcs).toBe(0);
    paintLevelUp(ctx, 200, 320, 0.5, sparks, false);
    expect(arcs).toBe(sparks.length);
    paintLevelUp(ctx, 200, 320, 0, sparks, false);
    expect(arcs).toBe(sparks.length);
  });
});

describe("Bilderbuch-Dateien", () => {
  it("enthalten keine toten Raster-WebPs mehr im Precache", () => {
    expect(existsSync(ART)).toBe(false);
    const vite = readFileSync(resolve(import.meta.dirname, "../vite.config.ts"), "utf8");
    expect(vite).not.toContain('"bilderbuch"');
  });

  it("hängt die Probe nicht an das Erstladen", () => {
    const main = readFileSync(resolve(import.meta.dirname, "../src/main.tsx"), "utf8");
    const hero = readFileSync(resolve(import.meta.dirname, "../src/ui/Hero.tsx"), "utf8");
    expect(main).not.toContain("bilderbuch");
    expect(hero).toContain('CHOSEN_LOOK = "bilderbuch"');
    expect(hero).not.toContain("stilproben");
    const vite = readFileSync(resolve(import.meta.dirname, "../vite.config.ts"), "utf8");
    expect(vite).toContain('bilderbuch: join(__dirname, "bilderbuch.html")');
    expect(vite).toContain('bausteine: join(__dirname, "bausteine.html")');
    expect(vite).toContain('mode === "probe"');
    expect(vite).toContain('outDir: mode === "probe" ? "dist-probe" : "dist"');
    const scripts = readFileSync(resolve(import.meta.dirname, "../package.json"), "utf8");
    expect(scripts).toContain('"build": "vite build"');
    expect(scripts).toContain('"build:probe": "vite build --mode probe"');
    expect(scripts).not.toContain("vite.bilderbuch.config.ts");
  });
});

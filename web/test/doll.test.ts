import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { CC, EC, HC, PERSON_LOOK, dollVars, sampleLook } from "../src/bilderbuch/colors";
import { dollMarkup } from "../src/bilderbuch/doll";
import { dollMarks } from "../src/bilderbuch/doll-probe";
import { dollMarks as releaseMarks } from "../src/bilderbuch/doll-probe-empty";
import { Portrait } from "../src/bilderbuch/figure";
import { heldHtml, portraitAvatar, portraitWhoHtml, restMarkHtml, sceneHtml } from "../src/bilderbuch/figure-model";
import { PEOPLE } from "../src/bilderbuch/model";
import { augen } from "../src/bilderbuch/parts/augen";
import { haarVorne } from "../src/bilderbuch/parts/haar-vorne";
import { oberteil } from "../src/bilderbuch/parts/oberteil";
import { hairCells } from "../src/bilderbuch/screen-model";

const PARTS = resolve(import.meta.dirname, "../src/bilderbuch/parts");

describe("Schichtfigur", () => {
  it("setzt Farbvariablen und lässt Waffe und Umhang weg", () => {
    for (const sex of ["m", "w"] as const) {
      for (const hair of [0, 1, 2, 3, 4] as const) {
        const look = sampleLook(sex, hair);
        const markup = dollMarkup({ look, id: `snap-${sex}${hair}`, label: `${sex} ${hair}` });
        expect(markup).toContain('fill="var(--haar)"');
        expect(markup).toContain('fill="var(--oberteil)"');
        expect(markup).toContain('fill="var(--augen)"');
        expect(markup).toContain('data-layer="schatten"');
        expect(markup).toContain('data-layer="haarHinten"');
        expect(markup).toContain('data-layer="schuhe"');
        expect(markup).toContain('data-layer="hose"');
        expect(markup).toContain('data-layer="arme"');
        expect(markup).toContain('data-layer="oberteil"');
        expect(markup).toContain('data-layer="hals"');
        expect(markup).toContain('data-layer="kopf"');
        expect(markup).toContain('data-layer="augen"');
        expect(markup).toContain('data-layer="haarVorne"');
        expect(markup).not.toContain("data-slot");
        expect(markup).not.toContain("bogen");
        expect(markup).not.toContain("umhang");
        expect(markup).not.toContain("waffe");
        expect(markup).toMatchSnapshot(`${sex}-${hair}`);
      }
    }
  });

  it("nimmt die festen Personen und die Schlitz-API", () => {
    expect(PERSON_LOOK.Held1.sex).toBe("m");
    expect(PERSON_LOOK.Held3.sex).toBe("m");
    expect(PERSON_LOOK.Held4.sex).toBe("m");
    expect(PERSON_LOOK.Held2.sex).toBe("w");
    expect(PERSON_LOOK.Held1.hairColor).toBe(HC[0]);
    expect(PERSON_LOOK.Held2.top).toBe(CC[7]);
    expect(PERSON_LOOK.Held3.eye).toBe(EC[1]);
    expect(CC).toHaveLength(8);
    expect(HC).toHaveLength(6);
    expect(EC).toHaveLength(5);
    const held1 = heldHtml("Held1", "frisch");
    const held2 = heldHtml("Held2", "ruht");
    expect(held1).toContain('aria-label="Held1, frisch"');
    expect(held2).toContain('aria-label="Held2, ruht"');
    expect(held1).toContain('fill="var(--augen)"');
    expect(held2).not.toContain('fill="var(--augen)"');
    expect(held2).toContain("M68,124 Q77,112 86,124");
    expect(heldHtml("Held1", "ruht")).toContain("M68,124 Q77,112 86,124");
    expect(heldHtml("Held2", "frisch")).toContain("M68,117");
    expect(restMarkHtml()).toContain('class="zzz"');
    const marks = zMarks(restMarkHtml());
    expect(marks).toEqual([
      "M4 26 H24 L4 40 H24",
      "M28 16 H44 L28 28 H44",
      "M48 6 H60 L48 16 H60",
    ]);
    for (const path of marks) {
      const point = zPoints(path);
      expect(point.start.y).toBeLessThan(point.bottom.y);
      expect(point.topRight.x).toBeGreaterThan(point.start.x);
      expect(point.bottom.y).toBeGreaterThan(point.topRight.y);
      expect(point.bottom.x).toBeLessThan(point.topRight.x);
    }
    expect(held1).not.toBe(held2);
    const avatar = portraitAvatar("Held4");
    expect(avatar.frame).toBe("who");
    expect(avatar.html).toContain('viewBox="-8 -18 216 230"');
    expect(avatar.html).not.toContain('viewBox="0 0 200 300"');
    expect(portraitWhoHtml("Held4")).toContain('aria-hidden="true"');
    const portrait = Portrait({ person: "Held4", level: 1 }) as unknown as {
      props: {
        "data-frame": string;
        children: { props: { dangerouslySetInnerHTML: { __html: string } } };
      };
    };
    expect(portrait.props["data-frame"]).toBe("who");
    expect(portrait.props.children.props.dangerouslySetInnerHTML.__html).toContain('viewBox="-8 -18 216 230"');
    expect(dollVars(PERSON_LOOK.Held1)["--haar"]).toBe(HC[0]);
    const armed = dollMarkup({
      look: PERSON_LOOK.Held1,
      id: "slot",
      label: 'A & "B" <C>',
      happy: true,
      slots: { ruestung: "<path/>", waffe: "<path/>", umhang: "<path/>" },
    });
    expect(armed).toContain('data-slot="ruestung"');
    expect(armed).toContain('data-slot="waffe"');
    expect(armed).toContain('data-slot="umhang"');
    expect(armed).toContain('aria-label="A &amp; &quot;B&quot; &lt;C>"');
    expect(armed).not.toContain('fill="var(--augen)"');
    expect(dollMarkup({ look: PERSON_LOOK.Held1, id: "!!!", label: "" })).toContain('id="doll-tc"');
    expect(dollMarkup({ look: PERSON_LOOK.Held1, id: "leer", label: "x", slots: { waffe: "" } })).not.toContain("data-slot");
    const layered = dollMarkup({
      look: PERSON_LOOK.Held1,
      id: "ebenen",
      label: "Held1",
      slots: {
        umhang: `<rect data-mark="umhang"/>`,
        schuhe: `<rect data-mark="schuhe"/>`,
        beine: `<rect data-mark="beine"/>`,
        ruestung: `<rect data-mark="ruestung"/>`,
        nebenhand: `<rect data-mark="nebenhand"/>`,
        handschuhe: `<rect data-mark="handschuhe"/>`,
        waffe: `<rect data-mark="waffe"/>`,
      },
    });
    expect(layered.indexOf('data-slot="umhang"')).toBeLessThan(layered.indexOf('data-layer="haarHinten"'));
    expect(layered.indexOf('data-layer="hose"')).toBeLessThan(layered.indexOf('data-slot="beine"'));
    expect(layered.indexOf('data-slot="beine"')).toBeLessThan(layered.indexOf('data-slot="schuhe"'));
    expect(layered.indexOf('data-slot="waffe"')).toBeLessThan(layered.indexOf('data-slot="handschuhe"'));
    expect(layered.indexOf('data-slot="handschuhe"')).toBeLessThan(layered.indexOf('data-layer="hals"'));
    let slotAt = -1;
    for (const name of ["umhang", "beine", "schuhe", "ruestung", "nebenhand", "waffe", "handschuhe"]) {
      const at = layered.indexOf(`data-slot="${name}"`);
      expect(at).toBeGreaterThan(slotAt);
      slotAt = at;
      expect(layered).toContain(`data-mark="${name}"`);
    }
    expect(layered).toContain('<g data-anchor="waffe-hinten" transform="translate(142 217)"></g>');
    expect(layered.indexOf('data-anchor="waffe-hinten"')).toBeGreaterThan(layered.indexOf('data-slot="waffe"'));
    expect(layered).not.toContain("amulett");
    expect(releaseMarks()).toBeUndefined();
    const host = globalThis as { __dollMarks?: boolean };
    expect(dollMarks()).toBeUndefined();
    host.__dollMarks = true;
    const flagged = dollMarks();
    expect(flagged?.nebenhand).toContain('data-mark="nebenhand"');
    expect(flagged?.waffe).toContain('data-mark="waffe"');
    delete host.__dollMarks;
    expect(augen("w", false)).toContain("M68,117");
    expect(augen("m", false)).not.toContain("M68,117");
    expect(oberteil("w", "w").includes("M60,214")).toBe(true);
    expect(oberteil("m", "m").includes("M65,206")).toBe(true);
    for (const person of PEOPLE) {
      expect(heldHtml(person, "muede")).toContain(`aria-label="${person}, müde"`);
    }
    expect(hairCells()).toHaveLength(10);
    expect(sceneHtml()).toContain('viewBox="0 0 412 520"');
    expect(sceneHtml()).toContain('preserveAspectRatio="xMidYMax meet"');
    expect(sceneHtml()).toContain("M30,360");
    expect(sceneHtml()).toContain('stroke="#f0e2c8"');
    expect(sceneHtml()).not.toContain("#8fd6f6");
    expect(sceneHtml()).not.toContain("#7cc44e");
    expect(sceneHtml()).not.toContain("#6fbf4a");
    expect(Buffer.byteLength(sceneHtml())).toBeLessThan(20 * 1024);
  });

  it("bleibt unter den Größengrenzen", () => {
    let parts = 0;
    for (const name of readdirSync(PARTS)) {
      if (!name.endsWith(".ts")) {
        continue;
      }
      const bytes = readFileSync(resolve(PARTS, name)).byteLength;
      expect(bytes, name).toBeLessThan(name === "szene.ts" ? 20 * 1024 : 4 * 1024);
      if (name !== "szene.ts") {
        parts += bytes;
      }
    }
    expect(parts).toBeLessThan(60 * 1024);
    for (const sex of ["m", "w"] as const) {
      for (const hair of [0, 1, 2, 3, 4] as const) {
        expect(Buffer.byteLength(haarVorne(sex, hair, "n"))).toBeLessThan(4 * 1024);
      }
    }
    expect(Buffer.byteLength(dollMarkup({ look: PERSON_LOOK.Held2, id: "groesse", label: "Held2" }))).toBeLessThan(60 * 1024);
  });
});

function zMarks(svg: string): string[] {
  return [...svg.matchAll(/<path d="([^"]+)"/g)].map((match) => match[1] ?? "");
}

function zPoints(path: string): {
  start: { x: number; y: number };
  topRight: { x: number; y: number };
  bottom: { x: number; y: number };
} {
  const token = path.split(/\s+/);
  const start = { x: Number(token[0]?.slice(1)), y: Number(token[1]) };
  const topRight = { x: Number(token[2]?.slice(1)), y: start.y };
  const bottom = { x: Number(token[3]?.slice(1)), y: Number(token[4]) };
  return { start, topRight, bottom };
}

import { describe, expect, it } from "vitest";
import { foeMarkup } from "../src/bilderbuch/foe-draw";
import { markupPeakY } from "../src/bilderbuch/foe-kit";
import { AREA_MONSTERS, type FoeRole } from "../src/game/monsters";
import { figureCrown } from "../src/ui/foe-figure";

const BOSSES = new Set(["hauptmann-rotfeder", "kaeptn-salzbart", "sturmfried", "koenig-quakbart", "schmiedekoenig-glutbart"]);
const GAP = 0.6;

type Pt = { x: number; y: number };
type Mat = { a: number; b: number; c: number; d: number; e: number; f: number };
type Shape = { samples: Pt[]; polygon: Pt[] | null };
type Part = { name: string; shapes: Shape[] };
type Frame = { m: Mat; part: Part | null; body: boolean; skip: boolean };

const ID: Mat = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

describe("Zusammensetzung", () => {
  it("lässt jedes Teil den Körper berühren, in beiden Varianten", () => {
    const failures: string[] = [];
    for (const pack of AREA_MONSTERS) {
      for (const item of [...pack.species, pack.boss]) {
        const role: FoeRole = BOSSES.has(item.id) ? "boss" : "leader";
        for (const variant of [0, 1] as const) {
          const html = foeMarkup(item.id, variant, role);
          expect(html, item.id).not.toBeNull();
          if (!html) {
            continue;
          }
          failures.push(...looseParts(item.id, variant, html));
        }
      }
    }
    expect(failures, failures.join("\n")).toEqual([]);
  });

  it("hält die Leiste mindestens 8 px über der echten Oberkante", () => {
    for (const pack of AREA_MONSTERS) {
      for (const item of [...pack.species, pack.boss]) {
        const boss = BOSSES.has(item.id);
        const roles: FoeRole[] = boss ? ["normal", "boss"] : ["normal", "leader"];
        for (const role of roles) {
          for (const variant of [0, 1] as const) {
            const html = foeMarkup(item.id, variant, role);
            expect(html, item.id).not.toBeNull();
            if (!html) {
              continue;
            }
            const drawn = samplePeak(html);
            const parsed = markupPeakY(html);
            expect(Math.abs(drawn - parsed), `${item.id} ${role}`).toBeLessThan(0.45);
            const air = airPx(drawn, role, figureCrown(html, role));
            expect(air, `${item.id} ${role} v${variant}`).toBeGreaterThanOrEqual(8);
          }
        }
      }
    }
  });
});

function airPx(peak: number, role: FoeRole, bar: number): number {
  const boss = role === "boss";
  const vb = boss ? 220 : 100;
  const scale = boss ? 300 / 220 : role === "leader" ? 1.6 : 1;
  return bar + 6 - (vb - peak) * scale;
}

function looseParts(id: string, variant: number, html: string): string[] {
  const { bodies, parts, untagged } = collect(html);
  const failures: string[] = [];
  for (const tag of untagged) {
    failures.push(`${id} v${variant} ohne Zuordnung: ${tag.slice(0, 80)}`);
  }
  if (bodies.length === 0) {
    failures.push(`${id} v${variant} ohne Körper`);
    return failures;
  }
  const anchored: Shape[] = [];
  const pending = bodies.map((shape) => ({ name: "körper", shapes: [shape] }));
  anchored.push(pending.shift()?.shapes[0] as Shape);
  let grew = true;
  while (grew) {
    grew = false;
    for (let i = 0; i < pending.length; i += 1) {
      const piece = pending[i];
      if (piece && gapOf(piece.shapes, anchored) <= GAP) {
        anchored.push(...piece.shapes);
        pending.splice(i, 1);
        grew = true;
        i -= 1;
      }
    }
  }
  if (pending.length > 0) {
    failures.push(`${id} v${variant} körper getrennt`);
  }
  const waiting = parts.slice();
  grew = true;
  while (grew) {
    grew = false;
    for (let i = 0; i < waiting.length; i += 1) {
      const piece = waiting[i];
      if (piece && gapOf(piece.shapes, anchored) <= GAP) {
        anchored.push(...piece.shapes);
        waiting.splice(i, 1);
        grew = true;
        i -= 1;
      }
    }
  }
  for (const piece of waiting) {
    const gap = gapOf(piece.shapes, anchored);
    failures.push(`${id} v${variant} ${piece.name} Lücke ${gap.toFixed(1)}`);
  }
  return failures;
}

function gapOf(shapes: Shape[], anchored: Shape[]): number {
  let best = Number.POSITIVE_INFINITY;
  for (const shape of shapes) {
    for (const other of anchored) {
      if (covers(shape, other) || covers(other, shape)) {
        return 0;
      }
      best = Math.min(best, polyDistance(shape.samples, other.samples));
    }
  }
  return best;
}

function covers(shape: Shape, other: Shape): boolean {
  if (!shape.polygon) {
    return false;
  }
  return other.samples.some((pt) => inside(shape.polygon as Pt[], pt));
}

function collect(html: string): { bodies: Shape[]; parts: Part[]; untagged: string[]; all: Shape[] } {
  const bodies: Shape[] = [];
  const parts: Part[] = [];
  const untagged: string[] = [];
  const all: Shape[] = [];
  const stack: Frame[] = [{ m: ID, part: null, body: false, skip: false }];
  for (const tag of html.match(/<[^>]+>/g) ?? []) {
    if (tag.startsWith("</g")) {
      if (stack.length > 1) {
        stack.pop();
      }
      continue;
    }
    const attr = Object.fromEntries([...tag.matchAll(/([\w:-]+)="([^"]*)"/g)].map((item) => [item[1], item[2]]));
    const parent = stack[stack.length - 1] ?? { m: ID, part: null, body: false, skip: false };
    const local = attr.transform ? times(parent.m, parseTransform(attr.transform)) : parent.m;
    const skip = parent.skip || attr["data-skip"] === "1";
    if (tag.startsWith("<g")) {
      const part = attr["data-part"] ? { name: attr["data-part"], shapes: [] } : parent.part;
      if (attr["data-part"] && part) {
        parts.push(part);
      }
      stack.push({ m: local, part, body: parent.body || attr["data-body"] === "1", skip });
      continue;
    }
    if (!attr.d && !attr.cx && !attr.width) {
      continue;
    }
    const shape = shapeOf(attr, local);
    all.push(shape);
    if (skip) {
      continue;
    }
    if (attr["data-part"]) {
      parts.push({ name: attr["data-part"], shapes: [shape] });
    } else if (attr["data-body"] === "1" || (parent.body && !parent.part)) {
      bodies.push(shape);
    } else if (parent.part) {
      parent.part.shapes.push(shape);
    } else {
      untagged.push(tag);
    }
  }
  return { bodies, parts, untagged, all };
}

function shapeOf(attr: Record<string, string>, m: Mat): Shape {
  const filled = attr.fill !== "none";
  if (attr.d) {
    const walked = walkPath(attr.d, m);
    return { samples: walked.samples, polygon: filled && walked.closed ? walked.samples : null };
  }
  if (attr.cx && (attr.r || attr.ry)) {
    const rx = Number(attr.r ?? attr.rx);
    const ry = Number(attr.r ?? attr.ry);
    const cx = Number(attr.cx);
    const cy = Number(attr.cy);
    const samples: Pt[] = [];
    for (let step = 0; step < 36; step += 1) {
      const t = (step / 36) * Math.PI * 2;
      samples.push(apply(m, cx + rx * Math.cos(t), cy + ry * Math.sin(t)));
    }
    const first = samples[0];
    if (first) {
      samples.push(first);
    }
    return { samples, polygon: filled ? samples : null };
  }
  const x = Number(attr.x ?? "0");
  const y = Number(attr.y ?? "0");
  const w = Number(attr.width ?? "0");
  const h = Number(attr.height ?? "0");
  const samples = [apply(m, x, y), apply(m, x + w, y), apply(m, x + w, y + h), apply(m, x, y + h), apply(m, x, y)];
  return { samples, polygon: filled ? samples : null };
}

function walkPath(d: string, m: Mat): { samples: Pt[]; closed: boolean } {
  const samples: Pt[] = [];
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  let cmd = "";
  let closed = false;
  const tok = d.match(/[MLHVCSQTAZmlhvcsqtaz]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  let i = 0;
  const num = () => Number(tok[i++] ?? "0");
  const add = (px: number, py: number) => samples.push(apply(m, px, py));
  while (i < tok.length) {
    const item = tok[i] ?? "";
    if (/^[A-Za-z]$/.test(item)) {
      cmd = item;
      i += 1;
    }
    if (cmd === "M" || cmd === "L") {
      x = num();
      y = num();
      if (cmd === "M") {
        sx = x;
        sy = y;
        cmd = "L";
      }
      add(x, y);
    } else if (cmd === "H") {
      x = num();
      add(x, y);
    } else if (cmd === "V") {
      y = num();
      add(x, y);
    } else if (cmd === "C") {
      const x1 = num();
      const y1 = num();
      const x2 = num();
      const y2 = num();
      const x3 = num();
      const y3 = num();
      for (let step = 1; step <= 16; step += 1) {
        const t = step / 16;
        const u = 1 - t;
        add(
          u * u * u * x + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3,
          u * u * u * y + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3,
        );
      }
      x = x3;
      y = y3;
    } else if (cmd === "Q") {
      const x1 = num();
      const y1 = num();
      const x2 = num();
      const y2 = num();
      for (let step = 1; step <= 16; step += 1) {
        const t = step / 16;
        const u = 1 - t;
        add(u * u * x + 2 * u * t * x1 + t * t * x2, u * u * y + 2 * u * t * y1 + t * t * y2);
      }
      x = x2;
      y = y2;
    } else if (cmd === "Z" || cmd === "z") {
      closed = true;
      x = sx;
      y = sy;
      add(x, y);
    } else {
      break;
    }
  }
  return { samples, closed };
}

function samplePeak(html: string): number {
  const { all } = collect(html);
  let min = Number.POSITIVE_INFINITY;
  for (const shape of all) {
    for (const pt of shape.samples) {
      min = Math.min(min, pt.y);
    }
  }
  return min;
}

function inside(poly: Pt[], pt: Pt): boolean {
  let hits = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const a = poly[i];
    const b = poly[j];
    if (!a || !b) {
      continue;
    }
    if ((a.y > pt.y) !== (b.y > pt.y) && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) {
      hits = !hits;
    }
  }
  return hits;
}

function repeat(pts: Pt[]): Pt[] {
  const pt = pts[0];
  return pt ? [pt, pt] : [];
}

function polyDistance(a: Pt[], b: Pt[]): number {
  let best = Number.POSITIVE_INFINITY;
  if (a.length === 0 || b.length === 0) {
    return best;
  }
  const left = a.length > 1 ? a : repeat(a);
  const right = b.length > 1 ? b : repeat(b);
  for (let i = 0; i < left.length - 1; i += 1) {
    for (let j = 0; j < right.length - 1; j += 1) {
      const p = left[i];
      const q = left[i + 1];
      const r = right[j];
      const s = right[j + 1];
      if (!p || !q || !r || !s) {
        continue;
      }
      best = Math.min(best, segDistance(p, q, r, s));
      if (best <= GAP) {
        return best;
      }
    }
  }
  return best;
}

function segDistance(a: Pt, b: Pt, c: Pt, d: Pt): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const cdx = d.x - c.x;
  const cdy = d.y - c.y;
  const denom = abx * cdy - aby * cdx;
  if (Math.abs(denom) > 1e-8) {
    const t = ((c.x - a.x) * cdy - (c.y - a.y) * cdx) / denom;
    const u = ((c.x - a.x) * aby - (c.y - a.y) * abx) / denom;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
      return 0;
    }
  }
  return Math.min(pointSeg(a, c, d), pointSeg(b, c, d), pointSeg(c, a, b), pointSeg(d, a, b));
}

function pointSeg(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len));
  const x = a.x + t * dx - p.x;
  const y = a.y + t * dy - p.y;
  return Math.hypot(x, y);
}

function times(p: Mat, q: Mat): Mat {
  return {
    a: p.a * q.a + p.c * q.b,
    b: p.b * q.a + p.d * q.b,
    c: p.a * q.c + p.c * q.d,
    d: p.b * q.c + p.d * q.d,
    e: p.a * q.e + p.c * q.f + p.e,
    f: p.b * q.e + p.d * q.f + p.f,
  };
}

function apply(m: Mat, x: number, y: number): Pt {
  return { x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f };
}

function parseTransform(raw: string): Mat {
  let m = ID;
  for (const match of raw.matchAll(/(rotate|translate|scale)\(([^)]*)\)/g)) {
    const n = match[2]?.split(/[\s,]+/).map(Number) ?? [];
    if (match[1] === "translate") {
      m = times(m, { a: 1, b: 0, c: 0, d: 1, e: n[0] ?? 0, f: n[1] ?? 0 });
    } else if (match[1] === "scale") {
      m = times(m, { a: n[0] ?? 1, b: 0, c: 0, d: n[1] ?? n[0] ?? 1, e: 0, f: 0 });
    } else {
      const rad = ((n[0] ?? 0) * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const cx = n[1] ?? 0;
      const cy = n[2] ?? 0;
      m = times(m, { a: cos, b: sin, c: -sin, d: cos, e: cx - cos * cx + sin * cy, f: cy - sin * cx - cos * cy });
    }
  }
  return m;
}

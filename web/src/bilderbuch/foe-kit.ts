/** Gemeinsame Striche. Jede Linie bleibt auf dem Schirm 2,3 px, Innenlinien 1,6 px. */

export const INK = "#3a2416";
export const WHITE = "#fff";
export const CHEEK = "#f3907e";
export const GROUND = "#2a2118";

const OUT = `stroke="${INK}" stroke-width="2.3" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"`;
const THIN = `stroke="${INK}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"`;

export function paint(color: string): string {
  return `fill="${color}" ${OUT}`;
}

export function line(): string {
  return `fill="none" ${OUT}`;
}

export function hair(): string {
  return `fill="none" ${THIN}`;
}

export function groundShadow(cx = 60, cy = 95): string {
  return `<ellipse data-skip="1" class="slime-body" cx="${cx}" cy="${cy}" rx="40" ry="4" fill="${GROUND}" opacity="0.25"/>`;
}

export function eye(x: number, y: number, r = 4.4): string {
  const hx = (x + r * 0.32).toFixed(1);
  const hy = (y - r * 0.35).toFixed(1);
  const hr = (r * 0.32).toFixed(1);
  return `<g data-skip="1" class="foe-eye"><circle cx="${x}" cy="${y}" r="${r}" fill="${INK}"/><circle cx="${hx}" cy="${hy}" r="${hr}" fill="${WHITE}"/></g>`;
}

export function cheek(x: number, y: number): string {
  return `<ellipse data-skip="1" cx="${x}" cy="${y}" rx="5" ry="3" fill="${CHEEK}" opacity="0.8"/>`;
}

export function wrap(inner: string, viewBox: string): string {
  return `<svg class="slime" viewBox="${viewBox}" preserveAspectRatio="xMidYMax meet" aria-hidden="true">${inner}</svg>`;
}

/** Höchster Punkt der Anführerkrone. Nichts in der Krone liegt darüber. */
export function crownTip(top: number): number {
  return Math.max(2, top - Math.min(11, Math.max(6, top - 2)));
}

export function on(slot: string, attrs: string): string {
  return slot === "body" ? `data-body="1" ${attrs}` : `data-part="${slot}" ${attrs}`;
}

export function crownMarkup(crown: "blaetter" | "muschel" | "feder" | "seerose" | "flamme", cx: number, top: number): string {
  const tip = crownTip(top);
  const base = top + 8;
  const mid = Math.round(((tip + base) / 2) * 10) / 10;
  if (crown === "flamme") {
    return (
      `<g data-part="krone">` +
      `<path d="M${cx - 3} ${base} C${cx - 12} ${base - 1} ${cx - 13} ${mid} ${cx - 8} ${tip + 3} C${cx - 4} ${mid} ${cx - 2} ${base - 3} ${cx - 3} ${base} Z" ${paint("#ff7b29")}/>` +
      `<path d="M${cx + 3} ${base} C${cx + 12} ${base - 1} ${cx + 13} ${mid} ${cx + 8} ${tip + 3} C${cx + 4} ${mid} ${cx + 2} ${base - 3} ${cx + 3} ${base} Z" ${paint("#ff7b29")}/>` +
      `<path d="M${cx} ${tip} C${cx - 7} ${mid} ${cx - 7} ${base - 2} ${cx} ${base} C${cx + 7} ${base - 2} ${cx + 7} ${mid} ${cx} ${tip} Z" ${paint("#ffb833")}/>` +
      `<circle cx="${cx}" cy="${base - 2}" r="2.6" ${paint("#ffe066")}/></g>`
    );
  }
  if (crown === "blaetter") {
    return (
      `<g data-part="krone">` +
      `<path d="M${cx - 3} ${base} C${cx - 14} ${base - 1} ${cx - 16} ${mid} ${cx - 9} ${tip + 3} C${cx - 5} ${mid} ${cx - 3} ${base - 3} ${cx - 3} ${base} Z" ${paint("#6c874b")}/>` +
      `<path d="M${cx + 3} ${base} C${cx + 14} ${base - 1} ${cx + 16} ${mid} ${cx + 9} ${tip + 3} C${cx + 5} ${mid} ${cx + 3} ${base - 3} ${cx + 3} ${base} Z" ${paint("#6c874b")}/>` +
      `<path d="M${cx} ${tip} C${cx - 8} ${tip + 7} ${cx - 10} ${base - 2} ${cx} ${base} C${cx + 10} ${base - 2} ${cx + 8} ${tip + 7} ${cx} ${tip} Z" ${paint("#7aa35a")}/>` +
      `<circle cx="${cx}" cy="${base - 2}" r="2.8" ${paint("#d4693a")}/>` +
      `<path d="M${cx} ${base - 4} L${cx} ${tip + 3}" ${hair()}/></g>`
    );
  }
  if (crown === "muschel") {
    return (
      `<g data-part="krone">` +
      `<path d="M${cx} ${tip} L${cx - 11} ${base} Q${cx} ${base - 4} ${cx + 11} ${base} Z" ${paint("#e9d49a")}/>` +
      `<path d="M${cx - 5} ${base - 1} L${cx - 4} ${tip + 4} M${cx + 5} ${base - 1} L${cx + 4} ${tip + 4} M${cx} ${base - 2} L${cx} ${tip + 3}" ${hair()}/>` +
      `<circle cx="${cx}" cy="${base - 2}" r="3" ${paint("#e8735a")}/></g>`
    );
  }
  if (crown === "seerose") {
    return (
      `<g data-part="krone">` +
      `<ellipse cx="${cx}" cy="${base - 2}" rx="12" ry="4" ${paint("#4f8442")}/>` +
      `<path d="M${cx - 2} ${base - 1} C${cx - 12} ${base - 2} ${cx - 13} ${mid - 1} ${cx - 8} ${tip + 2} C${cx - 4} ${mid - 2} ${cx - 2} ${base - 4} ${cx - 2} ${base - 1} Z" ${paint("#f29cb6")}/>` +
      `<path d="M${cx + 2} ${base - 1} C${cx + 12} ${base - 2} ${cx + 13} ${mid - 1} ${cx + 8} ${tip + 2} C${cx + 4} ${mid - 2} ${cx + 2} ${base - 4} ${cx + 2} ${base - 1} Z" ${paint("#f29cb6")}/>` +
      `<path d="M${cx} ${tip} C${cx - 6} ${mid} ${cx - 7} ${base - 2} ${cx} ${base - 1} C${cx + 7} ${base - 2} ${cx + 6} ${mid} ${cx} ${tip} Z" ${paint("#ffd452")}/></g>`
    );
  }
  return (
    `<g data-part="krone">` +
    `<path d="M${cx - 2} ${base} C${cx - 12} ${base - 2} ${cx - 13} ${tip + 5} ${cx - 6} ${tip + 2} C${cx - 4} ${mid} ${cx - 2} ${base - 2} ${cx - 2} ${base} Z" ${paint("#d9a441")}/>` +
    `<path d="M${cx} ${base} C${cx - 3} ${tip + 6} ${cx + 2} ${tip + 4} ${cx} ${tip} C${cx + 9} ${tip + 5} ${cx + 5} ${base - 2} ${cx} ${base} Z" ${paint("#f6f2ea")}/>` +
    `<path d="M${cx + 2} ${base - 1} C${cx + 11} ${tip + 6} ${cx + 9} ${tip + 2} ${cx + 3} ${tip + 2}" ${paint("#6fb3e0")}/></g>`
  );
}

type Mat = { a: number; b: number; c: number; d: number; e: number; f: number };

const ID: Mat = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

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

function apply(m: Mat, x: number, y: number): [number, number] {
  return [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f];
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
      const rot: Mat = { a: cos, b: sin, c: -sin, d: cos, e: cx - cos * cx + sin * cy, f: cy - sin * cx - cos * cy };
      m = times(m, rot);
    }
  }
  return m;
}

function cubicTs(y0: number, y1: number, y2: number, y3: number): number[] {
  const a = y1 - y0;
  const b = y2 - y1;
  const c = y3 - y2;
  const quad = a - 2 * b + c;
  const linear = -2 * a + 2 * b;
  const roots: number[] = [];
  if (Math.abs(quad) < 1e-8) {
    if (Math.abs(linear) > 1e-8) {
      roots.push(-a / linear);
    }
  } else {
    const disc = linear * linear - 4 * quad * a;
    if (disc >= 0) {
      const s = Math.sqrt(disc);
      roots.push((-linear + s) / (2 * quad), (-linear - s) / (2 * quad));
    }
  }
  return roots.filter((t) => t > 0 && t < 1);
}

/** Kleinster y-Wert der Zeichnung, Kurven inklusive. */
export function markupPeakY(markup: string): number {
  let min = Number.POSITIVE_INFINITY;
  const stack: Mat[] = [ID];
  const tags = markup.match(/<[^>]+>/g) ?? [];
  for (const tag of tags) {
    if (tag.startsWith("</g")) {
      stack.pop();
      continue;
    }
    const attr = Object.fromEntries([...tag.matchAll(/([\w:-]+)="([^"]*)"/g)].map((item) => [item[1], item[2]]));
    const parent = stack[stack.length - 1] ?? ID;
    const local = attr.transform ? times(parent, parseTransform(attr.transform)) : parent;
    if (tag.startsWith("<g")) {
      stack.push(local);
      continue;
    }
    const see = (x: number, y: number) => {
      min = Math.min(min, apply(local, x, y)[1]);
    };
    if (attr.d) {
      let x = 0;
      let y = 0;
      let sx = 0;
      let sy = 0;
      let cmd = "";
      const tok = attr.d.match(/[MLHVCSQTAZmlhvcsqtaz]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
      let i = 0;
      const num = () => Number(tok[i++] ?? "0");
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
          see(x, y);
        } else if (cmd === "H") {
          x = num();
          see(x, y);
        } else if (cmd === "V") {
          y = num();
          see(x, y);
        } else if (cmd === "C") {
          const x1 = num();
          const y1 = num();
          const x2 = num();
          const y2 = num();
          const x3 = num();
          const y3 = num();
          for (const t of cubicTs(y, y1, y2, y3)) {
            const u = 1 - t;
            see(
              u * u * u * x + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3,
              u * u * u * y + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3,
            );
          }
          x = x3;
          y = y3;
          see(x, y);
        } else if (cmd === "Q") {
          const x1 = num();
          const y1 = num();
          const x2 = num();
          const y2 = num();
          const denom = y - 2 * y1 + y2;
          if (Math.abs(denom) > 1e-8) {
            const t = (y - y1) / denom;
            if (t > 0 && t < 1) {
              const u = 1 - t;
              see(u * u * x + 2 * u * t * x1 + t * t * x2, u * u * y + 2 * u * t * y1 + t * t * y2);
            }
          }
          x = x2;
          y = y2;
          see(x, y);
        } else if (cmd === "Z" || cmd === "z") {
          x = sx;
          y = sy;
        } else {
          break;
        }
      }
    }
    if (attr.cx && (attr.r || attr.ry)) {
      const rx = Number(attr.r ?? attr.rx);
      const ry = Number(attr.r ?? attr.ry);
      const cx = Number(attr.cx);
      const cy = Number(attr.cy);
      for (let step = 0; step < 24; step += 1) {
        const t = (step / 24) * Math.PI * 2;
        see(cx + rx * Math.cos(t), cy + ry * Math.sin(t));
      }
    } else if (attr.width && attr.height) {
      const x = Number(attr.x ?? "0");
      const y = Number(attr.y ?? "0");
      const w = Number(attr.width);
      const h = Number(attr.height);
      see(x, y);
      see(x + w, y);
      see(x, y + h);
      see(x + w, y + h);
    }
  }
  return min;
}

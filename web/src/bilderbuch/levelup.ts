import { palette } from "../ui/theme";

export type Spark = {
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
  readonly r: number;
  readonly color: string;
};

const SPARK_COLORS = [palette.sun, palette.coral, palette.tilePush, palette.paper] as const;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Warme Lichtfunken, fest aus einem Seed, damit die Mitte der Animation stabil ist. */
export function createSparks(seed = 0xb17d, count = 28): Spark[] {
  const next = mulberry32(seed);
  const sparks: Spark[] = [];
  for (let i = 0; i < count; i += 1) {
    sparks.push({
      x: 0.32 + next() * 0.36,
      y: 0.42 + next() * 0.34,
      vx: (next() - 0.5) * 0.22,
      vy: -0.08 - next() * 0.28,
      r: 1.4 + next() * 2.2,
      color: SPARK_COLORS[Math.floor(next() * SPARK_COLORS.length)] ?? palette.sun,
    });
  }
  return sparks;
}

export function sparkColors(): readonly string[] {
  return SPARK_COLORS;
}

/**
 * Eine Kachel der Level-up-Animation.
 * `reduced` malt nur den goldenen Schein, ohne Funken.
 */
export function paintLevelUp(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  progress: number,
  sparks: readonly Spark[],
  reduced: boolean,
): void {
  ctx.clearRect(0, 0, width, height);
  const t = Math.min(1, Math.max(0, progress));
  const glow = reduced ? 0.72 : Math.sin(t * Math.PI);
  if (glow <= 0.001) {
    return;
  }
  const cx = width * 0.5;
  const cy = height * 0.62;
  const radius = Math.max(width, height) * 0.46;
  const gradient = ctx.createRadialGradient(cx, cy, radius * 0.04, cx, cy, radius);
  gradient.addColorStop(0, `rgba(255, 214, 120, ${0.92 * glow})`);
  gradient.addColorStop(0.4, `rgba(255, 160, 64, ${0.42 * glow})`);
  gradient.addColorStop(1, "rgba(255, 140, 40, 0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
  if (reduced) {
    return;
  }
  ctx.save();
  for (const spark of sparks) {
    const x = width * (spark.x + spark.vx * t);
    const y = height * (spark.y + spark.vy * t);
    ctx.globalAlpha = Math.max(0, 1 - t) * glow;
    ctx.fillStyle = spark.color;
    ctx.beginPath();
    ctx.arc(x, y, spark.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

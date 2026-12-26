import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { simulate } from "../src/game/fight";
import { foeStats, heroStats, type HeroStats } from "../src/game/hero";

/** Eingefroren nach Miniboss- & Gebietsboss-Fähigkeiten (Abwechslung + leichter/moderater Anstieg, faire Telegraphen). */
const GOLDEN = "30c1b4bfb0c42be64efe7f0feb5ac512bb8fa3c6e114b823ed698752a2edee95";

describe("Kampfmathe bleibt stabil (0.30.0)", () => {
  it("liefert foeStats und simulate für Etappen 1–60 und Stufen 1, 10, 25", () => {
    const lines: string[] = [];
    for (const level of [1, 10, 25]) {
      const hero = pinned(level);
      for (let stage = 1; stage <= 60; stage += 1) {
        for (let index = 1; index <= 9; index += 1) {
          for (const boss of [false, true]) {
            const foe = foeStats(stage, index, level, boss);
            lines.push(`f ${level} ${stage} ${index} ${boss ? 1 : 0} ${foe.hp.toFixed(6)} ${foe.dmg.toFixed(6)}`);
          }
        }
        const result = simulate(hero, stage, 1, true);
        lines.push(`s ${level} ${stage} ${result.won ? 1 : 0} ${result.defeated} ${result.elapsed.toFixed(4)}`);
      }
    }
    const hash = createHash("sha256").update(lines.join("\n")).digest("hex");
    expect(hash).toBe(GOLDEN);
  });
});

function pinned(level: number): HeroStats {
  const stat = 4 + level;
  return heroStats({
    level,
    attributes: {
      STR: { total: stat },
      DEX: { total: stat },
      DEF: { total: stat },
      END: { total: stat },
    },
  });
}

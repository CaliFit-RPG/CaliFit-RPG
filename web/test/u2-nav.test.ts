import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { plusDays, project, today } from "../src/engine";
import { dayOfWeekValue } from "../src/engine/time";
import { BAND_ART, BAND_ITEMS } from "../src/ui/band-icon";
import { exerciseEvent } from "../src/ui/journal";
import { seriesBadgeLabel } from "../src/ui/series-badge";

describe("bottom band", () => {
  it("lists six icon tabs and keeps the labels for assistive names", () => {
    expect(BAND_ITEMS.map((item) => item.label)).toEqual(["Erfassen", "Charakter", "Ausrüstung", "Fähigkeiten", "Missionen", "Bestenliste"]);
    expect(BAND_ITEMS.map((item) => item.testId)).toEqual(["nav-capture", "nav-character", "nav-gear", "nav-skills", "nav-quests", "nav-board"]);
    expect(BAND_ART).toEqual({
      capture: "/art/stil/hantel.webp",
      character: "/art/stil/schild.webp",
      gear: "/art/stil/rucksack.webp",
      skills: "/art/stil/faehigkeiten.webp",
      quests: "/art/stil/schriftrolle.webp",
      board: "/art/stil/pokal.webp",
    });
    const hashes = new Set<string>();
    for (const src of Object.values(BAND_ART)) {
      const bytes = readFileSync(resolve(import.meta.dirname, "../public", src.slice(1)));
      expect(bytes.byteLength).toBeGreaterThan(0);
      hashes.add(createHash("sha256").update(bytes).digest("hex"));
    }
    expect(hashes.size).toBe(Object.keys(BAND_ART).length);
    const medal = createHash("sha256").update(readFileSync(resolve(import.meta.dirname, "../public/art/stil/faehigkeiten.webp"))).digest("hex");
    const sums = readFileSync(resolve(import.meta.dirname, "../public/art/stil/SHA256SUMS"), "utf8");
    expect(sums).toContain(`${medal}  faehigkeiten.webp`);
    expect(medal).toBe("c2d8b8ccb4a8a97047dceab470fec3514e53ac305d285741a64acf3c917e5817");
  });

  it("shows a series badge only after a fulfilled week", () => {
    expect(seriesBadgeLabel(0)).toBeNull();
    expect(seriesBadgeLabel(1)).toBe("Serie 1");
    const nowMs = Date.parse("2026-11-28T08:00:00.000Z");
    const asOf = today({ now: () => nowMs });
    const monday = plusDays(asOf, -(dayOfWeekValue(asOf) - 1));
    const previousMonday = plusDays(monday, -7);
    const previousWednesday = plusDays(previousMonday, 2);
    const logged = (day: string) =>
      exerciseEvent({
        personId: "Held1",
        deviceId: "geraet",
        exercise: "PUSHUP",
        amount: 15,
        localDate: day,
        nowMs: Date.parse(`${day}T08:00:00.000Z`),
      });
    expect(project([], asOf).Held1.board.weeksInRow).toBe(0);
    const trained = project(
      [logged(previousMonday), logged(previousWednesday), logged(asOf)],
      asOf,
    ).Held1.board.weeksInRow;
    expect(trained).toBe(1);
    expect(seriesBadgeLabel(trained)).toBe("Serie 1");
  });
});

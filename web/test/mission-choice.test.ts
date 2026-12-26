import { describe, expect, it } from "vitest";
import { AREA_COUNT, STAGE_CAP, areaById } from "../src/game/areas";
import { goldWin } from "../src/game/hero";
import { bagAreaOnGo, bagStageAfter, canPick, missionMark, missionPicks, missionPreview, offeredStage, pickInArea, showSoon, shownAreas, UI_STAGE_CAP } from "../src/ui/mission-choice";

describe("Missionswahl", () => {
  it("deckt die Anzeige bei 100, das Datenformat bleibt", () => {
    expect(STAGE_CAP).toBe(500);
    expect(AREA_COUNT).toBe(25);
    expect(offeredStage(1)).toBe(1);
    expect(offeredStage(100)).toBe(100);
    expect(offeredStage(101)).toBe(100);
    expect(offeredStage(0)).toBe(1);
    expect(offeredStage(1.5)).toBe(1);
    expect(shownAreas().map((area) => area.id)).toEqual([1, 2, 3, 4, 5]);
    expect(showSoon(99)).toBe(false);
    expect(showSoon(100)).toBe(true);
    expect(showSoon(120)).toBe(true);
    expect(areaById(4)?.first).toBe(61);
  });

  it("lässt nur gewonnene Missionen und die nächste zu", () => {
    const area = areaById(1);
    expect(area).not.toBeNull();
    if (!area) {
      return;
    }
    const fresh = missionPicks(area, 1);
    expect(fresh).toHaveLength(20);
    expect(fresh[0]).toMatchObject({ local: 1, stage: 1, mark: "next", gold: 40, boss: false });
    expect(fresh[8]).toMatchObject({ local: 9, mark: "locked" });
    expect(fresh[19]).toMatchObject({ local: 20, stage: 20, mark: "locked", boss: true });
    expect(canPick("won")).toBe(true);
    expect(canPick("next")).toBe(true);
    expect(canPick("locked")).toBe(false);

    const ninth = missionPicks(area, 9);
    expect(ninth.filter((row) => row.mark === "won")).toHaveLength(8);
    expect(ninth[8]).toMatchObject({ stage: 9, mark: "next", gold: 54, boss: false });
    expect(missionMark(10, 9)).toBe("locked");

    const coast = areaById(2);
    expect(coast && missionPicks(coast, 21)[0]).toMatchObject({ local: 1, stage: 21, mark: "next" });
    expect(missionPicks(area, 21).every((row) => row.mark === "won")).toBe(true);
    expect(missionPicks(area, 221).every((row) => row.mark === "won" && row.stage <= UI_STAGE_CAP)).toBe(true);
    expect(goldWin(20)).toBe(80);
    expect(goldWin(40)).toBe(152);
    expect(goldWin(60)).toBe(255);
    expect(missionPicks(coast ?? area, 40).find((row) => row.stage === 40)?.boss).toBe(true);
    expect(missionPicks(areaById(3) ?? area, 60).find((row) => row.stage === 60)?.gold).toBe(255);
  });

  it("wählt die Zeile im geöffneten Gebiet", () => {
    const wood = areaById(1);
    const coast = areaById(2);
    expect(wood && pickInArea(wood, 9, 4)).toBe(4);
    expect(wood && pickInArea(wood, 9, 21)).toBe(9);
    expect(wood && pickInArea(wood, 81, 0)).toBe(20);
    expect(coast && pickInArea(coast, 1, 1)).toBe(21);
    const moor = areaById(4);
    expect(moor && pickInArea(moor, 65, 62)).toBe(62);
  });

  it("zeigt Arten determiniert, Anführer und Boss am Ende", () => {
    const first = missionPreview(1);
    const again = missionPreview(1);
    expect(again).toEqual(first);
    expect(first.at(-1)?.role).toBe("leader");
    expect(first.at(-1)?.name.length).toBeGreaterThan(0);
    expect(new Set(first.map((item) => item.kindId)).size).toBe(first.length);
    expect(missionPreview(9).at(-1)?.role).toBe("leader");
    const boss = missionPreview(20);
    expect(boss.at(-1)?.role).toBe("boss");
    expect(boss.slice(0, -1).every((item) => item.role === "normal")).toBe(true);
    expect(missionPreview(21)[0]?.kindId).not.toBe(first[0]?.kindId);
    expect(missionPreview(40).at(-1)?.role).toBe("boss");
    expect(missionPreview(0)).toEqual([]);
  });

  it("schreibt den Beutel nur bei einem anderen Gebiet bis 100", () => {
    expect(bagAreaOnGo(21, 1)).toBe(2);
    expect(bagAreaOnGo(21, 2)).toBeNull();
    expect(bagAreaOnGo(5, 1)).toBeNull();
    expect(bagAreaOnGo(1, null)).toBe(1);
    expect(bagAreaOnGo(61, 1)).toBe(4);
    expect(bagAreaOnGo(81, null)).toBe(5);
    expect(bagAreaOnGo(101, null)).toBeNull();
    for (let stage = 1; stage <= 120; stage += 1) {
      const next = bagAreaOnGo(stage, null);
      expect(next === null || (next >= 1 && next <= 5)).toBe(true);
      if (stage > 100) {
        expect(next).toBeNull();
      }
    }
    expect(bagAreaOnGo(0, null)).toBeNull();
    expect(bagAreaOnGo(1.2, null)).toBeNull();
    expect(bagStageAfter(30, 25, 2)).toBe(25);
    expect(bagStageAfter(10, 25, 2)).toBe(10);
    expect(bagStageAfter(30, 25, 99)).toBe(25);
  });
});

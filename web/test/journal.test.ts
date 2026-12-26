import { describe, expect, it } from "vitest";
import { leveledUp, project, today } from "../src/engine";
import { interpretCapture, pointsLabel, rewardText } from "../src/ui/capture";
import { exerciseEvent } from "../src/ui/journal";

describe("journal against the engine", () => {
  it("reproduces the D2 numbers from the real projection", () => {
    const nowMs = Date.parse("2026-11-26T08:00:00.000Z");
    const day = today({ now: () => nowMs });
    const push = (person: "Held1" | "Held3" | "Held4", amount: number, exercise: "PUSHUP" | "PLANK" = "PUSHUP") =>
      exerciseEvent({
        personId: person,
        deviceId: "geraet",
        exercise,
        amount,
        localDate: day,
        nowMs,
      });
    const three = project([push("Held1", 3)], day).Held1;
    expect(three.view.lifetimeTenths).toBe(60);
    expect(three.view.level).toBe(1);
    expect(three.view.attributes.STR.base).toBe(5);
    expect(three.view.series.shields).toBe(0);
    expect(three.board.weekTenths).toBe(60);
    expect(three.board.resting).toBe(false);
    expect(rewardText(0, three.view.lifetimeTenths)).toBe("6 XP");
    expect(leveledUp(project([], day).Held1.view, three.view)).toBe(false);
    expect(Object.keys(three.view)).not.toContain("leveledUp");

    const ten = project([push("Held1", 10)], day).Held1;
    expect(ten.view.lifetimeTenths).toBe(200);
    expect(ten.view.level).toBe(2);
    expect(ten.view.attributes.STR.base).toBe(5);
    expect(ten.view.attributes.STR.form).toBe(1);
    expect(rewardText(0, ten.view.lifetimeTenths)).toBe("20 XP");
    expect(leveledUp(project([], day).Held1.view, ten.view)).toBe(true);

    const fifteen = project([push("Held3", 15)], day).Held3;
    expect(fifteen.view.lifetimeTenths).toBe(300);
    expect(fifteen.view.level).toBe(2);
    expect(fifteen.view.attributes.STR.base).toBe(6);
    expect(fifteen.view.attributes.STR.form).toBe(1);
    expect(rewardText(0, fifteen.view.lifetimeTenths)).toBe("30 XP");
    expect(leveledUp(project([], day).Held1.view, fifteen.view)).toBe(true);

    const plank = project([push("Held4", 90, "PLANK")], day).Held4;
    expect(plank.view.lifetimeTenths).toBe(675);
    expect(rewardText(0, plank.view.lifetimeTenths)).toBe("68 XP");
    expect(pointsLabel(plank.board.weekTenths)).toBe("68");

    const monday = exerciseEvent({
      personId: "Held1",
      deviceId: "geraet",
      exercise: "PUSHUP",
      amount: 10,
      localDate: "2026-11-23",
      nowMs: Date.parse("2026-11-23T08:00:00.000Z"),
    });
    expect(project([monday], day).Held1.board.weekTenths).toBe(200);
    expect(project([], day).Held2.board.resting).toBe(true);
    expect(project([], day).Held2.board.weekTenths).toBe(0);
  });

  it("reads a plank minute mark from today(clock)", () => {
    const nowMs = Date.parse("2026-11-26T08:00:00.000Z");
    const plan = interpretCapture("PLANK", "1:30", false, false, nowMs);
    expect(plan.ok && plan.amount).toBe(90);
    expect(plan.ok && plan.localDate).toBe(today({ now: () => nowMs }));
  });

  it("reads jogging minutes with or without the display mark and stores the number", () => {
    const nowMs = Date.parse("2026-11-26T08:00:00.000Z");
    const marked = interpretCapture("JOG", "15m", false, false, nowMs);
    const plain = interpretCapture("JOG", "15", false, false, nowMs);
    expect(marked.ok && marked.amount).toBe(15);
    expect(plain.ok && plain.amount).toBe(15);
    expect(typeof (marked.ok ? marked.amount : null)).toBe("number");
  });
});

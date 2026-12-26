import { describe, expect, it } from "vitest";
import { planInsertStatements, resetBatchTrace } from "../../src/batch";

describe("batch (node)", () => {
  it("plant Insert-Statements", () => {
    resetBatchTrace();
    const rows = [
      {
        id: "01AAAAAAAAAAAAAAAAAAAAAAAA",
        personId: "Held1",
        deviceId: "dev",
        type: "EXERCISE",
        localDate: "2026-01-01",
        createdAt: "2026-01-01T00:00:00.000Z",
        schemaVersion: 1,
        body: "{}",
      },
    ];
    const planned = planInsertStatements(rows);
    expect(planned.length).toBe(1);
    expect(planned[0]?.sql).toContain("INSERT INTO events");
  });
});
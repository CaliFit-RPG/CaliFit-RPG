import { describe, expect, it } from "vitest";
import { planInsertStatements } from "../src/batch";
import { INSERT_ROWS, MAX_PARAMS, MAX_SQL_BYTES } from "../src/constants";
import type { InsertRow } from "../src/types";

function row(index: number): InsertRow {
  return {
    id: `01ARZ3NDEKTSV4RRFFQ69G5FA${index}`,
    personId: "Held1",
    deviceId: "01ADMNADMNADMNADMNADMNADMN",
    type: "ExerciseLogged",
    localDate: "2026-11-26",
    createdAt: "2026-11-26T08:00:00Z",
    schemaVersion: 1,
    body: `{"id":"${index}"}`,
  };
}

describe("Insert-Form", () => {
  it("packs 500 events into one batch shape of at most 10 rows", () => {
    // Formtest: ein db.batch() mit höchstens 10 Zeilen je INSERT.
    // Miniflare erzwingt die 50er-Grenze nicht.
    const planned = planInsertStatements(Array.from({ length: 500 }, (_, index) => row(index)));
    expect(planned).toHaveLength(50);
    for (const statement of planned) {
      expect(statement.rowCount).toBeLessThanOrEqual(INSERT_ROWS);
      expect(statement.params.length).toBeLessThanOrEqual(MAX_PARAMS);
      expect(new TextEncoder().encode(statement.sql).byteLength).toBeLessThanOrEqual(MAX_SQL_BYTES);
      expect(statement.sql).toContain("MAX(seq)");
      expect(statement.sql).not.toContain("01ARZ3NDEKTSV4RRFFQ69G5FA");
      expect(statement.params).toContain("Held1");
    }
    expect(planInsertStatements([])).toHaveLength(0);
    expect(planInsertStatements(Array.from({ length: 10 }, (_, index) => row(index)))).toHaveLength(1);
    expect(planInsertStatements(Array.from({ length: 11 }, (_, index) => row(index)))).toHaveLength(2);
  });
});

import { INSERT_ROWS, MAX_PARAMS, MAX_SQL_BYTES } from "./constants";
import type { BatchTrace, InsertRow, PlannedStatement } from "./types";

export const lastBatchTrace: BatchTrace = {
  calls: 0,
  rowsPerStatement: [],
  paramsPerStatement: [],
  sqlBytes: [],
};

export function resetBatchTrace(): void {
  lastBatchTrace.calls = 0;
  lastBatchTrace.rowsPerStatement = [];
  lastBatchTrace.paramsPerStatement = [];
  lastBatchTrace.sqlBytes = [];
}

export function planInsertStatements(rows: InsertRow[]): PlannedStatement[] {
  const planned: PlannedStatement[] = [];
  for (let start = 0; start < rows.length; start += INSERT_ROWS) {
    const chunk = rows.slice(start, start + INSERT_ROWS);
    const values = chunk
      .map((_, index) => {
        const offset = index + 1;
        return `(?, MAX((SELECT COALESCE(MAX(seq), 0) FROM events), COALESCE((SELECT CAST(value AS INTEGER) FROM meta WHERE key = 'seq_floor'), 0)) + ${offset}, ?, ?, ?, ?, ?, ?, ?)`;
      })
      .join(", ");
    const sql =
      "INSERT INTO events (id, seq, person_id, device_id, type, local_date, created_at, schema_version, body) " +
      `VALUES ${values}`;
    const params = chunk.flatMap((row) => [
      row.id,
      row.personId,
      row.deviceId,
      row.type,
      row.localDate,
      row.createdAt,
      row.schemaVersion,
      row.body,
    ]);
    const sqlBytes = new TextEncoder().encode(sql).byteLength;
    if (chunk.length > INSERT_ROWS || params.length > MAX_PARAMS || sqlBytes > MAX_SQL_BYTES) {
      throw new Error("Stapel zu groß");
    }
    planned.push({ sql, params, rowCount: chunk.length });
  }
  return planned;
}

const MAX_SEQ_RETRIES = 4;

export class EventIdConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EventIdConflictError";
  }
}

export async function insertEventBatch(db: D1Database, rows: InsertRow[], trace: boolean): Promise<void> {
  const planned = planInsertStatements(rows);
  if (planned.length === 0) {
    return;
  }
  if (trace) {
    lastBatchTrace.rowsPerStatement = planned.map((item) => item.rowCount);
    lastBatchTrace.paramsPerStatement = planned.map((item) => item.params.length);
    lastBatchTrace.sqlBytes = planned.map((item) => new TextEncoder().encode(item.sql).byteLength);
  }
  const run = () => db.batch(planned.map((item) => db.prepare(item.sql).bind(...item.params)));
  for (let attempt = 1; attempt <= MAX_SEQ_RETRIES; attempt += 1) {
    if (trace) {
      lastBatchTrace.calls = attempt;
    }
    try {
      await run();
      return;
    } catch (error) {
      if (isIdUniqueConstraint(error)) {
        throw new EventIdConflictError(error instanceof Error ? error.message : String(error));
      }
      if (!isUniqueConstraint(error)) {
        throw error;
      }
      if (attempt === MAX_SEQ_RETRIES) {
        throw new Error("seq_conflict_exhausted");
      }
    }
  }
}

function isUniqueConstraint(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes("UNIQUE");
}

function isIdUniqueConstraint(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes("UNIQUE") && message.includes("events.id");
}

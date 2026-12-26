export interface Env {
  DB: D1Database;
  ADMIN_TOKEN?: string;
  FAMILY_TOKEN_HASH?: string;
  TRACE_BATCH?: string;
  FAMILY_JOIN?: string;
  CLOUD_SYNC?: string;
}

export interface FamilyEvent {
  id: string;
  type: string;
  personId: string;
  deviceId: string;
  createdAt: string;
  localDate: string;
  schemaVersion: number;
  payload: Record<string, unknown>;
}

export interface InsertRow {
  id: string;
  personId: string;
  deviceId: string;
  type: string;
  localDate: string;
  createdAt: string;
  schemaVersion: number;
  body: string;
}

export interface PlannedStatement {
  sql: string;
  params: unknown[];
  rowCount: number;
}

export interface BatchTrace {
  calls: number;
  rowsPerStatement: number[];
  paramsPerStatement: number[];
  sqlBytes: number[];
}

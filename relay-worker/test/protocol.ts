const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export interface ContractFile {
  fixtures: {
    familyToken: string;
    adminToken: string;
    wrongToken: string;
    rotatedToken: string;
  };
  idVector: { counter: number; ulid: string };
  cases: ContractCase[];
}

export interface ContractCase {
  id: string;
  runner?: string;
  note?: string;
  steps: ContractStep[];
}

export interface ContractStep {
  arrange?: {
    familyTokenHash?: string;
    events?: Array<{ seq: number; event: Record<string, unknown> }>;
  };
  request?: {
    method: string;
    path: string;
    auth?: string;
    appVersion?: string;
    body?: unknown;
    bytes?: number;
    headers?: Record<string, string>;
    generate?: { count: number; personId: string; deviceId: string };
  };
  client?: Record<string, unknown>;
  expect?: Expectation;
}

export interface Expectation {
  status: number;
  body?: unknown;
  fields?: Record<string, unknown>;
  rawExcludes?: string[];
  eventSeqs?: number[];
  eventIds?: string[];
  eventCount?: number;
  firstSeq?: number;
  lastEventSeq?: number;
  payloadAmounts?: Record<string, number>;
  confirmedCount?: number;
}

export function ulidFromCounter(counter: number): string {
  const chars = Array.from({ length: 26 }, () => "0");
  chars[0] = "0";
  chars[1] = "1";
  let rest = counter;
  for (let index = 25; index >= 2; index -= 1) {
    chars[index] = ALPHABET[rest % 32] ?? "0";
    rest = Math.floor(rest / 32);
  }
  return chars.join("");
}

export function expandBody(body: unknown): unknown {
  return walk(structuredClone(body));
}

function walk(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => walk(item));
  }
  if (!value || typeof value !== "object") {
    return value;
  }
  const record = value as Record<string, unknown>;
  if (typeof record.payloadPad === "number" && record.payload && typeof record.payload === "object") {
    const payload = record.payload as Record<string, unknown>;
    payload.pad = "a".repeat(record.payloadPad);
    delete record.payloadPad;
  }
  for (const key of Object.keys(record)) {
    record[key] = walk(record[key]);
  }
  return record;
}

export function generatedEvents(count: number, personId: string, deviceId: string): Record<string, unknown>[] {
  const events = [];
  for (let counter = 1; counter <= count; counter += 1) {
    events.push({
      id: ulidFromCounter(counter),
      type: "ExerciseLogged",
      personId,
      deviceId,
      createdAt: "2026-11-26T08:00:00Z",
      localDate: "2026-11-26",
      schemaVersion: 1,
      payload: { exercise: "PUSHUP", amount: (counter % 20) + 1 },
    });
  }
  return events;
}

export function tokenFor(contract: ContractFile, auth: string | undefined): string | null {
  if (!auth || auth === "none") {
    return null;
  }
  const map: Record<string, string> = {
    family: contract.fixtures.familyToken,
    admin: contract.fixtures.adminToken,
    wrong: contract.fixtures.wrongToken,
    rotated: contract.fixtures.rotatedToken,
  };
  const token = map[auth];
  if (!token) {
    throw new Error(`Unbekanntes Auth-Alias ${auth}`);
  }
  return token;
}

export function assertExpectation(raw: string, parsed: unknown, expect: Expectation): void {
  if (expect.body !== undefined && !same(parsed, expect.body)) {
    throw new Error(`Körper weicht ab: ${raw}`);
  }
  if (expect.fields) {
    const record = asRecord(parsed);
    for (const [key, value] of Object.entries(expect.fields)) {
      if (!same(record[key], value)) {
        throw new Error(`Feld ${key} weicht ab: ${raw}`);
      }
    }
  }
  for (const forbidden of expect.rawExcludes ?? []) {
    if (raw.includes(forbidden)) {
      throw new Error("Antwort enthält einen geheimen oder personenbezogenen Text");
    }
  }
  const events = eventsOf(parsed);
  if (expect.eventCount !== undefined && events.length !== expect.eventCount) {
    throw new Error(`eventCount ${events.length}`);
  }
  if (expect.eventSeqs && !same(events.map((event) => event.seq), expect.eventSeqs)) {
    throw new Error(`eventSeqs ${JSON.stringify(events.map((event) => event.seq))}`);
  }
  if (expect.eventIds && !same(events.map((event) => event.id), expect.eventIds)) {
    throw new Error(`eventIds ${JSON.stringify(events.map((event) => event.id))}`);
  }
  if (expect.firstSeq !== undefined && events[0]?.seq !== expect.firstSeq) {
    throw new Error("firstSeq");
  }
  if (expect.lastEventSeq !== undefined && events[events.length - 1]?.seq !== expect.lastEventSeq) {
    throw new Error("lastEventSeq");
  }
  if (expect.confirmedCount !== undefined) {
    const confirmed = (parsed as { confirmed?: unknown }).confirmed;
    if (!Array.isArray(confirmed) || confirmed.length !== expect.confirmedCount) {
      throw new Error("confirmedCount");
    }
  }
  if (expect.payloadAmounts) {
    for (const [id, amount] of Object.entries(expect.payloadAmounts)) {
      const event = events.find((item) => item.id === id);
      const payload = event?.payload as { amount?: number } | undefined;
      if (!event || payload?.amount !== amount) {
        throw new Error(`Menge von ${id}`);
      }
    }
  }
}

function eventsOf(parsed: unknown): Array<Record<string, unknown>> {
  if (!parsed || typeof parsed !== "object") {
    return [];
  }
  const events = (parsed as { events?: unknown }).events;
  return Array.isArray(events) ? (events as Array<Record<string, unknown>>) : [];
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object") {
    throw new Error("Antwort ist kein Objekt");
  }
  return value as Record<string, unknown>;
}

function same(left: unknown, right: unknown): boolean {
  return JSON.stringify(sortKeys(left)) === JSON.stringify(sortKeys(right));
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => sortKeys(item));
  }
  if (!value || typeof value !== "object") {
    return value;
  }
  const record = value as Record<string, unknown>;
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(record).sort()) {
    sorted[key] = sortKeys(record[key]);
  }
  return sorted;
}

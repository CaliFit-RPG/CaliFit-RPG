import { FAMILY_IDS, type PersonId } from "../engine";

export const HINT_PERSON_TAKEN = "Diese Person ist schon angemeldet.";
export const HINT_TOO_MANY = "Gerade sind zu viele Anfragen offen. Bitte später nochmal.";
export const HINT_DECLINED = "Die Anfrage wurde abgelehnt.";
export const HINT_EXPIRED = "Die Anfrage ist abgelaufen.";
export const HINT_REQUEST_DENIED = "Die Anfrage hat nicht geklappt.";
export const WAIT_TITLE = "Admin muss dich freigeben";
export const REQUEST_SEND = "Anfrage senden";
export const POLL_MS = 5000;

export const REQUEST_PERSONS = FAMILY_IDS.filter((person) => person !== FAMILY_IDS[0]);

export type OpenRequest = {
  id: string;
  personId: PersonId;
  displayHint: string;
  createdAt: string;
};

export type RequestPlan =
  | { action: "pending"; requestId: string }
  | { action: "known" }
  | { action: "hint"; message: string };

export type PollPlan =
  | { action: "pending" }
  | { action: "approved"; personId: PersonId; sessionToken: string }
  | { action: "wait" }
  | { action: "declined" }
  | { action: "expired" }
  | { action: "hint"; message: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function personOf(value: unknown): PersonId | null {
  if (typeof value !== "string") {
    return null;
  }
  for (const person of FAMILY_IDS) {
    if (person === value) {
      return person;
    }
  }
  return null;
}

export function acceptSentence(displayHint: string, personId: string): string {
  const name = displayHint.trim();
  if (name.length === 0) {
    return `Wird als ${personId} angemeldet.`;
  }
  return `${name} wird als ${personId} angemeldet.`;
}

export function requestMenuLabel(count: number): string {
  return `Anfragen (${count})`;
}

export function formatRequestTime(iso: string, zone = "Europe/Berlin"): string {
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) {
    return "";
  }
  const parts = new Intl.DateTimeFormat("de-DE", {
    timeZone: zone,
    day: "numeric",
    month: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(at));
  const pick = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  const hour = pick("hour").padStart(2, "0");
  const minute = pick("minute").padStart(2, "0");
  return `${Number(pick("day"))}.${Number(pick("month"))}., ${hour}:${minute}`;
}

export function planJoinRequest(status: number, json: unknown): RequestPlan {
  if (isRecord(json) && json.status === "known") {
    return { action: "known" };
  }
  if (status === 202 && isRecord(json) && typeof json.requestId === "string" && json.requestId.length > 0 && json.status === "pending") {
    return { action: "pending", requestId: json.requestId };
  }
  const code = isRecord(json) ? json.code : null;
  if (status === 409 && code === "person_taken") {
    return { action: "hint", message: HINT_PERSON_TAKEN };
  }
  if (status === 429 && code === "too_many_requests") {
    return { action: "hint", message: HINT_TOO_MANY };
  }
  if (status === 401) {
    return { action: "hint", message: HINT_REQUEST_DENIED };
  }
  return { action: "hint", message: HINT_REQUEST_DENIED };
}

export function planPoll(status: number, json: unknown): PollPlan {
  if (status !== 200 || !isRecord(json) || typeof json.status !== "string") {
    return { action: "hint", message: HINT_REQUEST_DENIED };
  }
  if (json.status === "pending") {
    return { action: "pending" };
  }
  if (json.status === "declined") {
    return { action: "declined" };
  }
  if (json.status === "expired") {
    return { action: "expired" };
  }
  if (json.status === "approved") {
    const personId = personOf(json.personId);
    const sessionToken = typeof json.sessionToken === "string" ? json.sessionToken : "";
    if (personId !== null && sessionToken.length > 0) {
      return { action: "approved", personId, sessionToken };
    }
    return { action: "wait" };
  }
  return { action: "hint", message: HINT_REQUEST_DENIED };
}

export function pollHint(plan: PollPlan): string | null {
  if (plan.action === "declined") {
    return HINT_DECLINED;
  }
  if (plan.action === "expired") {
    return HINT_EXPIRED;
  }
  if (plan.action === "hint") {
    return plan.message;
  }
  return null;
}

export function readOpenRequests(json: unknown): OpenRequest[] {
  if (!isRecord(json) || !Array.isArray(json.requests)) {
    return [];
  }
  const out: OpenRequest[] = [];
  for (const item of json.requests) {
    if (!isRecord(item)) {
      continue;
    }
    const personId = personOf(item.personId);
    const id = typeof item.id === "string" ? item.id : "";
    if (personId === null || id.length === 0) {
      continue;
    }
    out.push({
      id,
      personId,
      displayHint: typeof item.displayHint === "string" ? item.displayHint : "",
      createdAt: typeof item.createdAt === "string" ? item.createdAt : "",
    });
  }
  return out;
}

export function joinRequestBody(deviceId: string, idToken: string, deviceKey: string, personId: PersonId): {
  deviceId: string;
  idToken: string;
  deviceKey: string;
  personId: PersonId;
} {
  return { deviceId, idToken, deviceKey, personId };
}

export function pollPath(requestId: string, deviceId: string): string {
  return `/v1/identity/request/${encodeURIComponent(requestId)}?deviceId=${encodeURIComponent(deviceId)}`;
}

export function pollHeaders(deviceKey: string): Record<string, string> {
  return { "X-Device-Key": deviceKey };
}

export function decideBody(id: string, decision: "approve" | "decline"): { id: string; decision: "approve" | "decline" } {
  return { id, decision };
}

export async function postJson(
  path: string,
  body: unknown,
  bearer: string,
  fetchImpl: typeof fetch,
): Promise<{ status: number; json: unknown }> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (bearer.length > 0) {
    headers.authorization = `Bearer ${bearer}`;
  }
  const response = await fetchImpl(path, { method: "POST", headers, body: JSON.stringify(body) });
  try {
    return { status: response.status, json: await response.json() };
  } catch {
    return { status: response.status, json: null };
  }
}

export async function getJson(
  path: string,
  bearer: string,
  fetchImpl: typeof fetch,
  extraHeaders?: Record<string, string>,
): Promise<{ status: number; json: unknown; epoch: number | null }> {
  const headers: Record<string, string> = { ...extraHeaders };
  if (bearer.length > 0) {
    headers.authorization = `Bearer ${bearer}`;
  }
  const response = await fetchImpl(path, { headers });
  const rawEpoch = response.headers.get("CaliFit-Epoch");
  const epoch = rawEpoch !== null && /^[0-9]+$/.test(rawEpoch) ? Number(rawEpoch) : null;
  try {
    return { status: response.status, json: await response.json(), epoch };
  } catch {
    return { status: response.status, json: null, epoch };
  }
}

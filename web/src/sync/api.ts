import { parseJson, type JsonObject, type JsonValue } from "./json";

export type ApiResponse = {
  status: number;
  raw: string;
  json: JsonValue | null;
  calls: number;
  rows: number[];
  params: number[];
  sqlBytes: number[];
  epoch?: number | null;
};

export type ResetBody = { scope: "all" } | { scope: "person"; personId: string };

export function apiResponse(status: number, raw: string, json: JsonValue | null, calls = 0, rows: number[] = [], params: number[] = [], sqlBytes: number[] = [], epoch: number | null = null): ApiResponse {
  return { status, raw, json, calls, rows, params, sqlBytes, epoch };
}

export function jsonResponse(status: number, body: JsonObject, calls = 0, rows: number[] = [], params: number[] = [], sqlBytes: number[] = []): ApiResponse {
  const raw = JSON.stringify(body);
  return apiResponse(status, raw, body, calls, rows, params, sqlBytes);
}

export interface FamilySyncApi {
  join(deviceId: string, personId: string, deviceKey?: string, bearer?: "family" | "admin"): Promise<ApiResponse>;
  postEvents(events: JsonObject[], epoch?: number): Promise<ApiResponse>;
  getEventsSince(since: number, limit: number): Promise<ApiResponse>;
  putProfile(personId: string, baseRev: number, data: JsonObject): Promise<ApiResponse>;
  putFamily(data: JsonObject): Promise<ApiResponse>;
  revokeDevice(deviceId: string): Promise<ApiResponse>;
  bindKey(deviceId: string, deviceKey: string): Promise<ApiResponse>;
  rotate(newToken: string, keepDeviceId: string): Promise<ApiResponse>;
  reset(body: ResetBody): Promise<ApiResponse>;
  health(): Promise<ApiResponse>;
}

export function healthResponse(minAppVersion: string): ApiResponse {
  return jsonResponse(200, { schemaVersion: 1, minAppVersion });
}

const unauthorized = (): ApiResponse => jsonResponse(401, { code: "unauthorized" });

export function originSyncApi(read: () => { family: string; admin: string }, appVersion: string): FamilySyncApi {
  return {
    join: (deviceId, personId, deviceKey, bearer = "family") =>
      call(
        "POST",
        "/v1/join",
        bearer === "admin" ? read().admin : read().family,
        deviceKey === undefined ? { deviceId, personId } : { deviceId, personId, deviceKey },
        undefined,
        appVersion,
      ),
    postEvents: (events, epoch) => call("POST", "/v1/events", read().family, { events }, epoch, appVersion),
    getEventsSince: (since, limit) => call("GET", `/v1/events?since=${since}&limit=${limit}`, read().family, undefined, undefined, appVersion),
    putProfile: (personId, baseRev, data) => call("PUT", "/v1/profile", read().family, { personId, baseRev, data }, undefined, appVersion),
    putFamily: (data) => call("POST", "/v1/admin/family", read().admin, { data }, undefined, appVersion),
    revokeDevice: (deviceId) => call("POST", "/v1/admin/device/revoke", read().admin, { deviceId }, undefined, appVersion),
    bindKey: (deviceId, deviceKey) =>
      call("POST", "/v1/admin/device/bind-key", read().admin, { deviceId, deviceKey }, undefined, appVersion),
    rotate: (newToken, keepDeviceId) => call("POST", "/v1/admin/rotate", read().admin, { newToken, keepDeviceId }, undefined, appVersion),
    reset: (body) =>
      call(
        "POST",
        "/v1/admin/reset",
        read().admin,
        body.scope === "all" ? { scope: "all" } : { scope: "person", personId: body.personId },
        undefined,
        appVersion,
      ),
    health: () => call("GET", "/v1/health", null, undefined, undefined, appVersion),
  };
}

async function call(
  method: string,
  path: string,
  token: string | null,
  body: JsonObject | undefined,
  epoch?: number,
  appVersion = "",
): Promise<ApiResponse> {
  if (token !== null && (token.length === 0 || token.length > 256 || token.includes(" "))) {
    return unauthorized();
  }
  if (path.includes("token=")) {
    throw new Error("Token gehört nicht in die Adresse");
  }
  const headers = new Headers();
  if (body !== undefined) {
    headers.set("content-type", "application/json");
  }
  if (token !== null) {
    const scheme = "Bearer";
    headers.set("Authorization", `${scheme} ${token}`);
  }
  if (typeof epoch === "number") {
    headers.set("CaliFit-Epoch", String(epoch));
  }
  if (appVersion.length > 0) {
    headers.set("CaliFit-App", appVersion);
  }
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 20_000) : null;
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller?.signal,
    });
  } finally {
    if (timer !== null) {
      clearTimeout(timer);
    }
  }
  const raw = await response.text();
  const epochHeader = response.headers.get("CaliFit-Epoch");
  const seen = epochHeader !== null && /^[0-9]+$/.test(epochHeader) ? Number(epochHeader) : null;
  return apiResponse(response.status, raw, parseJson(raw), 0, [], [], [], seen);
}

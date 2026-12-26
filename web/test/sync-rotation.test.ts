import { describe, expect, it } from "vitest";
import { jsonResponse, type ApiResponse, type FamilySyncApi } from "../src/sync/api";
import { FakeRelay, sha256Hex } from "../src/sync/fake";
import { parseJson } from "../src/sync/json";
import { MemoryTokenStore } from "../src/sync/memory";
import { encodeFamilyToken, FamilyCodeRotation } from "../src/sync/rotation";
import { STATUS_FEHLER } from "../src/sync/status";
import { SYNC_BACKOFF_START_MS } from "../src/sync/timing";

const OLD_TOKEN = "alt-family-token-for-rotation-test";
const ADMIN = "admin-fixture";
const HELD1_DEVICE = "01ADMNADMNADMNADMNADMNADMN";
const RANDOM = Uint8Array.from({ length: 32 }, (_, index) => index);
const OTHER_RANDOM = Uint8Array.from({ length: 32 }, (_, index) => index + 1);
const NEW_TOKEN = encodeFamilyToken(RANDOM);

describe("Familien-Code-Rotation", () => {
  it("Timeout lässt den aktiven Token und merkt pending", async () => {
    const tokens = held1();
    const relay = relayOf();
    const api = new RelayRotate(relay, "timeout");
    const rotation = new FamilyCodeRotation(tokens, api);
    await expect(rotation.renew(RANDOM)).rejects.toThrow("timeout");
    expect(tokens.familyToken).toBe(OLD_TOKEN);
    expect(tokens.pendingFamilyToken).toBe(NEW_TOKEN);
    expect(api.sent).toEqual([NEW_TOKEN]);
    expect(relay.handle("GET", "/v1/events?since=0&limit=1", OLD_TOKEN, null).status).toBe(200);
  });

  it("Neustart wiederholt denselben pending Token", async () => {
    const tokens = held1();
    const relay = relayOf();
    const first = new RelayRotate(relay, "timeout");
    await expect(new FamilyCodeRotation(tokens, first).renew(RANDOM)).rejects.toThrow("timeout");
    const restarted = new MemoryTokenStore(tokens.familyToken, tokens.pendingFamilyToken, tokens.adminToken, tokens.deviceId, tokens.personId);
    const retryApi = new RelayRotate(relay, "pass");
    const response = await new FamilyCodeRotation(restarted, retryApi).retry();
    expect(response.status).toBe(200);
    expect(retryApi.sent).toEqual([NEW_TOKEN]);
    expect(restarted.familyToken).toBe(NEW_TOKEN);
    expect(restarted.pendingFamilyToken).toBe("");
  });

  it("200 übernimmt pending in einem Schreibvorgang", async () => {
    const tokens = held1();
    const rotation = new FamilyCodeRotation(tokens, new RelayRotate(relayOf(), "pass"));
    const response = await rotation.renew(RANDOM);
    expect(response.status).toBe(200);
    expect(changed(response)).toBe(true);
    expect(tokens.familyToken).toBe(NEW_TOKEN);
    expect(tokens.pendingFamilyToken).toBe("");
    expect(rotation.label).toBe("");
    expect(tokens.multiKeyCommits).toBe(1);
  });

  it("verlorene Antwort wird beim gleichen Retry aktiv", async () => {
    const tokens = held1();
    const relay = relayOf();
    const api = new RelayRotate(relay, "lost");
    const rotation = new FamilyCodeRotation(tokens, api);
    await expect(rotation.renew(RANDOM)).rejects.toThrow("timeout");
    expect(tokens.familyToken).toBe(OLD_TOKEN);
    expect(tokens.pendingFamilyToken).toBe(NEW_TOKEN);
    api.mode = "pass";
    const again = await rotation.retry();
    expect(again.status).toBe(200);
    expect(changed(again)).toBe(false);
    expect(api.sent).toEqual([NEW_TOKEN, NEW_TOKEN]);
    expect(tokens.familyToken).toBe(NEW_TOKEN);
    expect(tokens.pendingFamilyToken).toBe("");
    expect(relay.handle("GET", "/v1/events?since=0&limit=1", OLD_TOKEN, null).status).toBe(401);
  });

  it("zweiter Retry nach Erfolg ändert nichts", async () => {
    const tokens = held1();
    const rotation = new FamilyCodeRotation(tokens, new RelayRotate(relayOf(), "pass"));
    expect((await rotation.renew(RANDOM)).status).toBe(200);
    const again = await rotation.retry();
    expect(again.status).toBe(200);
    expect(changed(again)).toBe(false);
    expect(tokens.familyToken).toBe(NEW_TOKEN);
    expect(tokens.pendingFamilyToken).toBe("");
    expect(rotation.lastSent).toBe(NEW_TOKEN);
  });

  it.each([400, 403, 404, 409])("rotate %s lässt pending und den aktiven Token", async (status) => {
    const rotation = await rejected(status);
    expect(rotation.retryAfterMs).toBe(0);
  });

  it("rotate 429 ohne Hinweis nimmt den bisherigen Backoff", async () => {
    const rotation = await rejected(429);
    expect(rotation.retryAfterMs).toBe(SYNC_BACKOFF_START_MS);
  });

  it("rotate429PrefersServerRetryAfterMs", async () => {
    const tokens = held1();
    const rotation = new FamilyCodeRotation(tokens, new StatusRotate(429, 4_200));
    const response = await rotation.renew(RANDOM);
    expect(response.status).toBe(429);
    expect(rotation.retryAfterMs).toBe(4_200);
    expect(tokens.familyToken).toBe(OLD_TOKEN);
    expect(tokens.pendingFamilyToken).toBe(NEW_TOKEN);
  });

  it("parallelRenewIssuesOneRotate", async () => {
    const tokens = held1();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const api = new GateRotate(gate);
    const rotation = new FamilyCodeRotation(tokens, api);
    const first = rotation.renew(Uint8Array.from({ length: 32 }, () => 3));
    const second = rotation.renew(Uint8Array.from({ length: 32 }, () => 4));
    expect(rotation.joinedWaiters).toBe(1);
    expect(api.calls).toBe(1);
    release();
    await expect(Promise.all([first, second])).resolves.toHaveLength(2);
    expect(api.calls).toBe(1);
  });

  it("zweiter renew benutzt das eine pending Token", async () => {
    const tokens = held1();
    const api = new RelayRotate(relayOf(), "timeout");
    const rotation = new FamilyCodeRotation(tokens, api);
    await expect(rotation.renew(RANDOM)).rejects.toThrow("timeout");
    api.mode = "pass";
    const response = await rotation.renew(OTHER_RANDOM);
    expect(response.status).toBe(200);
    expect(api.sent).toEqual([NEW_TOKEN, NEW_TOKEN]);
    expect(api.sent).not.toContain(encodeFamilyToken(OTHER_RANDOM));
    expect(tokens.familyToken).toBe(NEW_TOKEN);
  });
});

function held1(): MemoryTokenStore {
  return new MemoryTokenStore(OLD_TOKEN, "", "", HELD1_DEVICE, "Held1");
}

function relayOf(): FakeRelay {
  return new FakeRelay(ADMIN, sha256Hex(OLD_TOKEN));
}

async function rejected(status: number): Promise<FamilyCodeRotation> {
  const tokens = held1();
  const rotation = new FamilyCodeRotation(tokens, new StatusRotate(status));
  const response = await rotation.renew(RANDOM);
  expect(response.status).toBe(status);
  expect(rotation.label).toBe(STATUS_FEHLER);
  expect(tokens.familyToken).toBe(OLD_TOKEN);
  expect(tokens.pendingFamilyToken).toBe(NEW_TOKEN);
  return rotation;
}

function changed(response: ApiResponse): boolean {
  return typeof response.json === "object" && response.json !== null && "changed" in response.json && response.json.changed === true;
}

class StatusRotate implements FamilySyncApi {
  private readonly inner: FamilySyncApi;
  constructor(
    private readonly status: number,
    private readonly hinted: number | null = null,
  ) {
    this.inner = relayOf().asApi(OLD_TOKEN);
  }
  join: FamilySyncApi["join"] = (deviceId, personId) => this.inner.join(deviceId, personId);
  postEvents: FamilySyncApi["postEvents"] = (events) => this.inner.postEvents(events);
  getEventsSince: FamilySyncApi["getEventsSince"] = (since, limit) => this.inner.getEventsSince(since, limit);
  putProfile: FamilySyncApi["putProfile"] = (personId, baseRev, data) => this.inner.putProfile(personId, baseRev, data);
  putFamily: FamilySyncApi["putFamily"] = (data) => this.inner.putFamily(data);
  revokeDevice: FamilySyncApi["revokeDevice"] = (deviceId) => this.inner.revokeDevice(deviceId);
  bindKey: FamilySyncApi["bindKey"] = (deviceId, deviceKey) => this.inner.bindKey(deviceId, deviceKey);
  reset: FamilySyncApi["reset"] = (body) => this.inner.reset(body);
  health: FamilySyncApi["health"] = () => this.inner.health();
  rotate(): Promise<ApiResponse> {
    const raw = this.hinted === null ? `{"code":"rotate_${this.status}"}` : `{"code":"rotate_${this.status}","retryAfterMs":${this.hinted}}`;
    return Promise.resolve({ status: this.status, raw, json: parseJson(raw), calls: 0, rows: [], params: [], sqlBytes: [] });
  }
}

class RelayRotate implements FamilySyncApi {
  sent: string[] = [];
  private readonly inner: FamilySyncApi;
  constructor(
    private readonly relay: FakeRelay,
    public mode: "pass" | "timeout" | "lost",
  ) {
    this.inner = relay.asApi(OLD_TOKEN);
  }
  join: FamilySyncApi["join"] = (deviceId, personId) => this.inner.join(deviceId, personId);
  postEvents: FamilySyncApi["postEvents"] = (events) => this.inner.postEvents(events);
  getEventsSince: FamilySyncApi["getEventsSince"] = (since, limit) => this.inner.getEventsSince(since, limit);
  putProfile: FamilySyncApi["putProfile"] = (personId, baseRev, data) => this.inner.putProfile(personId, baseRev, data);
  putFamily: FamilySyncApi["putFamily"] = (data) => this.inner.putFamily(data);
  revokeDevice: FamilySyncApi["revokeDevice"] = (deviceId) => this.inner.revokeDevice(deviceId);
  bindKey: FamilySyncApi["bindKey"] = (deviceId, deviceKey) => this.inner.bindKey(deviceId, deviceKey);
  reset: FamilySyncApi["reset"] = (body) => this.inner.reset(body);
  health: FamilySyncApi["health"] = () => this.inner.health();
  rotate(newToken: string, keepDeviceId: string): Promise<ApiResponse> {
    this.sent.push(newToken);
    if (this.mode === "timeout") {
      return Promise.reject(new Error("timeout"));
    }
    if (this.mode === "lost") {
      this.relay.handle("POST", "/v1/admin/rotate", ADMIN, JSON.stringify({ newToken, keepDeviceId }));
      return Promise.reject(new Error("timeout"));
    }
    return Promise.resolve(this.relay.handle("POST", "/v1/admin/rotate", ADMIN, JSON.stringify({ newToken, keepDeviceId })));
  }
}

class GateRotate implements FamilySyncApi {
  calls = 0;
  private readonly inner = relayOf().asApi(OLD_TOKEN);
  constructor(private readonly gate: Promise<void>) {}
  join: FamilySyncApi["join"] = (deviceId, personId) => this.inner.join(deviceId, personId);
  postEvents: FamilySyncApi["postEvents"] = (events) => this.inner.postEvents(events);
  getEventsSince: FamilySyncApi["getEventsSince"] = (since, limit) => this.inner.getEventsSince(since, limit);
  putProfile: FamilySyncApi["putProfile"] = (personId, baseRev, data) => this.inner.putProfile(personId, baseRev, data);
  putFamily: FamilySyncApi["putFamily"] = (data) => this.inner.putFamily(data);
  revokeDevice: FamilySyncApi["revokeDevice"] = (deviceId) => this.inner.revokeDevice(deviceId);
  bindKey: FamilySyncApi["bindKey"] = (deviceId, deviceKey) => this.inner.bindKey(deviceId, deviceKey);
  reset: FamilySyncApi["reset"] = (body) => this.inner.reset(body);
  health: FamilySyncApi["health"] = () => this.inner.health();
  async rotate(): Promise<ApiResponse> {
    this.calls += 1;
    await this.gate;
    return jsonResponse(200, { changed: true });
  }
}

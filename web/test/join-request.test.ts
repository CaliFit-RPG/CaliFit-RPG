import { describe, expect, it } from "vitest";
import {
  HINT_DECLINED,
  HINT_EXPIRED,
  HINT_PERSON_TAKEN,
  HINT_REQUEST_DENIED,
  HINT_TOO_MANY,
  REQUEST_PERSONS,
  acceptSentence,
  decideBody,
  formatRequestTime,
  getJson,
  joinRequestBody,
  planJoinRequest,
  planPoll,
  pollHeaders,
  pollHint,
  pollPath,
  postJson,
  readOpenRequests,
  requestMenuLabel,
} from "../src/ui/join-request";

describe("Beitrittsanfrage", () => {
  it("plant Anlegen, Abholen und die Sätze", () => {
    expect(REQUEST_PERSONS).toEqual(["Held2", "Held3", "Held4"]);
    expect(requestMenuLabel(2)).toBe("Anfragen (2)");
    expect(acceptSentence(" Lina ", "Held2")).toBe("Lina wird als Held2 angemeldet.");
    expect(acceptSentence("  ", "Held3")).toBe("Wird als Held3 angemeldet.");
    expect(formatRequestTime("kein-datum")).toBe("");
    expect(formatRequestTime("2026-11-29T18:48:00.000Z")).toBe("29.11., 19:48");
    expect(planJoinRequest(200, { status: "known" })).toEqual({ action: "known" });
    expect(planJoinRequest(202, { requestId: "01REQUEST00000000000000001", status: "pending" })).toEqual({
      action: "pending",
      requestId: "01REQUEST00000000000000001",
    });
    expect(planJoinRequest(202, { status: "pending" })).toEqual({ action: "hint", message: HINT_REQUEST_DENIED });
    expect(planJoinRequest(409, { code: "person_taken" })).toEqual({ action: "hint", message: HINT_PERSON_TAKEN });
    expect(planJoinRequest(429, { code: "too_many_requests" })).toEqual({ action: "hint", message: HINT_TOO_MANY });
    expect(planJoinRequest(401, { code: "google_rejected" })).toEqual({ action: "hint", message: HINT_REQUEST_DENIED });
    expect(planJoinRequest(500, null)).toEqual({ action: "hint", message: HINT_REQUEST_DENIED });
    expect(planPoll(500, { status: "pending" })).toEqual({ action: "hint", message: HINT_REQUEST_DENIED });
    expect(planPoll(200, null)).toEqual({ action: "hint", message: HINT_REQUEST_DENIED });
    expect(planPoll(200, { status: "pending" })).toEqual({ action: "pending" });
    expect(planPoll(200, { status: "declined" })).toEqual({ action: "declined" });
    expect(planPoll(200, { status: "expired" })).toEqual({ action: "expired" });
    expect(planPoll(200, { status: "approved", personId: "Held2", sessionToken: "sitzung" })).toEqual({
      action: "approved",
      personId: "Held2",
      sessionToken: "sitzung",
    });
    expect(planPoll(200, { status: "approved" })).toEqual({ action: "wait" });
    expect(planPoll(200, { status: "other" })).toEqual({ action: "hint", message: HINT_REQUEST_DENIED });
    expect(pollHint({ action: "declined" })).toBe(HINT_DECLINED);
    expect(pollHint({ action: "expired" })).toBe(HINT_EXPIRED);
    expect(pollHint({ action: "hint", message: HINT_REQUEST_DENIED })).toBe(HINT_REQUEST_DENIED);
    expect(pollHint({ action: "pending" })).toBeNull();
    expect(pollHint({ action: "wait" })).toBeNull();
    expect(readOpenRequests(null)).toEqual([]);
    expect(readOpenRequests({ requests: "nein" })).toEqual([]);
    expect(
      readOpenRequests({
        requests: [
          null,
          { personId: "Otto", id: "x" },
          { personId: "Held2", id: "" },
          { personId: "Held2", id: "01REQUEST00000000000000001", createdAt: "2026-11-29T18:48:00.000Z" },
          { personId: "Held3", id: "01HELD3REQUEST0000000000001", displayHint: "Jonas", createdAt: 4 },
        ],
      }),
    ).toEqual([
      { id: "01REQUEST00000000000000001", personId: "Held2", displayHint: "", createdAt: "2026-11-29T18:48:00.000Z" },
      { id: "01HELD3REQUEST0000000000001", personId: "Held3", displayHint: "Jonas", createdAt: "" },
    ]);
    expect(joinRequestBody("geraet", "token", "schluessel", "Held2")).toEqual({
      deviceId: "geraet",
      idToken: "token",
      deviceKey: "schluessel",
      personId: "Held2",
    });
    expect(pollPath("a/b", "c d")).toBe("/v1/identity/request/a%2Fb?deviceId=c%20d");
    expect(pollHeaders("e?")).toEqual({ "X-Device-Key": "e?" });
    expect(decideBody("antrag", "decline")).toEqual({ id: "antrag", decision: "decline" });
  });

  it("liest JSON und verkraftet eine leere Antwort", async () => {
    const calls: Array<RequestInit | undefined> = [];
    const fetchImpl: typeof fetch = (path, init) => {
      calls.push(init);
      const method = init?.method ?? "GET";
      if (path === "/leer") {
        return Promise.resolve(new Response("nein", { status: 502 }));
      }
      return Promise.resolve(new Response(JSON.stringify({ ok: method }), { status: 200 }));
    };
    expect(await postJson("/v1/identity/request", { personId: "Held2" }, "", fetchImpl)).toEqual({ status: 200, json: { ok: "POST" } });
    expect(await postJson("/leer", {}, "admin", fetchImpl)).toEqual({ status: 502, json: null });
    expect(await getJson("/v1/admin/requests", "admin", fetchImpl)).toEqual({ status: 200, json: { ok: "GET" }, epoch: null });
    expect(await getJson("/leer", "", fetchImpl)).toEqual({ status: 502, json: null, epoch: null });
    expect(calls[0]?.headers).toEqual({ "content-type": "application/json" });
    expect(calls[1]?.headers).toEqual({ "content-type": "application/json", authorization: "Bearer admin" });
    expect(calls[2]?.headers).toEqual({ authorization: "Bearer admin" });
    expect(calls[3]?.headers).toEqual({});
  });
});

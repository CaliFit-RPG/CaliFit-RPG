import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { watchGisMessages } from "../src/gis-log";
import { EXPECTED_CSP, EXPECTED_REFERRER } from "../src/security-headers";
import {
  GIS_BUTTON,
  GIS_BUTTON_WAIT_MS,
  GIS_SRC,
  HINT_DENIED,
  HINT_SESSION_LIMIT,
  HINT_GOOGLE_REJECTED,
  HINT_JOIN_FIRST,
  HINT_LINK,
  HINT_NOT_CONFIRMED,
  HINT_NOT_IN_FAMILY,
  HINT_PERSON_MISMATCH,
  HINT_WAIT,
  LINKED_LABEL,
  MENU_LINKED,
  gisButtonReady,
  gisConfig,
  gisGiveUp,
  gisNeedsManualButton,
  gisOriginRefused,
  gisReady,
  hasFamilyToken,
  menuGoogle,
  linkBody,
  linkedMetaKey,
  loadHealthFlags,
  planLink,
  planSignIn,
  postIdentity,
  readHealthFlags,
  shouldLoadGis,
  signInBody,
  signInGate,
} from "../src/google-login";

const SECRET = "gis-secret-value";
const CLIENT = "123456789012-exampletestclient.apps.googleusercontent.com";

function walk(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      found.push(...walk(path));
    } else {
      found.push(path);
    }
  }
  return found;
}

describe("Google-Login", () => {
  it("liest familyJoin und die Client-Kennung aus der Health-Antwort", () => {
    expect(readHealthFlags(null)).toEqual({ familyJoin: true, googleClientId: null });
    expect(readHealthFlags({})).toEqual({ familyJoin: true, googleClientId: null });
    expect(readHealthFlags({ familyJoin: false, googleClientId: "" })).toEqual({ familyJoin: false, googleClientId: null });
    expect(readHealthFlags({ familyJoin: true, googleClientId: 1 })).toEqual({ familyJoin: true, googleClientId: null });
    expect(readHealthFlags({ familyJoin: "off", googleClientId: "test.apps.googleusercontent.com" })).toEqual({
      familyJoin: true,
      googleClientId: "test.apps.googleusercontent.com",
    });
  });

  it("lädt Health und trennt einen Fehler von Google aus", async () => {
    const ok: typeof fetch = () => Promise.resolve(new Response(JSON.stringify({ familyJoin: false, googleClientId: "test.apps.googleusercontent.com" }), { status: 200 }));
    expect(await loadHealthFlags(ok)).toEqual({
      ok: true,
      flags: { familyJoin: false, googleClientId: "test.apps.googleusercontent.com" },
    });
    const off: typeof fetch = () => Promise.resolve(new Response(JSON.stringify({ familyJoin: true }), { status: 200 }));
    expect(await loadHealthFlags(off)).toEqual({ ok: true, flags: { familyJoin: true, googleClientId: null } });
    const down: typeof fetch = () => Promise.resolve(new Response("no", { status: 503 }));
    expect(await loadHealthFlags(down)).toEqual({ ok: false });
    const broken: typeof fetch = () => Promise.reject(new Error("netz"));
    expect(await loadHealthFlags(broken)).toEqual({ ok: false });
  });

  it("fragt nur bei lokalen Einträgen ohne Familien-Token", () => {
    expect(signInGate(0, false)).toBe("go");
    expect(signInGate(2, true)).toBe("go");
    expect(signInGate(2, false)).toBe("ask");
  });

  it("baut die Körper ohne Zusatzfelder", () => {
    expect(signInBody("device", SECRET)).toEqual({ deviceId: "device", idToken: SECRET });
    expect(linkBody("device", SECRET, "")).toEqual({ deviceId: "device", idToken: SECRET });
    expect(linkBody("device", SECRET, "key")).toEqual({ deviceId: "device", idToken: SECRET, deviceKey: "key" });
    expect(linkedMetaKey("Held1")).toBe("google_linked:Held1");
    expect(MENU_LINKED).toBe("Mit Google verbunden");
    expect(LINKED_LABEL).toBe("Verknüpft");
  });

  it("ordnet 400, 401, 403, 404 und 429 zu und nennt das Geheimnis nicht", () => {
    const logs: unknown[] = [];
    const spy = vi.spyOn(console, "log").mockImplementation((...args) => {
      logs.push(args);
    });
    const info = vi.spyOn(console, "info").mockImplementation((...args) => {
      logs.push(args);
    });
    const debug = vi.spyOn(console, "debug").mockImplementation((...args) => {
      logs.push(args);
    });
    const warn = vi.spyOn(console, "warn").mockImplementation((...args) => {
      logs.push(args);
    });
    const error = vi.spyOn(console, "error").mockImplementation((...args) => {
      logs.push(args);
    });
    try {
      expect(planSignIn(400, { code: "invalid_event", idToken: SECRET })).toEqual({ action: "hint", message: HINT_DENIED });
      expect(planSignIn(401, { code: "unauthorized", idToken: SECRET })).toEqual({ action: "hint", message: HINT_DENIED });
      expect(planSignIn(403, { code: "forbidden", idToken: SECRET })).toEqual({ action: "hint", message: HINT_DENIED });
      expect(planSignIn(404, { code: "not_found", idToken: SECRET })).toEqual({ action: "request" });
      expect(planSignIn(404, null)).toEqual({ action: "request" });
      expect(planSignIn(429, { code: "rate_limited", idToken: SECRET })).toEqual({ action: "hint", message: HINT_WAIT });
      expect(planSignIn(500, { idToken: SECRET })).toEqual({ action: "hint", message: HINT_DENIED });
      expect(planSignIn(200, { personId: "Otto!", sessionToken: SECRET, deviceId: "device" })).toEqual({ action: "hint", message: HINT_DENIED });
      expect(planSignIn(200, null)).toEqual({ action: "hint", message: HINT_DENIED });
      expect(planSignIn(200, { personId: "Held1", sessionToken: "", deviceId: "device" })).toEqual({ action: "hint", message: HINT_DENIED });
      expect(planSignIn(200, { personId: "Held1", sessionToken: SECRET, deviceId: "device" })).toEqual({
        action: "store",
        personId: "Held1",
        sessionToken: SECRET,
        deviceId: "device",
      });
      expect(planLink(400, { idToken: SECRET })).toEqual({ action: "hint", message: HINT_LINK });
      expect(planLink(401, { code: "unauthorized", idToken: SECRET })).toEqual({ action: "hint", message: HINT_NOT_IN_FAMILY });
      expect(planLink(403, { code: "forbidden", sessionToken: SECRET })).toEqual({ action: "hint", message: HINT_NOT_CONFIRMED });
      expect(planLink(409, { code: "person_mismatch", idToken: SECRET })).toEqual({ action: "hint", message: HINT_LINK });
      expect(planLink(429, { code: "rate_limited", idToken: SECRET })).toEqual({ action: "hint", message: HINT_WAIT });
      expect(planLink(200, { personId: "Held1" })).toEqual({ action: "hint", message: HINT_LINK });
      expect(planLink(200, { personId: "Held1", sessionToken: SECRET })).toEqual({ action: "linked" });
      for (const plan of [planSignIn(401, { idToken: SECRET }), planLink(403, { idToken: SECRET })]) {
        expect(JSON.stringify(plan).includes(SECRET)).toBe(false);
      }
      expect(logs).toEqual([]);
    } finally {
      spy.mockRestore();
      info.mockRestore();
      debug.mockRestore();
      warn.mockRestore();
      error.mockRestore();
    }
  });

  it("unterscheidet die Anmeldung nach dem Code, nicht nach dem Status allein", () => {
    const logs: unknown[] = [];
    const spy = vi.spyOn(console, "log").mockImplementation((...args) => {
      logs.push(args);
    });
    try {
      expect(planSignIn(429, { code: "session_limit", idToken: SECRET, email: SECRET })).toEqual({
        action: "hint",
        message: HINT_SESSION_LIMIT,
      });
      expect(planSignIn(409, { code: "device_limit", idToken: SECRET, email: SECRET })).toEqual({
        action: "hint",
        message: HINT_DENIED,
      });
      expect(planSignIn(409, { code: "person_mismatch", name: SECRET })).toEqual({
        action: "hint",
        message: HINT_PERSON_MISMATCH,
      });
      expect(planSignIn(401, { code: "google_rejected", idToken: SECRET })).toEqual({
        action: "hint",
        message: HINT_GOOGLE_REJECTED,
      });
      expect(planSignIn(404, { code: "device_limit", idToken: SECRET })).toEqual({ action: "request" });
      expect(planSignIn(429, { code: "person_mismatch", idToken: SECRET })).toEqual({ action: "hint", message: HINT_WAIT });
      expect(planSignIn(500, { code: "device_limit", idToken: SECRET })).toEqual({ action: "hint", message: HINT_DENIED });
      expect(planSignIn(409, { code: "other", idToken: SECRET })).toEqual({ action: "hint", message: HINT_DENIED });
      expect(planSignIn(409, { idToken: SECRET })).toEqual({ action: "hint", message: HINT_DENIED });
      expect(planSignIn(401, { code: "unauthorized", idToken: SECRET })).toEqual({ action: "hint", message: HINT_DENIED });
      expect(planSignIn(200, { personId: "Held1", sessionToken: SECRET, deviceId: "device" })).toEqual({
        action: "store",
        personId: "Held1",
        sessionToken: SECRET,
        deviceId: "device",
      });
      for (const plan of [
        planSignIn(429, { code: "session_limit", idToken: SECRET }),
        planSignIn(409, { code: "person_mismatch", idToken: SECRET }),
        planSignIn(401, { code: "google_rejected", idToken: SECRET }),
      ]) {
        expect(JSON.stringify(plan).includes(SECRET)).toBe(false);
      }
      expect(logs).toEqual([]);
    } finally {
      spy.mockRestore();
    }
  });

  it("nennt beim Verknüpfen je Status den genauen Hinweis", () => {
    expect(HINT_JOIN_FIRST).toBe("Erst der Familie beitreten, dann mit Google verknüpfen.");
    expect(HINT_GOOGLE_REJECTED).toBe("Google-Anmeldung wurde abgelehnt. Bitte nochmal versuchen.");
    expect(HINT_NOT_IN_FAMILY).toBe("Dieser Account ist noch nicht freigegeben. Bitte mit Google anmelden.");
    expect(HINT_NOT_CONFIRMED).toBe("Anmeldung nicht bestätigt. Bitte neu mit Google anmelden.");
    expect(hasFamilyToken("")).toBe(false);
    expect(hasFamilyToken("family-token")).toBe(true);
    expect(menuGoogle(null, false, "")).toBe("off");
    expect(menuGoogle("", true, "family")).toBe("off");
    expect(menuGoogle("client", true, "")).toBe("linked");
    expect(menuGoogle("client", true, "", true)).toBe("signin");
    expect(menuGoogle("client", false, "family")).toBe("link");
    expect(menuGoogle("client", false, "")).toBe("signin");
    expect(planLink(200, { personId: "Held1", sessionToken: "session" })).toEqual({ action: "linked" });
    expect(planLink(429, { code: "rate_limited" })).toEqual({ action: "hint", message: "Kurz warten." });
    expect(planLink(401, { code: "google_rejected" })).toEqual({
      action: "hint",
      message: "Google-Anmeldung wurde abgelehnt. Bitte nochmal versuchen.",
    });
    expect(planLink(401, {})).toEqual({
      action: "hint",
      message: "Dieser Account ist noch nicht freigegeben. Bitte mit Google anmelden.",
    });
    expect(planLink(404, { code: "not_found" })).toEqual({
      action: "hint",
      message: "Dieser Account ist noch nicht freigegeben. Bitte mit Google anmelden.",
    });
    expect(planLink(403, { code: "forbidden" })).toEqual({
      action: "hint",
      message: "Anmeldung nicht bestätigt. Bitte neu mit Google anmelden.",
    });
    expect(planLink(500, { code: "error" })).toEqual({ action: "hint", message: "Verknüpfen hat nicht geklappt." });
    expect(planLink(400, null)).toEqual({ action: "hint", message: "Verknüpfen hat nicht geklappt." });
  });

  it("schickt das Bearer nur beim Verknüpfen und schreibt nichts ins Log", async () => {
    const seen: RequestInit[] = [];
    const fetchImpl: typeof fetch = (input, init) => {
      if (typeof input === "string" && init) {
        seen.push(init);
      }
      return Promise.resolve(new Response(JSON.stringify({ code: "unauthorized" }), { status: 401 }));
    };
    const denied = await postIdentity("/v1/identity/signin", signInBody("device", SECRET), "", fetchImpl);
    expect(denied).toEqual({ status: 401, json: { code: "unauthorized" }, epoch: null });
    expect(seen[0]?.headers).toEqual({ "content-type": "application/json" });
    let auth = "";
    const fetchLink: typeof fetch = (input, init) => {
      const headers = init?.headers;
      if (typeof input === "string" && headers && !Array.isArray(headers) && !(headers instanceof Headers)) {
        auth = headers.authorization ?? "";
      }
      return Promise.resolve(new Response("x", { status: 403 }));
    };
    const broken = await postIdentity("/v1/identity/link", linkBody("device", SECRET, "key"), "family", fetchLink);
    expect(broken).toEqual({ status: 403, json: null, epoch: null });
    expect(auth).toBe("Bearer family");
  });

  it("lädt GIS nur mit Kennung und ohne One-Tap", () => {
    expect(GIS_SRC).toBe("https://accounts.google.com/gsi/client?hl=de");
    expect(new URL(GIS_SRC).pathname).toBe("/gsi/client");
    expect(GIS_BUTTON.text).toBe("signin_with");
    expect(GIS_BUTTON.locale).toBe("de");
    expect(shouldLoadGis(null, false)).toBe(false);
    expect(shouldLoadGis("", false)).toBe(false);
    expect(shouldLoadGis("test.apps.googleusercontent.com", true)).toBe(false);
    expect(shouldLoadGis("test.apps.googleusercontent.com", false)).toBe(true);
    expect(gisReady(undefined)).toBe(false);
    expect(gisReady({ accounts: {} })).toBe(false);
    const seen: string[] = [];
    const config = gisConfig("test.apps.googleusercontent.com", (credential) => {
      seen.push(credential);
    });
    expect(config.auto_select).toBe(false);
    expect(gisConfig("test.apps.googleusercontent.com", () => undefined, true).auto_select).toBe(true);
    expect(config.use_fedcm_for_button).toBe(true);
    expect("ux_mode" in config).toBe(false);
    expect(config.client_id).toBe("test.apps.googleusercontent.com");
    config.callback({});
    config.callback({ credential: "" });
    config.callback({ credential: 1 });
    config.callback({ credential: SECRET });
    expect(seen).toEqual([SECRET]);
    expect(gisReady({ accounts: { id: { initialize: config.callback as never, renderButton: () => undefined } } })).toBe(true);
  });

  it("legt die Client-Kennung nicht ins Bundle und loggt nicht", () => {
    const root = join(import.meta.dirname, "../src");
    for (const path of walk(root)) {
      const text = readFileSync(path, "utf8");
      expect(text.includes(CLIENT), path).toBe(false);
    }
    const login = readFileSync(join(root, "google-login.ts"), "utf8");
    const button = readFileSync(join(root, "ui/google-button.tsx"), "utf8");
    expect(login.includes("console.")).toBe(false);
    expect(button.includes("console.")).toBe(false);
    expect(login.includes(".prompt")).toBe(false);
    expect(button.includes(".prompt")).toBe(false);
    expect(login.includes("email")).toBe(false);
    expect(login.includes("profile")).toBe(false);
    expect(button.includes("email")).toBe(false);
    expect(button.includes("profile")).toBe(false);
    expect(button.includes("style=")).toBe(false);
  });

  it("gibt den Knopf auf, wenn der Origin fehlt oder fünf Sekunden nichts kommt", () => {
    const refused = "[GSI_LOGGER]: The given origin is not allowed for the given client ID.";
    expect(gisOriginRefused(refused)).toBe(true);
    expect(gisOriginRefused("Dieser Origin ist nicht erlaubt.")).toBe(true);
    expect(gisOriginRefused("Netz weg")).toBe(false);
    expect(GIS_BUTTON_WAIT_MS).toBe(5000);
    expect(gisGiveUp(false, 0, refused)).toBe(true);
    expect(gisGiveUp(true, 0, refused)).toBe(true);
    expect(gisGiveUp(false, 4999, null)).toBe(false);
    expect(gisGiveUp(false, 5000, null)).toBe(true);
    expect(gisGiveUp(true, 9000, null)).toBe(false);
    const empty = { querySelector: () => null } as unknown as ParentNode;
    const ready = { querySelector: () => ({}) } as unknown as ParentNode;
    expect(gisButtonReady(empty)).toBe(false);
    expect(gisButtonReady(ready)).toBe(true);
    expect(gisNeedsManualButton(true, false)).toBe(true);
    expect(gisNeedsManualButton(true, true)).toBe(false);
    expect(gisNeedsManualButton(false, false)).toBe(false);
    const seen: string[] = [];
    const stop = watchGisMessages((message) => seen.push(message));
    console.error(refused);
    stop();
    console.error("danach");
    expect(seen).toEqual([refused]);
  });

  it("führt denselben CSP-Text in der Konstante und in _headers", () => {
    const headers = readFileSync(join(import.meta.dirname, "../public/_headers"), "utf8");
    const line = headers.split("\n").find((row) => row.includes("Content-Security-Policy:"));
    expect(line?.includes(EXPECTED_CSP)).toBe(true);
    const directive = (name: string) =>
      EXPECTED_CSP.split(";")
        .map((part) => part.trim())
        .find((part) => part.startsWith(name));
    expect(directive("style-src")).toBe("style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style");
    expect(directive("script-src")).toBe("script-src 'self' https://accounts.google.com/gsi/client https://apis.google.com https://www.gstatic.com");
    expect(EXPECTED_CSP.includes("unsafe-eval")).toBe(false);
    const referrer = headers.split("\n").find((row) => row.includes("Referrer-Policy:"));
    expect(referrer?.split("Referrer-Policy:")[1]?.trim()).toBe(EXPECTED_REFERRER);
    expect(EXPECTED_REFERRER.includes("no-referrer")).toBe(false);
  });
});

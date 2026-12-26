import { beforeEach, describe, expect, it } from "vitest";
import { handleRequest } from "../../src/index";
import { exchangeDriveCode, logoutDriveToken, refreshDriveToken, resetOAuthRateLimit, sealRefreshCookie } from "../../src/oauth";
import type { Env } from "../../src/types";

const BASE_ENV = {
  DB: {} as D1Database,
  GOOGLE_LOGIN: "on",
  GOOGLE_CLIENT_ID: "client-id-123.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "secret-xyz-32chars-minimum-secret",
} as Env;

const SAME_ORIGIN_HEADERS = {
  "Content-Type": "application/json",
  Origin: "https://califit.example",
  "Sec-Fetch-Site": "same-origin",
};

describe("stateless oauth drive proxy (HttpOnly sealed cookie)", () => {
  beforeEach(() => {
    resetOAuthRateLimit();
  });

  it("meldet driveSync im Health-Endpunkt nur mit Client-ID und Secret inkl. Security-Headern", async () => {
    const withSecret = await handleRequest(new Request("https://califit.example/v1/health"), BASE_ENV);
    expect(withSecret.status).toBe(200);
    expect(withSecret.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(withSecret.headers.get("X-Frame-Options")).toBe("DENY");
    expect(((await withSecret.json()) as { driveSync?: boolean }).driveSync).toBe(true);

    const withoutSecret = await handleRequest(new Request("https://califit.example/v1/health"), {
      ...BASE_ENV,
      GOOGLE_CLIENT_SECRET: undefined,
    });
    expect(((await withoutSecret.json()) as { driveSync?: boolean }).driveSync).toBeUndefined();
  });

  it("tauscht Authorization-Code datenbanklos und versiegelt refresh_token ausschließlich als HttpOnly-Cookie", async () => {
    let sentBody = "";
    const fakeFetch: typeof fetch = async (_input, init) => {
      sentBody = String(init?.body ?? "");
      return new Response(
        JSON.stringify({
          access_token: "ya29.access",
          refresh_token: "1//refresh-secret",
          expires_in: 3599,
          scope: "https://www.googleapis.com/auth/drive.file",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };

    const res = await exchangeDriveCode(
      new Request("https://califit.example/v1/oauth/exchange", {
        method: "POST",
        headers: SAME_ORIGIN_HEADERS,
        body: JSON.stringify({ code: "4/0AuthCode" }),
      }),
      BASE_ENV,
      fakeFetch,
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const setCookie = res.headers.get("Set-Cookie") ?? "";
    expect(setCookie).toContain("califit_rt=");
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Strict");
    expect(setCookie).toContain("Secure");
    expect(setCookie).not.toContain("1//refresh-secret");

    expect(sentBody).toContain("code=4%2F0AuthCode");
    expect(sentBody).toContain("redirect_uri=postmessage");

    const json = (await res.json()) as Record<string, unknown>;
    expect(json).toEqual({
      accessToken: "ya29.access",
      refreshSession: true,
      expiresIn: 3599,
      scope: "https://www.googleapis.com/auth/drive.file",
    });
    expect(json.refreshToken).toBeUndefined();

    // H2: Ohne neuen refresh_token (Kontowechsel) wird ein evtl. vorhandenes Alt-Cookie per Max-Age=0 aktiv gelöscht!
    const noRtRes = await exchangeDriveCode(
      new Request("https://califit.example/v1/oauth/exchange", {
        method: "POST",
        headers: SAME_ORIGIN_HEADERS,
        body: JSON.stringify({ code: "4/0AuthCodeNoRt" }),
      }),
      BASE_ENV,
      async () =>
        new Response(JSON.stringify({ access_token: "ya29.only-access", expires_in: 3600 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    expect(noRtRes.status).toBe(200);
    expect(noRtRes.headers.get("Set-Cookie")).toContain("Max-Age=0");
  });

  it("erneuert Access-Token per versiegeltem Cookie, rotiert refresh_token, mappt Google 429/5xx auf 429/502 (kein Cookie-Wipe) und widerruft beim Logout", async () => {
    const sealed = await sealRefreshCookie(BASE_ENV.GOOGLE_CLIENT_SECRET!, "1//refresh-secret");
    const cookieHeader = `califit_rt=${sealed}`;

    const okFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ access_token: "ya29.fresh", refresh_token: "1//rotated-secret", expires_in: 3600 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });

    const res = await refreshDriveToken(
      new Request("https://califit.example/v1/oauth/refresh", {
        method: "POST",
        headers: { ...SAME_ORIGIN_HEADERS, Cookie: cookieHeader },
        body: JSON.stringify({}),
      }),
      BASE_ENV,
      okFetch,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("Set-Cookie")).toContain("califit_rt=");
    expect(res.headers.get("Set-Cookie")).not.toContain("1//rotated-secret");
    expect(await res.json()).toEqual({
      accessToken: "ya29.fresh",
      expiresIn: 3600,
      scope: "",
    });

    // Google 503 -> 502 Bad Gateway (Cookie wird NICHT gelöscht!)
    const res503 = await refreshDriveToken(
      new Request("https://califit.example/v1/oauth/refresh", {
        method: "POST",
        headers: { ...SAME_ORIGIN_HEADERS, Cookie: cookieHeader },
        body: JSON.stringify({}),
      }),
      BASE_ENV,
      async () => new Response("upstream down", { status: 503 }),
    );
    expect(res503.status).toBe(502);
    expect(res503.headers.get("Set-Cookie")).toBeNull();

    // Google 429 -> 429 mit Retry-After
    const res429 = await refreshDriveToken(
      new Request("https://califit.example/v1/oauth/refresh", {
        method: "POST",
        headers: { ...SAME_ORIGIN_HEADERS, Cookie: cookieHeader },
        body: JSON.stringify({}),
      }),
      BASE_ENV,
      async () => new Response("slow down", { status: 429 }),
    );
    expect(res429.status).toBe(429);
    expect(res429.headers.get("Retry-After")).toBe("60");

    // Google 400 invalid_grant -> 401 + reason: "invalid_grant" + Cookie gelöscht
    const resInvalidGrant = await refreshDriveToken(
      new Request("https://califit.example/v1/oauth/refresh", {
        method: "POST",
        headers: { ...SAME_ORIGIN_HEADERS, Cookie: cookieHeader },
        body: JSON.stringify({}),
      }),
      BASE_ENV,
      async () => new Response(JSON.stringify({ error: "invalid_grant", error_description: "Token has been expired or revoked." }), { status: 400 }),
    );
    expect(resInvalidGrant.status).toBe(401);
    expect(resInvalidGrant.headers.get("Set-Cookie")).toContain("Max-Age=0");
    expect(await resInvalidGrant.json()).toEqual({ code: "oauth_refresh_failed", reason: "invalid_grant" });

    // Logout widerruft bei Google und leert das Cookie
    let revokedToken = "";
    const logoutRes = await logoutDriveToken(
      new Request("https://califit.example/v1/oauth/logout", {
        method: "POST",
        headers: { ...SAME_ORIGIN_HEADERS, Cookie: cookieHeader },
        body: JSON.stringify({}),
      }),
      BASE_ENV,
      async (_input: RequestInfo | URL, init?: RequestInit) => {
        revokedToken = String(init?.body ?? "");
        return new Response("", { status: 200 });
      },
    );
    expect(logoutRes.status).toBe(200);
    expect(revokedToken).toContain("token=1%2F%2Frefresh-secret");
    expect(logoutRes.headers.get("Set-Cookie")).toContain("Max-Age=0");
  });

  it("blockiert fremde Origins, falschen Content-Type, fehlendes Cookie und fehlendes Secret", async () => {
    const evil = await exchangeDriveCode(
      new Request("https://califit.example/v1/oauth/exchange", {
        method: "POST",
        headers: { ...SAME_ORIGIN_HEADERS, Origin: "https://evil.example" },
        body: JSON.stringify({ code: "abc" }),
      }),
      BASE_ENV,
    );
    expect(evil.status).toBe(403);

    const badCt = await exchangeDriveCode(
      new Request("https://califit.example/v1/oauth/exchange", {
        method: "POST",
        headers: { Origin: "https://califit.example", "Sec-Fetch-Site": "same-origin", "Content-Type": "text/plain" },
        body: JSON.stringify({ code: "abc" }),
      }),
      BASE_ENV,
    );
    expect(badCt.status).toBe(403);

    const noCookie = await refreshDriveToken(
      new Request("https://califit.example/v1/oauth/refresh", {
        method: "POST",
        headers: SAME_ORIGIN_HEADERS,
        body: JSON.stringify({}),
      }),
      BASE_ENV,
    );
    expect(noCookie.status).toBe(401);

    const disabled = await exchangeDriveCode(
      new Request("https://califit.example/v1/oauth/exchange", {
        method: "POST",
        headers: SAME_ORIGIN_HEADERS,
        body: JSON.stringify({ code: "abc" }),
      }),
      { DB: {} as D1Database } as Env,
    );
    expect(disabled.status).toBe(404);
  });

  it("arbeitet komplett ohne D1-Datenbankbindung und sperrt alte Endpunkte mit 404", async () => {
    const zeroDbEnv = {
      GOOGLE_LOGIN: "off",
      FAMILY_JOIN: "off",
      GOOGLE_CLIENT_ID: "client-id-123.apps.googleusercontent.com",
      GOOGLE_CLIENT_SECRET: "secret-xyz",
      GOOGLE_PICKER_API_KEY: "test-picker-api-key",
    } as unknown as Env;

    const health = await handleRequest(new Request("https://califit.example/v1/health"), zeroDbEnv);
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({
      schemaVersion: 1,
      minAppVersion: "0.8.0",
      familyJoin: false,
      googleClientId: "client-id-123.apps.googleusercontent.com",
      driveSync: true,
      googlePickerApiKey: "test-picker-api-key",
    });

    const events = await handleRequest(new Request("https://califit.example/v1/events"), zeroDbEnv);
    expect(events.status).toBe(404);

    const signin = await handleRequest(
      new Request("https://califit.example/v1/identity/signin", { method: "POST" }),
      zeroDbEnv,
    );
    expect(signin.status).toBe(404);
  });
});

import { sha256Bytes } from "./auth";
import { isRecord, json, parseJson, readBody } from "./http";
import type { Env } from "./types";

const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const GOOGLE_REVOKE_ENDPOINT = "https://oauth2.googleapis.com/revoke";
const MAX_OAUTH_BODY = 4096;
const OAUTH_RATE_WINDOW_MS = 60_000;
const OAUTH_RATE_LIMIT = 30;
const OAUTH_RATE_MAX_KEYS = 512;
const UPSTREAM_TIMEOUT_MS = 10_000;
const COOKIE_NAME = "califit_rt";
const COOKIE_MAX_AGE_S = 365 * 24 * 60 * 60;

const oauthHits = new Map<string, number[]>();

export function resetOAuthRateLimit(): void {
  oauthHits.clear();
}

function checkRateLimit(request: Request, nowMs = Date.now()): boolean {
  const key = request.headers.get("CF-Connecting-IP") ?? "unknown";
  const cutoff = nowMs - OAUTH_RATE_WINDOW_MS;
  const recent = (oauthHits.get(key) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= OAUTH_RATE_LIMIT) {
    oauthHits.delete(key);
    oauthHits.set(key, recent);
    return false;
  }
  recent.push(nowMs);
  if (oauthHits.size >= OAUTH_RATE_MAX_KEYS && !oauthHits.has(key)) {
    for (const [k, list] of oauthHits) {
      if (list.every((ts) => ts <= cutoff)) {
        oauthHits.delete(k);
      }
    }
    while (oauthHits.size >= OAUTH_RATE_MAX_KEYS) {
      const oldest = oauthHits.keys().next().value;
      if (oldest === undefined) {
        break;
      }
      oauthHits.delete(oldest);
    }
  }
  oauthHits.delete(key);
  oauthHits.set(key, recent);
  return true;
}

function oauthJson(body: unknown, status: number, extraHeaders?: HeadersInit): Response {
  const response = json(body, status, extraHeaders);
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export function driveSyncConfigured(env: Env): boolean {
  return (
    typeof env.GOOGLE_CLIENT_ID === "string" &&
    env.GOOGLE_CLIENT_ID.length > 0 &&
    typeof env.GOOGLE_CLIENT_SECRET === "string" &&
    env.GOOGLE_CLIENT_SECRET.length > 0
  );
}

function cookieSecretOf(env: Env): string {
  const custom = (env as Env & { OAUTH_COOKIE_SECRET?: string }).OAUTH_COOKIE_SECRET;
  if (typeof custom === "string" && custom.length > 0) {
    return custom;
  }
  return env.GOOGLE_CLIENT_SECRET ?? "";
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlDecode(value: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) {
    return null;
  }
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((value.length + 3) % 4);
  try {
    const binary = atob(padded);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

async function oauthAesKey(secret: string): Promise<CryptoKey> {
  const digest = await sha256Bytes(`califit:oauth-refresh-cookie:v1:${secret}`);
  return crypto.subtle.importKey("raw", digest as BufferSource, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function sealRefreshCookie(secret: string, refreshToken: string): Promise<string> {
  const key = await oauthAesKey(secret);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const payload = JSON.stringify({ v: 1, rt: refreshToken });
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(payload)));
  const packed = new Uint8Array(iv.length + cipher.length);
  packed.set(iv, 0);
  packed.set(cipher, iv.length);
  return base64UrlEncode(packed);
}

export async function openRefreshCookie(secret: string, sealed: string): Promise<string | null> {
  if (!secret || !sealed || sealed.length > 8192) {
    return null;
  }
  const packed = base64UrlDecode(sealed);
  if (!packed || packed.length < 28) {
    return null;
  }
  try {
    const key = await oauthAesKey(secret);
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: packed.slice(0, 12) },
      key,
      packed.slice(12),
    );
    const parsed = JSON.parse(new TextDecoder().decode(plain)) as unknown;
    if (!isRecord(parsed) || parsed.v !== 1 || typeof parsed.rt !== "string" || parsed.rt.trim().length === 0) {
      return null;
    }
    return parsed.rt;
  } catch {
    return null;
  }
}

function readCookie(request: Request, name: string): string | null {
  const raw = request.headers.get("Cookie");
  if (!raw) {
    return null;
  }
  for (const part of raw.split(";")) {
    const trimmed = part.trim();
    const eq = trimmed.indexOf("=");
    if (eq <= 0) {
      continue;
    }
    if (trimmed.slice(0, eq).trim() === name) {
      return trimmed.slice(eq + 1).trim();
    }
  }
  return null;
}

function buildCookieHeader(request: Request, value: string, maxAgeSeconds: number): string {
  const isHttps = (() => {
    try {
      return new URL(request.url).protocol === "https:";
    } catch {
      return true;
    }
  })();
  const attrs = [
    `${COOKIE_NAME}=${value}`,
    "HttpOnly",
    "SameSite=Strict",
    "Path=/v1/oauth",
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isHttps) {
    attrs.push("Secure");
  }
  return attrs.join("; ");
}

function sameOriginAllowed(request: Request): boolean {
  const origin = request.headers.get("Origin");
  if (!origin) {
    return false;
  }
  const fetchSite = request.headers.get("Sec-Fetch-Site");
  if (fetchSite !== "same-origin") {
    return false;
  }
  const ct = request.headers.get("Content-Type") ?? "";
  if (!ct.toLowerCase().startsWith("application/json")) {
    return false;
  }
  try {
    return origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

function nonEmptyString(value: unknown, maxLen: number): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > maxLen) {
    return null;
  }
  return trimmed;
}

async function postGoogleToken(
  params: URLSearchParams,
  fetchImpl: typeof fetch,
): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; status: number; wipeCookie?: boolean; errCode?: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetchImpl(GOOGLE_TOKEN_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: params.toString(),
      signal: controller.signal,
    });
  } catch {
    clearTimeout(timer);
    return { ok: false, status: 502 };
  }
  clearTimeout(timer);

  if (response.status === 429) {
    return { ok: false, status: 429 };
  }
  if (response.status >= 500) {
    return { ok: false, status: 502 };
  }

  let parsed: unknown;
  try {
    parsed = await response.json();
  } catch {
    return { ok: false, status: 502 };
  }
  if (!response.ok || !isRecord(parsed)) {
    const errCode = isRecord(parsed) && typeof parsed.error === "string" ? parsed.error : "";
    const wipeCookie = response.status === 401 || response.status === 403 || errCode === "invalid_grant";
    return { ok: false, status: 401, wipeCookie, ...(errCode ? { errCode } : {}) };
  }
  return { ok: true, data: parsed };
}

/**
 * Datenbankloser OAuth-Code-Austausch für Google Drive BYOS:
 * - Versiegelt den langlebigen `refresh_token` mit AES-GCM in einem `HttpOnly; SameSite=Strict; Path=/v1/oauth`-Cookie.
 * - Liefert den `refresh_token` NIEMALS an Browser-JS / IndexedDB aus.
 */
export async function exchangeDriveCode(
  request: Request,
  env: Env,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  if (!driveSyncConfigured(env)) {
    return oauthJson({ code: "not_found" }, 404);
  }
  if (!sameOriginAllowed(request)) {
    return oauthJson({ code: "forbidden" }, 403);
  }
  if (!checkRateLimit(request)) {
    return oauthJson({ code: "rate_limited" }, 429, { "Retry-After": "60" });
  }
  const bytes = await readBody(request, MAX_OAUTH_BODY);
  if (bytes instanceof Response) {
    return bytes;
  }
  const parsed = parseJson(bytes);
  const code = isRecord(parsed) ? nonEmptyString(parsed.code, 2048) : null;
  if (!code) {
    return oauthJson({ code: "invalid_request" }, 400);
  }
  const params = new URLSearchParams({
    code,
    client_id: env.GOOGLE_CLIENT_ID ?? "",
    client_secret: env.GOOGLE_CLIENT_SECRET ?? "",
    redirect_uri: "postmessage",
    grant_type: "authorization_code",
  });
  const result = await postGoogleToken(params, fetchImpl);
  if (!result.ok) {
    const extra = result.status === 429 ? { "Retry-After": "60" } : undefined;
    return oauthJson({ code: "oauth_exchange_failed" }, result.status, extra);
  }
  const accessToken = nonEmptyString(result.data.access_token, 4096);
  const expiresIn =
    typeof result.data.expires_in === "number" && Number.isFinite(result.data.expires_in)
      ? Math.trunc(result.data.expires_in)
      : 3600;
  const refreshToken = nonEmptyString(result.data.refresh_token, 4096);
  const scope = typeof result.data.scope === "string" ? result.data.scope : "";
  if (!accessToken) {
    return oauthJson({ code: "oauth_exchange_failed" }, 502);
  }
  const headers = new Headers();
  if (refreshToken) {
    const sealed = await sealRefreshCookie(cookieSecretOf(env), refreshToken);
    headers.set("Set-Cookie", buildCookieHeader(request, sealed, COOKIE_MAX_AGE_S));
  } else {
    headers.set("Set-Cookie", buildCookieHeader(request, "", 0));
  }
  return oauthJson(
    {
      accessToken,
      refreshSession: Boolean(refreshToken),
      expiresIn,
      scope,
    },
    200,
    headers,
  );
}

/**
 * Datenbanklose Token-Erneuerung ausschließlich über das AES-GCM-versiegelte `HttpOnly`-Cookie.
 * Verhindert XSS-Token-Diebstahl und schließt Missbrauch als offener Client-Secret-Proxy aus.
 */
export async function refreshDriveToken(
  request: Request,
  env: Env,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  if (!driveSyncConfigured(env)) {
    return oauthJson({ code: "not_found" }, 404);
  }
  if (!sameOriginAllowed(request)) {
    return oauthJson({ code: "forbidden" }, 403);
  }
  if (!checkRateLimit(request)) {
    return oauthJson({ code: "rate_limited" }, 429, { "Retry-After": "60" });
  }
  const bytes = await readBody(request, MAX_OAUTH_BODY);
  if (bytes instanceof Response) {
    return bytes;
  }
  const rawCookie = readCookie(request, COOKIE_NAME);
  const refreshToken = rawCookie ? await openRefreshCookie(cookieSecretOf(env), rawCookie) : null;
  if (!refreshToken) {
    return oauthJson(
      { code: "missing_refresh_cookie" },
      401,
      { "Set-Cookie": buildCookieHeader(request, "", 0) },
    );
  }
  const params = new URLSearchParams({
    refresh_token: refreshToken,
    client_id: env.GOOGLE_CLIENT_ID ?? "",
    client_secret: env.GOOGLE_CLIENT_SECRET ?? "",
    grant_type: "refresh_token",
  });
  const result = await postGoogleToken(params, fetchImpl);
  if (!result.ok) {
    const extra: Record<string, string> = {};
    if (result.status === 429) {
      extra["Retry-After"] = "60";
    }
    if (result.status === 401 && result.wipeCookie) {
      extra["Set-Cookie"] = buildCookieHeader(request, "", 0);
    }
    return oauthJson({ code: "oauth_refresh_failed", ...(result.errCode ? { reason: result.errCode } : {}) }, result.status, extra);
  }
  const accessToken = nonEmptyString(result.data.access_token, 4096);
  const expiresIn =
    typeof result.data.expires_in === "number" && Number.isFinite(result.data.expires_in)
      ? Math.trunc(result.data.expires_in)
      : 3600;
  const scope = typeof result.data.scope === "string" ? result.data.scope : "";
  if (!accessToken) {
    return oauthJson({ code: "oauth_refresh_failed" }, 502);
  }
  const rotated = nonEmptyString(result.data.refresh_token, 4096);
  const okHeaders = new Headers();
  if (rotated) {
    const sealed = await sealRefreshCookie(cookieSecretOf(env), rotated);
    okHeaders.set("Set-Cookie", buildCookieHeader(request, sealed, COOKIE_MAX_AGE_S));
  }
  return oauthJson({ accessToken, expiresIn, scope }, 200, okHeaders);
}

/**
 * Datenbankloser OAuth-Logout: Widerruft den Google-Refresh-Token best-effort und löscht das `HttpOnly`-Cookie.
 */
export async function logoutDriveToken(
  request: Request,
  env: Env,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  if (!driveSyncConfigured(env)) {
    return oauthJson({ code: "not_found" }, 404);
  }
  if (!sameOriginAllowed(request)) {
    return oauthJson({ code: "forbidden" }, 403);
  }
  if (!checkRateLimit(request)) {
    return oauthJson({ code: "rate_limited" }, 429, { "Retry-After": "60" });
  }
  const rawCookie = readCookie(request, COOKIE_NAME);
  const refreshToken = rawCookie ? await openRefreshCookie(cookieSecretOf(env), rawCookie) : null;
  if (refreshToken) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5_000);
    try {
      await fetchImpl(GOOGLE_REVOKE_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: refreshToken }).toString(),
        signal: controller.signal,
      });
    } catch {
      // Best-effort Google-Revoke
    } finally {
      clearTimeout(timer);
    }
  }
  return oauthJson(
    { loggedOut: true },
    200,
    { "Set-Cookie": buildCookieHeader(request, "", 0) },
  );
}

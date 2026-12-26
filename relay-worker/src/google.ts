const CERTS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const SKEW_SECONDS = 60;
const ISSUERS = new Set(["accounts.google.com", "https://accounts.google.com"]);

type CertCache = { keys: Map<string, CryptoKey>; expiresAtMs: number; missRefreshed: boolean };

let certCache: CertCache | null = null;
let generation = 0;
let pending: Promise<boolean> | null = null;

export function resetGoogleCertCache(): void {
  generation += 1;
  certCache = null;
  pending = null;
}

export async function verifyGoogleIdToken(
  idToken: string,
  clientId: string,
  nowSeconds: number,
): Promise<{ sub: string; givenName: string } | null> {
  if (clientId.length === 0) {
    return null;
  }
  const parts = idToken.split(".");
  if (parts.length !== 3) {
    return null;
  }
  const headerBytes = decodeBase64Url(parts[0] ?? "");
  const payloadBytes = decodeBase64Url(parts[1] ?? "");
  const signature = decodeBase64Url(parts[2] ?? "");
  if (headerBytes === null || payloadBytes === null || signature === null) {
    return null;
  }
  const header = parseObject(headerBytes);
  const payload = parseObject(payloadBytes);
  if (header === null || payload === null) {
    return null;
  }
  if (header.alg !== "RS256" || typeof header.kid !== "string" || header.kid.length === 0) {
    return null;
  }
  if (!claimsOk(payload, clientId, nowSeconds)) {
    return null;
  }
  const key = await keyForKid(header.kid, Date.now());
  if (key === null) {
    return null;
  }
  const signingInput = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
  const valid = await crypto.subtle.verify({ name: "RSASSA-PKCS1-v1_5" }, key, signature, signingInput);
  if (!valid || typeof payload.sub !== "string") {
    return null;
  }
  return { sub: payload.sub, givenName: givenNameOf(payload.given_name) };
}

/** Vorname aus dem Token. Eine E-Mail wird nicht übernommen. */
export function givenNameOf(value: unknown): string {
  if (typeof value !== "string") {
    return "";
  }
  const cleaned = Array.from(value.replace(/[\u0000-\u001F\u007F]/g, "").trim()).slice(0, 40).join("");
  if (cleaned.length === 0 || cleaned.includes("@")) {
    return "";
  }
  return cleaned;
}

async function keyForKid(kid: string, nowMs: number): Promise<CryptoKey | null> {
  if (certCache === null || nowMs >= certCache.expiresAtMs) {
    if (!(await refreshCerts(nowMs)) || certCache === null) {
      return null;
    }
  }
  const cached = certCache.keys.get(kid);
  if (cached !== undefined) {
    return cached;
  }
  if (certCache.missRefreshed) {
    return null;
  }
  const previous = certCache;
  if (!(await refreshCerts(nowMs))) {
    if (certCache === previous) {
      previous.missRefreshed = true;
    }
    return null;
  }
  const found = certCache?.keys.get(kid);
  if (found === undefined) {
    if (certCache !== null) {
      certCache.missRefreshed = true;
    }
    return null;
  }
  return found;
}

async function refreshCerts(nowMs: number): Promise<boolean> {
  if (pending !== null) {
    return pending;
  }
  const ticket = generation;
  const task = fetchCerts(nowMs, ticket).finally(() => {
    if (pending === task) {
      pending = null;
    }
  });
  pending = task;
  return task;
}

async function fetchCerts(nowMs: number, ticket: number): Promise<boolean> {
  try {
    const response = await fetch(CERTS_URL);
    if (ticket !== generation || !response.ok) {
      return false;
    }
    const maxAge = maxAgeSeconds(response.headers.get("cache-control"));
    const keys = await importCerts(await response.json());
    if (ticket !== generation) {
      return false;
    }
    certCache = { keys, expiresAtMs: nowMs + maxAge * 1000, missRefreshed: false };
    return true;
  } catch {
    return false;
  }
}

function claimsOk(payload: Record<string, unknown>, clientId: string, nowSeconds: number): boolean {
  if (typeof payload.iss !== "string" || !ISSUERS.has(payload.iss)) {
    return false;
  }
  if (payload.aud !== clientId) {
    return false;
  }
  if (typeof payload.exp !== "number" || !Number.isFinite(payload.exp)) {
    return false;
  }
  if (typeof payload.iat !== "number" || !Number.isFinite(payload.iat)) {
    return false;
  }
  if (nowSeconds > payload.exp + SKEW_SECONDS) {
    return false;
  }
  if (payload.iat > nowSeconds + SKEW_SECONDS) {
    return false;
  }
  if (Object.prototype.hasOwnProperty.call(payload, "nbf")) {
    if (typeof payload.nbf !== "number" || !Number.isFinite(payload.nbf) || payload.nbf > nowSeconds + SKEW_SECONDS) {
      return false;
    }
  }
  return typeof payload.sub === "string" && payload.sub.length > 0 && payload.sub.length <= 255 && !payload.sub.includes(" ");
}

function maxAgeSeconds(header: string | null): number {
  const match = /(?:^|,\s*)max-age=(\d+)/i.exec(header ?? "");
  if (match === null) {
    return 0;
  }
  return Number(match[1]);
}

async function importCerts(parsed: unknown): Promise<Map<string, CryptoKey>> {
  if (typeof parsed !== "object" || parsed === null || !("keys" in parsed) || !Array.isArray(parsed.keys)) {
    throw new Error("certs");
  }
  const keys = new Map<string, CryptoKey>();
  for (const entry of parsed.keys) {
    if (typeof entry !== "object" || entry === null) {
      continue;
    }
    const jwk = entry as JsonWebKey & { kid?: string };
    if (jwk.kty !== "RSA" || typeof jwk.kid !== "string" || jwk.kid.length === 0) {
      continue;
    }
    if (jwk.alg !== undefined && jwk.alg !== "RS256") {
      continue;
    }
    const key = await crypto.subtle.importKey(
      "jwk",
      jwk,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
    keys.set(jwk.kid, key);
  }
  if (keys.size === 0) {
    throw new Error("certs");
  }
  return keys;
}

function parseObject(bytes: Uint8Array): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return null;
    }
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

function decodeBase64Url(input: string): Uint8Array | null {
  if (input.length === 0 || !/^[A-Za-z0-9_-]+$/.test(input)) {
    return null;
  }
  const padded = input + "=".repeat((4 - (input.length % 4)) % 4);
  const base64 = padded.replaceAll("-", "+").replaceAll("_", "/");
  try {
    const binary = atob(base64);
    const out = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      out[index] = binary.charCodeAt(index);
    }
    return out;
  } catch {
    return null;
  }
}

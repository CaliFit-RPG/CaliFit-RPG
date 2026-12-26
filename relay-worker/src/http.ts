const BEARER_PREFIX = "Bearer ";
const MAX_TOKEN_CHARS = 256;
const SENSITIVE_QUERY_KEYS = new Set([
  "token",
  "authorization",
  "access_token",
  "accesstoken",
  "devicekey",
  "device_key",
  "code",
  "refresh_token",
  "refreshtoken",
  "id_token",
  "idtoken",
  "admin_token",
  "admintoken",
  "family_token",
  "familytoken",
]);

export function json(body: unknown, status: number, extra?: HeadersInit): Response {
  const headers = new Headers(extra);
  headers.set("content-type", "application/json; charset=utf-8");
  headers.set("cache-control", "no-store");
  headers.set("x-content-type-options", "nosniff");
  headers.set("referrer-policy", "no-referrer");
  headers.set("content-security-policy", "default-src 'none'; frame-ancestors 'none'");
  headers.set("x-frame-options", "DENY");
  headers.set("strict-transport-security", "max-age=31536000; includeSubDomains");
  return new Response(JSON.stringify(body), { status, headers });
}

export function bearerToken(request: Request): string | null {
  const header = request.headers.get("Authorization");
  if (header === null || !header.startsWith(BEARER_PREFIX)) {
    return null;
  }
  const token = header.slice(BEARER_PREFIX.length);
  if (token.length === 0 || token.length > MAX_TOKEN_CHARS || token.includes(" ")) {
    return null;
  }
  return token;
}

export function tokenInQuery(url: URL): boolean {
  for (const key of url.searchParams.keys()) {
    if (SENSITIVE_QUERY_KEYS.has(key.toLowerCase())) {
      return true;
    }
  }
  return false;
}

export async function readBody(request: Request, limit: number): Promise<Uint8Array | Response> {
  const declared = request.headers.get("content-length");
  if (declared !== null) {
    const size = Number(declared);
    if (!Number.isInteger(size) || size < 0 || size > limit) {
      return json({ code: "payload_too_large" }, 413);
    }
  }
  if (!request.body) {
    return new Uint8Array(0);
  }
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const step = await reader.read();
      if (step.done) {
        break;
      }
      const value = step.value;
      if (value) {
        total += value.byteLength;
        if (total > limit) {
          await reader.cancel().catch(() => undefined);
          return json({ code: "payload_too_large" }, 413);
        }
        chunks.push(value);
      }
    }
  } finally {
    reader.releaseLock();
  }
  if (chunks.length === 0) {
    return new Uint8Array(0);
  }
  if (chunks.length === 1) {
    return chunks[0] ?? new Uint8Array(0);
  }
  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return combined;
}

export function parseJson(bytes: Uint8Array): unknown | undefined {
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return undefined;
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isDailyLimit(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /quota|daily limit|too many requests/i.test(message);
}

export function isOverloaded(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /overloaded|seq_conflict_exhausted/i.test(message);
}

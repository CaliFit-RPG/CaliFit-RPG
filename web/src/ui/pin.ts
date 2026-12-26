const PIN_PATTERN = /^\d{4}$/;
const PBKDF2_PREFIX = "pbkdf2-v1:";
const PBKDF2_ITERATIONS = 100_000;
const SALT_BYTES = 16;

export function isValidPin(value: string): boolean {
  return PIN_PATTERN.test(value.trim());
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(hex: string): Uint8Array | null {
  if (hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) {
    return null;
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function legacyHashPin(clean: string): Promise<string> {
  const data = new TextEncoder().encode(`califit-pin-v1:${clean}`);
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const digest = await crypto.subtle.digest("SHA-256", data);
    return bytesToHex(new Uint8Array(digest));
  }
  let hash = 2166136261;
  for (const byte of data) {
    hash ^= byte;
    hash = Math.imul(hash, 16777619);
  }
  return `fnv-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

async function derivePbkdf2(clean: string, salt: Uint8Array): Promise<string | null> {
  if (typeof crypto === "undefined" || !crypto.subtle) {
    return null;
  }
  try {
    const baseKey = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(`califit-pin-v2:${clean}`),
      "PBKDF2",
      false,
      ["deriveBits"],
    );
    const bits = await crypto.subtle.deriveBits(
      { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations: PBKDF2_ITERATIONS },
      baseKey,
      256,
    );
    return bytesToHex(new Uint8Array(bits));
  } catch {
    return null;
  }
}

/** Gesalzener PBKDF2-SHA256-Hash der 4-stelligen Geräte-PIN (Kindersicherung auf diesem Gerät; erfordert WebCrypto). */
export async function hashPin(pin: string): Promise<string> {
  const clean = pin.trim();
  if (!isValidPin(clean)) {
    throw new Error("invalid_pin");
  }
  if (typeof crypto === "undefined" || !crypto.subtle || typeof crypto.getRandomValues !== "function") {
    throw new Error("webcrypto_unavailable");
  }
  const salt = new Uint8Array(SALT_BYTES);
  crypto.getRandomValues(salt);
  const derived = await derivePbkdf2(clean, salt);
  if (derived === null) {
    throw new Error("pbkdf2_failed");
  }
  return `${PBKDF2_PREFIX}${bytesToHex(salt)}:${derived}`;
}

/** Erkennt ältere ungesalzene SHA-256-Hashes, die beim nächsten Login still auf PBKDF2 angehoben werden können. */
export function needsPinUpgrade(storedHash: string): boolean {
  return storedHash.length > 0 && !storedHash.startsWith(PBKDF2_PREFIX);
}

export async function verifyPin(pin: string, expectedHash: string): Promise<boolean> {
  if (!isValidPin(pin) || expectedHash.length === 0) {
    return false;
  }
  const clean = pin.trim();
  if (expectedHash.startsWith(PBKDF2_PREFIX)) {
    const parts = expectedHash.slice(PBKDF2_PREFIX.length).split(":");
    if (parts.length !== 2) {
      return false;
    }
    const salt = hexToBytes(parts[0] ?? "");
    const expected = parts[1] ?? "";
    if (!salt || expected.length === 0) {
      return false;
    }
    const derived = await derivePbkdf2(clean, salt);
    return derived !== null && constantTimeEqual(derived, expected);
  }
  return constantTimeEqual(await legacyHashPin(clean), expectedHash);
}

/** Exponentielle Sperrzeit nach wiederholten Fehlversuchen (ab dem 5. Fehlversuch: 30 s, 60 s, 120 s, max. 300 s). */
export function pinLockoutMs(failedAttempts: number): number {
  if (!Number.isFinite(failedAttempts) || failedAttempts < 5) {
    return 0;
  }
  return Math.min(300_000, 30_000 * 2 ** Math.min(4, Math.floor(failedAttempts) - 5));
}

export function encodePinLockout(fails: number, until: number): string {
  return `${Math.max(0, Math.trunc(fails))}:${Math.max(0, Math.trunc(until))}`;
}

export function decodePinLockout(raw: string | null): { fails: number; until: number } {
  if (!raw) {
    return { fails: 0, until: 0 };
  }
  const [fRaw, uRaw] = raw.split(":");
  const fails = Number(fRaw);
  const until = Number(uRaw);
  return {
    fails: Number.isFinite(fails) && fails > 0 ? Math.trunc(fails) : 0,
    until: Number.isFinite(until) && until > 0 ? Math.trunc(until) : 0,
  };
}

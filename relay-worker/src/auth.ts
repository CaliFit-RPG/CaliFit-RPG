// Tokenvergleich nur über SHA-256 und crypto.subtle.timingSafeEqual.
// Kein Vergleich der Rohlinge, damit Länge und Inhalt nicht lecken.

export async function sha256Bytes(text: string): Promise<Uint8Array> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return new Uint8Array(digest);
}

export function timingSafeEqualBytes(left: Uint8Array, right: Uint8Array): boolean {
  if (left.byteLength !== 32 || right.byteLength !== 32) {
    return false;
  }
  return crypto.subtle.timingSafeEqual(left, right);
}

export function hexToBytes(hex: string): Uint8Array | null {
  if (!/^[0-9a-f]{64}$/.test(hex)) {
    return null;
  }
  const out = new Uint8Array(32);
  for (let index = 0; index < 32; index += 1) {
    out[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  }
  return out;
}

export function bytesToHex(bytes: Uint8Array): string {
  let hex = "";
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, "0");
  }
  return hex;
}

export async function hashesMatch(storedHex: string, token: string): Promise<boolean> {
  const expected = hexToBytes(storedHex);
  if (!expected) {
    return false;
  }
  const given = await sha256Bytes(token);
  return timingSafeEqualBytes(given, expected);
}

export async function secretMatches(secret: string, token: string): Promise<boolean> {
  if (!secret) {
    return false;
  }
  const given = await sha256Bytes(token);
  const expected = await sha256Bytes(secret);
  return timingSafeEqualBytes(given, expected);
}

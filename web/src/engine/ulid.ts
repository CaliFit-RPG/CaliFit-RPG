const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

type RandomBytes = { getRandomValues(array: Uint8Array): Uint8Array };

/** 26 Zeichen, Zeit zuerst. Zufall über `crypto.getRandomValues`, sofern keine Bytes übergeben werden. */
export function newUlid(nowMillis: number = Date.now(), random?: Uint8Array): string {
  if (!Number.isInteger(nowMillis) || nowMillis < 0) {
    throw new Error("Zeitpunkt");
  }
  const noise = new Uint8Array(10);
  if (random) {
    if (random.length !== 10) {
      throw new Error("Zufall");
    }
    noise.set(random);
  } else {
    const source = (globalThis as { crypto?: RandomBytes }).crypto;
    if (!source) {
      throw new Error("crypto.getRandomValues fehlt");
    }
    source.getRandomValues(noise);
  }
  const bytes = new Uint8Array(16);
  let time = nowMillis;
  for (let index = 5; index >= 0; index -= 1) {
    bytes[index] = time & 0xff;
    time = Math.trunc(time / 256);
  }
  bytes.set(noise, 6);
  return encodeUlid(bytes);
}

/** Dieselbe Bitaufteilung wie `Ulid.encodeUlid` im Kotlin-Client. */
export function encodeUlid(data: Uint8Array): string {
  if (data.length !== 16) {
    throw new Error("ULID");
  }
  const at = (index: number): number => data[index];
  const chars = [
    CROCKFORD[(at(0) & 224) >> 5],
    CROCKFORD[at(0) & 31],
    CROCKFORD[(at(1) & 248) >> 3],
    CROCKFORD[((at(1) & 7) << 2) | ((at(2) & 192) >> 6)],
    CROCKFORD[(at(2) & 62) >> 1],
    CROCKFORD[((at(2) & 1) << 4) | ((at(3) & 240) >> 4)],
    CROCKFORD[((at(3) & 15) << 1) | ((at(4) & 128) >> 7)],
    CROCKFORD[(at(4) & 124) >> 2],
    CROCKFORD[((at(4) & 3) << 3) | ((at(5) & 224) >> 5)],
    CROCKFORD[at(5) & 31],
    CROCKFORD[(at(6) & 248) >> 3],
    CROCKFORD[((at(6) & 7) << 2) | ((at(7) & 192) >> 6)],
    CROCKFORD[(at(7) & 62) >> 1],
    CROCKFORD[((at(7) & 1) << 4) | ((at(8) & 240) >> 4)],
    CROCKFORD[((at(8) & 15) << 1) | ((at(9) & 128) >> 7)],
    CROCKFORD[(at(9) & 124) >> 2],
    CROCKFORD[((at(9) & 3) << 3) | ((at(10) & 224) >> 5)],
    CROCKFORD[at(10) & 31],
    CROCKFORD[(at(11) & 248) >> 3],
    CROCKFORD[((at(11) & 7) << 2) | ((at(12) & 192) >> 6)],
    CROCKFORD[(at(12) & 62) >> 1],
    CROCKFORD[((at(12) & 1) << 4) | ((at(13) & 240) >> 4)],
    CROCKFORD[((at(13) & 15) << 1) | ((at(14) & 128) >> 7)],
    CROCKFORD[(at(14) & 124) >> 2],
    CROCKFORD[((at(14) & 3) << 3) | ((at(15) & 224) >> 5)],
    CROCKFORD[at(15) & 31],
  ];
  return chars.join("");
}

export function isUlid(value: string): boolean {
  if (value.length !== 26) {
    return false;
  }
  for (const char of value) {
    if (!CROCKFORD.includes(char)) {
      return false;
    }
  }
  return true;
}

const MAX_ULID_TIME = 0xffffffffffff;

/** Dekodiert den 48-Bit-Millisekunden-Zeitstempel einer gültigen 26-stelligen ULID (oder NaN bei ungültiger ULID). */
export function decodeUlidTime(id: string): number {
  if (typeof id !== "string" || id.length !== 26) {
    return Number.NaN;
  }
  const firstIdx = CROCKFORD.indexOf(id[0] ?? "");
  if (firstIdx < 0 || firstIdx > 7) {
    return Number.NaN;
  }
  let ms = 0;
  for (let i = 0; i < 10; i += 1) {
    const ch = id[i];
    if (ch === undefined) {
      return Number.NaN;
    }
    const idx = CROCKFORD.indexOf(ch);
    if (idx < 0) {
      return Number.NaN;
    }
    ms = ms * 32 + idx;
  }
  for (let i = 10; i < 26; i += 1) {
    if (CROCKFORD.indexOf(id[i] ?? "") < 0) {
      return Number.NaN;
    }
  }
  return ms >= 0 && ms <= MAX_ULID_TIME ? ms : Number.NaN;
}

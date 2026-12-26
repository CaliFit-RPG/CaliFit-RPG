/** Dieselbe Schwelle wie im Worker. Die Sperre bleibt aus, solange das Minimum darunter liegt. */
export const APP_LOCK_VERSION = "0.4.0";

/** 426 nur, wenn [minimum] mindestens 0.4.0 ist und [header] kleiner ist. */
export function updateRequired(header: string, minimum: string): boolean {
  if (appVersionOlder(minimum, APP_LOCK_VERSION)) {
    return false;
  }
  return appVersionOlder(header, minimum);
}

/** Wahr, wenn local kleiner als required ist. Unlesbare Nummern gelten als älter. */
export function appVersionOlder(local: string, required: string): boolean {
  const left = semver(local);
  const right = semver(required);
  if (left === null || right === null) {
    return true;
  }
  const count = Math.max(left.length, right.length);
  for (let index = 0; index < count; index += 1) {
    const part = left[index] ?? 0;
    const floor = right[index] ?? 0;
    if (part !== floor) {
      return part < floor;
    }
  }
  return false;
}

function semver(text: string): number[] | null {
  const parts = text.trim().split(".");
  if (parts.length === 0 || parts.some((part) => part.length === 0 || [...part].some((char) => char < "0" || char > "9"))) {
    return null;
  }
  return parts.map((part) => Number(part));
}

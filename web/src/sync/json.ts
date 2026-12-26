export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

export type JsonObject = { [key: string]: JsonValue };

export function isObject(value: JsonValue | null): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseJson(text: string): JsonValue | null {
  try {
    return JSON.parse(text) as JsonValue;
  } catch {
    return null;
  }
}

export function textField(record: JsonObject, key: string): string | null {
  const value = record[key];
  return typeof value === "string" ? value : null;
}

export function intField(record: JsonObject, key: string): number | null {
  const value = record[key];
  if (typeof value !== "number" || !Number.isInteger(value)) {
    return null;
  }
  return value;
}

export function longField(record: JsonObject, key: string): number | null {
  return intField(record, key);
}

export function exactKeys(record: JsonObject, keys: readonly string[]): boolean {
  const got = Object.keys(record);
  return got.length === keys.length && keys.every((key) => Object.prototype.hasOwnProperty.call(record, key));
}

/** Sortierte Schlüssel, keine Leerzeichen. Gleiche Form wie canonicalJson im Kotlin-Client. */
export function canonicalJson(value: JsonValue): string {
  if (value === null) {
    return "null";
  }
  if (typeof value === "boolean") {
    return value ? "true" : "false";
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value) || !Number.isInteger(value)) {
      throw new Error("Zahl");
    }
    return String(value);
  }
  if (typeof value === "string") {
    return quote(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  }
  const keys = Object.keys(value).sort();
  return `{${keys.map((key) => `${quote(key)}:${canonicalJson(value[key] ?? null)}`).join(",")}}`;
}

function quote(value: string): string {
  let out = '"';
  for (const char of value) {
    switch (char) {
      case '"':
        out += '\\"';
        break;
      case "\\":
        out += "\\\\";
        break;
      case "\b":
        out += "\\b";
        break;
      case "\f":
        out += "\\f";
        break;
      case "\n":
        out += "\\n";
        break;
      case "\r":
        out += "\\r";
        break;
      case "\t":
        out += "\\t";
        break;
      default:
        if (char < " ") {
          out += `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`;
        } else {
          out += char;
        }
    }
  }
  return `${out}"`;
}

import { PERSON_ID_PATTERN, isUlid, newUlid } from "../engine";
import type { ApiResponse, FamilySyncApi } from "./api";
import type { TokenStore } from "./memory";

export type JoinOffer = { readonly familyToken: string };

export type FamilyRoute =
  | { readonly kind: "none" }
  | { readonly kind: "setup"; readonly familyToken: string; readonly adminToken: string }
  | { readonly kind: "join"; readonly familyToken: string }
  | { readonly kind: "drive"; readonly folderId: string }
  | { readonly kind: "cloud"; readonly inviteToken: string };

const SETUP_PATH = "/setup";
const JOIN_PATH = "/join";
const ROOT_PATH = "/";

function normalizePath(path: string): string {
  if (path.length > 1 && path.endsWith("/")) {
    return path.slice(0, -1);
  }
  return path;
}

function decodePair(fragment: string): Record<string, string> | null {
  if (fragment.length === 0) {
    return null;
  }
  const params: Record<string, string> = {};
  try {
    for (const pair of fragment.split("&")) {
      const cut = pair.indexOf("=");
      if (cut <= 0) {
        return null;
      }
      const key = decodeURIComponent(pair.slice(0, cut));
      const value = decodeURIComponent(pair.slice(cut + 1));
      params[key] = value;
    }
  } catch {
    return null;
  }
  return params;
}

function tokenInHead(path: string, token: string): boolean {
  return token.length > 0 && (path.includes(token) || path.includes("t="));
}

/** Beitrittslink der eigenen Herkunft. Token nur im Fragment, ohne `u` und ohne Admin-Token. */
export function joinUrl(origin: string, familyToken: string): string {
  if (origin.trim().length === 0 || familyToken.trim().length === 0) {
    throw new Error("leer");
  }
  const base = `${origin.replace(/\/$/, "")}${JOIN_PATH}`;
  const link = `${base}#v=1&t=${encodeURIComponent(familyToken)}`;
  const head = link.slice(0, link.indexOf("#"));
  if (head.includes(familyToken) || head.includes("t=")) {
    throw new Error("fragment");
  }
  return link;
}

export function familyRoute(path: string, fragment: string): FamilyRoute {
  const base = normalizePath(path);
  const params = decodePair(fragment);
  if (params && typeof params.cloud === "string" && /^[A-Za-z0-9_-]{16,128}$/.test(params.cloud)) {
    return { kind: "cloud", inviteToken: params.cloud };
  }
  if (params && typeof params.drive === "string" && /^[A-Za-z0-9_-]{8,128}$/.test(params.drive)) {
    return { kind: "drive", folderId: params.drive };
  }
  if (base === SETUP_PATH) {
    if (!params || params.v !== "1") {
      return { kind: "none" };
    }
    const familyToken = params.t ?? "";
    const adminToken = params.a ?? "";
    if (familyToken.length === 0 || adminToken.length === 0 || tokenInHead(base, familyToken) || tokenInHead(base, adminToken)) {
      return { kind: "none" };
    }
    return { kind: "setup", familyToken, adminToken };
  }
  if (base !== JOIN_PATH && base !== ROOT_PATH) {
    return { kind: "none" };
  }
  if (!params || params.v !== "1") {
    return { kind: "none" };
  }
  if (Object.keys(params).some((key) => key.toLowerCase() === "admintoken" || key === "a")) {
    return { kind: "none" };
  }
  const familyToken = params.t ?? "";
  if (familyToken.length === 0 || tokenInHead(base, familyToken)) {
    return { kind: "none" };
  }
  return { kind: "join", familyToken };
}

/** Wie `storeJoin`: Token und Person merken, genau ein join. */
export function storeJoin(tokens: TokenStore, api: FamilySyncApi, personId: string, offer: JoinOffer): Promise<ApiResponse> {
  if (!PERSON_ID_PATTERN.test(personId)) {
    return Promise.reject(new Error("person"));
  }
  tokens.familyToken = offer.familyToken;
  if (!isUlid(tokens.deviceId)) {
    tokens.deviceId = newUlid();
  }
  tokens.personId = personId;
  return api.join(tokens.deviceId, personId);
}

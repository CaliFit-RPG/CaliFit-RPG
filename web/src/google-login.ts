import { isFamilyId, type PersonId } from "./engine";

export const GIS_SRC = "https://accounts.google.com/gsi/client?hl=de";
export const HINT_DENIED = "Anmeldung hat nicht geklappt.";
export const HINT_LINK = "Verknüpfen hat nicht geklappt.";
export const HINT_WAIT = "Kurz warten.";
export const HINT_JOIN_FIRST = "Erst der Familie beitreten, dann mit Google verknüpfen.";
export const HINT_GOOGLE_REJECTED = "Google-Anmeldung wurde abgelehnt. Bitte nochmal versuchen.";
export const HINT_SESSION_LIMIT = "Zu viele Anmeldungen. Bitte später nochmal.";
export const HINT_PERSON_MISMATCH = "Hier ist schon ein anderer Account angemeldet.";
export const HINT_NOT_IN_FAMILY = "Dieser Account ist noch nicht freigegeben. Bitte mit Google anmelden.";
export const HINT_NOT_CONFIRMED = "Anmeldung nicht bestätigt. Bitte neu mit Google anmelden.";
export const DISCARD_TITLE = "Lokale Einträge verwerfen?";
export const MENU_LINK = "Mit Google verknüpfen";
export const MENU_LINKED = "Mit Google verbunden";
export const SIGN_IN_AGAIN = "Mit Google anmelden";
export const LINKED_LABEL = "Verknüpft";

export const GIS_BUTTON = {
  type: "standard",
  theme: "outline",
  size: "large",
  text: "signin_with",
  shape: "rectangular",
  locale: "de",
} as const;

export type HealthFlags = {
  familyJoin: boolean;
  googleClientId: string | null;
  driveSync?: boolean;
  googlePickerApiKey?: string;
  cloudSync?: boolean;
  cloudSetupDone?: boolean;
  cloudAuthenticated?: boolean;
};

export type HealthLoad = { ok: true; flags: HealthFlags } | { ok: false };

export type GisCredential = { credential?: unknown };

export type GisConfig = {
  client_id: string;
  auto_select: boolean;
  use_fedcm_for_button: true;
  callback: (response: GisCredential) => void;
};

export type GoogleAccounts = {
  accounts?: {
    id?: {
      initialize: (config: GisConfig) => void;
      renderButton: (parent: HTMLElement, options: typeof GIS_BUTTON) => void;
    };
  };
};

declare global {
  interface Window {
    google?: GoogleAccounts;
  }
}

type SignInStore = {
  action: "store";
  personId: PersonId;
  sessionToken: string;
  deviceId: string;
};

export type SignInPlan = SignInStore | { action: "hint"; message: string } | { action: "request" };

export type LinkPlan = { action: "linked" } | { action: "hint"; message: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function personOf(value: unknown): PersonId | null {
  return typeof value === "string" && isFamilyId(value) ? value : null;
}

export function linkedMetaKey(personId: PersonId): string {
  return `google_linked:${personId}`;
}

export function readHealthFlags(json: unknown): HealthFlags {
  if (!isRecord(json)) {
    return { familyJoin: true, googleClientId: null };
  }
  const id = json.googleClientId;
  const flags: HealthFlags = {
    familyJoin: json.familyJoin === false ? false : true,
    googleClientId: typeof id === "string" && id.length > 0 ? id : null,
  };
  if (json.driveSync === true) {
    flags.driveSync = true;
  }
  if (typeof json.googlePickerApiKey === "string" && json.googlePickerApiKey.length > 0) {
    flags.googlePickerApiKey = json.googlePickerApiKey;
  }
  if (json.cloudSync === true) {
    flags.cloudSync = true;
    flags.cloudSetupDone = json.cloudSetupDone === true;
    flags.cloudAuthenticated = json.cloudAuthenticated === true;
  }
  return flags;
}

export async function loadHealthFlags(fetchImpl: typeof fetch, timeoutMs = 5_000): Promise<HealthLoad> {
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const fetchPromise = fetchImpl(
      "/v1/health",
      controller ? { signal: controller.signal, cache: "no-store", credentials: "same-origin" } : { cache: "no-store", credentials: "same-origin" },
    );
    const response =
      timeoutMs > 0 && Number.isFinite(timeoutMs)
        ? await Promise.race([
            fetchPromise,
            new Promise<never>((_, reject) => {
              timer = setTimeout(() => {
                controller?.abort();
                reject(new Error("health_timeout"));
              }, timeoutMs);
            }),
          ])
        : await fetchPromise;
    if (!response.ok) {
      return { ok: false };
    }
    return { ok: true, flags: readHealthFlags(await response.json()) };
  } catch {
    return { ok: false };
  } finally {
    if (timer !== null) {
      clearTimeout(timer);
    }
  }
}

export function signInGate(eventCount: number, hasFamilyToken: boolean): "ask" | "go" {
  if (!hasFamilyToken && eventCount > 0) {
    return "ask";
  }
  return "go";
}

export function signInBody(deviceId: string, idToken: string): { deviceId: string; idToken: string } {
  return { deviceId, idToken };
}

export function linkBody(deviceId: string, idToken: string, deviceKey: string): { deviceId: string; idToken: string; deviceKey?: string } {
  const body: { deviceId: string; idToken: string; deviceKey?: string } = { deviceId, idToken };
  if (deviceKey.length > 0) {
    body.deviceKey = deviceKey;
  }
  return body;
}

export function planSignIn(status: number, json: unknown): SignInPlan {
  if (status === 200 && isRecord(json)) {
    const personId = personOf(json.personId);
    const sessionToken = text(json.sessionToken);
    const deviceId = text(json.deviceId);
    if (personId !== null && sessionToken !== null && deviceId !== null) {
      return { action: "store", personId, sessionToken, deviceId };
    }
  }
  if (status === 404) {
    return { action: "request" };
  }
  const code = isRecord(json) ? json.code : null;
  if (status === 429 && code === "session_limit") {
    return { action: "hint", message: HINT_SESSION_LIMIT };
  }
  if (status === 429) {
    return { action: "hint", message: HINT_WAIT };
  }
  if (status === 409 && code === "person_mismatch") {
    return { action: "hint", message: HINT_PERSON_MISMATCH };
  }
  if (status === 401 && code === "google_rejected") {
    return { action: "hint", message: HINT_GOOGLE_REJECTED };
  }
  return { action: "hint", message: HINT_DENIED };
}

export function hasFamilyToken(familyToken: string): boolean {
  return familyToken.length > 0;
}

export type MenuGoogle = "off" | "linked" | "link" | "signin";

/** Was das Menü zu Google zeigt. Ohne Familie ist es die Anmeldung, nicht der Beitrittshinweis. */
export function menuGoogle(clientId: string | null, linked: boolean, familyToken: string, again = false): MenuGoogle {
  if (clientId === null || clientId.length === 0) {
    return "off";
  }
  if (again) {
    return "signin";
  }
  if (linked) {
    return "linked";
  }
  if (hasFamilyToken(familyToken)) {
    return "link";
  }
  return "signin";
}

export function planLink(status: number, json: unknown): LinkPlan {
  if (status === 200 && isRecord(json) && personOf(json.personId) !== null && text(json.sessionToken) !== null) {
    return { action: "linked" };
  }
  if (status === 429) {
    return { action: "hint", message: HINT_WAIT };
  }
  if (status === 401 && isRecord(json) && json.code === "google_rejected") {
    return { action: "hint", message: HINT_GOOGLE_REJECTED };
  }
  if (status === 401 || status === 404) {
    return { action: "hint", message: HINT_NOT_IN_FAMILY };
  }
  if (status === 403) {
    return { action: "hint", message: HINT_NOT_CONFIRMED };
  }
  return { action: "hint", message: HINT_LINK };
}

export async function postIdentity(
  path: "/v1/identity/signin" | "/v1/identity/link",
  body: { deviceId: string; idToken: string; deviceKey?: string },
  bearer: string,
  fetchImpl: typeof fetch,
): Promise<{ status: number; json: unknown; epoch: number | null }> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (bearer.length > 0) {
    headers.authorization = `Bearer ${bearer}`;
  }
  const response = await fetchImpl(path, { method: "POST", headers, body: JSON.stringify(body) });
  const rawEpoch = response.headers.get("CaliFit-Epoch");
  const epoch = rawEpoch !== null && /^[0-9]+$/.test(rawEpoch) ? Number(rawEpoch) : null;
  try {
    return { status: response.status, json: await response.json(), epoch };
  } catch {
    return { status: response.status, json: null, epoch };
  }
}

export async function postSignOut(bearer: string, fetchImpl: typeof fetch): Promise<boolean> {
  if (bearer.length === 0) {
    return false;
  }
  try {
    const response = await fetchImpl("/v1/identity/signout", {
      method: "POST",
      headers: { authorization: `Bearer ${bearer}` },
    });
    return response.ok;
  } catch {
    return false;
  }
}

export function gisReady(google: GoogleAccounts | undefined): boolean {
  const id = google?.accounts?.id;
  return typeof id?.initialize === "function" && typeof id?.renderButton === "function";
}

export function shouldLoadGis(clientId: string | null, ready: boolean): boolean {
  return clientId !== null && clientId.length > 0 && !ready;
}

/** Wie lange der Knopf höchstens unsichtbar bleiben darf, bevor er weicht. */
export const GIS_BUTTON_WAIT_MS = 5000;

/** GIS sagt, dieser Origin darf die Client-Kennung nicht nutzen. */
export function gisOriginRefused(message: string): boolean {
  const text = message.toLowerCase();
  return text.includes("not allowed") || text.includes("nicht erlaubt");
}

/** Der Knopf ist da, wenn GIS einen Rahmen oder der Stub einen Button gesetzt hat. */
export function gisButtonReady(root: ParentNode): boolean {
  return root.querySelector("iframe, button") !== null;
}

/**
 * Auto-Select zeichnet beim ersten Mal oft keinen Knopf.
 * Dann noch einmal ohne Auto-Select, sonst bleibt die Anmeldung unsichtbar.
 */
export function gisNeedsManualButton(autoSelect: boolean, ready: boolean): boolean {
  return autoSelect && !ready;
}

/** Fehlschlag: Origin abgelehnt, oder die Wartezeit ist um und nichts Sichtbares da. */
export function gisGiveUp(ready: boolean, elapsedMs: number, message: string | null): boolean {
  if (message !== null && gisOriginRefused(message)) {
    return true;
  }
  return !ready && elapsedMs >= GIS_BUTTON_WAIT_MS;
}

export function gisConfig(clientId: string, onCredential: (credential: string) => void, autoSelect = false): GisConfig {
  return {
    client_id: clientId,
    auto_select: autoSelect,
    use_fedcm_for_button: true,
    callback: (response) => {
      const credential = response.credential;
      if (typeof credential === "string" && credential.length > 0) {
        onCredential(credential);
      }
    },
  };
}

import { canonicalEventJson, instantString, parseStrictEventJson, type GameEvent } from "../engine";
import {
  BACKUP_INTERVAL_MS,
  MAX_BACKUPS,
  META_DRIVE_CHECKSUMS,
  META_DRIVE_FILE_ID,
  META_DRIVE_FILE_NAME,
  META_DRIVE_FOLDER_ID,
  META_DRIVE_FOLDER_NAME,
  META_DRIVE_LAST_BACKUP_MD5,
  META_DRIVE_LAST_BACKUP_MS,
  META_DRIVE_MD5,
  META_DRIVE_RESETS,
  META_DRIVE_RESET_SCOPE,
  META_EPOCH,
  META_SYNC_AT,
  META_SYNC_MODE,
  META_SYNC_RESULT,
  TOKEN_DRIVE_ACCESS,
  TOKEN_DRIVE_EXPIRES,
  TOKEN_DRIVE_REFRESH,
  type BackupSummary,
  type FamilyStore,
} from "../store";
import { GIS_SRC } from "../google-login";
import { pickDriveFolder, pickDriveGroupFile } from "./google-picker";
import { STATUS_APP_UPDATE } from "./status";
import {
  EMPTY_RESET_STATE,
  advancedPersons,
  applyResetToState,
  applyRestoreToState,
  classifyDriveLine,
  cutoffForPerson,
  equalResetStates,
  hasResetState,
  keepLineForResets,
  legacyScopeOf,
  maxAffectedEventMs,
  maxResetEpoch,
  mergeResetStates,
  normalizeResetState,
  parseResetStateJson,
  resetStateFromLegacy,
  serializeResetState,
  type ResetState,
} from "./reset-state";

export type { ResetState } from "./reset-state";

export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";
export const DRIVE_FOLDER_NAME = "CaliFit";
export const GROUP_FILE_NAME = "califit-gruppe.jsonl";
export const BACKUP_FILE_PREFIX = "califit-backup-";
export const COOKIE_REFRESH_MARKER = "cookie";
const DRIVE_API = "https://www.googleapis.com/drive/v3/files";
const DRIVE_UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";
const MAX_ETAG_RETRIES = 4;
const DRIVE_FETCH_TIMEOUT_MS = 20_000;

export class DriveAuthError extends Error {
  constructor(message = "drive_reauth") {
    super(message);
    this.name = "DriveAuthError";
  }
}

export class DriveAppUpdateRequiredError extends Error {
  constructor(message = "drive_app_update_required") {
    super(message);
    this.name = "DriveAppUpdateRequiredError";
  }
}

export class DriveSharedFileLostError extends Error {
  constructor(message = "drive_shared_file_lost") {
    super(message);
    this.name = "DriveSharedFileLostError";
  }
}

export type DriveConnectionState = {
  readonly connected: boolean;
  readonly folderId: string;
  readonly folderName: string;
  readonly fileId: string;
  readonly fileName: string;
};

type OAuthCodeClient = {
  requestCode: () => void;
};

type GoogleOAuth2Api = {
  initCodeClient: (config: {
    client_id: string;
    scope: string;
    ux_mode: "popup";
    prompt?: string;
    callback: (response: { code?: string; error?: string }) => void;
    error_callback?: (error: { type?: string }) => void;
  }) => OAuthCodeClient;
};

function throwIfSyncAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw signal.reason instanceof Error ? signal.reason : new Error("sync_aborted");
  }
}

function withTimeoutFetch(baseFetch: typeof fetch, lockSignal?: AbortSignal): typeof fetch {
  if (baseFetch !== fetch) {
    if (!lockSignal) {
      return baseFetch;
    }
    return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      throwIfSyncAborted(lockSignal);
      throwIfSyncAborted(init?.signal ?? undefined);
      return baseFetch(input, init);
    };
  }
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    throwIfSyncAborted(lockSignal);
    if (init?.signal) {
      return baseFetch(input, init);
    }
    const controller = new AbortController();
    const onLockAbort = () => controller.abort(lockSignal?.reason);
    lockSignal?.addEventListener("abort", onLockAbort, { once: true });
    const timer = setTimeout(() => controller.abort(), DRIVE_FETCH_TIMEOUT_MS);
    try {
      return await baseFetch(input, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
      lockSignal?.removeEventListener("abort", onLockAbort);
    }
  };
}

function googleOAuth2(): GoogleOAuth2Api | null {
  const win = window as unknown as { google?: { accounts?: { oauth2?: GoogleOAuth2Api } } };
  return win.google?.accounts?.oauth2 ?? null;
}

let oauthScriptPromise: Promise<GoogleOAuth2Api> | null = null;
const SCRIPT_LOAD_TIMEOUT_MS = 15_000;

export function loadGoogleOAuthScript(): Promise<GoogleOAuth2Api> {
  const existing = googleOAuth2();
  if (existing) {
    return Promise.resolve(existing);
  }
  if (oauthScriptPromise) {
    return oauthScriptPromise;
  }
  oauthScriptPromise = new Promise<GoogleOAuth2Api>((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let cleanupListeners = () => {};
    const settleOk = (api: GoogleOAuth2Api) => {
      if (settled) {
        return;
      }
      settled = true;
      if (timer !== null) {
        clearTimeout(timer);
      }
      cleanupListeners();
      resolve(api);
    };
    const settleErr = (error: Error) => {
      if (settled) {
        return;
      }
      settled = true;
      if (timer !== null) {
        clearTimeout(timer);
      }
      cleanupListeners();
      oauthScriptPromise = null;
      reject(error);
    };
    const finish = () => {
      const api = googleOAuth2();
      if (api) {
        settleOk(api);
      } else {
        settleErr(new Error("google_oauth_unavailable"));
      }
    };
    timer = setTimeout(() => {
      const api = googleOAuth2();
      if (api) {
        settleOk(api);
      } else {
        settleErr(new Error("google_script_timeout"));
      }
    }, SCRIPT_LOAD_TIMEOUT_MS);

    const found = document.querySelector<HTMLScriptElement>(`script[src="${GIS_SRC}"]`);
    if (found) {
      if (found.dataset.failed === "1") {
        settleErr(new Error("google_script_failed"));
        return;
      }
      if (found.dataset.loaded === "1") {
        finish();
        return;
      }
      const onFoundLoad = () => {
        found.dataset.loaded = "1";
        finish();
      };
      const onFoundError = () => {
        found.dataset.failed = "1";
        settleErr(new Error("google_script_failed"));
      };
      found.addEventListener("load", onFoundLoad, { once: true });
      found.addEventListener("error", onFoundError, { once: true });
      cleanupListeners = () => {
        found.removeEventListener("load", onFoundLoad);
        found.removeEventListener("error", onFoundError);
      };
      window.setTimeout(() => {
        const api = googleOAuth2();
        if (api) {
          found.dataset.loaded = "1";
          settleOk(api);
        }
      }, 300);
      return;
    }
    const script = document.createElement("script");
    script.src = GIS_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      script.dataset.loaded = "1";
      finish();
    };
    script.onerror = () => {
      script.dataset.failed = "1";
      settleErr(new Error("google_script_failed"));
    };
    cleanupListeners = () => {
      script.onload = null;
      script.onerror = null;
    };
    document.head.appendChild(script);
  });
  return oauthScriptPromise;
}

export async function requestDriveAuthCode(clientId: string): Promise<string> {
  const oauth2 = await loadGoogleOAuthScript();
  return new Promise((resolve, reject) => {
    const client = oauth2.initCodeClient({
      client_id: clientId,
      scope: DRIVE_SCOPE,
      ux_mode: "popup",
      prompt: "consent",
      callback: (response) => {
        if (typeof response.code === "string" && response.code.length > 0) {
          resolve(response.code);
        } else {
          reject(new Error(response.error ?? "oauth_cancelled"));
        }
      },
      error_callback: (err) => {
        reject(new Error(err?.type ?? "oauth_popup_closed"));
      },
    });
    client.requestCode();
  });
}

export async function exchangeDriveAuthCode(
  store: FamilyStore,
  code: string,
  fetchImpl: typeof fetch = fetch,
  nowMs = Date.now(),
): Promise<string> {
  const safeFetch = withTimeoutFetch(fetchImpl);
  const response = await safeFetch("/v1/oauth/exchange", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code }),
  });
  if (!response.ok) {
    throw new DriveAuthError("oauth_exchange_failed");
  }
  const data = (await response.json()) as {
    accessToken?: unknown;
    refreshSession?: unknown;
    expiresIn?: unknown;
  };
  if (typeof data.accessToken !== "string" || data.accessToken.length === 0) {
    throw new DriveAuthError("oauth_exchange_empty");
  }
  const expiresIn =
    typeof data.expiresIn === "number" && Number.isFinite(data.expiresIn) && data.expiresIn > 0 ? data.expiresIn : 3600;
  await store.putToken(TOKEN_DRIVE_ACCESS, data.accessToken);
  await store.putToken(TOKEN_DRIVE_EXPIRES, String(nowMs + expiresIn * 1000));
  if (data.refreshSession === true) {
    await store.putToken(TOKEN_DRIVE_REFRESH, COOKIE_REFRESH_MARKER);
  } else {
    await store.deleteToken(TOKEN_DRIVE_REFRESH);
  }
  return data.accessToken;
}

export async function ensureDriveAccessToken(
  store: FamilyStore,
  fetchImpl: typeof fetch = fetch,
  nowMs = Date.now(),
  forceRefresh = false,
): Promise<string> {
  const safeFetch = withTimeoutFetch(fetchImpl);
  const accessToken = await store.getToken(TOKEN_DRIVE_ACCESS);
  const expiresRaw = await store.getToken(TOKEN_DRIVE_EXPIRES);
  const expiresAt = Number(expiresRaw);
  if (!forceRefresh && accessToken.length > 0 && Number.isFinite(expiresAt) && nowMs < expiresAt - 60_000) {
    return accessToken;
  }
  const refreshMarker = await store.getToken(TOKEN_DRIVE_REFRESH);
  if (refreshMarker.length === 0) {
    if (!forceRefresh && accessToken.length > 0 && (expiresRaw.length === 0 || (Number.isFinite(expiresAt) && nowMs < expiresAt))) {
      return accessToken;
    }
    if (accessToken.length > 0 || expiresRaw.length > 0) {
      await store.deleteToken(TOKEN_DRIVE_ACCESS);
      await store.deleteToken(TOKEN_DRIVE_EXPIRES);
    }
    throw new DriveAuthError("missing_refresh_token");
  }
  const response = await safeFetch("/v1/oauth/refresh", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  if (response.status === 401 || response.status === 403) {
    await store.deleteToken(TOKEN_DRIVE_ACCESS);
    await store.deleteToken(TOKEN_DRIVE_REFRESH);
    await store.deleteToken(TOKEN_DRIVE_EXPIRES);
    throw new DriveAuthError("refresh_rejected");
  }
  if (!response.ok) {
    // Transiente Fehler (429, 502, 503) löschen niemals die gespeicherte Sitzung!
    throw new Error(`oauth_refresh_${response.status}`);
  }
  const data = (await response.json()) as { accessToken?: unknown; expiresIn?: unknown };
  if (typeof data.accessToken !== "string" || data.accessToken.length === 0) {
    throw new DriveAuthError("refresh_empty");
  }
  const expiresIn =
    typeof data.expiresIn === "number" && Number.isFinite(data.expiresIn) && data.expiresIn > 0 ? data.expiresIn : 3600;
  await store.putToken(TOKEN_DRIVE_ACCESS, data.accessToken);
  await store.putToken(TOKEN_DRIVE_EXPIRES, String(nowMs + expiresIn * 1000));
  return data.accessToken;
}

async function withAutoRefreshToken<T>(
  store: FamilyStore,
  fetchImpl: typeof fetch,
  nowMs: number,
  task: (accessToken: string, safeFetch: typeof fetch) => Promise<T>,
): Promise<T> {
  const safeFetch = withTimeoutFetch(fetchImpl);
  const firstToken = await ensureDriveAccessToken(store, safeFetch, nowMs, false);
  try {
    return await task(firstToken, safeFetch);
  } catch (error) {
    // Bei nachgehender Geräteuhr kann ein vermeintlich gültiger Access-Token 401 liefern -> einmalig refreshen!
    if (error instanceof DriveAuthError && error.message === "drive_unauthorized") {
      const hasRefresh = (await store.getToken(TOKEN_DRIVE_REFRESH)).length > 0;
      if (hasRefresh) {
        await store.deleteToken(TOKEN_DRIVE_ACCESS);
        await store.deleteToken(TOKEN_DRIVE_EXPIRES);
        const freshToken = await ensureDriveAccessToken(store, safeFetch, nowMs, true);
        return await task(freshToken, safeFetch);
      }
    }
    throw error;
  }
}

function authHeaders(token: string, extra: Record<string, string> = {}): Record<string, string> {
  return { Authorization: `Bearer ${token}`, ...extra };
}

function escapeDriveQuery(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

async function readAllLocalSyncBodies(store: FamilyStore): Promise<string[]> {
  if (store.allSyncBodies) {
    return store.allSyncBodies();
  }
  if (store.allEventBodies) {
    return store.allEventBodies();
  }
  return [];
}

/**
 * Führt lokale und entfernte JSONL-Ereignisse konfliktfrei, deterministisch und vorwärtskompatibel zusammen.
 * Bewahrt `pending_unknown`-Übungen und zukünftige Event-Typen (`future`) unverändert!
 */
export function mergeJsonlBodies(
  remoteLines: readonly string[],
  localBodies: readonly string[],
): { lines: string[]; missingRemoteCount: number; hasFutureEvents: boolean } {
  const remoteIds = new Set<string>();
  const byId = new Map<string, string>();
  let hasFutureEvents = false;

  for (const raw of remoteLines) {
    const info = classifyDriveLine(raw);
    if (info.kind === "invalid") {
      continue;
    }
    if (info.kind === "future") {
      hasFutureEvents = true;
    }
    remoteIds.add(info.id);
    if (!byId.has(info.id)) {
      byId.set(info.id, info.kind === "known" ? canonicalEventJson(info.event) : info.raw);
    }
  }

  let missingRemoteCount = 0;
  for (const raw of localBodies) {
    const info = classifyDriveLine(raw);
    if (info.kind === "invalid") {
      continue;
    }
    if (!remoteIds.has(info.id)) {
      missingRemoteCount += 1;
    }
    if (!byId.has(info.id)) {
      byId.set(info.id, info.kind === "known" ? canonicalEventJson(info.event) : info.raw);
    }
  }

  const sortedIds = [...byId.keys()].sort();
  return {
    lines: sortedIds.map((id) => byId.get(id) ?? ""),
    missingRemoteCount,
    hasFutureEvents,
  };
}

export async function ensureDriveFolder(
  accessToken: string,
  preferredFolderId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ id: string; name: string }> {
  if (preferredFolderId.length > 0) {
    const check = await fetchImpl(
      `${DRIVE_API}/${encodeURIComponent(preferredFolderId)}?fields=id,name,trashed&supportsAllDrives=true`,
      { headers: authHeaders(accessToken) },
    );
    if (check.status === 401) {
      throw new DriveAuthError("drive_unauthorized");
    }
    if (check.status !== 404 && !check.ok) {
      throw new Error(`drive_check_folder_${check.status}`);
    }
    if (check.ok) {
      const meta = (await check.json()) as { id?: string; name?: string; trashed?: boolean };
      if (meta.id && !meta.trashed) {
        return { id: meta.id, name: meta.name ?? DRIVE_FOLDER_NAME };
      }
    }
  }

  const q = `name = '${escapeDriveQuery(DRIVE_FOLDER_NAME)}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
  const listRes = await fetchImpl(
    `${DRIVE_API}?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=5&includeItemsFromAllDrives=true&supportsAllDrives=true`,
    { headers: authHeaders(accessToken) },
  );
  if (listRes.status === 401) {
    throw new DriveAuthError("drive_unauthorized");
  }
  if (!listRes.ok) {
    throw new Error(`drive_list_folder_${listRes.status}`);
  }
  const listed = (await listRes.json()) as { files?: { id?: string; name?: string }[] };
  const found = listed.files?.find((file) => typeof file.id === "string" && file.id.length > 0);
  if (found?.id) {
    return { id: found.id, name: found.name ?? DRIVE_FOLDER_NAME };
  }

  const createRes = await fetchImpl(`${DRIVE_API}?fields=id,name`, {
    method: "POST",
    headers: authHeaders(accessToken, { "Content-Type": "application/json" }),
    body: JSON.stringify({
      name: DRIVE_FOLDER_NAME,
      mimeType: "application/vnd.google-apps.folder",
    }),
  });
  if (createRes.status === 401) {
    throw new DriveAuthError("drive_unauthorized");
  }
  if (!createRes.ok) {
    throw new Error(`drive_create_folder_${createRes.status}`);
  }
  const created = (await createRes.json()) as { id?: string; name?: string };
  if (!created.id) {
    throw new Error("drive_folder_missing_id");
  }
  return { id: created.id, name: created.name ?? DRIVE_FOLDER_NAME };
}

type FileMeta = {
  id: string;
  name: string;
  md5Checksum: string;
  version: string;
  etag: string;
};

async function readFileMeta(accessToken: string, fileId: string, fetchImpl: typeof fetch): Promise<FileMeta | null> {
  const res = await fetchImpl(
    `${DRIVE_API}/${encodeURIComponent(fileId)}?fields=id,name,md5Checksum,version,trashed&supportsAllDrives=true`,
    { headers: authHeaders(accessToken) },
  );
  if (res.status === 401) {
    throw new DriveAuthError("drive_unauthorized");
  }
  if (res.status === 404) {
    return null;
  }
  if (!res.ok) {
    throw new Error(`drive_meta_${res.status}`);
  }
  const data = (await res.json()) as { id?: string; name?: string; md5Checksum?: string; version?: string | number; trashed?: boolean };
  if (!data.id || data.trashed) {
    return null;
  }
  return {
    id: data.id,
    name: data.name ?? GROUP_FILE_NAME,
    md5Checksum: data.md5Checksum ?? "",
    version: data.version !== undefined && data.version !== null ? String(data.version) : "",
    etag: res.headers.get("ETag") ?? res.headers.get("etag") ?? "",
  };
}

async function findGroupFileInFolder(
  accessToken: string,
  folderId: string,
  fetchImpl: typeof fetch,
): Promise<FileMeta | null> {
  const q = `'${escapeDriveQuery(folderId)}' in parents and name = '${escapeDriveQuery(GROUP_FILE_NAME)}' and trashed = false`;
  const res = await fetchImpl(
    `${DRIVE_API}?q=${encodeURIComponent(q)}&fields=files(id,name,md5Checksum,version)&pageSize=1&includeItemsFromAllDrives=true&supportsAllDrives=true`,
    { headers: authHeaders(accessToken) },
  );
  if (res.status === 401) {
    throw new DriveAuthError("drive_unauthorized");
  }
  if (!res.ok) {
    throw new Error(`drive_find_group_${res.status}`);
  }
  const data = (await res.json()) as { files?: { id?: string; name?: string; md5Checksum?: string }[] };
  const file = data.files?.[0];
  if (!file?.id) {
    return null;
  }
  return readFileMeta(accessToken, file.id, fetchImpl);
}

async function createMultipartNdjsonFile(
  accessToken: string,
  folderId: string,
  fileName: string,
  lines: readonly string[],
  fetchImpl: typeof fetch,
): Promise<FileMeta> {
  const content = lines.length > 0 ? `${lines.join("\n")}\n` : "";
  const boundary = `califit-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const metadata = JSON.stringify({
    name: fileName,
    parents: [folderId],
    mimeType: "application/x-ndjson",
  });
  const multipartBody =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${metadata}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/x-ndjson\r\n\r\n` +
    `${content}\r\n` +
    `--${boundary}--`;

  const res = await fetchImpl(
    `${DRIVE_UPLOAD}?uploadType=multipart&fields=id,name,md5Checksum,version&supportsAllDrives=true`,
    {
      method: "POST",
      headers: authHeaders(accessToken, { "Content-Type": `multipart/related; boundary=${boundary}` }),
      body: multipartBody,
    },
  );
  if (res.status === 401) {
    throw new DriveAuthError("drive_unauthorized");
  }
  if (!res.ok) {
    throw new Error(`drive_create_group_${res.status}`);
  }
  const created = (await res.json()) as { id?: string; name?: string; md5Checksum?: string; version?: string | number };
  if (!created.id) {
    throw new Error("drive_create_group_missing_id");
  }
  return {
    id: created.id,
    name: created.name ?? fileName,
    md5Checksum: created.md5Checksum ?? "",
    version: created.version !== undefined && created.version !== null ? String(created.version) : "",
    etag: res.headers.get("ETag") ?? res.headers.get("etag") ?? "",
  };
}

async function createGroupFile(
  accessToken: string,
  folderId: string,
  lines: readonly string[],
  fetchImpl: typeof fetch,
): Promise<FileMeta> {
  return createMultipartNdjsonFile(accessToken, folderId, GROUP_FILE_NAME, lines, fetchImpl);
}

type EpochHeader = { readonly epoch: number; readonly scope: string };

/** Liest den lokalen CRDT-Reset-Zustand (inkl. nahtloser Migration aus Legacy `META_EPOCH`/`META_DRIVE_RESET_SCOPE`). */
export async function readLocalResetState(store: FamilyStore): Promise<ResetState> {
  if (store.readMetaAndTokens) {
    const { meta } = await store.readMetaAndTokens([META_DRIVE_RESETS, META_EPOCH, META_DRIVE_RESET_SCOPE], []);
    const rawResets = typeof meta[META_DRIVE_RESETS] === "string" ? meta[META_DRIVE_RESETS] : null;
    if (rawResets !== null && rawResets.trim().length > 0) {
      return parseResetStateJson(rawResets);
    }
    const rawEpoch = meta[META_EPOCH];
    const legacyEpoch = typeof rawEpoch === "number" && Number.isFinite(rawEpoch) ? rawEpoch : 0;
    const rawScope = meta[META_DRIVE_RESET_SCOPE];
    const legacyScope = typeof rawScope === "string" && rawScope.length > 0 ? rawScope : "all";
    return resetStateFromLegacy(legacyEpoch, legacyScope);
  }
  const rawResets = await store.readMetaText(META_DRIVE_RESETS);
  if (rawResets !== null && rawResets.trim().length > 0) {
    return parseResetStateJson(rawResets);
  }
  const legacyEpoch = (await store.readMetaNumber(META_EPOCH)) ?? 0;
  const legacyScope = (await store.readMetaText(META_DRIVE_RESET_SCOPE)) ?? "all";
  return resetStateFromLegacy(legacyEpoch, legacyScope);
}

export function formatResetHeader(state: ResetState): string {
  const normalized = normalizeResetState(state);
  const legacy = legacyScopeOf(normalized);
  const rec: Record<string, unknown> = {
    _califit: "epoch",
    epoch: legacy.epoch,
    scope: legacy.scope,
    all: normalized.all,
    persons: normalized.persons,
  };
  if ((normalized.gen ?? 0) > 0) {
    rec.gen = normalized.gen;
    if ((normalized.restoreAt ?? 0) > 0) {
      rec.restoreAt = normalized.restoreAt;
    }
    if (normalized.voidWindows && normalized.voidWindows.length > 0) {
      rec.voidWindows = normalized.voidWindows;
    }
  }
  if ((normalized.cleanBackupsAt ?? 0) > 0) {
    rec.cleanBackupsAt = normalized.cleanBackupsAt;
  }
  return JSON.stringify(rec);
}

export function formatEpochHeader(epoch: number, scope: string): string {
  return formatResetHeader(resetStateFromLegacy(epoch, scope));
}

export function parseResetHeader(line: string): { readonly state: ResetState; readonly structured: boolean } | null {
  if (!line.includes('"_califit"')) {
    return null;
  }
  try {
    const parsed = JSON.parse(line) as unknown;
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return null;
    }
    const rec = parsed as Record<string, unknown>;
    if (rec._califit !== "epoch") {
      return null;
    }
    const hasStructured =
      typeof rec.all === "number" ||
      typeof rec.gen === "number" ||
      typeof rec.cleanBackupsAt === "number" ||
      (typeof rec.persons === "object" && rec.persons !== null);
    if (hasStructured) {
      const structuredState = normalizeResetState(rec);
      return hasResetState(structuredState) ? { state: structuredState, structured: true } : null;
    }
    const legacyEpoch = typeof rec.epoch === "number" && Number.isFinite(rec.epoch) && rec.epoch > 0 ? Math.trunc(rec.epoch) : 0;
    const legacyScope = typeof rec.scope === "string" && rec.scope.length > 0 ? rec.scope : "all";
    const legacyState = resetStateFromLegacy(legacyEpoch, legacyScope);
    if (!hasResetState(legacyState)) {
      return null;
    }
    return { state: legacyState, structured: false };
  } catch {
    return null;
  }
}

export function parseEpochHeader(line: string): EpochHeader | null {
  const parsed = parseResetHeader(line);
  if (!parsed) {
    return null;
  }
  return legacyScopeOf(parsed.state);
}

function withResetHeader(lines: readonly string[], state: ResetState): string[] {
  if (!hasResetState(state)) {
    return [...lines];
  }
  return [formatResetHeader(state), ...lines];
}

export function keepLineForEpoch(line: string, epoch: number, scope: string): boolean {
  if (epoch <= 0) {
    return true;
  }
  return keepLineForResets(line, resetStateFromLegacy(epoch, scope));
}

function filterLinesForResets(lines: readonly string[], state: ResetState, nowMs?: number): string[] {
  if (!hasResetState(state)) {
    return lines.filter((line) => classifyDriveLine(line, nowMs).kind !== "invalid");
  }
  return lines.filter((line) => keepLineForResets(line, state, nowMs));
}

async function downloadGroupFile(
  accessToken: string,
  fileId: string,
  fetchImpl: typeof fetch,
): Promise<{ lines: string[]; etag: string; remoteResets: ResetState; hasStructuredHeader: boolean }> {
  const res = await fetchImpl(`${DRIVE_API}/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`, {
    headers: authHeaders(accessToken),
  });
  if (res.status === 401) {
    throw new DriveAuthError("drive_unauthorized");
  }
  if (!res.ok) {
    throw new Error(`drive_download_${res.status}`);
  }
  const text = await res.text();
  const lines: string[] = [];
  let remoteResets: ResetState = EMPTY_RESET_STATE;
  let hasStructuredHeader = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.length === 0) {
      continue;
    }
    const header = parseResetHeader(line);
    if (header) {
      remoteResets = mergeResetStates(remoteResets, header.state);
      if (header.structured) {
        hasStructuredHeader = true;
      }
      continue;
    }
    lines.push(line);
  }
  return {
    lines,
    etag: res.headers.get("ETag") ?? res.headers.get("etag") ?? "",
    remoteResets,
    hasStructuredHeader,
  };
}

async function patchGroupFileSafe(input: {
  accessToken: string;
  fileId: string;
  lines: readonly string[];
  etag: string;
  expectedVersion: string;
  expectedMd5: string;
  fetchImpl: typeof fetch;
}): Promise<
  | { status: "ok"; md5Checksum: string; version: string; etag: string }
  | { status: "conflict"; latestMeta: FileMeta | null }
> {
  const { accessToken, fileId, lines, etag, expectedVersion, expectedMd5, fetchImpl } = input;
  if (etag.length === 0 && (expectedVersion.length > 0 || expectedMd5.length > 0)) {
    const preMeta = await readFileMeta(accessToken, fileId, fetchImpl);
    if (preMeta === null) {
      throw new Error("drive_file_missing");
    }
    const versionChanged = expectedVersion.length > 0 && preMeta.version.length > 0 && preMeta.version !== expectedVersion;
    const md5Changed = expectedMd5.length > 0 && preMeta.md5Checksum.length > 0 && preMeta.md5Checksum !== expectedMd5;
    if (versionChanged || md5Changed) {
      return { status: "conflict", latestMeta: preMeta };
    }
  }

  const content = lines.length > 0 ? `${lines.join("\n")}\n` : "";
  const extraHeaders: Record<string, string> = { "Content-Type": "application/x-ndjson" };
  if (etag.length > 0) {
    extraHeaders["If-Match"] = etag;
  }
  const res = await fetchImpl(
    `${DRIVE_UPLOAD}/${encodeURIComponent(fileId)}?uploadType=media&fields=id,name,md5Checksum,version&supportsAllDrives=true`,
    {
      method: "PATCH",
      headers: authHeaders(accessToken, extraHeaders),
      body: content,
    },
  );
  if (res.status === 401) {
    throw new DriveAuthError("drive_unauthorized");
  }
  if (res.status === 412) {
    return { status: "conflict", latestMeta: null };
  }
  if (!res.ok) {
    throw new Error(`drive_patch_${res.status}`);
  }
  const updated = (await res.json()) as { md5Checksum?: string; version?: string | number };
  return {
    status: "ok",
    md5Checksum: updated.md5Checksum ?? "",
    version: updated.version !== undefined && updated.version !== null ? String(updated.version) : "",
    etag: res.headers.get("ETag") ?? res.headers.get("etag") ?? "",
  };
}

async function enforceLocalResets(
  store: FamilyStore,
  wipeScope: "all" | readonly string[],
  resets: ResetState,
  extraMeta?: readonly (readonly [string, string | number])[],
  cleanOptions?: { readonly wipeBackups?: boolean; readonly clearPerson?: boolean },
): Promise<{ removed: number; affectedPersons: string[] }> {
  if (store.applyDriveReset) {
    return store.applyDriveReset({
      wipeScope,
      resets,
      wipeBackups: cleanOptions?.wipeBackups,
      clearPerson: cleanOptions?.clearPerson,
      extraMeta,
    });
  }
  if (cleanOptions?.wipeBackups) {
    await store.clearLocalBackups?.();
  }
  let removed = 0;
  const affectedPersons: string[] = [];
  if (wipeScope === "all") {
    const did = store.forgetProgress ? await store.forgetProgress(null) : await store.forgetEvents(null);
    if (did) {
      removed += 1;
    }
  } else {
    for (const person of wipeScope) {
      const did = store.forgetProgress ? await store.forgetProgress(person) : await store.forgetEvents(person);
      if (did) {
        removed += 1;
        affectedPersons.push(person);
      }
    }
  }
  const legacy = legacyScopeOf(resets);
  const meta: [string, string | number][] = [
    [META_DRIVE_RESETS, serializeResetState(resets)],
    [META_EPOCH, legacy.epoch],
    [META_DRIVE_RESET_SCOPE, legacy.epoch > 0 ? legacy.scope : ""],
  ];
  if (extraMeta) {
    for (const entry of extraMeta) {
      meta.push([entry[0], entry[1]]);
    }
  }
  await store.writeMeta(meta);
  return { removed, affectedPersons };
}

export function driveJoinUrl(origin: string, folderId: string): string {
  return `${origin.replace(/\/$/, "")}/#drive=${encodeURIComponent(folderId)}`;
}

export function driveStateFromMetaAndTokens(
  meta: Record<string, unknown>,
  tokens: Record<string, string>,
  nowMs = Date.now(),
): DriveConnectionState {
  const mode = typeof meta[META_SYNC_MODE] === "string" ? meta[META_SYNC_MODE] : null;
  const folderId = typeof meta[META_DRIVE_FOLDER_ID] === "string" ? meta[META_DRIVE_FOLDER_ID] : "";
  const folderName = typeof meta[META_DRIVE_FOLDER_NAME] === "string" ? meta[META_DRIVE_FOLDER_NAME] : DRIVE_FOLDER_NAME;
  const fileId = typeof meta[META_DRIVE_FILE_ID] === "string" ? meta[META_DRIVE_FILE_ID] : "";
  const fileName = typeof meta[META_DRIVE_FILE_NAME] === "string" ? meta[META_DRIVE_FILE_NAME] : GROUP_FILE_NAME;
  const refresh = tokens[TOKEN_DRIVE_REFRESH] ?? "";
  const access = tokens[TOKEN_DRIVE_ACCESS] ?? "";
  const expiresRaw = tokens[TOKEN_DRIVE_EXPIRES] ?? "";
  const expiresAt = Number(expiresRaw);
  const accessValid = access.length > 0 && (expiresRaw.length === 0 || (Number.isFinite(expiresAt) && nowMs < expiresAt));
  return {
    connected: mode === "drive" && (refresh.length > 0 || accessValid),
    folderId,
    folderName,
    fileId,
    fileName,
  };
}

export async function readDriveState(store: FamilyStore, nowMs = Date.now()): Promise<DriveConnectionState> {
  if (store.readMetaAndTokens) {
    const { meta, tokens } = await store.readMetaAndTokens(
      [META_SYNC_MODE, META_DRIVE_FOLDER_ID, META_DRIVE_FOLDER_NAME, META_DRIVE_FILE_ID, META_DRIVE_FILE_NAME],
      [TOKEN_DRIVE_REFRESH, TOKEN_DRIVE_ACCESS, TOKEN_DRIVE_EXPIRES],
    );
    return driveStateFromMetaAndTokens(meta, tokens, nowMs);
  }
  const mode = await store.readMetaText(META_SYNC_MODE);
  const folderId = (await store.readMetaText(META_DRIVE_FOLDER_ID)) ?? "";
  const folderName = (await store.readMetaText(META_DRIVE_FOLDER_NAME)) ?? DRIVE_FOLDER_NAME;
  const fileId = (await store.readMetaText(META_DRIVE_FILE_ID)) ?? "";
  const fileName = (await store.readMetaText(META_DRIVE_FILE_NAME)) ?? GROUP_FILE_NAME;
  const refresh = await store.getToken(TOKEN_DRIVE_REFRESH);
  const access = await store.getToken(TOKEN_DRIVE_ACCESS);
  const expiresRaw = await store.getToken(TOKEN_DRIVE_EXPIRES);
  return driveStateFromMetaAndTokens(
    {
      [META_SYNC_MODE]: mode,
      [META_DRIVE_FOLDER_ID]: folderId,
      [META_DRIVE_FOLDER_NAME]: folderName,
      [META_DRIVE_FILE_ID]: fileId,
      [META_DRIVE_FILE_NAME]: fileName,
    },
    {
      [TOKEN_DRIVE_REFRESH]: refresh,
      [TOKEN_DRIVE_ACCESS]: access,
      [TOKEN_DRIVE_EXPIRES]: expiresRaw,
    },
    nowMs,
  );
}

/**
 * Trennt Google Drive serialisiert unter `SYNC_LOCK`, widerruft best-effort das HttpOnly-OAuth-Cookie
 * und bereinigt sämtliche Drive- & Reset-Metadaten (verhindert Datenverlust beim Wechsel in eine andere Familie).
 */
export async function disconnectGoogleDrive(
  store: FamilyStore,
  options: { fetchImpl?: typeof fetch } = {},
): Promise<void> {
  await store.runSync(async (signal) => {
    throwIfSyncAborted(signal);
    const safeFetch = withTimeoutFetch(options.fetchImpl ?? fetch, signal);
    await safeFetch("/v1/oauth/logout", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    }).catch(() => undefined);
    await store.deleteToken(TOKEN_DRIVE_ACCESS);
    await store.deleteToken(TOKEN_DRIVE_REFRESH);
    await store.deleteToken(TOKEN_DRIVE_EXPIRES);
    await store.writeMeta([
      [META_SYNC_MODE, "relay"],
      [META_DRIVE_FOLDER_ID, ""],
      [META_DRIVE_FOLDER_NAME, ""],
      [META_DRIVE_FILE_ID, ""],
      [META_DRIVE_FILE_NAME, ""],
      [META_DRIVE_MD5, ""],
      [META_DRIVE_CHECKSUMS, "{}"],
      [META_DRIVE_RESETS, ""],
      [META_DRIVE_RESET_SCOPE, ""],
      [META_EPOCH, 0],
      [META_DRIVE_LAST_BACKUP_MS, 0],
      [META_DRIVE_LAST_BACKUP_MD5, ""],
    ]);
  });
}

function isLegacyDeviceFileName(name: string): boolean {
  return /^events-.+\.jsonl$/i.test(name);
}

async function ingestLines(store: FamilyStore, lines: readonly string[]): Promise<number> {
  const ingestable = lines.filter((line) => {
    const info = classifyDriveLine(line);
    return info.kind === "known" || info.kind === "pending";
  });
  if (ingestable.length === 0) {
    return 0;
  }
  if (store.putRemoteBodies) {
    return store.putRemoteBodies(ingestable);
  }
  let added = 0;
  for (const line of ingestable) {
    if ((await store.putRemote(line)) === "added") {
      added += 1;
    }
  }
  return added;
}

async function collectLegacyFolderLines(
  accessToken: string,
  folderId: string,
  fetchImpl: typeof fetch,
): Promise<{ lines: string[]; resets: ResetState }> {
  const q = `'${escapeDriveQuery(folderId)}' in parents and name contains 'events-' and trashed = false`;
  const res = await fetchImpl(
    `${DRIVE_API}?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=50&includeItemsFromAllDrives=true&supportsAllDrives=true`,
    { headers: authHeaders(accessToken) },
  );
  if (res.status === 401) {
    throw new DriveAuthError("drive_unauthorized");
  }
  if (!res.ok) {
    throw new Error(`drive_legacy_list_${res.status}`);
  }
  const data = (await res.json()) as { files?: { id?: string; name?: string }[] };
  const collected: string[] = [];
  let resets: ResetState = EMPTY_RESET_STATE;
  for (const file of data.files ?? []) {
    if (!file.id || !file.name || !isLegacyDeviceFileName(file.name)) {
      continue;
    }
    try {
      const dl = await downloadGroupFile(accessToken, file.id, fetchImpl);
      collected.push(...dl.lines);
      resets = mergeResetStates(resets, dl.remoteResets);
    } catch (error) {
      if (error instanceof DriveAuthError || error instanceof DriveAppUpdateRequiredError) {
        throw error;
      }
      // Einzelne Alt-Datei überspringen
    }
  }
  return { lines: collected, resets };
}

type VisibleGroupFile = {
  readonly id: string;
  readonly name: string;
  readonly parentId: string;
};

async function findAllVisibleGroupFiles(
  accessToken: string,
  fetchImpl: typeof fetch,
): Promise<VisibleGroupFile[]> {
  const q = `name = '${escapeDriveQuery(GROUP_FILE_NAME)}' and mimeType != 'application/vnd.google-apps.folder' and trashed = false`;
  const res = await fetchImpl(
    `${DRIVE_API}?q=${encodeURIComponent(q)}&fields=files(id,name,parents,modifiedTime)&orderBy=modifiedTime%20desc&pageSize=20&includeItemsFromAllDrives=true&supportsAllDrives=true`,
    { headers: authHeaders(accessToken) },
  );
  if (res.status === 401) {
    throw new DriveAuthError("drive_unauthorized");
  }
  if (!res.ok) {
    if (res.status === 404) {
      return [];
    }
    throw new Error(`drive_list_${res.status}`);
  }
  const data = (await res.json()) as { files?: { id?: string; name?: string; parents?: string[] }[] };
  const out: VisibleGroupFile[] = [];
  for (const f of data.files ?? []) {
    if (typeof f.id === "string" && f.id.length > 0 && f.name === GROUP_FILE_NAME) {
      out.push({ id: f.id, name: f.name, parentId: f.parents?.[0] ?? "" });
    }
  }
  return out;
}

async function purgeAllDriveBackupsAndDuplicates(
  accessToken: string,
  keepFileId: string,
  fetchImpl: typeof fetch,
): Promise<void> {
  const queries = [
    `name contains '${escapeDriveQuery(BACKUP_FILE_PREFIX)}' and trashed = false`,
    `name contains 'events-' and trashed = false`,
  ];
  for (const q of queries) {
    const res = await fetchImpl(
      `${DRIVE_API}?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=100&includeItemsFromAllDrives=true&supportsAllDrives=true`,
      { headers: authHeaders(accessToken) },
    ).catch(() => null);
    if (res?.status === 401) {
      throw new DriveAuthError("drive_unauthorized");
    }
    if (!res || !res.ok) {
      continue;
    }
    const listed = (await res.json()) as { files?: { id?: string; name?: string }[] };
    for (const file of listed.files ?? []) {
      if (!file.id || file.id === keepFileId) {
        continue;
      }
      if (file.name?.startsWith(BACKUP_FILE_PREFIX) || (file.name && isLegacyDeviceFileName(file.name))) {
        await fetchImpl(`${DRIVE_API}/${encodeURIComponent(file.id)}?supportsAllDrives=true`, {
          method: "DELETE",
          headers: authHeaders(accessToken),
        }).catch(() => undefined);
      }
    }
  }
  const visibleGroups = await findAllVisibleGroupFiles(accessToken, fetchImpl).catch((error) => {
    if (error instanceof DriveAuthError) {
      throw error;
    }
    return [] as VisibleGroupFile[];
  });
  for (const group of visibleGroups) {
    if (group.id !== keepFileId) {
      await fetchImpl(`${DRIVE_API}/${encodeURIComponent(group.id)}?supportsAllDrives=true`, {
        method: "DELETE",
        headers: authHeaders(accessToken),
      }).catch(() => undefined);
    }
  }
}

async function rescueClobberedRevisions(
  accessToken: string,
  fileId: string,
  fetchImpl: typeof fetch,
): Promise<{ lines: string[]; resets: ResetState }> {
  const revisions: string[] = [];
  let pageToken = "";
  for (let page = 0; page < 20; page += 1) {
    const tokenPart = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : "";
    const listRes = await fetchImpl(
      `${DRIVE_API}/${encodeURIComponent(fileId)}/revisions?fields=nextPageToken,revisions(id,modifiedTime)&pageSize=100${tokenPart}&supportsAllDrives=true`,
      { headers: authHeaders(accessToken) },
    );
    if (listRes.status === 401) {
      throw new DriveAuthError("drive_unauthorized");
    }
    if (!listRes.ok) {
      throw new Error(`drive_revisions_rescue_failed_${listRes.status}`);
    }
    const data = (await listRes.json()) as { nextPageToken?: string; revisions?: { id?: string }[] };
    for (const rev of data.revisions ?? []) {
      if (typeof rev.id === "string" && rev.id.length > 0) {
        revisions.push(rev.id);
      }
    }
    if (!data.nextPageToken) {
      break;
    }
    pageToken = data.nextPageToken;
  }
  if (revisions.length < 2) {
    return { lines: [], resets: EMPTY_RESET_STATE };
  }
  // Die letzte Revision ist unser eigener überschreibender PATCH; bis zu 4 Vorgängerrevisionen zurückführen
  const priorIds = revisions.slice(Math.max(0, revisions.length - 5), revisions.length - 1);
  const rescuedLines: string[] = [];
  let rescuedResets: ResetState = EMPTY_RESET_STATE;
  for (const revId of priorIds) {
    const dl = await fetchImpl(
      `${DRIVE_API}/${encodeURIComponent(fileId)}/revisions/${encodeURIComponent(revId)}?alt=media&supportsAllDrives=true`,
      { headers: authHeaders(accessToken) },
    );
    if (dl.status === 401) {
      throw new DriveAuthError("drive_unauthorized");
    }
    if (!dl.ok) {
      throw new Error(`drive_revisions_rescue_failed_${dl.status}`);
    }
    const text = await dl.text();
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim();
      if (line.length === 0) {
        continue;
      }
      const header = parseResetHeader(line);
      if (header) {
        rescuedResets = mergeResetStates(rescuedResets, header.state);
        continue;
      }
      rescuedLines.push(line);
    }
  }
  return { lines: rescuedLines, resets: rescuedResets };
}

function lineIdOf(rawLine: string): string {
  const info = classifyDriveLine(rawLine);
  return info.kind === "invalid" ? "" : info.id;
}

/**
 * Konfliktfreier Ein-Datei-Sync (`califit-gruppe.jsonl`) mit CRDT-Reset-Ledger, ETag / If-Match & Version-Guard:
 * - Bewahrt `pending_unknown`- und zukünftige Event-Versionen (`future`), ohne Daten neuerer Clients zu löschen.
 * - Verhindert Post-Download-MD5-Vergiftung (speichert `META_DRIVE_MD5` nur bei verifiziert identischer Remote-MD5).
 * - Erkennt entzogene Datei-Freigaben (`DriveSharedFileLostError`), statt still eine isolierte Privatdatei anzulegen.
 */
export async function syncGoogleDrive(
  store: FamilyStore,
  options: {
    fetchImpl?: typeof fetch;
    nowMs?: number;
    preferredFolderId?: string;
    preferredFolderName?: string;
    preferredFileId?: string;
    forcePush?: boolean;
    purgeUnlinkedLocal?: boolean;
    signal?: AbortSignal;
  } = {},
): Promise<{ folderId: string; folderName: string; fileId: string; fileName: string; uploaded: number; imported: number }> {
  const lockSignal = options.signal;
  throwIfSyncAborted(lockSignal);
  const baseFetch = withTimeoutFetch(options.fetchImpl ?? fetch, lockSignal);
  const nowMs = options.nowMs ?? Date.now();

  return withAutoRefreshToken(store, baseFetch, nowMs, async (accessToken, fetchImpl) => {
    throwIfSyncAborted(lockSignal);
    let folderId = options.preferredFolderId ?? (await store.readMetaText(META_DRIVE_FOLDER_ID)) ?? "";
    let folderName = options.preferredFolderName ?? (await store.readMetaText(META_DRIVE_FOLDER_NAME)) ?? DRIVE_FOLDER_NAME;
    const storedFileId = (await store.readMetaText(META_DRIVE_FILE_ID)) ?? "";
    const storedMd5 = (await store.readMetaText(META_DRIVE_MD5)) ?? "";
    const shouldPurgeUnlinked = Boolean(options.purgeUnlinkedLocal && storedFileId.length === 0);
    let unlinkedPurged = false;

    let hasMigratedResets = (await store.readMetaText(META_DRIVE_RESETS)) !== null;
    let localResets = await readLocalResetState(store);
    let allLocalBodies = await readAllLocalSyncBodies(store);
    let imported = 0;
    let resetApplied = false;

    // 1. Zieldatei `califit-gruppe.jsonl` auflösen
    let fileMeta: FileMeta | null = null;
    let pickedLegacyLines: string[] = [];
    const candidateFileId = options.preferredFileId ?? (options.preferredFolderId ? "" : storedFileId);
    if (candidateFileId.length > 0) {
      const meta = await readFileMeta(accessToken, candidateFileId, fetchImpl);
      if (meta && !isLegacyDeviceFileName(meta.name)) {
        fileMeta = meta;
      } else if (meta && isLegacyDeviceFileName(meta.name) && options.preferredFileId) {
        const dl = await downloadGroupFile(accessToken, meta.id, fetchImpl);
        if (shouldPurgeUnlinked && !unlinkedPurged) {
          await store.forgetEvents(null);
          await store.clearLocalBackups?.();
          unlinkedPurged = true;
        }
        const nextResets = mergeResetStates(localResets, dl.remoteResets);
        const adv = advancedPersons(localResets, nextResets);
        if (adv === "all" || adv.length > 0 || hasResetState(nextResets)) {
          const res = await enforceLocalResets(store, adv, nextResets);
          if (adv === "all" || adv.length > 0 || res.removed > 0) {
            resetApplied = true;
          }
          localResets = nextResets;
          hasMigratedResets = true;
        }
        pickedLegacyLines = filterLinesForResets(dl.lines, localResets);
        imported += await ingestLines(store, pickedLegacyLines);
        allLocalBodies = await readAllLocalSyncBodies(store);
      } else if (
        meta === null &&
        storedFileId.length > 0 &&
        folderId.length === 0 &&
        !options.preferredFolderId &&
        !options.preferredFileId
      ) {
        // Prüfen, ob im selben Konto eine kanonische califit-gruppe.jsonl existiert (z.B. nach Duplikat-Bereinigung);
        // nur wenn gar keine Datei mehr sichtbar ist, wurde die externe Freigabe entzogen!
        const canonical = (await findAllVisibleGroupFiles(accessToken, fetchImpl))[0];
        if (canonical) {
          const recovered = await readFileMeta(accessToken, canonical.id, fetchImpl);
          if (recovered) {
            fileMeta = recovered;
            if (canonical.parentId.length > 0) {
              folderId = canonical.parentId;
            }
          }
        }
        if (fileMeta === null) {
          throw new DriveSharedFileLostError();
        }
      } else if (meta === null && options.preferredFileId) {
        throw new DriveSharedFileLostError("drive_picked_file_missing");
      }
    }

    let createdFresh = false;
    let createdUploadedIds: string[] = [];
    if (fileMeta === null) {
      // Verhindert Split-Brain: Existiert im Konto bereits eine `califit-gruppe.jsonl`, immer diese kanonische Datei verwenden!
      const existingVisible = await findAllVisibleGroupFiles(accessToken, fetchImpl);
      if (existingVisible[0]) {
        const canonicalMeta = await readFileMeta(accessToken, existingVisible[0].id, fetchImpl);
        if (canonicalMeta) {
          fileMeta = canonicalMeta;
          if (existingVisible[0].parentId.length > 0) {
            folderId = existingVisible[0].parentId;
          }
        }
      }
    }
    if (fileMeta === null) {
      const folder = await ensureDriveFolder(accessToken, folderId, fetchImpl);
      folderId = folder.id;
      folderName = folder.name;
      fileMeta = await findGroupFileInFolder(accessToken, folder.id, fetchImpl);
      if (fileMeta === null) {
        const legacyFolder = await collectLegacyFolderLines(accessToken, folder.id, fetchImpl);
        const nextResets = mergeResetStates(localResets, legacyFolder.resets);
        const adv = advancedPersons(localResets, nextResets);
        if (adv === "all" || adv.length > 0 || hasResetState(nextResets)) {
          const res = await enforceLocalResets(store, adv, nextResets);
          if (adv === "all" || adv.length > 0 || res.removed > 0) {
            resetApplied = true;
          }
          localResets = nextResets;
          hasMigratedResets = true;
        }
        const allLegacy = filterLinesForResets([...pickedLegacyLines, ...legacyFolder.lines], localResets);
        if (allLegacy.length > 0 && !(shouldPurgeUnlinked && !unlinkedPurged)) {
          imported += await ingestLines(store, allLegacy);
        }
        const purgeBeforeCreate = shouldPurgeUnlinked && !unlinkedPurged;
        allLocalBodies = purgeBeforeCreate ? [] : filterLinesForResets(await readAllLocalSyncBodies(store), localResets);
        const merged = mergeJsonlBodies(allLegacy, allLocalBodies);
        createdUploadedIds = merged.lines.map(lineIdOf).filter((id) => id.length > 0);
        fileMeta = await createGroupFile(accessToken, folder.id, withResetHeader(merged.lines, localResets), fetchImpl);
        if (purgeBeforeCreate) {
          await store.forgetEvents(null);
          await store.clearLocalBackups?.();
          if (allLegacy.length > 0) {
            imported += await ingestLines(store, allLegacy);
          }
          unlinkedPurged = true;
        }
        createdFresh = true;
      }
    }

    // 2. Fast-Path: unveränderte Datei & keine lokalen ungesendeten Events
    const freshOutbound = await store.outboundBodies();
    const switchingTarget = Boolean(options.preferredFileId && options.preferredFileId !== storedFileId);
    const needsResetMigration = hasResetState(localResets) && !hasMigratedResets;
    if (
      !createdFresh &&
      !switchingTarget &&
      !options.forcePush &&
      !shouldPurgeUnlinked &&
      !needsResetMigration &&
      freshOutbound.length === 0 &&
      fileMeta.md5Checksum.length > 0 &&
      fileMeta.md5Checksum === storedMd5
    ) {
      await store.writeMeta([
        [META_SYNC_MODE, "drive"],
        [META_DRIVE_FOLDER_ID, folderId],
        [META_DRIVE_FOLDER_NAME, folderName],
        [META_DRIVE_FILE_ID, fileMeta.id],
        [META_DRIVE_FILE_NAME, fileMeta.name],
      ]);
      return { folderId, folderName, fileId: fileMeta.id, fileName: fileMeta.name, uploaded: 0, imported };
    }

    let uploaded = 0;
    let finalMd5 = fileMeta.md5Checksum;

    if (createdFresh) {
      uploaded = createdUploadedIds.length;
      if (createdUploadedIds.length > 0) {
        await store.confirmOutbound(createdUploadedIds);
      }
    } else {
      // 3. Pull -> CRDT-Reset-Join -> Atomares lokales Bereinigen -> Vorwärtskompatibler Merge -> Geschützter Push
      let baselineMeta: FileMeta = fileMeta;
      let prePurgeBackupDone = false;
      let extraRescuedLines: string[] = [];
      let extraRescuedResets: ResetState = EMPTY_RESET_STATE;
      for (let attempt = 0; attempt < MAX_ETAG_RETRIES; attempt += 1) {
        throwIfSyncAborted(lockSignal);
        const downloaded = await downloadGroupFile(accessToken, fileMeta.id, fetchImpl);
        const etag = downloaded.etag || baselineMeta.etag;
        if (shouldPurgeUnlinked && !unlinkedPurged) {
          await store.forgetEvents(null);
          await store.clearLocalBackups?.();
          allLocalBodies = await readAllLocalSyncBodies(store);
          unlinkedPurged = true;
        }

        const effectiveResets = mergeResetStates(
          mergeResetStates(localResets, downloaded.remoteResets),
          extraRescuedResets,
        );
        const advanced = advancedPersons(localResets, effectiveResets);
        const hasAdvanced = advanced === "all" || advanced.length > 0;

        if (hasAdvanced || !hasMigratedResets || !equalResetStates(localResets, effectiveResets)) {
          const pruned = await enforceLocalResets(
            store,
            advanced,
            effectiveResets,
            hasAdvanced ? [[META_DRIVE_MD5, ""]] : undefined,
          );
          if (hasAdvanced || pruned.removed > 0) {
            resetApplied = true;
          }
          localResets = effectiveResets;
          hasMigratedResets = true;
        }

        const remoteCombined = extraRescuedLines.length > 0 ? [...downloaded.lines, ...extraRescuedLines] : downloaded.lines;
        const validRemoteLines = filterLinesForResets(remoteCombined, localResets);
        const purgedRemoteCount = downloaded.lines.length - filterLinesForResets(downloaded.lines, localResets).length;

        imported += await ingestLines(store, validRemoteLines);

        const rawLocalBodies = await readAllLocalSyncBodies(store);
        const freshLocalBodies = filterLinesForResets(rawLocalBodies, localResets);
        if (freshLocalBodies.length < rawLocalBodies.length) {
          // Lokale Spätzünder vor dem Cut (aus schmaler WRITE_LOCK/SYNC_LOCK-Überlappung) dauerhaft aus IDB löschen!
          const cleaned = await enforceLocalResets(store, [], localResets);
          if (cleaned.removed > 0) {
            resetApplied = true;
          }
        }

        const merged = mergeJsonlBodies(validRemoteLines, freshLocalBodies);

        // Aufwärtskompatibilitäts-Schutz: Wenn ein neuerer Client zukünftige Event-Schemata geschrieben hat,
        // niemals mit einem älteren Client darüberpatchen -> Update anfordern!
        if (merged.hasFutureEvents) {
          const legacyMeta = legacyScopeOf(localResets);
          await store.writeMeta([
            [META_SYNC_MODE, "drive"],
            [META_DRIVE_FOLDER_ID, folderId],
            [META_DRIVE_FOLDER_NAME, folderName],
            [META_DRIVE_FILE_ID, fileMeta.id],
            [META_DRIVE_FILE_NAME, fileMeta.name],
            [META_DRIVE_MD5, ""],
            [META_DRIVE_RESETS, serializeResetState(localResets)],
            [META_EPOCH, legacyMeta.epoch],
            [META_DRIVE_RESET_SCOPE, legacyMeta.epoch > 0 ? legacyMeta.scope : ""],
          ]);
          if (imported > 0 || resetApplied) {
            store.touch();
          }
          throw new DriveAppUpdateRequiredError();
        }

        const resetsOutdatedOnRemote =
          !equalResetStates(localResets, downloaded.remoteResets) ||
          (hasResetState(localResets) && !downloaded.hasStructuredHeader);
        const currentOutbound = await store.outboundBodies();

        if (
          merged.missingRemoteCount === 0 &&
          purgedRemoteCount === 0 &&
          extraRescuedLines.length === 0 &&
          currentOutbound.length === 0 &&
          !options.forcePush &&
          !resetsOutdatedOnRemote
        ) {
          // Schutz gegen MD5-Vergiftung: Nur speichern, wenn sich Remote während des Downloads NICHT weitergedreht hat!
          const refreshed = await readFileMeta(accessToken, fileMeta.id, fetchImpl);
          if (
            refreshed !== null &&
            refreshed.md5Checksum.length > 0 &&
            baselineMeta.md5Checksum.length > 0 &&
            refreshed.md5Checksum === baselineMeta.md5Checksum
          ) {
            finalMd5 = refreshed.md5Checksum;
            break;
          }
          if (refreshed !== null) {
            baselineMeta = refreshed;
          }
          finalMd5 = "";
          if (attempt === MAX_ETAG_RETRIES - 1) {
            break;
          }
          continue;
        }

        if (purgedRemoteCount > 0 && !prePurgeBackupDone) {
          prePurgeBackupDone = true;
          await store.createBackup?.("pre-reset", Math.max(1, nowMs - 1)).catch(() => undefined);
          await uploadPreChangeCloudBackup(
            accessToken,
            folderId,
            downloaded.lines,
            downloaded.remoteResets,
            Math.max(1, nowMs - 1),
            fetchImpl,
          );
        }

        const uploadedIdSet = new Set(merged.lines.map(lineIdOf).filter((id) => id.length > 0));
        const purgedOutboundIds = currentOutbound
          .filter((body) => {
            const id = lineIdOf(body);
            return id.length > 0 && !uploadedIdSet.has(id) && filterLinesForResets([body], localResets).length === 0;
          })
          .map(lineIdOf)
          .filter((id) => id.length > 0);
        const payloadLines = withResetHeader(merged.lines, localResets);
        const patch = await patchGroupFileSafe({
          accessToken,
          fileId: fileMeta.id,
          lines: payloadLines,
          etag,
          expectedVersion: baselineMeta.version,
          expectedMd5: baselineMeta.md5Checksum,
          fetchImpl,
        });
        if (patch.status === "ok") {
          // Ohne CORS-ETag prüfen, ob zwischen Pre-Check und PATCH eine fremde Version dazwischenlag
          const prevVerNum = baselineMeta.version.length > 0 ? Number(baselineMeta.version) : Number.NaN;
          const nextVerNum = patch.version.length > 0 ? Number(patch.version) : Number.NaN;
          const versionJumped =
            etag.length === 0 && Number.isFinite(prevVerNum) && Number.isFinite(nextVerNum) && nextVerNum > prevVerNum + 1;
          if (versionJumped) {
            const rescued = await rescueClobberedRevisions(accessToken, fileMeta.id, fetchImpl);
            if (rescued.lines.length > 0 || hasResetState(rescued.resets)) {
              extraRescuedLines = [...extraRescuedLines, ...rescued.lines];
              extraRescuedResets = mergeResetStates(extraRescuedResets, rescued.resets);
            }
            const latest = await readFileMeta(accessToken, fileMeta.id, fetchImpl);
            baselineMeta = latest ?? { ...baselineMeta, version: patch.version, md5Checksum: patch.md5Checksum, etag: "" };
            finalMd5 = "";
            if (attempt < MAX_ETAG_RETRIES - 1) {
              continue;
            }
            throw new Error("drive_etag_conflict");
          }

          finalMd5 = patch.md5Checksum || finalMd5;
          uploaded = merged.lines.length;
          const confirmedIds = [...uploadedIdSet, ...purgedOutboundIds];
          if (confirmedIds.length > 0) {
            await store.confirmOutbound(confirmedIds);
          }
          break;
        }

        const refreshed = patch.latestMeta ?? (await readFileMeta(accessToken, fileMeta.id, fetchImpl));
        if (refreshed) {
          baselineMeta = refreshed;
        } else {
          baselineMeta = { ...baselineMeta, etag: "", md5Checksum: "" };
        }
        if (attempt === MAX_ETAG_RETRIES - 1) {
          throw new Error("drive_etag_conflict");
        }
      }
    }

    const finalLegacy = legacyScopeOf(localResets);
    const finalMeta: [string, string | number][] = [
      [META_SYNC_MODE, "drive"],
      [META_DRIVE_FOLDER_ID, folderId],
      [META_DRIVE_FOLDER_NAME, folderName],
      [META_DRIVE_FILE_ID, fileMeta.id],
      [META_DRIVE_FILE_NAME, fileMeta.name],
      [META_DRIVE_MD5, finalMd5],
      [META_DRIVE_RESETS, serializeResetState(localResets)],
      [META_EPOCH, finalLegacy.epoch],
      [META_DRIVE_RESET_SCOPE, finalLegacy.epoch > 0 ? finalLegacy.scope : ""],
    ];
    await store.writeMeta(finalMeta);

    if (imported > 0 || resetApplied) {
      store.touch();
    }

    return { folderId, folderName, fileId: fileMeta.id, fileName: fileMeta.name, uploaded, imported };
  });
}

async function ensureAuthenticatedToken(
  store: FamilyStore,
  clientId: string,
  fetchImpl: typeof fetch,
): Promise<string> {
  try {
    return await ensureDriveAccessToken(store, fetchImpl);
  } catch (error) {
    if (!(error instanceof DriveAuthError)) {
      throw error;
    }
    const code = await requestDriveAuthCode(clientId);
    return exchangeDriveAuthCode(store, code, fetchImpl);
  }
}

export type DriveConnectResult =
  | { cancelled: true }
  | { cancelled: false; folderId: string; folderName: string; fileId: string; fileName: string; uploaded: number; imported: number };

export async function createOrConnectDriveGroup(
  store: FamilyStore,
  options: {
    clientId: string;
    pickerApiKey?: string;
    pickFolder?: boolean;
    preferredFolderId?: string;
    preferredFileId?: string;
    purgeUnlinkedLocal?: boolean;
    fetchImpl?: typeof fetch;
  },
): Promise<DriveConnectResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const accessToken = await ensureAuthenticatedToken(store, options.clientId, fetchImpl);

  let chosenFolderId = options.preferredFolderId ?? "";
  let chosenFolderName: string | undefined;

  if (options.pickFolder && options.pickerApiKey) {
    const picked = await pickDriveFolder({
      accessToken,
      clientId: options.clientId,
      developerKey: options.pickerApiKey,
    });
    if (!picked) {
      return { cancelled: true };
    }
    chosenFolderId = picked.id;
    chosenFolderName = picked.name;
  }

  const synced = await store.runSync((signal) =>
    syncGoogleDrive(store, {
      fetchImpl,
      preferredFolderId: chosenFolderId || undefined,
      preferredFolderName: chosenFolderName,
      preferredFileId: chosenFolderId ? undefined : options.preferredFileId,
      forcePush: !options.purgeUnlinkedLocal,
      purgeUnlinkedLocal: options.purgeUnlinkedLocal,
      signal,
    }),
  );
  return { cancelled: false, ...synced };
}

export async function joinDriveGroupFile(
  store: FamilyStore,
  options: {
    clientId: string;
    pickerApiKey: string;
    purgeUnlinkedLocal?: boolean;
    fetchImpl?: typeof fetch;
  },
): Promise<DriveConnectResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const accessToken = await ensureAuthenticatedToken(store, options.clientId, fetchImpl);

  const picked = await pickDriveGroupFile({
    accessToken,
    clientId: options.clientId,
    developerKey: options.pickerApiKey,
  });
  if (!picked) {
    return { cancelled: true };
  }

  const synced = await store.runSync((signal) =>
    syncGoogleDrive(store, {
      fetchImpl,
      preferredFileId: picked.id,
      purgeUnlinkedLocal: options.purgeUnlinkedLocal,
      signal,
    }),
  );
  return { cancelled: false, ...synced };
}

/**
 * Admin-Reset für Google Drive BYOS:
 * 1. Erstellt zuerst automatisch ein lokales `"pre-reset"`-Backup im 24er-Ring.
 * 2. Schreibt den neuen `ResetState` im echten Zwei-Phasen-Commit zuerst auf Google Drive (inkl. obligatorischem
 *    Read-After-Write-Check ohne CORS-ETag).
 * 3. Bereinigt lokal atomar (schreibt `META_DRIVE_MD5` erst NACH erfolgreichem `ingestLines`).
 */
export type SettleBeforeResetFn = (
  events: readonly GameEvent[],
  scope: string,
  deviceId: string,
) => readonly GameEvent[];

function settlementBodiesForLines(
  lines: readonly string[],
  scope: string,
  deviceId: string,
  settleBeforeReset?: SettleBeforeResetFn,
): string[] {
  if (scope === "all" || !settleBeforeReset || deviceId.length === 0) {
    return [];
  }
  const parsed: GameEvent[] = [];
  for (const line of lines) {
    const ev = parseStrictEventJson(line);
    if (ev) {
      parsed.push(ev);
    }
  }
  return settleBeforeReset(parsed, scope, deviceId).map((ev) => canonicalEventJson(ev));
}

export async function resetDriveGroup(
  store: FamilyStore,
  scope: string,
  options: {
    fetchImpl?: typeof fetch;
    nowMs?: number;
    cleanBackups?: boolean;
    clearPerson?: boolean;
    requireDrive?: boolean;
    settleBeforeReset?: SettleBeforeResetFn;
  } = {},
): Promise<boolean> {
  return store.runSync(async (signal) => {
    throwIfSyncAborted(signal);
    const baseFetch = withTimeoutFetch(options.fetchImpl ?? fetch, signal);
    const nowMs = options.nowMs ?? Date.now();
    const cleanBackups = Boolean(options.cleanBackups);
    const clearPerson = Boolean(options.clearPerson ?? (cleanBackups && scope === "all"));

    if (!cleanBackups) {
      await store.createBackup?.("pre-reset", Math.max(1, nowMs - 1)).catch(() => null);
    }

    const [localResets, localSnap] = await Promise.all([readLocalResetState(store), store.load()]);
    const localDeviceId = localSnap.deviceId;
    const mode = await store.readMetaText(META_SYNC_MODE);

    if (mode !== "drive" && !options.requireDrive) {
      const localBodies = await readAllLocalSyncBodies(store);
      const settleLines = settlementBodiesForLines(localBodies, scope, localDeviceId, options.settleBeforeReset);
      const maxExisting = maxAffectedEventMs(localBodies, scope);
      const prevCut = scope === "all" ? maxResetEpoch(localResets) : cutoffForPerson(localResets, scope);
      const nextCut = Math.max(nowMs, prevCut + 1, maxExisting + 1);
      const nextResets = applyResetToState(localResets, scope, nextCut, { cleanBackups });
      await enforceLocalResets(
        store,
        scope === "all" ? "all" : [scope],
        nextResets,
        [[META_DRIVE_MD5, ""]],
        { wipeBackups: cleanBackups, clearPerson },
      );
      if (settleLines.length > 0) {
        await ingestLines(store, settleLines);
      }
      store.touch();
      return true;
    }

    try {
      return await withAutoRefreshToken(store, baseFetch, nowMs, async (accessToken, fetchImpl) => {
        let fileId = (await store.readMetaText(META_DRIVE_FILE_ID)) ?? "";
        let folderId = (await store.readMetaText(META_DRIVE_FOLDER_ID)) ?? "";
        let folderName = (await store.readMetaText(META_DRIVE_FOLDER_NAME)) ?? DRIVE_FOLDER_NAME;
        let validRemote: string[] = [];
        let newMd5 = "";
        let finalResets = localResets;
        let wipeScope: "all" | string[] = scope === "all" ? "all" : [scope];

        if (fileId.length === 0) {
          const existingVisible = await findAllVisibleGroupFiles(accessToken, fetchImpl);
          if (existingVisible[0]) {
            fileId = existingVisible[0].id;
            if (existingVisible[0].parentId.length > 0) {
              folderId = existingVisible[0].parentId;
            }
          }
        }

        if (fileId.length === 0) {
          // Erst Drive-Datei auflösen/anlegen, BEVOR lokal irgendetwas gelöscht wird (echter Zwei-Phasen-Commit!)
          const folder = await ensureDriveFolder(accessToken, folderId, fetchImpl);
          folderId = folder.id;
          folderName = folder.name;
          const existing = await findGroupFileInFolder(accessToken, folder.id, fetchImpl);
          if (existing) {
            fileId = existing.id;
            await store.writeMeta([
              [META_SYNC_MODE, "drive"],
              [META_DRIVE_FOLDER_ID, folderId],
              [META_DRIVE_FOLDER_NAME, folderName],
              [META_DRIVE_FILE_ID, existing.id],
              [META_DRIVE_FILE_NAME, existing.name],
            ]);
          } else {
            const rawLocalBodies = await readAllLocalSyncBodies(store);
            const settleLines = settlementBodiesForLines(rawLocalBodies, scope, localDeviceId, options.settleBeforeReset);
            const maxExisting = maxAffectedEventMs(rawLocalBodies, scope);
            const prevCut = scope === "all" ? maxResetEpoch(localResets) : cutoffForPerson(localResets, scope);
            const nextCut = Math.max(nowMs, prevCut + 1, maxExisting + 1);
            finalResets = applyResetToState(localResets, scope, nextCut, { cleanBackups });
            const filteredLocal = filterLinesForResets(rawLocalBodies, finalResets);
            const merged = mergeJsonlBodies(settleLines, filteredLocal);
            const createdIds = merged.lines.map(lineIdOf).filter((id) => id.length > 0);
            const created = await createGroupFile(
              accessToken,
              folder.id,
              withResetHeader(merged.lines, finalResets),
              fetchImpl,
            );
            fileId = created.id;
            newMd5 = created.md5Checksum;
            if (cleanBackups) {
              await purgeAllDriveBackupsAndDuplicates(accessToken, fileId, fetchImpl);
            }
            await store.writeMeta([
              [META_SYNC_MODE, "drive"],
              [META_DRIVE_FOLDER_ID, folderId],
              [META_DRIVE_FOLDER_NAME, folderName],
              [META_DRIVE_FILE_ID, created.id],
              [META_DRIVE_FILE_NAME, created.name],
            ]);
            await enforceLocalResets(
              store,
              wipeScope,
              finalResets,
              [[META_DRIVE_MD5, newMd5]],
              { wipeBackups: cleanBackups, clearPerson },
            );
            if (settleLines.length > 0) {
              await ingestLines(store, settleLines);
            }
            if (createdIds.length > 0) {
              await store.confirmOutbound(createdIds);
            }
            store.touch();
            return true;
          }
        }

        // Bei Komplett-Neustart auch eventuelle Duplikat-Dateien im selben Konto auslesen, damit nextCut garantiert über ALLEN Ständen liegt!
        let extraDuplicateMaxMs = 0;
        let extraDuplicateResets: ResetState = EMPTY_RESET_STATE;
        if (cleanBackups) {
          const visibleGroups = await findAllVisibleGroupFiles(accessToken, fetchImpl).catch((error) => {
            if (error instanceof DriveAuthError) {
              throw error;
            }
            return [] as VisibleGroupFile[];
          });
          for (const grp of visibleGroups) {
            if (grp.id === fileId) {
              continue;
            }
            const dupDl = await downloadGroupFile(accessToken, grp.id, fetchImpl).catch((error) => {
              if (error instanceof DriveAuthError) {
                throw error;
              }
              return null;
            });
            if (dupDl) {
              extraDuplicateMaxMs = Math.max(extraDuplicateMaxMs, maxAffectedEventMs(dupDl.lines, scope));
              extraDuplicateResets = mergeResetStates(extraDuplicateResets, dupDl.remoteResets);
            }
          }
        }

        let committed = false;
        let preBackupUploaded = false;
        let uploadedSurvivingIds: string[] = [];
        let cachedMeta = await readFileMeta(accessToken, fileId, fetchImpl);
        if (cachedMeta === null) {
          throw new Error("drive_file_missing");
        }
        for (let attempt = 0; attempt < MAX_ETAG_RETRIES; attempt += 1) {
          const downloaded = await downloadGroupFile(accessToken, fileId, fetchImpl);
          const etag = downloaded.etag || cachedMeta?.etag || "";
          const rawLocalBodies = await readAllLocalSyncBodies(store);

          if (
            downloaded.lines.some((l) => classifyDriveLine(l).kind === "future") ||
            rawLocalBodies.some((l) => classifyDriveLine(l).kind === "future")
          ) {
            await store.writeMeta([
              [META_SYNC_AT, nowMs],
              [META_SYNC_RESULT, STATUS_APP_UPDATE],
            ]);
            throw new DriveAppUpdateRequiredError();
          }

          if (!cleanBackups && !preBackupUploaded) {
            preBackupUploaded = true;
            await uploadPreChangeCloudBackup(
              accessToken,
              folderId,
              downloaded.lines,
              downloaded.remoteResets,
              Math.max(1, nowMs - 1),
              fetchImpl,
            );
          }

          const baseResets = mergeResetStates(mergeResetStates(localResets, downloaded.remoteResets), extraDuplicateResets);
          const remoteAdv = advancedPersons(localResets, baseResets);

          const remoteAdvSet = remoteAdv === "all" ? null : new Set(remoteAdv);
          const safeLocalBodies = rawLocalBodies.filter((body) => {
            const info = classifyDriveLine(body);
            if (info.kind === "invalid") {
              return false;
            }
            if (info.isMember) {
              return true;
            }
            if (remoteAdv === "all") {
              return false;
            }
            if (remoteAdvSet !== null && remoteAdvSet.has(info.personId)) {
              return false;
            }
            return keepLineForResets(body, baseResets);
          });

          const settleLines = settlementBodiesForLines(
            [...downloaded.lines, ...safeLocalBodies],
            scope,
            localDeviceId,
            options.settleBeforeReset,
          );
          const maxExisting = Math.max(
            maxAffectedEventMs(downloaded.lines, scope),
            maxAffectedEventMs(safeLocalBodies, scope),
            extraDuplicateMaxMs,
          );
          const prevCut = scope === "all" ? maxResetEpoch(baseResets) : cutoffForPerson(baseResets, scope);
          const nextCut = Math.max(nowMs, prevCut + 1, maxExisting + 1);
          const nextResets = applyResetToState(baseResets, scope, nextCut, { cleanBackups });

          validRemote = filterLinesForResets([...downloaded.lines, ...settleLines], nextResets);
          const filteredLocal = filterLinesForResets(safeLocalBodies, nextResets);
          const merged = mergeJsonlBodies(validRemote, filteredLocal);
          if (merged.hasFutureEvents) {
            await store.writeMeta([
              [META_SYNC_AT, nowMs],
              [META_SYNC_RESULT, STATUS_APP_UPDATE],
            ]);
            throw new DriveAppUpdateRequiredError();
          }
          const payload = withResetHeader(merged.lines, nextResets);
          const patched = await patchGroupFileSafe({
            accessToken,
            fileId,
            lines: payload,
            etag,
            expectedVersion: cachedMeta?.version ?? "",
            expectedMd5: cachedMeta?.md5Checksum ?? "",
            fetchImpl,
          });
          if (patched.status === "ok") {
            // Ohne CORS-ETag IMMER Read-After-Write prüfen (schützt auch gegen 1-Schritt-Rennen A:v10->v11 vs. B:v11->v12!)
            if (etag.length === 0) {
              const verified = await downloadGroupFile(accessToken, fileId, fetchImpl);
              const verifiedCut =
                scope === "all" ? verified.remoteResets.all : cutoffForPerson(verified.remoteResets, scope);
              const hasZombies = verified.lines.some((line) => !keepLineForResets(line, nextResets));
              if (verifiedCut < nextCut || hasZombies) {
                cachedMeta = await readFileMeta(accessToken, fileId, fetchImpl);
                if (cachedMeta === null) {
                  throw new Error("drive_file_missing");
                }
                continue;
              }
              const verifiedMeta = await readFileMeta(accessToken, fileId, fetchImpl);
              newMd5 =
                verifiedMeta !== null &&
                verifiedMeta.md5Checksum.length > 0 &&
                patched.md5Checksum.length > 0 &&
                verifiedMeta.md5Checksum === patched.md5Checksum
                  ? verifiedMeta.md5Checksum
                  : "";
            } else {
              newMd5 = patched.md5Checksum;
            }
            finalResets = nextResets;
            uploadedSurvivingIds = merged.lines.map(lineIdOf).filter((id) => id.length > 0);
            if (scope === "all" || remoteAdv === "all") {
              wipeScope = "all";
            } else {
              wipeScope = [...new Set([scope, ...remoteAdv])];
            }
            committed = true;
            break;
          }
          cachedMeta = patched.latestMeta ?? (await readFileMeta(accessToken, fileId, fetchImpl));
          if (cachedMeta === null) {
            throw new Error("drive_file_missing");
          }
        }
        if (!committed) {
          throw new Error("drive_etag_conflict");
        }

        if (cleanBackups) {
          await purgeAllDriveBackupsAndDuplicates(accessToken, fileId, fetchImpl);
        }

        // Crash-sichere Reihenfolge: Erst mit leerem MD5 wipen, dann Remote-Mitglieder-Events importieren, erst am Ende MD5 bestätigen!
        await enforceLocalResets(
          store,
          wipeScope,
          finalResets,
          [
            [META_SYNC_MODE, "drive"],
            [META_DRIVE_FILE_ID, fileId],
            ...(folderId.length > 0 ? ([[META_DRIVE_FOLDER_ID, folderId]] as const) : []),
            [META_DRIVE_MD5, ""],
          ],
          { wipeBackups: cleanBackups, clearPerson },
        );
        if (validRemote.length > 0) {
          await ingestLines(store, validRemote);
        }
        if (uploadedSurvivingIds.length > 0) {
          await store.confirmOutbound(uploadedSurvivingIds);
        }
        if (newMd5.length > 0) {
          await store.writeMeta([[META_DRIVE_MD5, newMd5]]);
        }
        store.touch();
        return true;
      });
    } catch {
      return false;
    }
  });
}

function formatBackupStamp(nowMs: number): string {
  return instantString(Math.max(1, nowMs)).replace(/[:.]/g, "-");
}

async function evictOldCloudBackups(accessToken: string, folderId: string, fetchImpl: typeof fetch): Promise<void> {
  const q = `'${escapeDriveQuery(folderId)}' in parents and name contains '${escapeDriveQuery(BACKUP_FILE_PREFIX)}' and trashed = false`;
  const listRes = await fetchImpl(
    `${DRIVE_API}?q=${encodeURIComponent(q)}&fields=files(id,name,createdTime,size)&orderBy=createdTime%20asc&pageSize=100&includeItemsFromAllDrives=true&supportsAllDrives=true`,
    { headers: authHeaders(accessToken) },
  );
  if (!listRes.ok) {
    return;
  }
  const listed = (await listRes.json()) as { files?: { id?: string; name?: string; createdTime?: string }[] };
  const valid = (listed.files ?? []).filter(
    (f): f is { id: string; name: string; createdTime?: string } =>
      typeof f.id === "string" && f.id.length > 0 && typeof f.name === "string" && f.name.startsWith(BACKUP_FILE_PREFIX),
  );
  valid.sort((a, b) => (a.createdTime ?? a.name).localeCompare(b.createdTime ?? b.name));
  while (valid.length > MAX_BACKUPS) {
    const oldest = valid.shift();
    if (oldest) {
      await fetchImpl(`${DRIVE_API}/${encodeURIComponent(oldest.id)}?supportsAllDrives=true`, {
        method: "DELETE",
        headers: authHeaders(accessToken),
      }).catch(() => undefined);
    }
  }
}

async function uploadPreChangeCloudBackup(
  accessToken: string,
  folderId: string,
  lines: readonly string[],
  resets: ResetState,
  nowMs: number,
  fetchImpl: typeof fetch,
): Promise<void> {
  if (folderId.length === 0 || lines.length === 0) {
    return;
  }
  const payload = withResetHeader(lines, resets);
  const fileName = `${BACKUP_FILE_PREFIX}${formatBackupStamp(nowMs)}.jsonl`;
  await createMultipartNdjsonFile(accessToken, folderId, fileName, payload, fetchImpl);
  await evictOldCloudBackups(accessToken, folderId, fetchImpl);
}

/**
 * Stündlicher Cloud-Sicherungsring in Google Drive (max. 24 Dateien `califit-backup-*.jsonl` im Gruppenordner):
 * - Läuft automatisch alle 60 Minuten (sobald sich der Dateiinhalt geändert hat) oder auf manuellen Abruf.
 * - Löscht die älteste Sicherung zuverlässig, sodass niemals mehr als 24 Cloud-Backups entstehen.
 */
export async function syncDriveCloudBackup(
  store: FamilyStore,
  options: { fetchImpl?: typeof fetch; nowMs?: number; force?: boolean } = {},
): Promise<BackupSummary | null> {
  const mode = await store.readMetaText(META_SYNC_MODE);
  const folderId = (await store.readMetaText(META_DRIVE_FOLDER_ID)) ?? "";
  const fileId = (await store.readMetaText(META_DRIVE_FILE_ID)) ?? "";
  if (mode !== "drive" || folderId.length === 0 || fileId.length === 0) {
    return null;
  }
  const nowMs = options.nowMs ?? Date.now();
  const lastBackupMs = (await store.readMetaNumber(META_DRIVE_LAST_BACKUP_MS)) ?? 0;
  if (!options.force && lastBackupMs > 0 && nowMs - lastBackupMs < BACKUP_INTERVAL_MS) {
    return null;
  }
  const currentMd5 = (await store.readMetaText(META_DRIVE_MD5)) ?? "";
  const lastBackupMd5 = (await store.readMetaText(META_DRIVE_LAST_BACKUP_MD5)) ?? "";
  if (!options.force && currentMd5.length > 0 && currentMd5 === lastBackupMd5) {
    await store.writeMeta([[META_DRIVE_LAST_BACKUP_MS, nowMs]]);
    return null;
  }

  return withAutoRefreshToken(store, options.fetchImpl ?? fetch, nowMs, async (accessToken, fetchImpl) => {
    const downloaded = await downloadGroupFile(accessToken, fileId, fetchImpl);
    if (downloaded.lines.length === 0 && !options.force) {
      return null;
    }
    const payload = withResetHeader(downloaded.lines, downloaded.remoteResets);
    const fileName = `${BACKUP_FILE_PREFIX}${formatBackupStamp(nowMs)}.jsonl`;
    const created = await createMultipartNdjsonFile(accessToken, folderId, fileName, payload, fetchImpl);
    await evictOldCloudBackups(accessToken, folderId, fetchImpl);

    await store.writeMeta([
      [META_DRIVE_LAST_BACKUP_MS, nowMs],
      [META_DRIVE_LAST_BACKUP_MD5, currentMd5 || created.md5Checksum],
    ]);

    const bodyText = payload.length > 0 ? `${payload.join("\n")}\n` : "";
    const contentLen = new TextEncoder().encode(bodyText).byteLength;
    return {
      id: created.id,
      createdAt: instantString(Math.max(1, nowMs)),
      createdAtMs: Math.max(1, Math.trunc(nowMs)),
      reason: options.force ? "manual" : "hourly",
      eventCount: downloaded.lines.length,
      byteLength: contentLen,
      source: "drive",
    };
  });
}

export async function listDriveCloudBackups(
  store: FamilyStore,
  options: { fetchImpl?: typeof fetch; nowMs?: number } = {},
): Promise<BackupSummary[]> {
  const mode = await store.readMetaText(META_SYNC_MODE);
  const folderId = (await store.readMetaText(META_DRIVE_FOLDER_ID)) ?? "";
  if (mode !== "drive" || folderId.length === 0) {
    return [];
  }
  const nowMs = options.nowMs ?? Date.now();
  return withAutoRefreshToken(store, options.fetchImpl ?? fetch, nowMs, async (accessToken, fetchImpl) => {
    const q = `'${escapeDriveQuery(folderId)}' in parents and name contains '${escapeDriveQuery(BACKUP_FILE_PREFIX)}' and trashed = false`;
    const res = await fetchImpl(
      `${DRIVE_API}?q=${encodeURIComponent(q)}&fields=files(id,name,createdTime,size)&orderBy=createdTime%20desc&pageSize=30&includeItemsFromAllDrives=true&supportsAllDrives=true`,
      { headers: authHeaders(accessToken) },
    );
    if (res.status === 401) {
      throw new DriveAuthError("drive_unauthorized");
    }
    if (!res.ok) {
      throw new Error(`drive_backups_${res.status}`);
    }
    const data = (await res.json()) as { files?: { id?: string; name?: string; createdTime?: string; size?: string | number }[] };
    const out: BackupSummary[] = [];
    for (const file of data.files ?? []) {
      if (!file.id || !file.name || !file.name.startsWith(BACKUP_FILE_PREFIX)) {
        continue;
      }
      const parsedMs = file.createdTime ? Date.parse(file.createdTime) : Number.NaN;
      const createdAtMs = Number.isFinite(parsedMs) ? parsedMs : nowMs;
      const sizeNum = file.size !== undefined ? Number(file.size) : 0;
      out.push({
        id: file.id,
        createdAt: Number.isFinite(parsedMs) ? instantString(parsedMs) : file.name,
        createdAtMs,
        reason: "hourly",
        eventCount: 0,
        byteLength: Number.isFinite(sizeNum) ? Math.max(0, Math.trunc(sizeNum)) : 0,
        source: "drive",
      });
    }
    return out.slice(0, MAX_BACKUPS);
  });
}

export async function readDriveBackupJsonl(
  store: FamilyStore,
  backupFileId: string,
  options: { fetchImpl?: typeof fetch; nowMs?: number } = {},
): Promise<string | null> {
  if (!backupFileId || backupFileId.trim().length === 0) {
    return null;
  }
  const nowMs = options.nowMs ?? Date.now();
  return withAutoRefreshToken(store, options.fetchImpl ?? fetch, nowMs, async (accessToken, fetchImpl) => {
    const res = await fetchImpl(`${DRIVE_API}/${encodeURIComponent(backupFileId)}?alt=media&supportsAllDrives=true`, {
      headers: authHeaders(accessToken),
    });
    if (res.status === 401) {
      throw new DriveAuthError("drive_unauthorized");
    }
    if (!res.ok) {
      return null;
    }
    return res.text();
  });
}

/**
 * Stellt ein Backup (lokal oder aus Google Drive) konsistent auf diesem Gerät UND in `califit-gruppe.jsonl` wieder her:
 * Erhöht die CRDT-Generation `gen + 1` und sperrt das Fehlerfenster zwischen Backup und Jetzt, sodass alle
 * verbundenen Familiengeräte automatisch auf exakt diesen Backup-Stand konvergieren (auch nach vorherigem Reset!).
 */
export async function restoreBackupSnapshot(
  store: FamilyStore,
  jsonl: string,
  options: { fetchImpl?: typeof fetch; nowMs?: number } = {},
): Promise<boolean> {
  if (!store.restoreLocalBackup) {
    return false;
  }
  return store.runSync(async (signal) => {
    throwIfSyncAborted(signal);
    const nowMs = options.nowMs ?? Date.now();
    const baseFetch = withTimeoutFetch(options.fetchImpl ?? fetch, signal);
    await store.createBackup?.("pre-restore", Math.max(1, nowMs - 1)).catch(() => null);

    let backupResets: ResetState = EMPTY_RESET_STATE;
    const rawLines: string[] = [];
    for (const raw of jsonl.split(/\r?\n/)) {
      const line = raw.trim();
      if (line.length === 0) {
        continue;
      }
      const header = parseResetHeader(line);
      if (header) {
        backupResets = mergeResetStates(backupResets, header.state);
        continue;
      }
      const info = classifyDriveLine(line);
      if (info.kind === "future") {
        await store.writeMeta([
          [META_SYNC_AT, nowMs],
          [META_SYNC_RESULT, STATUS_APP_UPDATE],
        ]);
        return false;
      }
      if (info.kind !== "invalid") {
        rawLines.push(line);
      }
    }

    const mode = await store.readMetaText(META_SYNC_MODE);
    const fileId = (await store.readMetaText(META_DRIVE_FILE_ID)) ?? "";
    const folderId = (await store.readMetaText(META_DRIVE_FOLDER_ID)) ?? "";
    const localResets = await readLocalResetState(store);

    if (mode !== "drive" || fileId.length === 0) {
      await store.restoreLocalBackup!(jsonl, { nowMs, skipPreBackup: true });
      return true;
    }

    try {
      return await withAutoRefreshToken(store, baseFetch, nowMs, async (accessToken, fetchImpl) => {
        let cachedMeta = await readFileMeta(accessToken, fileId, fetchImpl);
        if (cachedMeta === null) {
          throw new Error("drive_file_missing");
        }
        const backupMaxMs = maxAffectedEventMs(rawLines, "all");
        let targetResets = localResets;
        let newMd5 = "";
        let committed = false;
        let preBackupUploaded = false;

        for (let attempt = 0; attempt < MAX_ETAG_RETRIES; attempt += 1) {
          const downloaded = await downloadGroupFile(accessToken, fileId, fetchImpl);
          if (downloaded.lines.some((l) => classifyDriveLine(l).kind === "future")) {
            await store.writeMeta([
              [META_SYNC_AT, nowMs],
              [META_SYNC_RESULT, STATUS_APP_UPDATE],
            ]);
            throw new DriveAppUpdateRequiredError();
          }
          if (!preBackupUploaded) {
            preBackupUploaded = true;
            await uploadPreChangeCloudBackup(
              accessToken,
              folderId,
              downloaded.lines,
              downloaded.remoteResets,
              Math.max(1, nowMs - 1),
              fetchImpl,
            );
          }

          const etag = downloaded.etag || cachedMeta?.etag || "";
          const currentCombined = mergeResetStates(localResets, downloaded.remoteResets);
          const maxRemoteMs = maxAffectedEventMs(downloaded.lines, "all");
          const effectiveRestoreAt = Math.max(nowMs, maxRemoteMs + 1, maxResetEpoch(currentCombined) + 1);
          targetResets = applyRestoreToState(currentCombined, backupResets, backupMaxMs, effectiveRestoreAt);

          const cleanBackupLines = filterLinesForResets(rawLines, targetResets);
          const merged = mergeJsonlBodies([], cleanBackupLines);
          if (merged.hasFutureEvents) {
            await store.writeMeta([
              [META_SYNC_AT, nowMs],
              [META_SYNC_RESULT, STATUS_APP_UPDATE],
            ]);
            throw new DriveAppUpdateRequiredError();
          }
          const payload = withResetHeader(merged.lines, targetResets);

          const patched = await patchGroupFileSafe({
            accessToken,
            fileId,
            lines: payload,
            etag,
            expectedVersion: cachedMeta?.version ?? "",
            expectedMd5: cachedMeta?.md5Checksum ?? "",
            fetchImpl,
          });
          if (patched.status === "ok") {
            if (etag.length === 0) {
              const verified = await downloadGroupFile(accessToken, fileId, fetchImpl);
              if (
                !equalResetStates(verified.remoteResets, targetResets) ||
                verified.lines.some((line) => !keepLineForResets(line, targetResets))
              ) {
                cachedMeta = await readFileMeta(accessToken, fileId, fetchImpl);
                if (cachedMeta === null) {
                  throw new Error("drive_file_missing");
                }
                continue;
              }
              const verifiedMeta = await readFileMeta(accessToken, fileId, fetchImpl);
              newMd5 =
                verifiedMeta !== null &&
                verifiedMeta.md5Checksum.length > 0 &&
                patched.md5Checksum.length > 0 &&
                verifiedMeta.md5Checksum === patched.md5Checksum
                  ? verifiedMeta.md5Checksum
                  : "";
            } else {
              newMd5 = patched.md5Checksum;
            }
            committed = true;
            break;
          }
          cachedMeta = patched.latestMeta ?? (await readFileMeta(accessToken, fileId, fetchImpl));
          if (cachedMeta === null) {
            throw new Error("drive_file_missing");
          }
        }
        if (!committed) {
          throw new Error("drive_etag_conflict");
        }

        await store.restoreLocalBackup!(jsonl, { nowMs, skipPreBackup: true, targetResets, skipOutbound: true });
        if (newMd5.length > 0) {
          await store.writeMeta([[META_DRIVE_MD5, newMd5]]);
        }
        return true;
      });
    } catch {
      return false;
    }
  });
}

export type DriveShare = {
  readonly id: string;
  readonly email: string;
  readonly role: string;
  readonly displayName: string;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function shareDriveGroupFile(
  store: FamilyStore,
  email: string,
  options: { fetchImpl?: typeof fetch; nowMs?: number } = {},
): Promise<DriveShare> {
  const cleanEmail = email.trim().toLowerCase();
  if (!EMAIL_RE.test(cleanEmail)) {
    throw new Error("invalid_email");
  }
  const nowMs = options.nowMs ?? Date.now();
  const fileId = (await store.readMetaText(META_DRIVE_FILE_ID)) ?? "";
  if (fileId.length === 0) {
    throw new Error("drive_missing_file");
  }
  return withAutoRefreshToken(store, options.fetchImpl ?? fetch, nowMs, async (accessToken, fetchImpl) => {
    const res = await fetchImpl(
      `${DRIVE_API}/${encodeURIComponent(fileId)}/permissions?sendNotificationEmail=true&supportsAllDrives=true&fields=id,emailAddress,role,displayName`,
      {
        method: "POST",
        headers: authHeaders(accessToken, { "Content-Type": "application/json" }),
        body: JSON.stringify({
          type: "user",
          role: "writer",
          emailAddress: cleanEmail,
        }),
      },
    );
    if (res.status === 401) {
      throw new DriveAuthError("drive_unauthorized");
    }
    if (!res.ok) {
      throw new Error(`drive_share_${res.status}`);
    }
    const created = (await res.json()) as { id?: string; emailAddress?: string; role?: string; displayName?: string };
    return {
      id: created.id ?? "",
      email: created.emailAddress ?? cleanEmail,
      role: created.role ?? "writer",
      displayName: created.displayName ?? "",
    };
  });
}

export async function listDriveGroupShares(
  store: FamilyStore,
  options: { fetchImpl?: typeof fetch; nowMs?: number } = {},
): Promise<DriveShare[]> {
  const nowMs = options.nowMs ?? Date.now();
  const fileId = (await store.readMetaText(META_DRIVE_FILE_ID)) ?? "";
  if (fileId.length === 0) {
    return [];
  }
  return withAutoRefreshToken(store, options.fetchImpl ?? fetch, nowMs, async (accessToken, fetchImpl) => {
    const res = await fetchImpl(
      `${DRIVE_API}/${encodeURIComponent(fileId)}/permissions?supportsAllDrives=true&fields=permissions(id,emailAddress,role,type,displayName)`,
      { headers: authHeaders(accessToken) },
    );
    if (res.status === 401) {
      throw new DriveAuthError("drive_unauthorized");
    }
    if (!res.ok) {
      throw new Error(`drive_backups_${res.status}`);
    }
    const data = (await res.json()) as {
      permissions?: { id?: string; emailAddress?: string; role?: string; type?: string; displayName?: string }[];
    };
    const shares: DriveShare[] = [];
    for (const perm of data.permissions ?? []) {
      if (!perm.id || perm.type !== "user" || !perm.emailAddress) {
        continue;
      }
      shares.push({
        id: perm.id,
        email: perm.emailAddress,
        role: perm.role ?? "reader",
        displayName: perm.displayName ?? "",
      });
    }
    return shares;
  });
}

export async function revokeDriveGroupShare(
  store: FamilyStore,
  permissionId: string,
  options: { fetchImpl?: typeof fetch; nowMs?: number } = {},
): Promise<boolean> {
  if (permissionId.trim().length === 0) {
    return false;
  }
  const nowMs = options.nowMs ?? Date.now();
  const fileId = (await store.readMetaText(META_DRIVE_FILE_ID)) ?? "";
  if (fileId.length === 0) {
    return false;
  }
  return withAutoRefreshToken(store, options.fetchImpl ?? fetch, nowMs, async (accessToken, fetchImpl) => {
    const res = await fetchImpl(
      `${DRIVE_API}/${encodeURIComponent(fileId)}/permissions/${encodeURIComponent(permissionId)}?supportsAllDrives=true`,
      {
        method: "DELETE",
        headers: authHeaders(accessToken),
      },
    );
    if (res.status === 401) {
      throw new DriveAuthError("drive_unauthorized");
    }
    return res.ok || res.status === 404;
  });
}

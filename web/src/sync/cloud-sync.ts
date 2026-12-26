import {
  BACKUP_INTERVAL_MS,
  META_CLOUD_LAST_BACKUP_HASH,
  META_CLOUD_LAST_BACKUP_MS,
  META_CLOUD_REV,
  META_CLOUD_SEQ,
  META_DRIVE_RESETS,
  META_DRIVE_RESET_SCOPE,
  META_EPOCH,
  META_SYNC_AT,
  META_SYNC_MODE,
  META_SYNC_RESULT,
  type BackupReason,
  type BackupSummary,
  type FamilyStore,
} from "../store";
import { canonicalEventJson, parseStrictEventJson, type GameEvent } from "../engine";
import { parseResetHeader, readLocalResetState, type SettleBeforeResetFn } from "./group-reset";
import {
  EMPTY_RESET_STATE,
  advancedPersons,
  applyResetToState,
  applyRestoreToState,
  classifyDriveLine,
  hasResetState,
  keepLineForResets,
  legacyScopeOf,
  maxAffectedEventMs,
  mergeResetStates,
  normalizeResetState,
  serializeResetState,
  type ResetState,
} from "./reset-state";
import { STATUS_SYNCHRON } from "./status";

const CLOUD_CHUNK_SIZE = 400;
const CLOUD_CHUNK_MAX_BYTES = 400 * 1024;
const CLOUD_FETCH_TIMEOUT_MS = 20_000;

export class CloudAuthError extends Error {
  constructor(message = "cloud_reauth") {
    super(message);
    this.name = "CloudAuthError";
  }
}

export class CloudSetupRequiredError extends Error {
  constructor(message = "cloud_setup_required") {
    super(message);
    this.name = "CloudSetupRequiredError";
  }
}

export type CloudSyncResult = {
  readonly uploaded: number;
  readonly pulled: number;
  readonly stateRev: number;
  readonly nextSeq: number;
  readonly fullReload: boolean;
};

export function cloudJoinUrl(origin: string, inviteToken: string): string {
  const base = origin.replace(/\/$/, "");
  return `${base}/#cloud=${encodeURIComponent(inviteToken.trim())}`;
}

function withTimeoutFetch(base: typeof fetch, signal?: AbortSignal): typeof fetch {
  return async (input, init) => {
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const onAbort = () => controller?.abort();
    if (signal?.aborted) {
      controller?.abort();
    } else if (signal) {
      signal.addEventListener("abort", onAbort, { once: true });
    }
    const timer = controller ? setTimeout(() => controller.abort(), CLOUD_FETCH_TIMEOUT_MS) : null;
    try {
      return await base(input, {
        ...init,
        credentials: "same-origin",
        ...(controller ? { signal: controller.signal } : {}),
      });
    } finally {
      if (timer !== null) {
        clearTimeout(timer);
      }
      signal?.removeEventListener("abort", onAbort);
    }
  };
}

function chunkEventLines(lines: readonly string[]): string[][] {
  if (lines.length === 0) {
    return [[]];
  }
  const encoder = new TextEncoder();
  const chunks: string[][] = [];
  let current: string[] = [];
  let currentBytes = 0;
  for (const line of lines) {
    const size = encoder.encode(line).byteLength + 4;
    if (current.length > 0 && (current.length >= CLOUD_CHUNK_SIZE || currentBytes + size > CLOUD_CHUNK_MAX_BYTES)) {
      chunks.push(current);
      current = [];
      currentBytes = 0;
    }
    current.push(line);
    currentBytes += size;
  }
  if (current.length > 0) {
    chunks.push(current);
  }
  return chunks;
}

function parseJsonlForImport(jsonl: string): { resetState: ResetState; lines: string[] } {
  let resetState: ResetState = EMPTY_RESET_STATE;
  const lines: string[] = [];
  for (const raw of jsonl.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.length === 0) {
      continue;
    }
    const header = parseResetHeader(line);
    if (header) {
      resetState = mergeResetStates(resetState, header.state);
      continue;
    }
    const info = classifyDriveLine(line);
    if (info.kind === "known" || info.kind === "pending") {
      lines.push(line);
    }
  }
  return { resetState, lines };
}

function metaEntriesForReset(state: ResetState): [string, string | number][] {
  const legacy = legacyScopeOf(state);
  return [
    [META_DRIVE_RESETS, serializeResetState(state)],
    [META_EPOCH, legacy.epoch],
    [META_DRIVE_RESET_SCOPE, legacy.scope],
  ];
}

async function applyRemoteResetLocally(
  store: FamilyStore,
  localResets: ResetState,
  remoteResets: ResetState,
  extraMeta: readonly (readonly [string, string | number])[],
): Promise<void> {
  const adv = advancedPersons(localResets, remoteResets);
  const cleanBackups = (remoteResets.cleanBackupsAt ?? 0) > (localResets.cleanBackupsAt ?? 0);
  if (adv !== "all" && adv.length === 0 && !cleanBackups) {
    if (extraMeta.length > 0) {
      await store.writeMeta([...metaEntriesForReset(remoteResets), ...extraMeta]);
    }
    return;
  }
  if (store.applyDriveReset) {
    await store.applyDriveReset({
      wipeScope: adv,
      resets: remoteResets,
      wipeBackups: cleanBackups,
      extraMeta,
    });
    return;
  }
  await store.writeMeta([...metaEntriesForReset(remoteResets), ...extraMeta]);
}

async function postCloudJson(
  fetchImpl: typeof fetch,
  path: string,
  body: unknown,
): Promise<Response> {
  return fetchImpl(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function assertCloudOk(response: Response): void {
  if (response.status === 401) {
    throw new CloudAuthError();
  }
  if (response.status === 409) {
    throw new CloudSetupRequiredError();
  }
}

export async function setupCloudFamily(
  store: FamilyStore,
  input: {
    readonly passcode: string;
    readonly initialEvents?: readonly string[];
    readonly resetState?: ResetState;
    readonly fetchImpl?: typeof fetch;
    readonly nowMs?: number;
  },
): Promise<{ readonly inviteToken: string; readonly uploaded: number; readonly stateRev: number }> {
  const baseFetch = withTimeoutFetch(input.fetchImpl ?? fetch);
  const nowMs = input.nowMs ?? Date.now();
  const initialLines = (input.initialEvents ?? []).filter((l) => l.trim().length > 0);
  const chunks = chunkEventLines(initialLines);
  const firstChunk = chunks[0] ?? [];
  const resetState = input.resetState ? normalizeResetState(input.resetState) : EMPTY_RESET_STATE;

  const res = await postCloudJson(baseFetch, "/v1/cloud/setup", {
    passcode: input.passcode,
    resetState: hasResetState(resetState) ? resetState : undefined,
    events: firstChunk,
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => null)) as { code?: string } | null;
    throw new Error(err?.code ?? `cloud_setup_${res.status}`);
  }
  const data = (await res.json()) as {
    inviteToken: string;
    stateRev: number;
    maxSeq: number;
    acceptedIds?: string[];
  };
  let maxSeq = data.maxSeq ?? 0;
  let uploaded = data.acceptedIds?.length ?? 0;
  for (let i = 1; i < chunks.length; i += 1) {
    const chunk = chunks[i] ?? [];
    const pushRes = await postCloudJson(baseFetch, "/v1/cloud/sync", {
      sinceSeq: maxSeq,
      knownStateRev: data.stateRev,
      events: chunk,
    });
    assertCloudOk(pushRes);
    if (!pushRes.ok) {
      throw new Error(`cloud_setup_chunk_${pushRes.status}`);
    }
    const pushData = (await pushRes.json()) as { acceptedIds?: string[]; nextSeq?: number };
    uploaded += pushData.acceptedIds?.length ?? 0;
    if (typeof pushData.nextSeq === "number") {
      maxSeq = Math.max(maxSeq, pushData.nextSeq);
    }
  }
  await store.writeMeta([
    [META_SYNC_MODE, "cloud"],
    [META_CLOUD_SEQ, 0],
    [META_CLOUD_REV, data.stateRev],
    ...metaEntriesForReset(resetState),
    [META_SYNC_AT, nowMs],
    [META_SYNC_RESULT, STATUS_SYNCHRON],
  ]);
  return { inviteToken: data.inviteToken, uploaded, stateRev: data.stateRev };
}

export async function loginCloudFamily(
  store: FamilyStore,
  input: {
    readonly passcode?: string;
    readonly inviteToken?: string;
    readonly purgeLocal?: boolean;
    readonly fetchImpl?: typeof fetch;
    readonly nowMs?: number;
  },
): Promise<CloudSyncResult> {
  const baseFetch = withTimeoutFetch(input.fetchImpl ?? fetch);
  const nowMs = input.nowMs ?? Date.now();
  const prevSyncMode = await store.readMetaText(META_SYNC_MODE);
  const payload = input.inviteToken
    ? { inviteToken: input.inviteToken.trim() }
    : { passcode: input.passcode ?? "" };
  const res = await postCloudJson(baseFetch, "/v1/cloud/login", payload);
  if (!res.ok) {
    const err = (await res.json().catch(() => null)) as { code?: string } | null;
    throw new Error(err?.code ?? `cloud_login_${res.status}`);
  }
  const data = (await res.json()) as { stateRev: number; maxSeq: number };
  if (input.purgeLocal) {
    await store.wipeDevice();
  }
  await store.writeMeta([
    [META_SYNC_MODE, "cloud"],
    [META_CLOUD_SEQ, 0],
    [META_CLOUD_REV, data.stateRev],
    [META_SYNC_AT, nowMs],
  ]);
  const isFirstJoinFromOtherMode = prevSyncMode !== "cloud";
  return syncCloudFamily(store, {
    fetchImpl: input.fetchImpl,
    nowMs,
    skipUploadReset: isFirstJoinFromOtherMode,
    onlyOutbound: isFirstJoinFromOtherMode,
  });
}

export async function logoutCloudFamily(
  store: FamilyStore,
  options: { readonly fetchImpl?: typeof fetch } = {},
): Promise<void> {
  const baseFetch = withTimeoutFetch(options.fetchImpl ?? fetch);
  await postCloudJson(baseFetch, "/v1/cloud/logout", {}).catch(() => undefined);
  await store.writeMeta([
    [META_CLOUD_SEQ, 0],
    [META_CLOUD_REV, 0],
  ]);
}

export async function syncCloudFamily(
  store: FamilyStore,
  options: {
    readonly fetchImpl?: typeof fetch;
    readonly nowMs?: number;
    readonly signal?: AbortSignal;
    readonly skipUploadReset?: boolean;
    readonly onlyOutbound?: boolean;
  } = {},
): Promise<CloudSyncResult> {
  const fetchImpl = withTimeoutFetch(options.fetchImpl ?? fetch, options.signal);
  const nowMs = options.nowMs ?? Date.now();
  let sinceSeq = (await store.readMetaNumber(META_CLOUD_SEQ)) ?? 0;
  let knownStateRev = (await store.readMetaNumber(META_CLOUD_REV)) ?? 0;
  const localResets = options.skipUploadReset ? EMPTY_RESET_STATE : await readLocalResetState(store);

  // Wenn das Gerät zum allerersten Mal auf Cloud-Sync geht (sinceSeq === 0),
  // laden wir alle lokal vorhandenen Events verlustfrei mit hoch (idempotent per ULID),
  // außer beim expliziten Beitritt eines bestehenden Geräts (`onlyOutbound`).
  const outboundRaw =
    sinceSeq === 0 && !options.onlyOutbound && store.allSyncBodies
      ? [...new Set([...(await store.allSyncBodies()), ...(await store.outboundBodies())])]
      : await store.outboundBodies();

  const sendLines = options.skipUploadReset ? outboundRaw : outboundRaw.filter((line) => keepLineForResets(line, localResets));
  const chunks = chunkEventLines(sendLines);

  let uploaded = 0;
  let pulled = 0;
  let fullReload = false;
  let currentResets = localResets;
  let currentRev = knownStateRev;

  for (let i = 0; i < chunks.length; i += 1) {
    const chunk = chunks[i] ?? [];
    const res = await postCloudJson(fetchImpl, "/v1/cloud/sync", {
      sinceSeq,
      knownStateRev,
      resetState: !options.skipUploadReset && hasResetState(currentResets) ? currentResets : undefined,
      events: chunk,
    });
    assertCloudOk(res);
    if (!res.ok) {
      throw new Error(`cloud_sync_${res.status}`);
    }
    const data = (await res.json()) as {
      acceptedIds?: string[];
      rejectedIds?: string[];
      resetState?: ResetState;
      stateRev?: number;
      fullReload?: boolean;
      events?: string[];
      nextSeq?: number;
      hasMore?: boolean;
    };

    const acceptedIds = data.acceptedIds ?? [];
    if (acceptedIds.length > 0) {
      await store.confirmOutbound(acceptedIds);
      uploaded += acceptedIds.length;
    }
    const rejectedIds = data.rejectedIds ?? [];
    for (const id of rejectedIds) {
      await store.markConflict(id).catch(() => undefined);
    }

    const remoteResets = normalizeResetState(data.resetState);
    const remoteRev = typeof data.stateRev === "number" ? data.stateRev : currentRev;
    if (data.fullReload) {
      fullReload = true;
      await applyRemoteResetLocally(store, currentResets, remoteResets, [
        [META_CLOUD_REV, remoteRev],
        [META_CLOUD_SEQ, 0],
      ]);
      currentResets = remoteResets;
    } else if (hasResetState(remoteResets)) {
      await applyRemoteResetLocally(store, currentResets, mergeResetStates(currentResets, remoteResets), [
        [META_CLOUD_REV, remoteRev],
      ]);
      currentResets = mergeResetStates(currentResets, remoteResets);
    }

    const remoteLines = data.events ?? [];
    if (remoteLines.length > 0) {
      const kept = remoteLines.filter((line) => keepLineForResets(line, currentResets));
      if (store.putRemoteBodies && kept.length > 0) {
        await store.putRemoteBodies(kept);
      } else {
        for (const line of kept) {
          await store.putRemote(line);
        }
      }
      pulled += kept.length;
    }

    sinceSeq = typeof data.nextSeq === "number" ? data.nextSeq : sinceSeq;
    knownStateRev = remoteRev;
    currentRev = remoteRev;

    if (i === chunks.length - 1) {
      let hasMore = data.hasMore === true;
      let guard = 0;
      while (hasMore && guard < 100) {
        guard += 1;
        const pageRes = await postCloudJson(fetchImpl, "/v1/cloud/sync", {
          sinceSeq,
          knownStateRev,
          events: [],
        });
        assertCloudOk(pageRes);
        if (!pageRes.ok) {
          throw new Error(`cloud_sync_page_${pageRes.status}`);
        }
        const pageData = (await pageRes.json()) as {
          events?: string[];
          nextSeq?: number;
          hasMore?: boolean;
          stateRev?: number;
        };
        const pageLines = (pageData.events ?? []).filter((line) => keepLineForResets(line, currentResets));
        if (pageLines.length > 0) {
          if (store.putRemoteBodies) {
            await store.putRemoteBodies(pageLines);
          } else {
            for (const line of pageLines) {
              await store.putRemote(line);
            }
          }
          pulled += pageLines.length;
        }
        sinceSeq = typeof pageData.nextSeq === "number" ? pageData.nextSeq : sinceSeq;
        if (typeof pageData.stateRev === "number") {
          knownStateRev = pageData.stateRev;
          currentRev = pageData.stateRev;
        }
        hasMore = pageData.hasMore === true;
      }
    }
  }

  await store.writeMeta([
    [META_SYNC_MODE, "cloud"],
    [META_CLOUD_SEQ, sinceSeq],
    [META_CLOUD_REV, currentRev],
    ...metaEntriesForReset(currentResets),
    [META_SYNC_AT, nowMs],
    [META_SYNC_RESULT, STATUS_SYNCHRON],
  ]);

  return { uploaded, pulled, stateRev: currentRev, nextSeq: sinceSeq, fullReload };
}

export async function resetCloudGroup(
  store: FamilyStore,
  scope: string,
  options: {
    readonly fetchImpl?: typeof fetch;
    readonly nowMs?: number;
    readonly cleanBackups?: boolean;
    readonly settleBeforeReset?: SettleBeforeResetFn;
  } = {},
): Promise<boolean> {
  const fetchImpl = withTimeoutFetch(options.fetchImpl ?? fetch);
  const nowMs = options.nowMs ?? Date.now();
  if (!options.cleanBackups) {
    await store.createBackup?.("pre-reset", Math.max(1, nowMs - 1)).catch(() => null);
    await syncCloudBackup(store, { fetchImpl: options.fetchImpl, nowMs: Math.max(1, nowMs - 1), force: true, reason: "pre-reset" }).catch(() => false);
  }
  const [localResets, localSnap] = await Promise.all([readLocalResetState(store), store.load()]);
  const localBodies = store.allSyncBodies ? await store.allSyncBodies() : [];
  const cutoff = Math.max(nowMs, maxAffectedEventMs(localBodies, scope) + 1);
  let settlementLines: string[] = [];
  if (scope !== "all" && options.settleBeforeReset && localSnap.deviceId.length > 0) {
    const parsed: GameEvent[] = [];
    for (const line of localBodies) {
      const ev = parseStrictEventJson(line);
      if (ev) parsed.push(ev);
    }
    settlementLines = options.settleBeforeReset(parsed, scope, localSnap.deviceId).map((ev) => canonicalEventJson(ev));
  }
  const nextResets = applyResetToState(localResets, scope, cutoff, { cleanBackups: options.cleanBackups });

  const res = await postCloudJson(fetchImpl, "/v1/cloud/reset", {
    resetState: nextResets,
    cleanBackups: options.cleanBackups === true,
  });
  assertCloudOk(res);
  if (!res.ok) {
    throw new Error(`cloud_reset_${res.status}`);
  }
  const data = (await res.json()) as { stateRev: number; resetState: ResetState };
  let nextSeq = 0;
  const confirmedLines: string[] = [];
  const pendingLines: string[] = [];
  if (settlementLines.length > 0) {
    for (const chunk of chunkEventLines(settlementLines)) {
      const settleRes = await postCloudJson(fetchImpl, "/v1/cloud/sync", {
        sinceSeq: nextSeq,
        knownStateRev: data.stateRev,
        events: chunk,
      }).catch(() => null);
      if (settleRes && settleRes.ok) {
        const settleData = (await settleRes.json()) as { nextSeq?: number; acceptedIds?: string[] };
        if (typeof settleData.nextSeq === "number") {
          nextSeq = Math.max(nextSeq, settleData.nextSeq);
        }
        const accepted = new Set(Array.isArray(settleData.acceptedIds) ? settleData.acceptedIds : []);
        for (const line of chunk) {
          const parsed = parseStrictEventJson(line);
          if (parsed && accepted.has(parsed.id)) {
            confirmedLines.push(line);
          } else {
            pendingLines.push(line);
          }
        }
      } else {
        pendingLines.push(...chunk);
      }
    }
  }
  const wipeScope = scope === "all" ? "all" : [scope];
  if (store.applyDriveReset) {
    await store.applyDriveReset({
      wipeScope,
      resets: normalizeResetState(data.resetState),
      wipeBackups: options.cleanBackups === true,
      clearPerson: options.cleanBackups === true,
      extraMeta: [
        [META_CLOUD_SEQ, pendingLines.length > 0 ? 0 : nextSeq],
        [META_CLOUD_REV, data.stateRev],
        [META_SYNC_AT, nowMs],
        [META_SYNC_RESULT, STATUS_SYNCHRON],
      ],
    });
  }
  if (confirmedLines.length > 0) {
    if (store.putRemoteBodies) {
      await store.putRemoteBodies(confirmedLines);
    } else {
      for (const line of confirmedLines) {
        await store.putRemote(line);
      }
    }
  }
  for (const line of pendingLines) {
    const parsed = parseStrictEventJson(line);
    if (parsed) {
      await store.append(parsed);
    }
  }
  return true;
}

export async function listCloudBackups(
  options: { readonly fetchImpl?: typeof fetch } = {},
): Promise<BackupSummary[]> {
  const fetchImpl = withTimeoutFetch(options.fetchImpl ?? fetch);
  const res = await fetchImpl("/v1/cloud/backups", { method: "GET" });
  assertCloudOk(res);
  if (!res.ok) {
    throw new Error(`cloud_backups_${res.status}`);
  }
  const data = (await res.json()) as {
    backups?: Array<{
      id: string;
      createdAt: string;
      createdAtMs: number;
      reason: string;
      eventCount: number;
      byteLength: number;
    }>;
  };
  return (data.backups ?? []).map((b) => ({
    id: b.id,
    createdAt: b.createdAt,
    createdAtMs: b.createdAtMs,
    reason: b.reason === "hourly" || b.reason === "pre-reset" || b.reason === "pre-restore" ? b.reason : "manual",
    eventCount: b.eventCount,
    byteLength: b.byteLength,
    source: "cloud",
  }));
}

export async function syncCloudBackup(
  store: FamilyStore,
  options: { readonly fetchImpl?: typeof fetch; readonly nowMs?: number; readonly force?: boolean; readonly reason?: BackupReason } = {},
): Promise<boolean> {
  const nowMs = options.nowMs ?? Date.now();
  const lastMs = (await store.readMetaNumber(META_CLOUD_LAST_BACKUP_MS)) ?? 0;
  if (!options.force && nowMs - lastMs < BACKUP_INTERVAL_MS) {
    return false;
  }
  const fetchImpl = withTimeoutFetch(options.fetchImpl ?? fetch);
  const res = await postCloudJson(fetchImpl, "/v1/cloud/backups", {
    reason: options.reason ?? (options.force ? "manual" : "hourly"),
    force: options.force === true,
  });
  assertCloudOk(res);
  if (!res.ok) {
    return false;
  }
  const data = (await res.json()) as { backup?: { checksum?: string }; checksum?: string };
  const checksum = data.backup?.checksum ?? data.checksum ?? "";
  await store.writeMeta([
    [META_CLOUD_LAST_BACKUP_MS, nowMs],
    ...(checksum ? [[META_CLOUD_LAST_BACKUP_HASH, checksum] as const] : []),
  ]);
  return true;
}

export async function readCloudBackupJsonl(
  id: string,
  options: { readonly fetchImpl?: typeof fetch } = {},
): Promise<string> {
  const fetchImpl = withTimeoutFetch(options.fetchImpl ?? fetch);
  const res = await fetchImpl(`/v1/cloud/backups/${encodeURIComponent(id)}`, { method: "GET" });
  assertCloudOk(res);
  if (!res.ok) {
    throw new Error(`cloud_backup_read_${res.status}`);
  }
  return res.text();
}

export async function restoreCloudBackupSnapshot(
  store: FamilyStore,
  jsonl: string,
  options: { readonly fetchImpl?: typeof fetch; readonly nowMs?: number } = {},
): Promise<boolean> {
  const fetchImpl = withTimeoutFetch(options.fetchImpl ?? fetch);
  const nowMs = options.nowMs ?? Date.now();
  const preBackupOk = await syncCloudBackup(store, {
    fetchImpl: options.fetchImpl,
    nowMs: Math.max(1, nowMs - 1),
    force: true,
    reason: "pre-restore",
  });
  if (!preBackupOk) {
    throw new Error("cloud_restore_prebackup_failed");
  }
  const { resetState: backupResets, lines } = parseJsonlForImport(jsonl);
  const currentResets = await readLocalResetState(store);
  const backupMaxMs = maxAffectedEventMs(lines, "all");
  const targetResets = applyRestoreToState(currentResets, backupResets, backupMaxMs, nowMs);

  const resetRes = await postCloudJson(fetchImpl, "/v1/cloud/reset", {
    resetState: targetResets,
    replaceAll: true,
  });
  assertCloudOk(resetRes);
  if (!resetRes.ok) {
    throw new Error(`cloud_restore_reset_${resetRes.status}`);
  }
  const resetData = (await resetRes.json()) as { stateRev: number };

  let seq = 0;
  for (const chunk of chunkEventLines(lines)) {
    const pushRes = await postCloudJson(fetchImpl, "/v1/cloud/sync", {
      sinceSeq: seq,
      knownStateRev: resetData.stateRev,
      resetState: targetResets,
      events: chunk,
    });
    assertCloudOk(pushRes);
    if (!pushRes.ok) {
      throw new Error(`cloud_restore_push_${pushRes.status}`);
    }
    const pushData = (await pushRes.json()) as { nextSeq?: number };
    if (typeof pushData.nextSeq === "number") {
      seq = Math.max(seq, pushData.nextSeq);
    }
  }

  if (store.restoreLocalBackup) {
    await store.restoreLocalBackup(jsonl, { nowMs, skipPreBackup: true, targetResets, skipOutbound: true });
  }
  await store.writeMeta([
    [META_SYNC_MODE, "cloud"],
    [META_CLOUD_SEQ, seq],
    [META_CLOUD_REV, resetData.stateRev],
    ...metaEntriesForReset(targetResets),
    [META_SYNC_AT, nowMs],
    [META_SYNC_RESULT, STATUS_SYNCHRON],
  ]);
  return true;
}

export async function downloadCloudExportJsonl(
  options: { readonly fetchImpl?: typeof fetch } = {},
): Promise<string> {
  const fetchImpl = withTimeoutFetch(options.fetchImpl ?? fetch);
  const res = await fetchImpl("/v1/cloud/export", { method: "GET" });
  assertCloudOk(res);
  if (!res.ok) {
    throw new Error(`cloud_export_${res.status}`);
  }
  return res.text();
}

export async function getCloudInvite(
  options: { readonly fetchImpl?: typeof fetch } = {},
): Promise<string> {
  const fetchImpl = withTimeoutFetch(options.fetchImpl ?? fetch);
  const res = await fetchImpl("/v1/cloud/invite", { method: "GET" });
  assertCloudOk(res);
  if (!res.ok) {
    throw new Error(`cloud_invite_${res.status}`);
  }
  const data = (await res.json()) as { inviteToken: string };
  return data.inviteToken;
}

export async function rotateCloudInvite(
  options: { readonly fetchImpl?: typeof fetch } = {},
): Promise<string> {
  const fetchImpl = withTimeoutFetch(options.fetchImpl ?? fetch);
  const res = await postCloudJson(fetchImpl, "/v1/cloud/invite/rotate", {});
  assertCloudOk(res);
  if (!res.ok) {
    throw new Error(`cloud_rotate_${res.status}`);
  }
  const data = (await res.json()) as { inviteToken: string };
  return data.inviteToken;
}

export async function changeCloudPasscode(
  currentPasscode: string,
  newPasscode: string,
  options: { readonly fetchImpl?: typeof fetch } = {},
): Promise<void> {
  const fetchImpl = withTimeoutFetch(options.fetchImpl ?? fetch);
  const res = await postCloudJson(fetchImpl, "/v1/cloud/passcode", { currentPasscode, newPasscode });
  if (!res.ok) {
    const err = (await res.json().catch(() => null)) as { code?: string } | null;
    if (err?.code === "invalid_credentials") {
      throw new Error("invalid_credentials");
    }
    assertCloudOk(res);
    throw new Error(err?.code ?? `cloud_passcode_${res.status}`);
  }
}

export { parseJsonlForImport };

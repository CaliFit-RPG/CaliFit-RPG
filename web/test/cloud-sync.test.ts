import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it } from "vitest";
import { canonicalEventJson, newUlid } from "../src/engine";
import {
  cloudJoinUrl,
  listCloudBackups,
  loginCloudFamily,
  parseJsonlForImport,
  resetCloudGroup,
  restoreCloudBackupSnapshot,
  setupCloudFamily,
  syncCloudBackup,
  syncCloudFamily,
} from "../src/sync/cloud-sync";
import { familyRoute } from "../src/sync/join-link";
import { META_SYNC_MODE, openFamilyStore } from "../src/store";
import { exerciseEvent } from "../src/ui/journal";

type ResetPayload = {
  all: number;
  persons: Record<string, number>;
  gen?: number;
  restoreAt?: number;
  voidWindows?: Array<{ fromMs: number; toMs: number }>;
  cleanBackupsAt?: number;
};

type ReqBody = {
  passcode?: string;
  inviteToken?: string;
  events?: string[];
  resetState?: ResetPayload;
  knownStateRev?: number;
  sinceSeq?: number;
  replaceAll?: boolean;
  reason?: string;
};

type ParsedEv = {
  id: string;
  personId: string;
  createdAt: string;
};

function makeFakeCloudServer() {
  let initialized = false;
  let passcode = "";
  const inviteToken = "inv_initial_0123456789abcdef0123";
  let stateRev = 1;
  let resetState: ResetPayload = { all: 0, persons: {} };
  const events: Array<{ seq: number; id: string; body: string }> = [];
  const byId = new Set<string>();
  const backups = new Map<
    string,
    { id: string; createdAt: string; createdAtMs: number; reason: string; eventCount: number; byteLength: number; checksum: string; jsonl: string }
  >();
  let seqCounter = 0;

  const fetchImpl: typeof fetch = (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const method = init?.method ?? "GET";
    const body = (typeof init?.body === "string" ? JSON.parse(init.body) : {}) as ReqBody;

    if (url === "/v1/cloud/setup" && method === "POST") {
      if (initialized) {
        return Promise.resolve(new Response(JSON.stringify({ code: "already_initialized" }), { status: 409 }));
      }
      initialized = true;
      passcode = body.passcode ?? "";
      if (body.resetState) {
        resetState = body.resetState;
      }
      const acceptedIds: string[] = [];
      for (const line of body.events ?? []) {
        const parsed = JSON.parse(line) as ParsedEv;
        if (!byId.has(parsed.id)) {
          byId.add(parsed.id);
          seqCounter += 1;
          events.push({ seq: seqCounter, id: parsed.id, body: line });
        }
        acceptedIds.push(parsed.id);
      }
      return Promise.resolve(
        new Response(JSON.stringify({ ok: true, inviteToken, stateRev, maxSeq: seqCounter, acceptedIds }), { status: 200 }),
      );
    }

    if (url === "/v1/cloud/login" && method === "POST") {
      if (body.passcode === passcode || body.inviteToken === inviteToken) {
        return Promise.resolve(new Response(JSON.stringify({ ok: true, stateRev, maxSeq: seqCounter }), { status: 200 }));
      }
      return Promise.resolve(new Response(JSON.stringify({ code: "invalid_credentials" }), { status: 401 }));
    }

    if (url === "/v1/cloud/sync" && method === "POST") {
      const acceptedIds: string[] = [];
      for (const line of body.events ?? []) {
        const parsed = JSON.parse(line) as ParsedEv;
        if (!byId.has(parsed.id)) {
          byId.add(parsed.id);
          seqCounter += 1;
          events.push({ seq: seqCounter, id: parsed.id, body: line });
        }
        acceptedIds.push(parsed.id);
      }
      const knownRev = body.knownStateRev ?? 0;
      const since = body.sinceSeq ?? 0;
      const fullReload = knownRev > 0 && knownRev !== stateRev && since > 0;
      const effectiveSince = fullReload ? 0 : since;
      const slice = events.filter((e) => e.seq > effectiveSince);
      const nextSeq = slice.length > 0 ? (slice[slice.length - 1]?.seq ?? effectiveSince) : effectiveSince;
      return Promise.resolve(
        new Response(
          JSON.stringify({
            acceptedIds,
            rejectedIds: [],
            resetState,
            stateRev,
            fullReload,
            events: slice.map((e) => e.body),
            nextSeq,
            hasMore: false,
          }),
          { status: 200 },
        ),
      );
    }

    if (url === "/v1/cloud/reset" && method === "POST") {
      stateRev += 1;
      resetState = body.resetState ?? { all: 0, persons: {} };
      if (body.replaceAll) {
        events.length = 0;
        byId.clear();
        seqCounter = 0;
      } else {
        const kept = events.filter((e) => {
          const parsed = JSON.parse(e.body) as ParsedEv;
          const ms = Date.parse(parsed.createdAt);
          if (resetState.all > 0 && ms < resetState.all) {
            return false;
          }
          const pCut = resetState.persons[parsed.personId] ?? 0;
          if (pCut > 0 && ms < pCut) {
            return false;
          }
          return true;
        });
        events.length = 0;
        byId.clear();
        for (const e of kept) {
          events.push(e);
          byId.add(e.id);
        }
      }
      return Promise.resolve(new Response(JSON.stringify({ ok: true, resetState, stateRev }), { status: 200 }));
    }

    if (url === "/v1/cloud/backups" && method === "POST") {
      const id = `bk_${backups.size + 1}`;
      const jsonl = events.map((e) => e.body).join("\n") + "\n";
      const row = {
        id,
        createdAt: new Date().toISOString(),
        createdAtMs: Date.now(),
        reason: body.reason ?? "manual",
        eventCount: events.length,
        byteLength: jsonl.length,
        checksum: `chk_${events.length}`,
        jsonl,
      };
      backups.set(id, row);
      return Promise.resolve(new Response(JSON.stringify({ ok: true, backup: row }), { status: 200 }));
    }

    if (url === "/v1/cloud/backups" && method === "GET") {
      return Promise.resolve(new Response(JSON.stringify({ backups: [...backups.values()] }), { status: 200 }));
    }

    return Promise.resolve(new Response(JSON.stringify({ code: "not_found" }), { status: 404 }));
  };

  return { fetchImpl, events, getInvite: () => inviteToken };
}

beforeEach(() => {
  Object.defineProperty(globalThis, "indexedDB", { value: new IDBFactory(), configurable: true });
});

describe("Cloudflare D1 Client-Sync", () => {
  it("erkennt #cloud=<token> Links sicher", () => {
    const url = cloudJoinUrl("https://califit-rpg.example.workers.dev", "tok_0123456789abcdef");
    const hash = url.slice(url.indexOf("#") + 1);
    expect(familyRoute("/", hash)).toEqual({ kind: "cloud", inviteToken: "tok_0123456789abcdef" });
  });

  it("chunked Setup >500 Events, verlustfreier Login-Merge, Reset & Backup-Restore", async () => {
    const server = makeFakeCloudServer();
    const storeA = openFamilyStore({ name: `cloud_a_${Date.now()}` });
    const storeB = openFamilyStore({ name: `cloud_b_${Date.now()}` });
    const baseMs = Date.parse("2026-12-26T08:00:00.000Z");

    const importLines: string[] = [];
    for (let i = 0; i < 520; i += 1) {
      importLines.push(
        canonicalEventJson(
          exerciseEvent({
            personId: i % 2 === 0 ? "Held1" : "Held2",
            deviceId: "01JC0000000000000000000001",
            exercise: "PUSHUP",
            amount: 5,
            localDate: "2026-12-26",
            nowMs: baseMs + i * 1000,
          }),
        ),
      );
    }

    const parsed = parseJsonlForImport(importLines.join("\n"));
    expect(parsed.lines).toHaveLength(520);

    const setup = await setupCloudFamily(storeA, {
      passcode: "superpass123",
      initialEvents: parsed.lines,
      fetchImpl: server.fetchImpl,
      nowMs: baseMs + 600_000,
    });
    expect(setup.uploaded).toBe(520);
    expect(await storeA.readMetaText(META_SYNC_MODE)).toBe("cloud");

    await storeB.choosePerson("Held2");
    await storeB.append(
      exerciseEvent({
        personId: "Held2",
        deviceId: "01JC0000000000000000000002",
        exercise: "SQUAT",
        amount: 20,
        localDate: "2026-12-26",
        nowMs: baseMs + 700_000,
      }),
    );

    const loginB = await loginCloudFamily(storeB, {
      inviteToken: server.getInvite(),
      purgeLocal: false,
      fetchImpl: server.fetchImpl,
      nowMs: baseMs + 701_000,
    });
    expect(loginB.uploaded).toBe(1);
    expect(loginB.pulled).toBe(521);
    const snapB = await storeB.load();
    expect(snapB.personId).toBe("Held2");
    expect(snapB.events).toHaveLength(521);

    expect(await syncCloudBackup(storeB, { force: true, fetchImpl: server.fetchImpl, nowMs: baseMs + 702_000 })).toBe(true);
    const list = await listCloudBackups({ fetchImpl: server.fetchImpl });
    expect(list).toHaveLength(1);
    expect(list[0]?.source).toBe("cloud");

    await resetCloudGroup(storeA, "Held1", { fetchImpl: server.fetchImpl, nowMs: baseMs + 800_000 });
    await syncCloudFamily(storeB, { fetchImpl: server.fetchImpl, nowMs: baseMs + 801_000 });
    const afterResetB = await storeB.load();
    expect(afterResetB.events.some((e) => e.personId === "Held1")).toBe(false);
    expect(afterResetB.events.length).toBeGreaterThan(250);

    await restoreCloudBackupSnapshot(storeA, importLines.join("\n"), {
      fetchImpl: server.fetchImpl,
      nowMs: baseMs + 900_000,
    });
    expect(server.events).toHaveLength(520);
    expect(newUlid()).toHaveLength(26);
    storeA.close();
    storeB.close();
  });
});

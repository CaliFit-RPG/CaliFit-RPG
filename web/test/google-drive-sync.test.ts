import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { canonicalEventJson, newUlid } from "../src/engine";
import {
  BACKUP_INTERVAL_MS,
  MAX_BACKUPS,
  META_DRIVE_FILE_ID,
  META_DRIVE_FILE_NAME,
  META_DRIVE_FOLDER_ID,
  META_DRIVE_MD5,
  META_SYNC_MODE,
  TOKEN_DRIVE_ACCESS,
  TOKEN_DRIVE_EXPIRES,
  TOKEN_DRIVE_REFRESH,
  openFamilyStore,
} from "../src/store";
import {
  COOKIE_REFRESH_MARKER,
  DriveAppUpdateRequiredError,
  DriveAuthError,
  DriveSharedFileLostError,
  GROUP_FILE_NAME,
  createOrConnectDriveGroup,
  disconnectGoogleDrive,
  driveJoinUrl,
  ensureDriveAccessToken,
  exchangeDriveAuthCode,
  listDriveCloudBackups,
  listDriveGroupShares,
  mergeJsonlBodies,
  readLocalResetState,
  resetDriveGroup,
  restoreBackupSnapshot,
  revokeDriveGroupShare,
  shareDriveGroupFile,
  syncDriveCloudBackup,
  syncGoogleDrive,
} from "../src/sync/google-drive";
import { applyRestoreToState, keepLineForResets, safeEventNowMs } from "../src/sync/reset-state";
import { STATUS_APP_UPDATE } from "../src/sync/status";
import { META_SYNC_RESULT } from "../src/store";
import { appIdFromClientId } from "../src/sync/google-picker";
import { familyRoute } from "../src/sync/join-link";
import { exerciseEvent, memberAddedEvent, missionEvent } from "../src/ui/journal";

function memoryLock() {
  return async <T>(_name: string, task: () => Promise<T>) => task();
}

function urlOf(input: RequestInfo | URL): string {
  return typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
}

describe("Google Drive BYOS Ein-Datei-Sync (califit-gruppe.jsonl)", () => {
  it("erkennt #drive=<folderId> und ermittelt App-ID für den Google Picker", () => {
    const link = driveJoinUrl("https://califit.example", "1AbCdEfGhIjKlMnOpQr");
    expect(link).toBe("https://califit.example/#drive=1AbCdEfGhIjKlMnOpQr");
    expect(familyRoute("/", "drive=1AbCdEfGhIjKlMnOpQr")).toEqual({ kind: "drive", folderId: "1AbCdEfGhIjKlMnOpQr" });
    expect(appIdFromClientId("123456789012-example.apps.googleusercontent.com")).toBe("123456789012");
  });

  it("tauscht Auth-Code aus und erneuert abgelaufene Tokens per HttpOnly-Cookie-Marker (kein Token-Wipe bei 429/502)", async () => {
    const store = openFamilyStore({ name: `drive-auth-${newUlid()}`, lock: memoryLock() });
    try {
      const fakeFetch: typeof fetch = (input) => {
        const url = urlOf(input);
        if (url === "/v1/oauth/exchange") {
          return Promise.resolve(
            new Response(
              JSON.stringify({ accessToken: "access-1", refreshSession: true, expiresIn: 3600 }),
              { status: 200 },
            ),
          );
        }
        if (url === "/v1/oauth/refresh") {
          return Promise.resolve(new Response(JSON.stringify({ accessToken: "access-2", expiresIn: 3600 }), { status: 200 }));
        }
        return Promise.resolve(new Response("not found", { status: 404 }));
      };

      const t0 = 1_700_000_000_000;
      const first = await exchangeDriveAuthCode(store, "code-abc", fakeFetch, t0);
      expect(first).toBe("access-1");
      expect(await store.getToken(TOKEN_DRIVE_REFRESH)).toBe(COOKIE_REFRESH_MARKER);

      expect(await ensureDriveAccessToken(store, fakeFetch, t0 + 1000)).toBe("access-1");
      expect(await ensureDriveAccessToken(store, fakeFetch, t0 + 3_590_000)).toBe("access-2");

      // Temporäre 429 / 502 löschen den Cookie-Marker NICHT!
      const rateLimitedFetch: typeof fetch = () =>
        Promise.resolve(new Response(JSON.stringify({ code: "rate_limited" }), { status: 429 }));
      await expect(ensureDriveAccessToken(store, rateLimitedFetch, t0 + 8_000_000)).rejects.toThrow("oauth_refresh_429");
      expect(await store.getToken(TOKEN_DRIVE_REFRESH)).toBe(COOKIE_REFRESH_MARKER);

      // Echter 401 (widerrufenes Refresh-Cookie) löscht die lokale Sitzung sauber
      const revokedFetch: typeof fetch = () =>
        Promise.resolve(new Response(JSON.stringify({ code: "oauth_refresh_failed" }), { status: 401 }));
      await expect(ensureDriveAccessToken(store, revokedFetch, t0 + 9_000_000)).rejects.toBeInstanceOf(DriveAuthError);
      expect(await store.getToken(TOKEN_DRIVE_REFRESH)).toBe("");
    } finally {
      store.close();
    }
  });

  it("führt lokale und entfernte JSONL-Ereignisse deterministisch und duplikatfrei zusammen", () => {
    const e1 = exerciseEvent({ personId: "Held1", deviceId: "d1", exercise: "PUSHUP", amount: 10, localDate: "2026-05-03", nowMs: 1000 });
    const e2 = exerciseEvent({ personId: "Held2", deviceId: "d2", exercise: "SQUAT", amount: 20, localDate: "2026-05-03", nowMs: 2000 });
    const merged = mergeJsonlBodies([canonicalEventJson(e2)], [canonicalEventJson(e1), canonicalEventJson(e2)]);
    expect(merged.missingRemoteCount).toBe(1);
    expect(merged.lines).toHaveLength(2);
  });

  it("legt califit-gruppe.jsonl im Wunschordner an und löst 412-ETag-Konflikte automatisch per Merge", async () => {
    const store = openFamilyStore({ name: `drive-etag-${newUlid()}`, lock: memoryLock() });
    try {
      const snap0 = await store.load();
      await store.putToken(TOKEN_DRIVE_ACCESS, "tok-valid");
      await store.putToken(TOKEN_DRIVE_REFRESH, "ref-valid");
      await store.putToken(TOKEN_DRIVE_EXPIRES, String(Date.now() + 3_600_000));

      const ev1 = exerciseEvent({
        personId: "Held1",
        deviceId: snap0.deviceId,
        exercise: "PUSHUP",
        amount: 25,
        localDate: "2026-05-03",
        nowMs: Date.parse("2026-05-03T08:00:00Z"),
      });
      await store.append(ev1);

      const ev2 = exerciseEvent({
        personId: "Held1",
        deviceId: snap0.deviceId,
        exercise: "SQUAT",
        amount: 30,
        localDate: "2026-05-03",
        nowMs: Date.parse("2026-05-03T09:00:00Z"),
      });

      const remoteHeld2Event = exerciseEvent({
        personId: "Held2",
        deviceId: "held2-phone",
        exercise: "PLANK",
        amount: 45,
        localDate: "2026-05-03",
        nowMs: Date.parse("2026-05-03T08:30:00Z"),
      });

      let serverContent = "";
      let serverEtag = '"etag-v1"';
      let serverMd5 = "md5-v1";
      let simulateConflictOnce = true;
      let patchCalls = 0;
      let downloadCalls = 0;

      const fakeFetch: typeof fetch = (input, init) => {
        const url = urlOf(input);
        const method = init?.method ?? "GET";

        // Wunschordner prüfen
        if (method === "GET" && url.includes("/folder-wunsch?")) {
          return Promise.resolve(new Response(JSON.stringify({ id: "folder-wunsch", name: "Familie", trashed: false }), { status: 200 }));
        }
        // califit-gruppe.jsonl oder Alt-Dateien suchen -> beim ersten Mal noch nicht vorhanden
        if (method === "GET" && (url.includes("califit-gruppe.jsonl") || url.includes("name%20contains%20'events-'"))) {
          return Promise.resolve(new Response(JSON.stringify({ files: [] }), { status: 200 }));
        }
        // Erst-Anlage Multipart
        if (method === "POST" && url.startsWith("https://www.googleapis.com/upload/drive/v3/files?")) {
          const raw = typeof init?.body === "string" ? init.body : "";
          const parts = raw.split("application/x-ndjson\r\n\r\n");
          serverContent = (parts[1] ?? "").split("\r\n--")[0] ?? "";
          return Promise.resolve(
            new Response(JSON.stringify({ id: "file-group-1", name: GROUP_FILE_NAME, md5Checksum: serverMd5 }), {
              status: 200,
              headers: { ETag: serverEtag },
            }),
          );
        }
        // Datei-Metadaten lesen
        if (method === "GET" && url.includes("/file-group-1?fields=")) {
          return Promise.resolve(
            new Response(JSON.stringify({ id: "file-group-1", name: GROUP_FILE_NAME, md5Checksum: serverMd5, trashed: false }), {
              status: 200,
              headers: { ETag: serverEtag },
            }),
          );
        }
        // Datei-Inhalt laden
        if (method === "GET" && url.includes("/file-group-1?alt=media")) {
          downloadCalls += 1;
          return Promise.resolve(new Response(serverContent, { status: 200, headers: { ETag: serverEtag } }));
        }
        // ETag-geschütztes PATCH
        if (method === "PATCH" && url.includes("/file-group-1?")) {
          patchCalls += 1;
          const headers = (init?.headers ?? {}) as Record<string, string>;
          if (simulateConflictOnce) {
            simulateConflictOnce = false;
            // Held2 hat in genau derselben Sekunde geschrieben!
            serverContent = `${serverContent.trim()}\n${canonicalEventJson(remoteHeld2Event)}\n`;
            serverEtag = '"etag-v2"';
            serverMd5 = "md5-v2";
            return Promise.resolve(new Response(JSON.stringify({ error: { code: 412 } }), { status: 412 }));
          }
          expect(headers["If-Match"]).toBe('"etag-v2"');
          serverContent = typeof init?.body === "string" ? init.body : "";
          serverEtag = '"etag-v3"';
          serverMd5 = "md5-v3";
          return Promise.resolve(
            new Response(JSON.stringify({ id: "file-group-1", name: GROUP_FILE_NAME, md5Checksum: serverMd5 }), {
              status: 200,
              headers: { ETag: serverEtag },
            }),
          );
        }
        return Promise.resolve(new Response("unexpected", { status: 404 }));
      };

      // 1. Erst-Start im Wunschordner
      const first = await syncGoogleDrive(store, {
        fetchImpl: fakeFetch,
        preferredFolderId: "folder-wunsch",
        preferredFolderName: "Familie",
      });
      expect(first.fileId).toBe("file-group-1");
      expect(first.fileName).toBe(GROUP_FILE_NAME);
      expect(await store.readMetaText(META_SYNC_MODE)).toBe("drive");
      expect(await store.readMetaText(META_DRIVE_FILE_ID)).toBe("file-group-1");
      expect(await store.readMetaText(META_DRIVE_FILE_NAME)).toBe(GROUP_FILE_NAME);
      expect(await store.outboundCount()).toBe(0);

      // 2. Fast-Path: keine Änderung -> 0 Downloads, 0 Uploads
      const idle = await syncGoogleDrive(store, { fetchImpl: fakeFetch });
      expect(idle.imported).toBe(0);
      expect(idle.uploaded).toBe(0);
      expect(downloadCalls).toBe(0);

      // 3. Gleichzeitiger Schreibkonflikt (412): Held1 loggt ev2 während Held2 remoteHeld2Event schreibt
      await store.append(ev2);
      const mergedSync = await syncGoogleDrive(store, { fetchImpl: fakeFetch });
      expect(patchCalls).toBe(2); // 1x 412 Konflikt, 2. Versuch mit frischem ETag 200 OK
      expect(mergedSync.imported).toBe(1);
      expect(await store.outboundCount()).toBe(0);

      const finalSnap = await store.load();
      expect(finalSnap.events.map((e) => e.id).sort()).toEqual([ev1.id, ev2.id, remoteHeld2Event.id].sort());
      expect(serverContent).toContain(ev1.id);
      expect(serverContent).toContain(ev2.id);
      expect(serverContent).toContain(remoteHeld2Event.id);
    } finally {
      store.close();
    }
  });

  it("übernimmt vorhandene Alt-Dateien (events-*.jsonl) im Ordner automatisch in califit-gruppe.jsonl", async () => {
    const store = openFamilyStore({ name: `drive-legacy-${newUlid()}`, lock: memoryLock() });
    try {
      await store.putToken(TOKEN_DRIVE_ACCESS, "tok-valid");
      await store.putToken(TOKEN_DRIVE_REFRESH, "ref-valid");
      await store.putToken(TOKEN_DRIVE_EXPIRES, String(Date.now() + 3_600_000));

      const legacyHeld1 = exerciseEvent({
        personId: "Held1",
        deviceId: "handy-1",
        exercise: "PUSHUP",
        amount: 40,
        localDate: "2026-05-01",
        nowMs: Date.parse("2026-05-01T10:00:00Z"),
      });

      let createdBody = "";
      const fakeFetch: typeof fetch = (input, init) => {
        const url = urlOf(input);
        const method = init?.method ?? "GET";
        if (method === "GET" && url.includes("/folder-old?")) {
          return Promise.resolve(new Response(JSON.stringify({ id: "folder-old", name: "CaliFit", trashed: false }), { status: 200 }));
        }
        if (method === "GET" && url.includes("califit-gruppe.jsonl")) {
          return Promise.resolve(new Response(JSON.stringify({ files: [] }), { status: 200 }));
        }
        if (method === "GET" && url.includes("name%20contains%20'events-'")) {
          return Promise.resolve(
            new Response(JSON.stringify({ files: [{ id: "legacy-1", name: "events-migrated.jsonl" }] }), { status: 200 }),
          );
        }
        if (method === "GET" && url.includes("/legacy-1?alt=media")) {
          return Promise.resolve(new Response(`${canonicalEventJson(legacyHeld1)}\n`, { status: 200 }));
        }
        if (method === "POST" && url.startsWith("https://www.googleapis.com/upload/drive/v3/files?")) {
          createdBody = typeof init?.body === "string" ? init.body : "";
          return Promise.resolve(
            new Response(JSON.stringify({ id: "file-new-group", name: GROUP_FILE_NAME, md5Checksum: "md5-1" }), { status: 200 }),
          );
        }
        return Promise.resolve(new Response("unexpected", { status: 404 }));
      };

      const res = await syncGoogleDrive(store, { fetchImpl: fakeFetch, preferredFolderId: "folder-old" });
      expect(res.imported).toBe(1);
      expect(createdBody).toContain(legacyHeld1.id);
      const snap = await store.load();
      expect(snap.events.some((e) => e.id === legacyHeld1.id)).toBe(true);
    } finally {
      store.close();
    }
  });

  it("setzt alle Fortschritte per Epoche auf 0 zurück ohne Zombie-Sync von Zweitgeräten (Gruppe bleibt erhalten)", async () => {
    const adminStore = openFamilyStore({ name: `drive-reset-admin-${newUlid()}`, lock: memoryLock() });
    const otherStore = openFamilyStore({ name: `drive-reset-other-${newUlid()}`, lock: memoryLock() });
    try {
      for (const s of [adminStore, otherStore]) {
        await s.putToken(TOKEN_DRIVE_ACCESS, "tok-valid");
        await s.putToken(TOKEN_DRIVE_REFRESH, "ref-valid");
        await s.putToken(TOKEN_DRIVE_EXPIRES, String(2_000_000_000_000));
        await s.writeMeta([
          [META_SYNC_MODE, "drive"],
          [META_DRIVE_FILE_ID, "file-shared-1"],
          [META_DRIVE_FILE_NAME, GROUP_FILE_NAME],
        ]);
      }

      const memberEv = memberAddedEvent({
        personId: "Held1",
        deviceId: "dev-a",
        memberId: "Held1",
        name: "Held1",
        role: "admin",
        nowMs: 1_700_000_000_000,
      });
      const oldWorkout = exerciseEvent({
        personId: "Held1",
        deviceId: "dev-a",
        exercise: "PUSHUP",
        amount: 50,
        localDate: "2026-05-01",
        nowMs: 1_700_000_001_000,
      });
      for (const s of [adminStore, otherStore]) {
        await s.putRemote(canonicalEventJson(memberEv));
        await s.putRemote(canonicalEventJson(oldWorkout));
      }

      let driveBody = `${canonicalEventJson(memberEv)}\n${canonicalEventJson(oldWorkout)}\n`;
      let driveMd5 = "md5-before";

      const fakeFetch: typeof fetch = (input, init) => {
        const url = urlOf(input);
        const method = init?.method ?? "GET";
        if (method === "PATCH" && url.includes("/file-shared-1?")) {
          driveBody = typeof init?.body === "string" ? init.body : "";
          driveMd5 = "md5-after-reset";
          return Promise.resolve(
            new Response(JSON.stringify({ id: "file-shared-1", name: GROUP_FILE_NAME, md5Checksum: driveMd5 }), { status: 200 }),
          );
        }
        if (method === "GET" && url.includes("/file-shared-1?fields=")) {
          return Promise.resolve(
            new Response(JSON.stringify({ id: "file-shared-1", name: GROUP_FILE_NAME, md5Checksum: driveMd5, trashed: false }), {
              status: 200,
              headers: { ETag: `"${driveMd5}"` },
            }),
          );
        }
        if (method === "GET" && url.includes("/file-shared-1?alt=media")) {
          return Promise.resolve(new Response(driveBody, { status: 200, headers: { ETag: `"${driveMd5}"` } }));
        }
        return Promise.resolve(new Response("unexpected", { status: 404 }));
      };

      // 1. Admin setzt Alle auf 0 zurück
      const ok = await resetDriveGroup(adminStore, "all", { fetchImpl: fakeFetch, nowMs: 1_800_000_000_000 });
      expect(ok).toBe(true);
      const adminSnap = await adminStore.load();
      expect(adminSnap.events.map((e) => e.payload.type)).toEqual(["MemberAdded"]);
      expect(driveBody).toContain('"_califit":"epoch"');
      expect(driveBody).not.toContain(oldWorkout.id);

      // 2. Zweitgerät (mit alten lokalen Events!) synchronisiert -> leert sich automatisch UND löst UI-Refresh (touch) aus!
      let otherTouched = 0;
      const unsubOther = otherStore.subscribe(() => {
        otherTouched += 1;
      });
      try {
        await syncGoogleDrive(otherStore, { fetchImpl: fakeFetch });
      } finally {
        unsubOther();
      }
      expect(otherTouched).toBeGreaterThan(0);
      const otherSnap = await otherStore.load();
      expect(otherSnap.events.map((e) => e.payload.type)).toEqual(["MemberAdded"]);
      expect(driveBody).not.toContain(oldWorkout.id);

      // 3. Worst-Case: veraltetes Gerät überschreibt Drive ohne Epochen-Header mit alten Pre-Reset-Events
      //    -> Admin-Sync lässt alte Events NICHT wiederauferstehen und repariert Drive sauber!
      const freshPostReset = exerciseEvent({
        personId: "Held1",
        deviceId: "dev-b",
        exercise: "SQUAT",
        amount: 20,
        localDate: "2026-05-05",
        nowMs: 1_800_000_050_000,
      });
      driveBody = `${canonicalEventJson(memberEv)}\n${canonicalEventJson(oldWorkout)}\n${canonicalEventJson(freshPostReset)}\n`;
      driveMd5 = "md5-stale-overwrite";

      await syncGoogleDrive(adminStore, { fetchImpl: fakeFetch });
      const repairedAdmin = await adminStore.load();
      expect(repairedAdmin.events.map((e) => e.id)).toEqual([memberEv.id, freshPostReset.id]);
      expect(driveBody).toContain('"_califit":"epoch"');
      expect(driveBody).toContain(freshPostReset.id);
      expect(driveBody).not.toContain(oldWorkout.id);
    } finally {
      adminStore.close();
      otherStore.close();
    }
  });

  it("gibt califit-gruppe.jsonl per Gmail direkt als Mitbearbeiter frei, listet Freigaben und widerruft sie", async () => {
    const store = openFamilyStore({ name: `drive-share-${newUlid()}`, lock: memoryLock() });
    try {
      await store.putToken(TOKEN_DRIVE_ACCESS, "tok-valid");
      await store.putToken(TOKEN_DRIVE_REFRESH, "ref-valid");
      await store.putToken(TOKEN_DRIVE_EXPIRES, String(2_000_000_000_000));
      await store.writeMeta([
        [META_SYNC_MODE, "drive"],
        [META_DRIVE_FILE_ID, "file-share-1"],
      ]);

      const perms: { id: string; emailAddress: string; role: string; type: string; displayName: string }[] = [
        { id: "p-owner", emailAddress: "admin@example.com", role: "owner", type: "user", displayName: "Held1" },
      ];

      const fakeFetch: typeof fetch = (input, init) => {
        const url = urlOf(input);
        const method = init?.method ?? "GET";
        if (method === "POST" && url.includes("/file-share-1/permissions?")) {
          const body = JSON.parse(typeof init?.body === "string" ? init.body : "{}") as { emailAddress: string; role: string; type: string };
          expect(body.role).toBe("writer");
          expect(body.type).toBe("user");
          const created = {
            id: "p-sohn",
            emailAddress: body.emailAddress,
            role: body.role,
            type: body.type,
            displayName: "Sohn",
          };
          perms.push(created);
          return Promise.resolve(new Response(JSON.stringify(created), { status: 200 }));
        }
        if (method === "GET" && url.includes("/file-share-1/permissions?")) {
          return Promise.resolve(new Response(JSON.stringify({ permissions: perms }), { status: 200 }));
        }
        if (method === "DELETE" && url.includes("/file-share-1/permissions/p-sohn?")) {
          const idx = perms.findIndex((p) => p.id === "p-sohn");
          if (idx >= 0) perms.splice(idx, 1);
          return Promise.resolve(new Response(null, { status: 204 }));
        }
        return Promise.resolve(new Response("unexpected", { status: 404 }));
      };

      await expect(shareDriveGroupFile(store, "keine-mail", { fetchImpl: fakeFetch })).rejects.toThrow("invalid_email");

      const added = await shareDriveGroupFile(store, "  Member@Example.com ", { fetchImpl: fakeFetch });
      expect(added.email).toBe("member@example.com");
      expect(added.role).toBe("writer");

      const list1 = await listDriveGroupShares(store, { fetchImpl: fakeFetch });
      expect(list1.map((s) => s.email)).toEqual(["admin@example.com", "member@example.com"]);

      const revoked = await revokeDriveGroupShare(store, "p-sohn", { fetchImpl: fakeFetch });
      expect(revoked).toBe(true);

      const list2 = await listDriveGroupShares(store, { fetchImpl: fakeFetch });
      expect(list2.map((s) => s.email)).toEqual(["admin@example.com"]);
    } finally {
      store.close();
    }
  });

  it("19:54-Regression: Sequenzielle Resets (Alle/Held3 -> Held2) + Offline-Drittgerät lassen alte 822 Liegestützen & Mission 20 NIE wiederauferstehen", async () => {
    const held1Store = openFamilyStore({ name: `drive-1954-held1-${newUlid()}`, lock: memoryLock() });
    const held3Store = openFamilyStore({ name: `drive-1954-held3-${newUlid()}`, lock: memoryLock() });
    const held2OfflineStore = openFamilyStore({ name: `drive-1954-held2-${newUlid()}`, lock: memoryLock() });
    try {
      for (const s of [held1Store, held3Store, held2OfflineStore]) {
        await s.putToken(TOKEN_DRIVE_ACCESS, "tok-valid");
        await s.putToken(TOKEN_DRIVE_REFRESH, "ref-valid");
        await s.putToken(TOKEN_DRIVE_EXPIRES, String(2_500_000_000_000));
        await s.writeMeta([
          [META_SYNC_MODE, "drive"],
          [META_DRIVE_FILE_ID, "file-fam-1"],
          [META_DRIVE_FILE_NAME, GROUP_FILE_NAME],
        ]);
      }

      const tPre = 1_796_500_000_000;
      const memberHeld1 = memberAddedEvent({ personId: "Held1", deviceId: "d-held1", memberId: "Held1", name: "Held1", role: "admin", nowMs: tPre });
      const memberHeld3 = memberAddedEvent({ personId: "Held1", deviceId: "d-held1", memberId: "Held3", name: "Held3", role: "member", nowMs: tPre + 1 });
      const memberHeld2 = memberAddedEvent({ personId: "Held1", deviceId: "d-held1", memberId: "Held2", name: "Held2", role: "member", nowMs: tPre + 2 });

      const held3OldPushups = exerciseEvent({
        personId: "Held3",
        deviceId: "d-held3",
        exercise: "PUSHUP",
        amount: 822,
        localDate: "2026-12-05",
        nowMs: tPre + 10_000,
      });
      const held3OldMission20 = missionEvent({
        personId: "Held3",
        deviceId: "d-held3",
        nowMs: tPre + 20_000,
        stage: 20,
        won: true,
        durationS: 30,
        goldDelta: 500,
        keyUsed: false,
      });
      const held2OldWorkout = exerciseEvent({
        personId: "Held2",
        deviceId: "d-held2",
        exercise: "SQUAT",
        amount: 100,
        localDate: "2026-12-05",
        nowMs: tPre + 30_000,
      });

      const preLines = [
        canonicalEventJson(memberHeld1),
        canonicalEventJson(memberHeld3),
        canonicalEventJson(memberHeld2),
        canonicalEventJson(held3OldPushups),
        canonicalEventJson(held3OldMission20),
        canonicalEventJson(held2OldWorkout),
      ];
      for (const s of [held1Store, held3Store, held2OfflineStore]) {
        await s.putRemoteBodies!(preLines);
      }

      let driveBody = `${preLines.join("\n")}\n`;
      let driveVersion = 1;
      let driveMd5 = "md5-1";

      const fakeFetch: typeof fetch = (input, init) => {
        const url = urlOf(input);
        const method = init?.method ?? "GET";
        if (method === "GET" && url.includes("/file-fam-1?fields=")) {
          return Promise.resolve(
            new Response(
              JSON.stringify({ id: "file-fam-1", name: GROUP_FILE_NAME, md5Checksum: driveMd5, version: String(driveVersion), trashed: false }),
              { status: 200, headers: { ETag: `"v-${driveVersion}"` } },
            ),
          );
        }
        if (method === "GET" && url.includes("/file-fam-1?alt=media")) {
          return Promise.resolve(new Response(driveBody, { status: 200, headers: { ETag: `"v-${driveVersion}"` } }));
        }
        if (method === "PATCH" && url.includes("/file-fam-1?")) {
          const headers = (init?.headers ?? {}) as Record<string, string>;
          if (headers["If-Match"] && headers["If-Match"] !== `"v-${driveVersion}"`) {
            return Promise.resolve(new Response("precondition failed", { status: 412 }));
          }
          driveBody = typeof init?.body === "string" ? init.body : "";
          driveVersion += 1;
          driveMd5 = `md5-${driveVersion}`;
          return Promise.resolve(
            new Response(
              JSON.stringify({ id: "file-fam-1", name: GROUP_FILE_NAME, md5Checksum: driveMd5, version: String(driveVersion) }),
              { status: 200, headers: { ETag: `"v-${driveVersion}"` } },
            ),
          );
        }
        return Promise.resolve(new Response("unexpected", { status: 404 }));
      };

      // 1. Held1 setzt Alle auf 0 zurück (T1) -> Start von Tag 1 der Beta
      const tResetAll = tPre + 1_000_000;
      expect(await resetDriveGroup(held1Store, "all", { fetchImpl: fakeFetch, nowMs: tResetAll })).toBe(true);

      // 2. Held3 synchronisiert, startet frisch bei 0 und macht 20 neue Liegestützen + Mission 1
      await syncGoogleDrive(held3Store, { fetchImpl: fakeFetch, nowMs: tResetAll + 5_000 });
      const held3FreshPushups = exerciseEvent({
        personId: "Held3",
        deviceId: "d-held3",
        exercise: "PUSHUP",
        amount: 20,
        localDate: "2026-12-06",
        nowMs: tResetAll + 60_000,
      });
      await held3Store.append(held3FreshPushups);
      await syncGoogleDrive(held3Store, { fetchImpl: fakeFetch, nowMs: tResetAll + 65_000 });

      // 3. Später setzt Held1 NUR Held2 zurück (T2 > T1) — früher überschrieb das den globalen Reset-Header!
      const tResetHeld2 = tResetAll + 500_000;
      expect(await resetDriveGroup(held1Store, "Held2", { fetchImpl: fakeFetch, nowMs: tResetHeld2 })).toBe(true);

      // 4. 19:54 Uhr: Helden2 Offline-Gerät (hat noch Held3s alte 822 Liegestützen & Mission 20!) kommt online & synct!
      await syncGoogleDrive(held2OfflineStore, { fetchImpl: fakeFetch, nowMs: tResetHeld2 + 10_000 });

      // Prüfung A: Drive enthält weder Held3s 822 Liegestützen noch Mission 20, aber Held3s frische 20 Liegestützen!
      expect(driveBody).not.toContain(held3OldPushups.id);
      expect(driveBody).not.toContain(held3OldMission20.id);
      expect(driveBody).not.toContain(held2OldWorkout.id);
      expect(driveBody).toContain(held3FreshPushups.id);

      // Prüfung B: Helden2 Gerät hat alle Zombie-Events aus seiner lokalen IndexedDB getilgt!
      const held2Snap = await held2OfflineStore.load();
      expect(held2Snap.events.some((e) => e.id === held3OldPushups.id)).toBe(false);
      expect(held2Snap.events.some((e) => e.id === held3OldMission20.id)).toBe(false);
      expect(held2Snap.events.some((e) => e.id === held3FreshPushups.id)).toBe(true);

      // Prüfung C: Selbst wenn ein veralteter Client (< 0.29.0) Drive mit Legacy-Header (scope:"Held2") + Held3s Zombies überschreibt,
      //            heilt Held3s Gerät Drive beim nächsten Sync selbstständig!
      driveBody =
        `${JSON.stringify({ _califit: "epoch", epoch: tResetHeld2, scope: "Held2" })}\n` +
        `${canonicalEventJson(memberHeld1)}\n${canonicalEventJson(memberHeld3)}\n${canonicalEventJson(memberHeld2)}\n` +
        `${canonicalEventJson(held3OldPushups)}\n${canonicalEventJson(held3OldMission20)}\n${canonicalEventJson(held3FreshPushups)}\n`;
      driveVersion += 1;
      driveMd5 = `md5-${driveVersion}`;

      await syncGoogleDrive(held3Store, { fetchImpl: fakeFetch, nowMs: tResetHeld2 + 20_000 });
      const held3Final = await held3Store.load();
      expect(held3Final.events.some((e) => e.id === held3OldPushups.id)).toBe(false);
      expect(held3Final.events.some((e) => e.id === held3OldMission20.id)).toBe(false);
      expect(held3Final.events.some((e) => e.id === held3FreshPushups.id)).toBe(true);
      expect(driveBody).not.toContain(held3OldPushups.id);
      expect(driveBody).not.toContain(held3OldMission20.id);
      expect(driveBody).toContain(held3FreshPushups.id);
    } finally {
      held1Store.close();
      held3Store.close();
      held2OfflineStore.close();
    }
  });

  it("schützt gegen Uhrzeit-Drift (vorgehende UND nachgehende Kinder-Handyuhr) beim Reset", async () => {
    const held1Store = openFamilyStore({ name: `drive-clock-held1-${newUlid()}`, lock: memoryLock() });
    const held3Store = openFamilyStore({ name: `drive-clock-held3-${newUlid()}`, lock: memoryLock() });
    try {
      for (const s of [held1Store, held3Store]) {
        await s.putToken(TOKEN_DRIVE_ACCESS, "tok-valid");
        await s.putToken(TOKEN_DRIVE_REFRESH, "ref-valid");
        await s.putToken(TOKEN_DRIVE_EXPIRES, String(2_500_000_000_000));
        await s.writeMeta([
          [META_SYNC_MODE, "drive"],
          [META_DRIVE_FILE_ID, "file-clock-1"],
          [META_DRIVE_FILE_NAME, GROUP_FILE_NAME],
        ]);
      }

      const tHeld1 = 1_796_600_000_000;
      const memberHeld3 = memberAddedEvent({ personId: "Held1", deviceId: "d-held1", memberId: "Held3", name: "Held3", role: "member", nowMs: tHeld1 - 10_000 });
      // Fall A: Held3s Uhr geht +10 Minuten vor! Ein Pre-Reset-Event ist schon auf Drive, ein zweites noch offline!
      const held3FastRemote = exerciseEvent({
        personId: "Held3",
        deviceId: "d-held3",
        exercise: "PUSHUP",
        amount: 500,
        localDate: "2026-12-06",
        nowMs: tHeld1 + 600_000,
      });
      const held3FastOffline = exerciseEvent({
        personId: "Held3",
        deviceId: "d-held3",
        exercise: "PUSHUP",
        amount: 322,
        localDate: "2026-12-06",
        nowMs: tHeld1 + 900_000,
      });

      await held1Store.putRemoteBodies!([canonicalEventJson(memberHeld3), canonicalEventJson(held3FastRemote)]);
      await held3Store.putRemoteBodies!([canonicalEventJson(memberHeld3), canonicalEventJson(held3FastRemote)]);
      await held3Store.append(held3FastOffline);

      let driveBody = `${canonicalEventJson(memberHeld3)}\n${canonicalEventJson(held3FastRemote)}\n`;
      let driveVersion = 1;
      let driveMd5 = "md5-1";

      const fakeFetch: typeof fetch = (input, init) => {
        const url = urlOf(input);
        const method = init?.method ?? "GET";
        if (method === "GET" && url.includes("/file-clock-1?fields=")) {
          return Promise.resolve(
            new Response(
              JSON.stringify({ id: "file-clock-1", name: GROUP_FILE_NAME, md5Checksum: driveMd5, version: String(driveVersion), trashed: false }),
              { status: 200, headers: { ETag: `"v-${driveVersion}"` } },
            ),
          );
        }
        if (method === "GET" && url.includes("/file-clock-1?alt=media")) {
          return Promise.resolve(new Response(driveBody, { status: 200, headers: { ETag: `"v-${driveVersion}"` } }));
        }
        if (method === "PATCH" && url.includes("/file-clock-1?")) {
          driveBody = typeof init?.body === "string" ? init.body : "";
          driveVersion += 1;
          driveMd5 = `md5-${driveVersion}`;
          return Promise.resolve(
            new Response(
              JSON.stringify({ id: "file-clock-1", name: GROUP_FILE_NAME, md5Checksum: driveMd5, version: String(driveVersion) }),
              { status: 200, headers: { ETag: `"v-${driveVersion}"` } },
            ),
          );
        }
        return Promise.resolve(new Response("unexpected", { status: 404 }));
      };

      // Held1 setzt Held3 bei tHeld1 zurück (obwohl held3FastRemote tHeld1 + 600_000 hat!)
      expect(await resetDriveGroup(held1Store, "Held3", { fetchImpl: fakeFetch, nowMs: tHeld1 })).toBe(true);
      expect(driveBody).not.toContain(held3FastRemote.id);

      // Held3s Gerät mit offline held3FastOffline (tHeld1 + 900_000!) kommt online -> bedingungslos gewiped!
      await syncGoogleDrive(held3Store, { fetchImpl: fakeFetch, nowMs: tHeld1 + 10_000 });
      const afterResetSnap = await held3Store.load();
      expect(afterResetSnap.events.some((e) => e.id === held3FastRemote.id)).toBe(false);
      expect(afterResetSnap.events.some((e) => e.id === held3FastOffline.id)).toBe(false);
      expect(driveBody).not.toContain(held3FastOffline.id);

      // Fall B: Held3s Uhr geht danach -10 Minuten NACH -> safeEventNowMs schützt neues Post-Reset-Training!
      const held3Resets = await readLocalResetState(held3Store);
      const safeNow = safeEventNowMs(tHeld1 - 600_000, held3Resets, "Held3");
      const freshAfterReset = exerciseEvent({
        personId: "Held3",
        deviceId: "d-held3",
        exercise: "PUSHUP",
        amount: 15,
        localDate: "2026-12-06",
        nowMs: safeNow,
      });
      await held3Store.append(freshAfterReset);
      await syncGoogleDrive(held3Store, { fetchImpl: fakeFetch, nowMs: tHeld1 + 20_000 });
      expect(driveBody).toContain(freshAfterReset.id);
      expect((await held3Store.load()).events.some((e) => e.id === freshAfterReset.id)).toBe(true);
    } finally {
      held1Store.close();
      held3Store.close();
    }
  });

  it("verhindert stummes Überschreiben eines Resets ohne CORS-ETag dank Version/MD5-Pre-Patch-Guard", async () => {
    const held1Store = openFamilyStore({ name: `drive-noetag-held1-${newUlid()}`, lock: memoryLock() });
    const otherStore = openFamilyStore({ name: `drive-noetag-other-${newUlid()}`, lock: memoryLock() });
    try {
      for (const s of [held1Store, otherStore]) {
        await s.putToken(TOKEN_DRIVE_ACCESS, "tok-valid");
        await s.putToken(TOKEN_DRIVE_REFRESH, "ref-valid");
        await s.putToken(TOKEN_DRIVE_EXPIRES, String(2_500_000_000_000));
        await s.writeMeta([
          [META_SYNC_MODE, "drive"],
          [META_DRIVE_FILE_ID, "file-noetag-1"],
          [META_DRIVE_FILE_NAME, GROUP_FILE_NAME],
        ]);
      }

      const t0 = 1_796_700_000_000;
      const memberHeld3 = memberAddedEvent({ personId: "Held1", deviceId: "d-held1", memberId: "Held3", name: "Held3", role: "member", nowMs: t0 });
      const oldPushups = exerciseEvent({ personId: "Held3", deviceId: "d-held3", exercise: "PUSHUP", amount: 822, localDate: "2026-12-06", nowMs: t0 + 1000 });
      const otherLocal = exerciseEvent({ personId: "Held3", deviceId: "d-other", exercise: "SQUAT", amount: 50, localDate: "2026-12-06", nowMs: t0 + 2000 });

      await held1Store.putRemoteBodies!([canonicalEventJson(memberHeld3), canonicalEventJson(oldPushups)]);
      await otherStore.putRemoteBodies!([canonicalEventJson(memberHeld3), canonicalEventJson(oldPushups)]);
      await otherStore.append(otherLocal);

      let driveBody = `${canonicalEventJson(memberHeld3)}\n${canonicalEventJson(oldPushups)}\n`;
      let driveVersion = 1;
      let driveMd5 = "md5-1";
      let triggerConcurrentResetOnce = true;

      // Simuliert echten Browser-CORS-Betrieb: KEIN ETag-Header, nur version & md5Checksum!
      const baseFetch: typeof fetch = (input, init) => {
        const url = urlOf(input);
        const method = init?.method ?? "GET";
        if (method === "GET" && url.includes("/file-noetag-1?fields=")) {
          return Promise.resolve(
            new Response(
              JSON.stringify({ id: "file-noetag-1", name: GROUP_FILE_NAME, md5Checksum: driveMd5, version: String(driveVersion), trashed: false }),
              { status: 200 },
            ),
          );
        }
        if (method === "GET" && url.includes("/file-noetag-1?alt=media")) {
          return Promise.resolve(new Response(driveBody, { status: 200 }));
        }
        if (method === "PATCH" && url.includes("/file-noetag-1?")) {
          driveBody = typeof init?.body === "string" ? init.body : "";
          driveVersion += 1;
          driveMd5 = `md5-${driveVersion}`;
          return Promise.resolve(
            new Response(
              JSON.stringify({ id: "file-noetag-1", name: GROUP_FILE_NAME, md5Checksum: driveMd5, version: String(driveVersion) }),
              { status: 200 },
            ),
          );
        }
        return Promise.resolve(new Response("unexpected", { status: 404 }));
      };

      const otherFetch: typeof fetch = async (input, init) => {
        const url = urlOf(input);
        const method = init?.method ?? "GET";
        const res = await baseFetch(input, init);
        // Genau NACH dem ersten Download von otherStore (vor dem PATCH!) führt Held1 den Reset aus!
        if (method === "GET" && url.includes("/file-noetag-1?alt=media") && triggerConcurrentResetOnce) {
          triggerConcurrentResetOnce = false;
          expect(await resetDriveGroup(held1Store, "Held3", { fetchImpl: baseFetch, nowMs: t0 + 10_000 })).toBe(true);
        }
        return res;
      };

      await syncGoogleDrive(otherStore, { fetchImpl: otherFetch, nowMs: t0 + 11_000 });
      // Pre-Patch-Guard erkennt version 2 !== 1, wiederholt Download+Merge und tilgt beide Alt-Events!
      expect(driveBody).not.toContain(oldPushups.id);
      expect(driveBody).not.toContain(otherLocal.id);
      expect((await otherStore.load()).events.map((e) => e.id)).toEqual([memberHeld3.id]);
    } finally {
      held1Store.close();
      otherStore.close();
    }
  });

  it("erzeugt bei temporärem Drive-503-Fehler keine doppelte califit-gruppe.jsonl", async () => {
    const store = openFamilyStore({ name: `drive-503-${newUlid()}`, lock: memoryLock() });
    try {
      await store.putToken(TOKEN_DRIVE_ACCESS, "tok-valid");
      await store.putToken(TOKEN_DRIVE_REFRESH, "ref-valid");
      await store.putToken(TOKEN_DRIVE_EXPIRES, String(2_500_000_000_000));
      await store.writeMeta([
        [META_SYNC_MODE, "drive"],
        [META_DRIVE_FILE_ID, "existing-file-1"],
      ]);

      let createCalled = false;
      const fakeFetch: typeof fetch = (input, init) => {
        const url = urlOf(input);
        const method = init?.method ?? "GET";
        if (method === "POST") {
          createCalled = true;
        }
        if (url.includes("/existing-file-1?fields=")) {
          return Promise.resolve(new Response("service unavailable", { status: 503 }));
        }
        return Promise.resolve(new Response("unexpected", { status: 404 }));
      };

      await expect(syncGoogleDrive(store, { fetchImpl: fakeFetch })).rejects.toThrow("drive_meta_503");
      expect(createCalled).toBe(false);
    } finally {
      store.close();
    }
  });

  it("Admin-Reset auf Gerät mit noch ungesynctem Fremd-Reset übernimmt erst den Remote-Reset und re-uploadet keine fremden Zombies", async () => {
    const adminA = openFamilyStore({ name: `drive-adm-a-${newUlid()}`, lock: memoryLock() });
    const adminB = openFamilyStore({ name: `drive-adm-b-${newUlid()}`, lock: memoryLock() });
    try {
      for (const s of [adminA, adminB]) {
        await s.putToken(TOKEN_DRIVE_ACCESS, "tok-valid");
        await s.putToken(TOKEN_DRIVE_REFRESH, "ref-valid");
        await s.putToken(TOKEN_DRIVE_EXPIRES, String(2_500_000_000_000));
        await s.writeMeta([
          [META_SYNC_MODE, "drive"],
          [META_DRIVE_FILE_ID, "file-dual-adm"],
        ]);
      }

      const t0 = 1_796_800_000_000;
      const mHeld3 = memberAddedEvent({ personId: "Held1", deviceId: "d1", memberId: "Held3", name: "Held3", role: "member", nowMs: t0 });
      const mHeld2 = memberAddedEvent({ personId: "Held1", deviceId: "d1", memberId: "Held2", name: "Held2", role: "member", nowMs: t0 + 1 });
      const held3Old = exerciseEvent({ personId: "Held3", deviceId: "d1", exercise: "PUSHUP", amount: 822, localDate: "2026-12-06", nowMs: t0 + 100 });
      const held2Old = exerciseEvent({ personId: "Held2", deviceId: "d2", exercise: "SQUAT", amount: 90, localDate: "2026-12-06", nowMs: t0 + 200 });
      const initial = [canonicalEventJson(mHeld3), canonicalEventJson(mHeld2), canonicalEventJson(held3Old), canonicalEventJson(held2Old)];
      for (const s of [adminA, adminB]) {
        await s.putRemoteBodies!(initial);
      }

      let driveBody = `${initial.join("\n")}\n`;
      let driveVersion = 1;
      const fakeFetch: typeof fetch = (input, init) => {
        const url = urlOf(input);
        const method = init?.method ?? "GET";
        if (method === "GET" && url.includes("/file-dual-adm?fields=")) {
          return Promise.resolve(
            new Response(JSON.stringify({ id: "file-dual-adm", name: GROUP_FILE_NAME, md5Checksum: `m-${driveVersion}`, version: String(driveVersion), trashed: false }), {
              status: 200,
              headers: { ETag: `"e-${driveVersion}"` },
            }),
          );
        }
        if (method === "GET" && url.includes("/file-dual-adm?alt=media")) {
          return Promise.resolve(new Response(driveBody, { status: 200, headers: { ETag: `"e-${driveVersion}"` } }));
        }
        if (method === "PATCH" && url.includes("/file-dual-adm?")) {
          driveBody = typeof init?.body === "string" ? init.body : "";
          driveVersion += 1;
          return Promise.resolve(
            new Response(JSON.stringify({ id: "file-dual-adm", name: GROUP_FILE_NAME, md5Checksum: `m-${driveVersion}`, version: String(driveVersion) }), { status: 200 }),
          );
        }
        return Promise.resolve(new Response("unexpected", { status: 404 }));
      };

      // Gerät B setzt Held3 zurück
      expect(await resetDriveGroup(adminB, "Held3", { fetchImpl: fakeFetch, nowMs: t0 + 10_000 })).toBe(true);
      // Gerät A (hat noch NICHT gesynct und noch held3Old lokal!) setzt Held2 zurück
      expect(await resetDriveGroup(adminA, "Held2", { fetchImpl: fakeFetch, nowMs: t0 + 20_000 })).toBe(true);

      expect(driveBody).not.toContain(held3Old.id);
      expect(driveBody).not.toContain(held2Old.id);
      const snapA = await adminA.load();
      expect(snapA.events.map((e) => e.id).sort()).toEqual([mHeld3.id, mHeld2.id].sort());
    } finally {
      adminA.close();
      adminB.close();
    }
  });

  it("Blocker-1-Fix: verhindert Post-Download-MD5-Vergiftung bei gleichzeitigem Fremdschreiben im Nur-Lese-Pfad", async () => {
    const store = openFamilyStore({ name: `drive-md5race-${newUlid()}`, lock: memoryLock() });
    try {
      await store.putToken(TOKEN_DRIVE_ACCESS, "tok-valid");
      await store.putToken(TOKEN_DRIVE_REFRESH, COOKIE_REFRESH_MARKER);
      await store.putToken(TOKEN_DRIVE_EXPIRES, String(2_500_000_000_000));
      await store.writeMeta([
        [META_SYNC_MODE, "drive"],
        [META_DRIVE_FILE_ID, "file-md5-1"],
        [META_DRIVE_MD5, "md5-0"],
      ]);

      const t0 = 1_797_000_000_000;
      const evHeld1 = exerciseEvent({ personId: "Held1", deviceId: "d1", exercise: "PUSHUP", amount: 10, localDate: "2026-12-06", nowMs: t0 });
      const evHeld2Concurrent = exerciseEvent({ personId: "Held2", deviceId: "d2", exercise: "SQUAT", amount: 30, localDate: "2026-12-06", nowMs: t0 + 1000 });

      let driveBody = `${canonicalEventJson(evHeld1)}\n`;
      let driveMd5 = "md5-1";
      let mutatedDuringRead = false;

      const fakeFetch: typeof fetch = (input) => {
        const url = urlOf(input);
        if (url.includes("/file-md5-1?fields=")) {
          return Promise.resolve(
            new Response(JSON.stringify({ id: "file-md5-1", name: GROUP_FILE_NAME, md5Checksum: driveMd5, version: "2", trashed: false }), { status: 200 }),
          );
        }
        if (url.includes("/file-md5-1?alt=media")) {
          const snapshotBody = driveBody;
          if (!mutatedDuringRead) {
            mutatedDuringRead = true;
            // Während des Downloads schreibt Held2 bereits evHeld2Concurrent -> MD5 dreht sich auf md5-2!
            driveBody = `${canonicalEventJson(evHeld1)}\n${canonicalEventJson(evHeld2Concurrent)}\n`;
            driveMd5 = "md5-2";
          }
          return Promise.resolve(new Response(snapshotBody, { status: 200 }));
        }
        return Promise.resolve(new Response("unexpected", { status: 404 }));
      };

      const res = await syncGoogleDrive(store, { fetchImpl: fakeFetch, nowMs: t0 + 5_000 });
      expect(res.imported).toBe(2);
      const loaded = await store.load();
      expect(loaded.events.map((e) => e.id).sort()).toEqual([evHeld1.id, evHeld2Concurrent.id].sort());
      expect(await store.readMetaText(META_DRIVE_MD5)).toBe("md5-2");
    } finally {
      store.close();
    }
  });

  it("Blocker-2-Fix: bewahrt pending_unknown-Übungen verlustfrei und schützt future-Events vor Überschreiben", async () => {
    const store = openFamilyStore({ name: `drive-fwd-${newUlid()}`, lock: memoryLock() });
    try {
      await store.putToken(TOKEN_DRIVE_ACCESS, "tok-valid");
      await store.putToken(TOKEN_DRIVE_REFRESH, COOKIE_REFRESH_MARKER);
      await store.putToken(TOKEN_DRIVE_EXPIRES, String(2_500_000_000_000));
      await store.writeMeta([
        [META_SYNC_MODE, "drive"],
        [META_DRIVE_FILE_ID, "file-fwd-1"],
      ]);

      const t0 = 1_797_100_000_000;
      const pendingBurpee = JSON.stringify({
        id: newUlid(t0 + 100),
        type: "ExerciseLogged",
        personId: "Held3",
        deviceId: newUlid(t0),
        createdAt: "2026-12-06T10:00:00Z",
        localDate: "2026-12-06",
        schemaVersion: 1,
        payload: { exercise: "BURPEE", amount: 15 },
      });
      const localPushup = exerciseEvent({ personId: "Held1", deviceId: "d-held1", exercise: "PUSHUP", amount: 20, localDate: "2026-12-06", nowMs: t0 + 200 });
      await store.append(localPushup);

      let driveBody = `${pendingBurpee}\n`;
      let driveVersion = 1;
      let patchCount = 0;

      const fakeFetch: typeof fetch = (input, init) => {
        const url = urlOf(input);
        const method = init?.method ?? "GET";
        if (method === "GET" && url.includes("/file-fwd-1?fields=")) {
          return Promise.resolve(
            new Response(JSON.stringify({ id: "file-fwd-1", name: GROUP_FILE_NAME, md5Checksum: `m-${driveVersion}`, version: String(driveVersion), trashed: false }), { status: 200 }),
          );
        }
        if (method === "GET" && url.includes("/file-fwd-1?alt=media")) {
          return Promise.resolve(new Response(driveBody, { status: 200 }));
        }
        if (method === "PATCH" && url.includes("/file-fwd-1?")) {
          patchCount += 1;
          driveBody = typeof init?.body === "string" ? init.body : "";
          driveVersion += 1;
          return Promise.resolve(
            new Response(JSON.stringify({ id: "file-fwd-1", name: GROUP_FILE_NAME, md5Checksum: `m-${driveVersion}`, version: String(driveVersion) }), { status: 200 }),
          );
        }
        return Promise.resolve(new Response("unexpected", { status: 404 }));
      };

      // 1. pending_unknown bleibt beim Push von localPushup vollständig in Drive erhalten!
      await syncGoogleDrive(store, { fetchImpl: fakeFetch, nowMs: t0 + 1000 });
      expect(patchCount).toBe(1);
      expect(driveBody).toContain('"BURPEE"');
      expect(driveBody).toContain(localPushup.id);

      // 2. Zukünftiges Schema (schemaVersion: 2) stoppt jeden Schreibversuch mit DriveAppUpdateRequiredError!
      const futureV2 = JSON.stringify({
        id: newUlid(t0 + 500),
        type: "PetAdopted",
        personId: "Held3",
        deviceId: "d-v2",
        createdAt: "2026-12-06T10:05:00Z",
        localDate: "2026-12-06",
        schemaVersion: 2,
        payload: { petId: "fuchs" },
      });
      driveBody = `${driveBody.trim()}\n${futureV2}\n`;
      driveVersion += 1;

      const localSquat = exerciseEvent({ personId: "Held1", deviceId: "d-held1", exercise: "SQUAT", amount: 25, localDate: "2026-12-06", nowMs: t0 + 600 });
      await store.append(localSquat);

      await expect(syncGoogleDrive(store, { fetchImpl: fakeFetch, nowMs: t0 + 2000 })).rejects.toBeInstanceOf(DriveAppUpdateRequiredError);
      expect(patchCount).toBe(1); // Kein einziger überschreibender PATCH!
      expect(driveBody).toContain('"PetAdopted"');
    } finally {
      store.close();
    }
  });

  it("Hoch-4 & Hoch-6: wirft DriveSharedFileLostError statt still zu forken und bereinigt beim Trennen alle Metadaten", async () => {
    const joinedStore = openFamilyStore({ name: `drive-joined-lost-${newUlid()}`, lock: memoryLock() });
    try {
      await joinedStore.putToken(TOKEN_DRIVE_ACCESS, "tok-valid");
      await joinedStore.putToken(TOKEN_DRIVE_REFRESH, COOKIE_REFRESH_MARKER);
      await joinedStore.putToken(TOKEN_DRIVE_EXPIRES, String(2_500_000_000_000));
      await joinedStore.writeMeta([
        [META_SYNC_MODE, "drive"],
        [META_DRIVE_FOLDER_ID, ""],
        [META_DRIVE_FILE_ID, "shared-file-xyz"],
      ]);

      let folderCreated = false;
      let logoutCalled = false;
      const fakeFetch: typeof fetch = (input, init) => {
        const url = urlOf(input);
        const method = init?.method ?? "GET";
        if (url === "/v1/oauth/logout") {
          logoutCalled = true;
          return Promise.resolve(new Response(JSON.stringify({ ok: true }), { status: 200 }));
        }
        if (method === "POST") {
          folderCreated = true;
        }
        if (url.includes("/shared-file-xyz?fields=")) {
          return Promise.resolve(new Response("not found", { status: 404 }));
        }
        return Promise.resolve(new Response("unexpected", { status: 404 }));
      };

      await expect(syncGoogleDrive(joinedStore, { fetchImpl: fakeFetch })).rejects.toBeInstanceOf(DriveSharedFileLostError);
      expect(folderCreated).toBe(false);

      await disconnectGoogleDrive(joinedStore, { fetchImpl: fakeFetch });
      expect(logoutCalled).toBe(true);
      expect(await joinedStore.readMetaText(META_SYNC_MODE)).toBe("relay");
      expect(await joinedStore.readMetaText(META_DRIVE_FILE_ID)).toBe("");
      expect(await joinedStore.getToken(TOKEN_DRIVE_REFRESH)).toBe("");
    } finally {
      joinedStore.close();
    }
  });

  it("24-Stunden-Backup-Ring (max. 24 lokal & Cloud) + Vollständige Wiederherstellung nach versehentlichem Reset über 3 Geräte", async () => {
    const held1 = openFamilyStore({ name: `drive-bkp-held1-${newUlid()}`, lock: memoryLock() });
    const held3 = openFamilyStore({ name: `drive-bkp-held3-${newUlid()}`, lock: memoryLock() });
    const held2 = openFamilyStore({ name: `drive-bkp-held2-${newUlid()}`, lock: memoryLock() });
    try {
      const tStart = Date.parse("2026-12-06T00:00:00Z");
      for (const s of [held1, held3, held2]) {
        await s.putToken(TOKEN_DRIVE_ACCESS, "tok-valid");
        await s.putToken(TOKEN_DRIVE_REFRESH, COOKIE_REFRESH_MARKER);
        await s.putToken(TOKEN_DRIVE_EXPIRES, String(tStart + 86_400_000 * 30));
        await s.writeMeta([
          [META_SYNC_MODE, "drive"],
          [META_DRIVE_FOLDER_ID, "folder-fam"],
          [META_DRIVE_FILE_ID, "file-fam"],
          [META_DRIVE_FILE_NAME, GROUP_FILE_NAME],
        ]);
      }

      const memberHeld1 = memberAddedEvent({ personId: "Held1", deviceId: "d-p", memberId: "Held1", name: "Held1", role: "admin", nowMs: tStart });
      const memberHeld3 = memberAddedEvent({ personId: "Held1", deviceId: "d-p", memberId: "Held3", name: "Held3", role: "member", nowMs: tStart + 1 });
      await held1.append(memberHeld1);
      await held1.append(memberHeld3);

      let driveBody = `${canonicalEventJson(memberHeld1)}\n${canonicalEventJson(memberHeld3)}\n`;
      let driveVersion = 1;
      let driveMd5 = "md5-1";
      const cloudBackups = new Map<string, { id: string; name: string; createdTime: string; body: string }>();
      let backupSeq = 0;

      const fakeFetch: typeof fetch = (input, init) => {
        const url = urlOf(input);
        const method = init?.method ?? "GET";
        if (method === "GET" && url.includes("/file-fam?fields=")) {
          return Promise.resolve(
            new Response(JSON.stringify({ id: "file-fam", name: GROUP_FILE_NAME, md5Checksum: driveMd5, version: String(driveVersion), trashed: false }), { status: 200 }),
          );
        }
        if (method === "GET" && url.includes("/file-fam?alt=media")) {
          return Promise.resolve(new Response(driveBody, { status: 200 }));
        }
        if (method === "PATCH" && url.includes("/file-fam?")) {
          driveBody = typeof init?.body === "string" ? init.body : "";
          driveVersion += 1;
          driveMd5 = `md5-${driveVersion}`;
          return Promise.resolve(
            new Response(JSON.stringify({ id: "file-fam", name: GROUP_FILE_NAME, md5Checksum: driveMd5, version: String(driveVersion) }), { status: 200 }),
          );
        }
        if (method === "POST" && url.startsWith("https://www.googleapis.com/upload/drive/v3/files?")) {
          const raw = typeof init?.body === "string" ? init.body : "";
          const metaPart = raw.split("application/json; charset=UTF-8\r\n\r\n")[1]?.split("\r\n--")[0] ?? "{}";
          const meta = JSON.parse(metaPart) as { name?: string };
          const bodyPart = raw.split("application/x-ndjson\r\n\r\n")[1]?.split("\r\n--")[0] ?? "";
          backupSeq += 1;
          const id = `cloud-bkp-${String(backupSeq).padStart(3, "0")}`;
          const name = meta.name ?? `califit-backup-${id}.jsonl`;
          const createdTime = new Date(tStart + backupSeq * BACKUP_INTERVAL_MS).toISOString();
          cloudBackups.set(id, { id, name, createdTime, body: bodyPart });
          return Promise.resolve(new Response(JSON.stringify({ id, name, md5Checksum: `bmd5-${backupSeq}` }), { status: 200 }));
        }
        if (method === "GET" && url.includes("califit-backup-")) {
          const files = [...cloudBackups.values()]
            .sort((a, b) => b.createdTime.localeCompare(a.createdTime))
            .map((f) => ({ id: f.id, name: f.name, createdTime: f.createdTime, size: String(f.body.length) }));
          return Promise.resolve(new Response(JSON.stringify({ files }), { status: 200 }));
        }
        if (method === "DELETE" && url.includes("/cloud-bkp-")) {
          const id = url.split("/files/")[1]?.split("?")[0] ?? "";
          cloudBackups.delete(id);
          return Promise.resolve(new Response(null, { status: 204 }));
        }
        if (method === "GET" && url.includes("/cloud-bkp-") && url.includes("alt=media")) {
          const id = url.split("/files/")[1]?.split("?")[0] ?? "";
          const found = cloudBackups.get(id);
          return Promise.resolve(found ? new Response(found.body, { status: 200 }) : new Response("missing", { status: 404 }));
        }
        return Promise.resolve(new Response("unexpected", { status: 404 }));
      };

      // 26 Stunden mit stündlichen Fortschritten simulieren -> Ring begrenzt exakt auf 24 Backups!
      let hour24BackupId = "";
      for (let h = 1; h <= 26; h += 1) {
        const atMs = tStart + h * BACKUP_INTERVAL_MS;
        const ev = exerciseEvent({
          personId: "Held3",
          deviceId: "d-j",
          exercise: "PUSHUP",
          amount: 10,
          localDate: h <= 24 ? "2026-12-06" : "2026-12-07",
          nowMs: atMs - 1_000,
        });
        await held1.append(ev);
        await syncGoogleDrive(held1, { fetchImpl: fakeFetch, nowMs: atMs });
        const localCreated = await held1.createBackup!("hourly", atMs);
        await syncDriveCloudBackup(held1, { fetchImpl: fakeFetch, nowMs: atMs });
        if (h === 24 && localCreated) {
          hour24BackupId = localCreated.id;
        }
      }

      const localList = await held1.listBackups!();
      const cloudList = await listDriveCloudBackups(held1, { fetchImpl: fakeFetch, nowMs: tStart + 27 * BACKUP_INTERVAL_MS });
      expect(localList.length).toBe(MAX_BACKUPS); // exakt 24!
      expect(cloudList.length).toBe(MAX_BACKUPS); // exakt 24 in Drive!
      expect(cloudBackups.size).toBe(MAX_BACKUPS); // älteste (#1 und #2) wurden gelöscht!

      // Leerlauf-Stunde ohne Datenänderung verdrängt KEINE älteren Backups!
      const idleSkip = await held1.createBackup!("hourly", tStart + 27 * BACKUP_INTERVAL_MS);
      expect(idleSkip).toBeNull();
      expect((await held1.listBackups!()).length).toBe(MAX_BACKUPS);

      // Held3s und Helden2 Geräte synchronisieren den Stand von Stunde 26
      await syncGoogleDrive(held3, { fetchImpl: fakeFetch, nowMs: tStart + 27 * BACKUP_INTERVAL_MS + 1000 });
      await syncGoogleDrive(held2, { fetchImpl: fakeFetch, nowMs: tStart + 27 * BACKUP_INTERVAL_MS + 2000 });
      expect((await held3.load()).events.filter((e) => e.payload.type === "ExerciseLogged")).toHaveLength(26);

      // KATASTROPHE: Versehentlicher Komplett-Reset + ungewollter Fehleintrag danach!
      const tAccident = tStart + 28 * BACKUP_INTERVAL_MS;
      expect(await resetDriveGroup(held1, "all", { fetchImpl: fakeFetch, nowMs: tAccident })).toBe(true);
      await syncGoogleDrive(held3, { fetchImpl: fakeFetch, nowMs: tAccident + 1000 });
      expect((await held3.load()).events.filter((e) => e.payload.type === "ExerciseLogged")).toHaveLength(0);

      const badIntermediate = exerciseEvent({
        personId: "Held3",
        deviceId: "d-j",
        exercise: "SQUAT",
        amount: 299,
        localDate: "2026-12-07",
        nowMs: tAccident + 5_000,
      });
      await held2.append(badIntermediate); // Held2 war offline und hat im Fehlerfenster noch getippt

      // RETTUNG: Held1 stellt Backup aus Stunde 24 wieder her!
      const snapshotJsonl = await held1.readBackupJsonl!(hour24BackupId);
      expect(snapshotJsonl).not.toBeNull();
      const restoredOk = await restoreBackupSnapshot(held1, snapshotJsonl!, {
        fetchImpl: fakeFetch,
        nowMs: tAccident + 60_000,
      });
      expect(restoredOk).toBe(true);

      // Held1 hat exakt die 24 Trainings aus Stunde 24 zurück!
      expect((await held1.load()).events.filter((e) => e.payload.type === "ExerciseLogged")).toHaveLength(24);

      // Held3 UND Held2 (mit Offline-Zwischenevent!) synchronisieren -> beide konvergieren exakt auf Stunde 24!
      await syncGoogleDrive(held3, { fetchImpl: fakeFetch, nowMs: tAccident + 70_000 });
      await syncGoogleDrive(held2, { fetchImpl: fakeFetch, nowMs: tAccident + 80_000 });
      expect((await held3.load()).events.filter((e) => e.payload.type === "ExerciseLogged")).toHaveLength(24);
      expect((await held2.load()).events.filter((e) => e.payload.type === "ExerciseLogged")).toHaveLength(24);
      expect((await held2.load()).events.some((e) => e.id === badIntermediate.id)).toBe(false);
    } finally {
      held1.close();
      held3.close();
      held2.close();
    }
  });

  it("Re-Audit H1, H2, M1 & M2: verhindert Post-PATCH-MD5-Vergiftung, schützt future-Events bei Reset/Restore, sichert pre-reset in Cloud, räumt Stale-Refresh-Marker auf und sperrt Roster-Only-Restores", async () => {
    const store = openFamilyStore({ name: `reaudit-h12m12-${newUlid()}`, lock: memoryLock() });
    try {
      // M1: Roster-Only-Backup (backupMaxMs === 0) erzeugt lückenloses voidWindow [1, restoreAt) und safeEventNowMs >= restoreAt + 1
      const tRestore = 1_798_000_000_000;
      const rosterRestore = applyRestoreToState({ all: 0, persons: {} }, { all: 0, persons: {} }, 0, tRestore);
      expect(rosterRestore.voidWindows).toEqual([{ fromMs: 1, toMs: tRestore }]);
      const zombieBeforeRestore = exerciseEvent({
        personId: "Held3",
        deviceId: newUlid(tRestore - 5000),
        exercise: "PUSHUP",
        amount: 50,
        localDate: "2026-12-06",
        nowMs: tRestore - 5000,
      });
      expect(keepLineForResets(canonicalEventJson(zombieBeforeRestore), rosterRestore)).toBe(false);
      expect(safeEventNowMs(tRestore - 10_000, rosterRestore, "Held3")).toBeGreaterThanOrEqual(tRestore + 1);

      // H2 (Client): exchangeDriveAuthCode mit refreshSession: false löscht alten Cookie-Marker!
      await store.putToken(TOKEN_DRIVE_REFRESH, COOKIE_REFRESH_MARKER);
      await exchangeDriveAuthCode(
        store,
        "code-no-rt",
        () => Promise.resolve(new Response(JSON.stringify({ accessToken: "acc-b", refreshSession: false, expiresIn: 3600 }), { status: 200 })),
        tRestore,
      );
      expect(await store.getToken(TOKEN_DRIVE_REFRESH)).toBe("");

      // H1 + M2: Post-PATCH-MD5-Vergiftung ohne ETag & future-Event-Schutz bei Reset/Restore
      await store.putToken(TOKEN_DRIVE_ACCESS, "tok-valid");
      await store.putToken(TOKEN_DRIVE_REFRESH, COOKIE_REFRESH_MARKER);
      await store.putToken(TOKEN_DRIVE_EXPIRES, String(tRestore + 86_400_000));
      await store.writeMeta([
        [META_SYNC_MODE, "drive"],
        [META_DRIVE_FOLDER_ID, "folder-h1"],
        [META_DRIVE_FILE_ID, "file-h1"],
        [META_DRIVE_FILE_NAME, GROUP_FILE_NAME],
      ]);

      const memberHeld1 = memberAddedEvent({ personId: "Held1", deviceId: newUlid(tRestore), memberId: "Held1", name: "Held1", role: "admin", nowMs: tRestore });
      const concurrentAfterPatch = exerciseEvent({
        personId: "Held2",
        deviceId: newUlid(tRestore + 50_000),
        exercise: "SQUAT",
        amount: 33,
        localDate: "2026-12-06",
        nowMs: tRestore + 50_000,
      });

      let driveBody = `${canonicalEventJson(memberHeld1)}\n`;
      let driveVersion = 10;
      let driveMd5 = "md5-10";
      let preCloudBackups = 0;
      let simulatePostPatchWriteOnce = true;

      const fakeFetch: typeof fetch = (input, init) => {
        const url = urlOf(input);
        const method = init?.method ?? "GET";
        if (method === "GET" && url.includes("/file-h1?fields=")) {
          return Promise.resolve(
            new Response(JSON.stringify({ id: "file-h1", name: GROUP_FILE_NAME, md5Checksum: driveMd5, version: String(driveVersion), trashed: false }), { status: 200 }),
          );
        }
        if (method === "GET" && url.includes("/file-h1?alt=media")) {
          return Promise.resolve(new Response(driveBody, { status: 200 }));
        }
        if (method === "PATCH" && url.includes("/file-h1?")) {
          driveBody = typeof init?.body === "string" ? init.body : "";
          driveVersion += 1;
          driveMd5 = `md5-${driveVersion}`;
          if (simulatePostPatchWriteOnce) {
            simulatePostPatchWriteOnce = false;
            // Held2 schreibt zwischen PATCH und abschließendem readFileMeta ein neues Event NACH dem Cut!
            const origGetMeta = driveMd5;
            setTimeout(() => void origGetMeta, 0);
            // Beim nächsten readFileMeta nach verified-Download hat Held2 bereits v12 geschrieben:
            driveBody = `${driveBody.trim()}\n${canonicalEventJson(concurrentAfterPatch)}\n`;
            driveVersion += 1;
            driveMd5 = `md5-${driveVersion}`;
          }
          return Promise.resolve(
            new Response(JSON.stringify({ id: "file-h1", name: GROUP_FILE_NAME, md5Checksum: `md5-${driveVersion - 1}`, version: String(driveVersion - 1) }), { status: 200 }),
          );
        }
        if (method === "POST" && url.startsWith("https://www.googleapis.com/upload/drive/v3/files?")) {
          preCloudBackups += 1;
          return Promise.resolve(new Response(JSON.stringify({ id: `pre-${preCloudBackups}`, name: "califit-backup-pre.jsonl", md5Checksum: "bkp-md5" }), { status: 200 }));
        }
        if (method === "GET" && url.includes("califit-backup-")) {
          return Promise.resolve(new Response(JSON.stringify({ files: [] }), { status: 200 }));
        }
        return Promise.resolve(new Response("unexpected", { status: 404 }));
      };

      // Reset bei tRestore + 10_000 (concurrentAfterPatch bei +50_000 liegt NACH dem Reset-Cut!)
      const resetOk = await resetDriveGroup(store, "all", { fetchImpl: fakeFetch, nowMs: tRestore + 10_000 });
      expect(resetOk).toBe(true);
      expect(preCloudBackups).toBeGreaterThanOrEqual(1); // M2: pre-reset Cloud-Backup hochgeladen!
      expect(await store.readMetaText(META_DRIVE_MD5)).toBe(""); // H1: MD5 NICHT mit md5-12 vergiftet!

      // Nächster regulärer Sync lädt Helden2 concurrentAfterPatch zuverlässig herunter!
      await syncGoogleDrive(store, { fetchImpl: fakeFetch, nowMs: tRestore + 60_000 });
      expect((await store.load()).events.some((e) => e.id === concurrentAfterPatch.id)).toBe(true);

      // H1 Problem B: future-Event in Drive schützt califit-gruppe.jsonl vor Überschreiben durch Reset & Restore!
      const futureLine = JSON.stringify({
        id: newUlid(tRestore + 70_000),
        type: "FutureBoss",
        personId: "Held1",
        deviceId: newUlid(tRestore),
        createdAt: "2026-12-07T12:00:00Z",
        localDate: "2026-12-07",
        schemaVersion: 2,
        payload: { boss: "drache" },
      });
      driveBody = `${driveBody.trim()}\n${futureLine}\n`;
      driveVersion += 1;
      driveMd5 = `md5-${driveVersion}`;

      expect(await resetDriveGroup(store, "all", { fetchImpl: fakeFetch, nowMs: tRestore + 80_000 })).toBe(false);
      expect(await store.readMetaText(META_SYNC_RESULT)).toBe(STATUS_APP_UPDATE);
      expect(driveBody).toContain('"FutureBoss"');

      expect(await restoreBackupSnapshot(store, `${canonicalEventJson(memberHeld1)}\n`, { fetchImpl: fakeFetch, nowMs: tRestore + 90_000 })).toBe(false);
      expect(driveBody).toContain('"FutureBoss"');
    } finally {
      store.close();
    }
  });

  it("verbindet über preferredFileId direkt erneut zur gespeicherten Gruppendatei ohne Duplikat-Suche", async () => {
    const store = openFamilyStore({ name: `drive-reauth-fileid-${newUlid()}`, lock: memoryLock() });
    try {
      const targetFileId = "shared-group-file-hZHdYj";
      await store.putToken(TOKEN_DRIVE_ACCESS, "tok-fresh");
      await store.putToken(TOKEN_DRIVE_REFRESH, "ref-fresh");
      await store.putToken(TOKEN_DRIVE_EXPIRES, String(2_500_000_000_000));
      await store.writeMeta([
        [META_SYNC_MODE, "drive"],
        [META_DRIVE_FILE_ID, targetFileId],
        [META_DRIVE_FILE_NAME, GROUP_FILE_NAME],
      ]);

      const t0 = 1_797_200_000_000;
      const member = memberAddedEvent({ personId: "Held1", deviceId: "d-held1", memberId: "Held4", name: "Held4", role: "member", nowMs: t0 });
      const localListing = exerciseEvent({
        personId: "Held4",
        deviceId: "d-held4",
        exercise: "PUSHUP",
        amount: 20,
        localDate: "2026-12-13",
        nowMs: t0 + 1000,
      });
      await store.putRemoteBodies!([canonicalEventJson(member)]);
      await store.append(localListing);

      let driveBody = `${canonicalEventJson(member)}\n`;
      let folderSearchCalls = 0;
      const fakeFetch: typeof fetch = (input, init) => {
        const url = urlOf(input);
        const method = init?.method ?? "GET";
        if (url.includes("files?q=")) {
          folderSearchCalls += 1;
        }
        if (method === "GET" && url.includes(`/${targetFileId}?fields=`)) {
          return Promise.resolve(
            new Response(
              JSON.stringify({ id: targetFileId, name: GROUP_FILE_NAME, md5Checksum: "md5-1", version: "1", trashed: false }),
              { status: 200 },
            ),
          );
        }
        if (method === "GET" && url.includes(`/${targetFileId}?alt=media`)) {
          return Promise.resolve(new Response(driveBody, { status: 200 }));
        }
        if (method === "PATCH" && url.includes(`/${targetFileId}?`)) {
          driveBody = typeof init?.body === "string" ? init.body : "";
          return Promise.resolve(
            new Response(
              JSON.stringify({ id: targetFileId, name: GROUP_FILE_NAME, md5Checksum: "md5-2", version: "2" }),
              { status: 200 },
            ),
          );
        }
        return Promise.resolve(new Response("unexpected", { status: 404 }));
      };

      const res = await createOrConnectDriveGroup(store, {
        clientId: "client-id.apps.googleusercontent.com",
        preferredFileId: targetFileId,
        fetchImpl: fakeFetch,
      });
      expect(res.cancelled).toBe(false);
      if (!res.cancelled) {
        expect(res.fileId).toBe(targetFileId);
      }
      expect(folderSearchCalls).toBe(0);
      expect(driveBody).toContain(localListing.id);
      expect(await store.outboundCount()).toBe(0);
    } finally {
      store.close();
    }
  });
});

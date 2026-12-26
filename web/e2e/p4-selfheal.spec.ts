import { canonicalEventJson, type GameEvent } from "../src/engine";
import { passHero } from "./pass-hero";
import { expect, test } from "./pixel8-fixture";
import { adminToken, authHeader, deviceId, familyToken, resetFamilyDb } from "./family-helpers";

const EVENT_ID = "01HEALEVENT000000000000000";

test.beforeEach(() => {
  resetFamilyDb();
});

test("held1 legacy device gets a key and admin_device once, the next start is quiet", async ({ page, request }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Wer bist du?" })).toBeVisible();
  const id = await deviceId(page);
  const joined = await request.post("/v1/join", {
    data: { deviceId: id, personId: "Held1" },
    headers: authHeader(familyToken),
  });
  expect(joined.status()).toBe(200);
  const event = legacyEvent(id);
  await seedDevice(page, "Held1", familyToken, adminToken, event);
  const hits = trackHeal(page);
  await page.reload();
  await passHero(page);
  await expect(page.locator(".hero")).toHaveAttribute("data-person", "Held1");
  await expect.poll(async () => (await readToken(page, "device_key")).length).toBe(64);
  expect(hits.join).toBeGreaterThan(0);
  expect(hits.bind).toBe(1);
  expect(await readToken(page, "device_key")).toHaveLength(64);
  expect(await readEventIds(page)).toContain(EVENT_ID);
  expect(await deviceId(page)).toBe(id);
  const after = { join: hits.join, bind: hits.bind };
  await page.reload();
  await passHero(page);
  await expect(page.locator(".hero")).toHaveAttribute("data-person", "Held1");
  await page.waitForTimeout(1500);
  expect(hits.join).toBe(after.join);
  expect(hits.bind).toBe(after.bind);
  expect(await readToken(page, "device_key")).toHaveLength(64);
});

test("a child device without an admin token stays unbound", async ({ page, request }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Wer bist du?" })).toBeVisible();
  const id = await deviceId(page);
  const joined = await request.post("/v1/join", {
    data: { deviceId: id, personId: "Held2" },
    headers: authHeader(familyToken),
  });
  expect(joined.status()).toBe(200);
  await seedDevice(page, "Held2", familyToken, "", null);
  const hits = trackHeal(page);
  await page.reload();
  await passHero(page);
  await expect(page.locator(".hero")).toHaveAttribute("data-person", "Held2");
  await page.waitForTimeout(1500);
  expect(hits.join).toBe(0);
  expect(hits.bind).toBe(0);
  expect(await readToken(page, "device_key")).toBe("");
});

test("a stale admin token is remembered and does not loop", async ({ page, request }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Wer bist du?" })).toBeVisible();
  const id = await deviceId(page);
  const joined = await request.post("/v1/join", {
    data: { deviceId: id, personId: "Held1" },
    headers: authHeader(familyToken),
  });
  expect(joined.status()).toBe(200);
  await seedDevice(page, "Held1", familyToken, "stale-admin-token-32-bytes-long!!", null);
  const hits = trackHeal(page);
  await page.reload();
  await passHero(page);
  await expect(page.locator(".hero")).toHaveAttribute("data-person", "Held1");
  await expect.poll(() => hits.join).toBe(1);
  await page.waitForTimeout(1500);
  expect(hits.join).toBe(1);
  expect(hits.bind).toBe(0);
  await page.reload();
  await passHero(page);
  await expect(page.locator(".hero")).toHaveAttribute("data-person", "Held1");
  await page.waitForTimeout(1500);
  expect(hits.join).toBe(1);
  expect(hits.bind).toBe(0);
  await page.getByTestId("top-menu").click();
  await expect(page.getByTestId("admin-stale-hint")).toContainText("Admin-Recht");
  await page.getByTestId("menu-sync").click();
  await expect(page.getByTestId("sync-status")).toContainText("Admin-Recht");
  await expect(page.getByTestId("sync-status")).not.toHaveText("synchron");
});

function legacyEvent(id: string): { id: string; body: string } {
  const event: GameEvent = {
    id: EVENT_ID,
    personId: "Held1",
    deviceId: id,
    createdAt: "2026-11-27T08:00:00Z",
    localDate: "2026-11-27",
    schemaVersion: 1,
    payload: { type: "ExerciseLogged", exercise: "PUSHUP", amount: 10 },
  };
  return { id: EVENT_ID, body: canonicalEventJson(event) };
}

function trackHeal(page: import("@playwright/test").Page): { join: number; bind: number } {
  const hits = { join: 0, bind: 0 };
  page.on("request", (req) => {
    if (req.method() !== "POST") {
      return;
    }
    const path = new URL(req.url()).pathname;
    if (path === "/v1/join") {
      hits.join += 1;
    }
    if (path === "/v1/admin/device/bind-key") {
      hits.bind += 1;
    }
  });
  return hits;
}

async function seedDevice(
  page: import("@playwright/test").Page,
  person: string,
  family: string,
  admin: string,
  event: { id: string; body: string } | null,
): Promise<void> {
  await page.evaluate(
    async (input) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("califit", 4);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error("idb"));
      });
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(["meta", "tokens", "events"], "readwrite");
        tx.objectStore("meta").put(input.person, "personId");
        tx.objectStore("meta").delete("held1_selfheal");
        tx.objectStore("tokens").put(input.family, "family_token");
        tx.objectStore("tokens").delete("device_key");
        if (input.admin.length > 0) {
          tx.objectStore("tokens").put(input.admin, "admin_token");
        } else {
          tx.objectStore("tokens").delete("admin_token");
        }
        if (input.event) {
          tx.objectStore("events").put(input.event);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error("seed"));
      });
      db.close();
    },
    { person, family, admin, event },
  );
}

async function readToken(page: import("@playwright/test").Page, key: string): Promise<string> {
  return page.evaluate(async (name) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("califit", 4);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("idb"));
    });
    const value = await new Promise<string>((resolve, reject) => {
      const tx = db.transaction("tokens", "readonly");
      const request = tx.objectStore("tokens").get(name);
      request.onsuccess = () => resolve(typeof request.result === "string" ? request.result : "");
      request.onerror = () => reject(request.error ?? new Error("read"));
    });
    db.close();
    return value;
  }, key);
}

async function readEventIds(page: import("@playwright/test").Page): Promise<string[]> {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("califit", 4);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("idb"));
    });
    const ids = await new Promise<string[]>((resolve, reject) => {
      const tx = db.transaction("events", "readonly");
      const request = tx.objectStore("events").getAll();
      request.onsuccess = () => {
        const rows = request.result as { id: string }[];
        resolve(rows.map((row) => row.id));
      };
      request.onerror = () => reject(request.error ?? new Error("read"));
    });
    db.close();
    return ids;
  });
}

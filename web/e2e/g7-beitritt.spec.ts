import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "./pixel8-fixture";
import { passHero } from "./pass-hero";
import { familyToken, resetFamilyDb, serverEventIds, setupUrl } from "./family-helpers";

const SHOTS = "/opt/cursor/artifacts";
const REQUEST_ID = "01REQUEST00000000000000001";

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

test.beforeEach(() => {
  resetFamilyDb();
});

async function shot(page: Page, name: string, height: number): Promise<void> {
  await page.setViewportSize({ width: 412, height });
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

async function blockGoogle(page: Page): Promise<void> {
  await page.route(/accounts\.google\.com/, (route) => route.abort());
}

async function stubGis(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const host = window as unknown as { __gis: { callback: (response: { credential: string }) => void } | null };
    host.__gis = null;
    const id = {
      initialize(config: { callback: (response: { credential: string }) => void }) {
        host.__gis = config;
      },
      renderButton(el: HTMLElement) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = "Über Google anmelden";
        button.setAttribute("data-testid", "google-signin");
        button.addEventListener("click", () => {
          host.__gis?.callback({ credential: "gis-test-credential" });
        });
        el.appendChild(button);
      },
      prompt() {
        return undefined;
      },
    };
    (window as unknown as { google: { accounts: { id: typeof id } } }).google = { accounts: { id } };
  });
}

async function health(page: Page, familyJoin: boolean): Promise<void> {
  await page.route("**/v1/health", async (route) => {
    const fallback = { schemaVersion: 1, minAppVersion: "0.6.1", familyJoin, googleClientId: "test.apps.googleusercontent.com" };
    try {
      const response = await route.fetch();
      const json = (await response.json()) as { familyJoin?: boolean; googleClientId?: string };
      json.familyJoin = familyJoin;
      json.googleClientId = "test.apps.googleusercontent.com";
      await route.fulfill({ json });
    } catch {
      await route.fulfill({ json: fallback }).catch(() => undefined);
    }
  });
}

async function openAsk(page: Page): Promise<void> {
  await blockGoogle(page);
  await stubGis(page);
  await health(page, false);
  await page.route("**/v1/identity/signin", (route) => route.fulfill({ status: 404, json: { code: "not_found" } }));
  await page.goto("/");
  await page.getByTestId("google-signin").click();
  await expect(page.getByTestId("request-screen")).toBeVisible();
}

test("unbekanntes Konto wählt eine Person und wartet auf Held1", async ({ page, request }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.clock.install({ time: new Date("2026-11-29T18:00:00Z") });
  await openAsk(page);
  await expect(page.getByTestId("request-person-Held1")).toHaveCount(0);
  await expect(page.getByTestId("person-Held1")).toHaveCount(0);
  for (const person of ["Held2", "Held3", "Held4"]) {
    await expect(page.getByTestId(`request-person-${person}`)).toBeVisible();
    await expect(page.getByTestId(`request-person-${person}`).locator(".portrait")).toHaveAttribute("data-frame", "who");
  }
  await expect(page.getByTestId("request-send")).toBeDisabled();
  await shot(page, "g7-anfrage-412x915", 915);
  await shot(page, "g7-anfrage-412x892", 892);
  await page.setViewportSize({ width: 412, height: 915 });

  let asked: { deviceId?: string; idToken?: string; deviceKey?: string; personId?: string } | null = null;
  let polls = 0;
  let release = false;
  await page.route("**/v1/identity/request", async (route) => {
    asked = JSON.parse(route.request().postData() ?? "{}") as typeof asked;
    expect(Object.keys(asked ?? {}).sort()).toEqual(["deviceId", "deviceKey", "idToken", "personId"]);
    expect(asked?.idToken).toBe("gis-test-credential");
    expect(asked?.personId).toBe("Held2");
    expect(asked?.deviceKey?.length).toBeGreaterThan(0);
    await route.fulfill({ status: 202, json: { requestId: REQUEST_ID, status: "pending" } });
  });
  await page.route("**/v1/identity/request/**", async (route) => {
    polls += 1;
    const url = new URL(route.request().url());
    expect(url.searchParams.get("deviceId")).toBe(asked?.deviceId ?? "");
    expect(url.searchParams.has("deviceKey")).toBe(false);
    expect(route.request().headers()["x-device-key"]).toBe(asked?.deviceKey ?? "");
    expect(url.searchParams.has("token")).toBe(false);
    if (!release) {
      await route.fulfill({ json: { status: "pending" } });
      return;
    }
    await route.fulfill({ json: { status: "approved", personId: "Held2", sessionToken: familyToken } });
  });

  await page.getByTestId("request-person-Held2").click();
  await expect(page.getByTestId("request-person-Held2")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("request-send").click();
  await expect(page.getByTestId("wait-screen")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Held1 muss dich freigeben" })).toBeVisible();
  expect(await page.locator("body").innerText()).not.toContain("gis-test-credential");
  await shot(page, "g7-warten-412x915", 915);
  await shot(page, "g7-warten-412x892", 892);
  await page.setViewportSize({ width: 412, height: 915 });
  const seen = polls;
  await page.clock.fastForward(5_000);
  await expect.poll(() => polls).toBeGreaterThan(seen);
  await expect(page.getByTestId("wait-screen")).toBeVisible();
  release = true;
  await page.clock.fastForward(5_000);
  await expect(page.getByTestId("hero-screen")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("hero-screen").locator("[data-person='Held2']")).toBeVisible();
  expect(await serverEventIds(request, familyToken)).toEqual([]);
  expect(errors).toEqual([]);
});

test("Abbrechen auf dem Warteschirm legt niemanden an", async ({ page }) => {
  await openAsk(page);
  await page.route("**/v1/identity/request", (route) =>
    route.fulfill({ status: 202, json: { requestId: REQUEST_ID, status: "pending" } }),
  );
  await page.route("**/v1/identity/request/**", (route) => route.fulfill({ json: { status: "pending" } }));
  await page.getByTestId("request-person-Held4").click();
  await page.getByTestId("request-send").click();
  await expect(page.getByTestId("wait-screen")).toBeVisible();
  await page.getByTestId("wait-cancel").click();
  await expect(page.getByTestId("wait-screen")).toHaveCount(0);
  await expect(page.getByTestId("google-signin")).toBeVisible();
  await expect(page.locator(".hero")).toHaveCount(0);
});

test("besetzte Person, zu viele Anfragen, Ablehnung und Ablauf bleiben auf dem Schirm", async ({ page }) => {
  await openAsk(page);
  let mode: "taken" | "many" | "pending" | "declined" | "expired" = "taken";
  await page.route("**/v1/identity/request", (route) => {
    if (mode === "taken") {
      return route.fulfill({ status: 409, json: { code: "person_taken" } });
    }
    if (mode === "many") {
      return route.fulfill({ status: 429, json: { code: "too_many_requests" } });
    }
    return route.fulfill({ status: 202, json: { requestId: REQUEST_ID, status: "pending" } });
  });
  await page.route("**/v1/identity/request/**", (route) => {
    if (mode === "declined" || mode === "expired") {
      return route.fulfill({ json: { status: mode } });
    }
    return route.fulfill({ json: { status: "pending" } });
  });
  await page.getByTestId("request-person-Held2").click();
  await page.getByTestId("request-send").click();
  await expect(page.getByTestId("request-hint")).toHaveText("Diese Person ist schon angemeldet.");
  mode = "many";
  await page.getByTestId("request-person-Held3").click();
  await page.getByTestId("request-send").click();
  await expect(page.getByTestId("request-hint")).toHaveText("Gerade sind zu viele Anfragen offen. Bitte später nochmal.");
  mode = "pending";
  await page.getByTestId("request-send").click();
  await expect(page.getByTestId("wait-screen")).toBeVisible();
  mode = "declined";
  await expect(page.getByTestId("request-hint")).toHaveText("Held1 hat die Anfrage abgelehnt.", { timeout: 10_000 });
  mode = "pending";
  await page.getByTestId("request-send").click();
  await expect(page.getByTestId("wait-screen")).toBeVisible();
  mode = "expired";
  await expect(page.getByTestId("request-hint")).toHaveText("Die Anfrage ist abgelaufen.", { timeout: 10_000 });
});

test("Held1 sieht die Anfragen und teilt keinen Familien-Code", async ({ page }) => {
  await blockGoogle(page);
  await stubGis(page);
  await health(page, false);
  const held2 = "01HELD2REQUEST0000000000001";
  const held3 = "01HELD3REQUEST000000000001";
  let rows = [
    { id: held2, personId: "Held2", displayHint: "Lina", createdAt: "2026-11-29T18:48:00.000Z" },
    { id: held3, personId: "Held3", displayHint: "", createdAt: "2026-11-29T18:48:00.000Z" },
  ];
  let decision: { id?: string; decision?: string } | null = null;
  await page.route("**/v1/admin/requests", (route) => route.fulfill({ json: { requests: rows } }));
  await page.route("**/v1/admin/requests/decide", async (route) => {
    decision = JSON.parse(route.request().postData() ?? "{}") as { id?: string; decision?: string };
    rows = rows.filter((row) => row.id !== decision?.id);
    await route.fulfill({ json: { id: decision.id, status: decision.decision === "approve" ? "approved" : "declined" } });
  });
  await page.goto(setupUrl());
  await passHero(page);
  await expect(page.locator(".hero")).toHaveAttribute("data-person", "Held1", { timeout: 20_000 });
  await page.getByTestId("top-menu").click();
  await expect(page.getByTestId("menu-requests")).toHaveText("Anfragen (2)");
  await expect(page.getByTestId("menu-share")).toHaveCount(0);
  await page.getByTestId("menu-profile").click();
  await expect(page.getByTestId("renew-code")).toHaveCount(0);
  await page.getByTestId("top-menu").click();
  await page.getByTestId("menu-requests").click();
  await expect(page.getByTestId("screen-requests")).toBeVisible();
  await expect(page.getByTestId(`request-sentence-${held2}`)).toHaveText("Lina wird als Held2 angemeldet.");
  await expect(page.getByTestId(`request-sentence-${held3}`)).toHaveText("Wird als Held3 angemeldet.");
  await expect(page.getByTestId(`request-time-${held2}`)).toHaveText("29.11., 19:48");
  await expect(page.getByTestId(`open-request-${held2}`).locator(".portrait")).toHaveAttribute("data-frame", "who");
  const text = await page.locator("body").innerText();
  expect(text).not.toContain("@");
  expect(text).not.toContain("gis-test-credential");
  await shot(page, "g7-anfragen-412x915", 915);
  await shot(page, "g7-anfragen-412x892", 892);
  await page.setViewportSize({ width: 412, height: 915 });
  await page.getByTestId(`request-approve-${held2}`).click();
  await expect.poll(() => decision).toEqual({ id: held2, decision: "approve" });
  await expect(page.getByTestId(`open-request-${held2}`)).toHaveCount(0);
  await page.getByTestId(`request-decline-${held3}`).click();
  await expect.poll(() => decision).toEqual({ id: held3, decision: "decline" });
  await expect(page.getByTestId(`open-request-${held3}`)).toHaveCount(0);
});

test("eine vergebene Person bleibt auf der Liste", async ({ page }) => {
  await blockGoogle(page);
  await stubGis(page);
  await health(page, false);
  const held2 = "01HELD2REQUEST0000000000001";
  await page.route("**/v1/admin/requests", (route) =>
    route.fulfill({
      json: { requests: [{ id: held2, personId: "Held2", displayHint: "Lina", createdAt: "2026-11-29T18:48:00.000Z" }] },
    }),
  );
  await page.route("**/v1/admin/requests/decide", (route) => route.fulfill({ status: 409, json: { code: "person_taken" } }));
  await page.goto(setupUrl());
  await passHero(page);
  await page.getByTestId("top-menu").click();
  await page.getByTestId("menu-requests").click();
  await page.getByTestId(`request-approve-${held2}`).click();
  await expect(page.getByTestId("request-problem")).toHaveText("Diese Person ist schon angemeldet.");
  await expect(page.getByTestId(`open-request-${held2}`)).toBeVisible();
});

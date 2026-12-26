import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "./pixel8-fixture";
import { joinUrl, resetFamilyDb } from "./family-helpers";
import { passHero } from "./pass-hero";

const SHOTS = "/opt/cursor/artifacts";
const CLIENT = "test.apps.googleusercontent.com";
const PORTRAIT = [
  { width: 412, height: 915 },
  { width: 412, height: 892 },
  { width: 360, height: 640 },
] as const;

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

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
        button.style.height = "40px";
        el.appendChild(button);
      },
    };
    (window as unknown as { google: { accounts: { id: typeof id } } }).google = { accounts: { id } };
  });
}

async function health(page: Page, body: { familyJoin: boolean; googleClientId?: string }, delayMs = 0): Promise<void> {
  await page.route("**/v1/health", async (route) => {
    if (delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
    await route.fulfill({ json: { schemaVersion: 1, minAppVersion: "0.8.0", ...body } });
  });
}

test("Erststart mit Client-ID zeigt Google und keine Namen", async ({ page }) => {
  await blockGoogle(page);
  await stubGis(page);
  await health(page, { familyJoin: true, googleClientId: CLIENT });
  await page.goto("/");
  await expect(page.getByTestId("google-signin")).toBeVisible();
  for (const person of ["Held1", "Held2", "Held3", "Held4"]) {
    await expect(page.getByTestId(`person-${person}`)).toHaveCount(0);
  }
  for (const size of PORTRAIT) {
    await page.setViewportSize(size);
    const host = await page.getByTestId("google-button").boundingBox();
    expect(host).not.toBeNull();
    expect(host!.height).toBeGreaterThanOrEqual(48);
    await page.screenshot({ path: `${SHOTS}/p14-erststart-${size.width}x${size.height}.png` });
  }
});

test("während Health aussteht gibt es keine Personenknöpfe", async ({ page }) => {
  await blockGoogle(page);
  await stubGis(page);
  await health(page, { familyJoin: true, googleClientId: CLIENT }, 1800);
  await page.goto("/");
  await expect(page.locator("main")).toHaveAttribute("data-google", "pending");
  await expect(page.getByTestId("person-Held1")).toHaveCount(0);
  await expect(page.getByTestId("google-signin")).toHaveCount(0);
  await expect(page.locator("main")).toHaveAttribute("data-google", "on");
  await expect(page.getByTestId("person-Held2")).toHaveCount(0);
  await expect(page.getByTestId("google-signin")).toBeVisible();
});

test("Health-Fehler am Erststart zeigt Laden und keine Namen", async ({ page }) => {
  await page.route("**/v1/health", (route) => route.abort());
  await page.goto("/");
  await expect(page.getByTestId("load-error")).toBeVisible();
  await expect(page.getByTestId("load-error")).toHaveText("Das Laden hat nicht geklappt.");
  await expect(page.getByTestId("retry")).toBeVisible();
  for (const person of ["Held1", "Held2", "Held3", "Held4"]) {
    await expect(page.getByTestId(`person-${person}`)).toHaveCount(0);
  }
  await page.getByTestId("retry").click();
  await expect(page.getByTestId("load-error")).toBeVisible();
  await expect(page.getByTestId("person-Held1")).toHaveCount(0);
});

test("ohne Client-ID bleiben die Personen wählbar", async ({ page }) => {
  await health(page, { familyJoin: true });
  await page.goto("/");
  await expect(page.locator("main")).toHaveAttribute("data-google", "off");
  await expect(page.getByTestId("person-Held2")).toBeVisible();
  await page.getByTestId("person-Held2").click();
  await expect(page.getByTestId("hero-screen")).toBeVisible();
});

test("Join-Link zeigt die Personen neben Google", async ({ page }) => {
  resetFamilyDb();
  await blockGoogle(page);
  await stubGis(page);
  await health(page, { familyJoin: true, googleClientId: CLIENT });
  await page.goto(joinUrl());
  await expect(page.getByTestId("google-signin")).toBeVisible();
  await expect(page.getByTestId("person-Held2")).toBeVisible();
  await page.getByTestId("person-Held2").click();
  await passHero(page);
  await expect(page.locator(".hero")).toHaveAttribute("data-person", "Held2", { timeout: 20_000 });
});

test("fehlendes GIS nennt nicht das Verknüpfen", async ({ page }) => {
  await blockGoogle(page);
  await health(page, { familyJoin: true, googleClientId: CLIENT });
  await page.goto("/");
  await expect(page.getByTestId("google-button")).toHaveCount(0, { timeout: 8000 });
  await expect(page.getByText("Verknüpfen hat nicht geklappt.")).toHaveCount(0);
  await expect(page.getByTestId("google-hint")).toHaveText("Anmeldung hat nicht geklappt.");
  await expect(page.getByTestId("person-Held1")).toHaveCount(0);
});

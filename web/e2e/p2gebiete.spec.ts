import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { canonicalEventJson } from "../src/engine";
import { goldWin } from "../src/game/hero";
import { missionPreview } from "../src/ui/mission-choice";
import { areaEvent, missionEvent } from "../src/ui/journal";
import { passHero } from "./pass-hero";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";
const HEIGHTS = [915, 892] as const;

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

test("front figure and area map", async ({ page }) => {
  test.setTimeout(120_000);
  for (const height of HEIGHTS) {
    await page.setViewportSize({ width: 412, height });
    await freshWho(page);
    await page.getByTestId("person-Held1").click();
    await passHero(page);
    await page.getByTestId("nav-character").click();
    await expect(page.locator(".hero svg.doll")).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/p2gebiete-figur-412x${height}.png`, animations: "disabled" });
    await page.getByTestId("nav-quests").click();
    await page.screenshot({ path: `${SHOTS}/p2gebiete-start-412x${height}.png`, animations: "disabled" });
    await page.getByTestId("area-open").click();
    await expect(page.getByTestId("area-map")).toBeVisible();
    await expect(page.getByTestId("area-1")).toBeEnabled();
    await expect(page.getByTestId("area-2")).toBeDisabled();
    await expect(page.getByTestId("area-3")).toBeDisabled();
    await expect(page.getByTestId("area-4")).toHaveCount(0);
    await expect(page.getByTestId("area-25")).toHaveCount(0);
    await expect(page.getByTestId("area-soon")).toHaveCount(0);
    const opener = await page.getByTestId("area-open").boundingBox();
    expect(opener?.height ?? 0).toBeGreaterThanOrEqual(88);
    await expect(page.getByTestId("mission-level")).toHaveText("1");
    await artStaysInside(page);
    await page.screenshot({ path: `${SHOTS}/p2gebiete-karte-oben-412x${height}.png`, animations: "disabled" });
    const looked = await areaChoices(page);
    await page.getByTestId("area-1").click();
    await expect(page.getByTestId("area-map")).toHaveCount(0);
    expect(await areaChoices(page)).toEqual(looked);
    await expect(page.getByTestId("mission-list")).toBeVisible();
    await expect(page.getByTestId("mission-pick-1")).toBeEnabled();
    await expect(page.getByTestId("mission-pick-1")).toHaveAttribute("data-status", "next");
    await expect(page.getByTestId("mission-pick-2")).toBeDisabled();
    await expect(page.getByTestId("mission-pick-1")).toContainText(String(goldWin(1)));
    const kinds = missionPreview(1).map((face) => face.kindId);
    const shown = await page.getByTestId("mission-pick-1").locator("[data-kind]").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-kind")));
    expect(shown).toEqual(kinds);
    await expect(page.getByTestId("mission-pick-1").locator("[data-role='leader']")).toHaveCount(1);
    await page.screenshot({ path: `${SHOTS}/p2gebiete-liste-412x${height}.png`, animations: "disabled" });
    await page.getByTestId("mission-pick-back").click();
    await expect(page.getByTestId("area-map")).toBeVisible();
  }
});

test("won missions stay pickable and stage 61 stays hidden", async ({ page }) => {
  test.setTimeout(180_000);
  for (const height of HEIGHTS) {
    await page.setViewportSize({ width: 412, height });
    await page.emulateMedia({ reducedMotion: height === 892 ? "reduce" : "no-preference" });
    await freshWho(page);
    await page.getByTestId("person-Held1").click();
    await passHero(page);
    await seedWins(page, 19, 1);
    await page.getByTestId("nav-quests").click();
    const before = await areaChoices(page);
    await page.getByTestId("mission-minus").click();
    expect(await areaChoices(page)).toEqual(before);
    await page.getByTestId("area-open").click();
    await expect(page.getByTestId("area-2")).toBeDisabled();
    const looked = await areaChoices(page);
    await page.getByTestId("area-1").click();
    expect(await areaChoices(page)).toEqual(looked);
    const next = page.getByTestId("mission-pick-20");
    await next.scrollIntoViewIfNeeded();
    await expect(next).toBeEnabled();
    await expect(next).toHaveAttribute("data-stage", "20");
    await expect(next).toContainText("Boss");
    await expect(next).toContainText(String(goldWin(20)));
    await expect(next.locator("[data-role='boss']")).toHaveCount(1);
    const row = await next.boundingBox();
    const go = await page.getByTestId("mission-go").boundingBox();
    expect(row).not.toBeNull();
    expect(go).not.toBeNull();
    if (row && go) {
      expect(row.y).toBeGreaterThanOrEqual(0);
      expect(row.y + row.height).toBeLessThanOrEqual(go.y + 1);
    }
    await page.screenshot({ path: `${SHOTS}/p2gebiete-liste-ende-412x${height}.png`, animations: "disabled" });

    await seedWins(page, 80, 1);
    await page.getByTestId("nav-quests").click();
    await expect(page.getByTestId("mission-level")).toHaveText("60");
    await expect(page.getByTestId("mission-plus")).toBeDisabled();
    const choices = await areaChoices(page);
    await page.getByTestId("mission-minus").click();
    expect(await areaChoices(page)).toEqual(choices);
    await page.getByTestId("mission-plus").click();
    await expect(page.getByTestId("mission-level")).toHaveText("60");
    await page.getByTestId("mission-go").click();
    await leaveFight(page);
    const after = await areaChoices(page);
    expect(after).toEqual([...choices, 3]);
    await page.getByTestId("mission-go").click();
    await leaveFight(page);
    expect(await areaChoices(page)).toEqual(after);
    await page.getByTestId("area-open").click();
    await expect(page.getByTestId("area-1")).toBeEnabled();
    await expect(page.getByTestId("area-2")).toBeEnabled();
    await expect(page.getByTestId("area-3")).toBeEnabled();
    await expect(page.getByTestId("area-4")).toHaveCount(0);
    await expect(page.getByTestId("area-soon")).toHaveText("Mehr Gebiete kommen");
    const listed = await areaChoices(page);
    await page.getByTestId("area-2").click();
    expect(await areaChoices(page)).toEqual(listed);
    await expect(page.getByTestId("mission-pick-1")).toHaveAttribute("data-stage", "21");
    await expect(page.getByTestId("mission-pick-1")).toBeEnabled();
    await expect(page.getByTestId("mission-pick-1")).toContainText(String(goldWin(21)));
    const coast = missionPreview(21).map((face) => face.kindId);
    const coastShown = await page.getByTestId("mission-pick-1").locator("[data-kind]").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-kind")));
    expect(coastShown).toEqual(coast);
    await expect(page.getByTestId("mission-pick-20")).toHaveAttribute("data-stage", "40");
    await expect(page.getByTestId("mission-pick-20").locator("[data-role='boss']")).toHaveCount(1);
  }
});

async function artStaysInside(page: Page): Promise<void> {
  const spill = await page.locator(".area-card").evaluateAll((cards) =>
    cards.flatMap((card) => {
      const art = card.querySelector(".area-art svg");
      if (!(art instanceof Element)) {
        return [`${card.getAttribute("data-testid")} ohne Bild`];
      }
      const cardBox = card.getBoundingClientRect();
      const artBox = art.getBoundingClientRect();
      const over = {
        top: cardBox.top - artBox.top,
        right: artBox.right - cardBox.right,
        bottom: artBox.bottom - cardBox.bottom,
        left: cardBox.left - artBox.left,
      };
      const outside = Object.entries(over).filter(([, px]) => px > 1);
      if (outside.length === 0) {
        return [];
      }
      return [`${card.getAttribute("data-testid")} ${outside.map(([side, px]) => `${side} ${px.toFixed(1)}`).join(", ")}`];
    }),
  );
  expect(spill, spill.join("; ")).toEqual([]);
}

const DEVICE = "01ADMNADMNADMNADMNADMNADMN";

async function leaveFight(page: Page): Promise<void> {
  await expect(page.getByTestId("mission-stage")).toBeVisible();
  await page.waitForFunction(() => (history.state as { califitMission?: number } | null)?.califitMission === 1);
  await page.goBack();
  await expect(page.getByTestId("mission-go")).toBeVisible();
}

async function seedWins(page: Page, won: number, areaId: number): Promise<void> {
  const rows = [];
  for (let stage = 1; stage <= won; stage += 1) {
    const event = missionEvent({
      personId: "Held1",
      deviceId: DEVICE,
      nowMs: Date.parse("2026-11-01T08:00:00Z") + stage * 1000,
      stage,
      won: true,
      durationS: 40,
      goldDelta: 10,
      keyUsed: false,
    });
    rows.push({ id: event.id, body: canonicalEventJson(event) });
  }
  const area = areaEvent({ personId: "Held1", deviceId: DEVICE, nowMs: Date.parse("2026-11-02T08:00:00Z"), areaId });
  rows.push({ id: area.id, body: canonicalEventJson(area) });
  await page.evaluate((stored) => {
    return new Promise<void>((ok, reject) => {
      const request = indexedDB.open("califit", 4);
      request.onerror = () => reject(request.error ?? new Error("open"));
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction(["events", "meta"], "readwrite");
        tx.objectStore("meta").put("Held1", "personId");
        for (const row of stored) {
          tx.objectStore("events").put(row);
        }
        tx.oncomplete = () => {
          db.close();
          ok();
        };
        tx.onerror = () => reject(tx.error ?? new Error("seed"));
      };
    });
  }, rows);
  await page.reload();
  await passHero(page);
}

async function areaChoices(page: Page): Promise<number[]> {
  return page.evaluate(
    () =>
      new Promise<number[]>((ok, reject) => {
        const request = indexedDB.open("califit", 4);
        request.onerror = () => reject(request.error ?? new Error("open"));
        request.onsuccess = () => {
          const db = request.result;
          const get = db.transaction("events").objectStore("events").getAll();
          get.onerror = () => reject(get.error ?? new Error("read"));
          get.onsuccess = () => {
            db.close();
            const choices: number[] = [];
            for (const row of get.result as { body: string }[]) {
              const event = JSON.parse(row.body) as { type?: string; payload?: { areaId?: number } };
              if (event.type === "IdleAreaChosen" && typeof event.payload?.areaId === "number") {
                choices.push(event.payload.areaId);
              }
            }
            ok(choices);
          };
        };
      }),
  );
}

async function freshWho(page: Page): Promise<void> {
  await page.goto("/");
  await page.evaluate(async () => {
    await new Promise<void>((done) => {
      const request = indexedDB.deleteDatabase("califit");
      request.onsuccess = () => done();
      request.onerror = () => done();
      request.onblocked = () => done();
    });
    localStorage.clear();
  });
  await page.reload();
  await expect(page.getByRole("heading", { name: "Wer bist du?" })).toBeVisible();
}

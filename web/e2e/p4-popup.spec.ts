import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { passHero } from "./pass-hero";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

async function held1(page: Page) {
  await page.goto("/");
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await expect(page.getByTestId("xp-next")).toBeVisible();
}

type Block = {
  slotH: number;
  blockH: number;
  blockTop: number;
  blockBottom: number;
  midDelta: number;
  scroll: number;
  justify: string;
  tileW: number;
  tileH: number;
  iconW: number;
  iconH: number;
  titleH: number;
  titleFs: string;
  closeW: number;
  closeH: number;
  restClient: number;
  restScroll: number;
  names: { text: string | null; scroll: number; client: number; size: string; weight: string }[];
  docOverflow: number;
};

function readLandscape(): {
  names: (string | null)[];
  tilesInCard: boolean;
  scroll: number;
  docOverflow: number;
  cardH: number;
  tilesH: number;
  slotH: number;
  rows: {
    text: string | null;
    w: number;
    h: number;
    iconW: number;
    iconH: number;
    capH: number;
    inTiles: boolean;
    iconInside: boolean;
    capInside: boolean;
    captionFits: boolean;
  }[];
} | null {
  const card = document.querySelector(".capture-layer .stil-modal-card")?.getBoundingClientRect();
  const slot = document.querySelector(".sheet-slot")?.getBoundingClientRect();
  const tiles = document.querySelector(".capture-layer .tiles");
  if (!card || !slot || !(tiles instanceof HTMLElement)) {
    return null;
  }
  const box = tiles.getBoundingClientRect();
  const rows = [...tiles.querySelectorAll(".tile")].map((tile) => {
    const rect = tile.getBoundingClientRect();
    const icon = tile.querySelector("img")?.getBoundingClientRect();
    const caption = tile.querySelector(".tile-caption");
    const cap = caption?.getBoundingClientRect();
    const inside = (inner: DOMRect | undefined, outer: DOMRect) =>
      !!inner && inner.top >= outer.top - 0.5 && inner.bottom <= outer.bottom + 0.5 && inner.left >= outer.left - 0.5 && inner.right <= outer.right + 0.5 && inner.height > 0;
    return {
      text: caption?.textContent ?? null,
      w: rect.width,
      h: rect.height,
      iconW: icon?.width ?? 0,
      iconH: icon?.height ?? 0,
      capH: cap?.height ?? 0,
      inTiles: inside(rect, box),
      iconInside: inside(icon, rect),
      capInside: inside(cap, rect),
      captionFits: caption instanceof HTMLElement && caption.scrollWidth <= caption.clientWidth + 1,
    };
  });
  return {
    names: rows.map((row) => row.text),
    tilesInCard: box.top >= card.top - 0.5 && box.bottom <= card.bottom + 0.5 && box.left >= card.left - 0.5 && box.right <= card.right + 0.5,
    scroll: tiles.scrollHeight - tiles.clientHeight,
    docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    cardH: card.height,
    tilesH: box.height,
    slotH: slot.height,
    rows,
  };
}

function readBlock(): Block | null {
  const slot = document.querySelector(".sheet-slot")?.getBoundingClientRect();
  const modal = document.querySelector(".capture-layer .stil-modal");
  const banner = document.querySelector(".capture-layer .stil-banner")?.getBoundingClientRect();
  const card = document.querySelector(".capture-layer .stil-modal-card")?.getBoundingClientRect();
  const close = document.querySelector(".capture-layer .stil-close")?.getBoundingClientRect();
  const tile = document.querySelector(".capture-layer .tile")?.getBoundingClientRect();
  const icon = document.querySelector(".capture-layer .tile img")?.getBoundingClientRect();
  const title = document.querySelector(".capture-layer .stil-modal-title");
  const rest = document.querySelector(".capture-rest");
  const submit = document.querySelector(".capture-layer .capture-submit");
  if (!slot || !modal || !banner || !card || !close || !tile || !icon || !title || !(rest instanceof HTMLElement)) {
    return null;
  }
  // Der Absende-Knopf liegt seit P16 unter dem Scrollbereich. Die 8 px sind der Abstand der Karte.
  const pinned = submit instanceof HTMLElement ? submit.offsetHeight + 8 : 0;
  const top = Math.min(banner.top, card.top, close.top);
  const bottom = Math.max(banner.bottom, card.bottom, close.bottom);
  return {
    slotH: slot.height,
    blockH: bottom - top,
    blockTop: top - slot.y,
    blockBottom: bottom - slot.y,
    midDelta: (top + bottom) / 2 - (slot.y + slot.height / 2),
    scroll: modal.scrollHeight - modal.clientHeight,
    justify: getComputedStyle(modal).justifyContent,
    tileW: tile.width,
    tileH: tile.height,
    iconW: icon.width,
    iconH: icon.height,
    titleH: title.getBoundingClientRect().height,
    titleFs: getComputedStyle(title).fontSize,
    closeW: close.width,
    closeH: close.height,
    restClient: rest.clientHeight + pinned,
    restScroll: rest.scrollHeight + pinned,
    names: [...document.querySelectorAll(".capture-layer .tile-caption")].map((node) => ({
      text: node.textContent,
      scroll: node.scrollWidth,
      client: node.clientWidth,
      size: getComputedStyle(node).fontSize,
      weight: getComputedStyle(node).fontWeight,
    })),
    docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  };
}

test("Trainings-Popup ohne Übung ist größer und liegt mittig", async ({ page }) => {
  test.setTimeout(90_000);
  await held1(page);
  await page.getByTestId("nav-capture").click();
  await expect(page.locator(".stil-modal-heading")).toHaveText("Was hast du gemacht?");
  await expect(page.locator(".capture-board")).not.toHaveClass(/is-picked/);

  for (const size of [
    { width: 412, height: 915, tileW: 111 },
    { width: 412, height: 892, tileW: 111 },
    { width: 360, height: 640, tileW: 94.5 },
  ] as const) {
    await page.setViewportSize({ width: size.width, height: size.height });
    const measured = await page.evaluate(readBlock);
    expect(measured, `${size.width}x${size.height}`).not.toBeNull();
    if (!measured) {
      return;
    }
    expect(measured.tileW, JSON.stringify(measured)).toBeGreaterThanOrEqual(size.tileW);
    expect(measured.tileH).toBeGreaterThanOrEqual(100);
    expect(measured.tileH).toBeLessThan(101);
    expect(measured.iconW).toBe(64);
    expect(measured.iconH).toBe(64);
    expect(measured.closeW).toBe(64);
    expect(measured.closeH).toBe(64);
    expect(measured.titleH).toBeGreaterThanOrEqual(48);
    expect(measured.titleFs).toBe("18px");
    expect(measured.names.map((name) => name.text)).toEqual(["Liegestütz", "Kniebeuge", "Sit-up", "Plank", "Joggen"]);
    expect(measured.names[0]?.size).toBe("14px");
    expect(measured.names[0]?.weight).toBe("700");
    for (const name of measured.names) {
      expect(name.scroll, name.text ?? "").toBeLessThanOrEqual(name.client + 1);
    }
    expect(measured.scroll).toBe(0);
    expect(measured.docOverflow).toBeLessThanOrEqual(1);
    expect(measured.blockTop).toBeGreaterThanOrEqual(4);
    expect(measured.slotH - measured.blockBottom).toBeGreaterThanOrEqual(4);
    expect(measured.midDelta).toBeLessThanOrEqual(0.5);
    expect(measured.midDelta).toBeGreaterThanOrEqual(-0.06 * measured.slotH - 0.5);
    expect(measured.justify).toBe("center");
    if (size.height >= 892) {
      expect(measured.blockH).toBeGreaterThan(401);
      expect(measured.blockH).toBeLessThan(402.5);
    }
    await page.screenshot({ path: `${SHOTS}/p4-popup-${size.width}x${size.height}.png`, animations: "disabled" });
  }

  for (const size of [
    { width: 915, height: 412, icon: 32 },
    { width: 740, height: 360, icon: 22 },
  ] as const) {
    await page.setViewportSize({ width: size.width, height: size.height });
    const fit = await page.evaluate(readLandscape);
    expect(fit, `${size.width}x${size.height} ${JSON.stringify(fit)}`).not.toBeNull();
    if (!fit) {
      return;
    }
    expect(fit.names).toEqual(["Liegestütz", "Kniebeuge", "Sit-up", "Plank", "Joggen"]);
    expect(fit.tilesInCard, JSON.stringify(fit)).toBe(true);
    expect(fit.scroll, JSON.stringify(fit)).toBe(0);
    expect(fit.docOverflow).toBeLessThanOrEqual(1);
    for (const row of fit.rows) {
      expect(row.inTiles, JSON.stringify(row)).toBe(true);
      expect(row.iconInside, JSON.stringify(row)).toBe(true);
      expect(row.capInside, JSON.stringify(row)).toBe(true);
      expect(row.iconH, JSON.stringify(row)).toBeGreaterThanOrEqual(size.icon);
      expect(row.iconW, JSON.stringify(row)).toBeGreaterThanOrEqual(size.icon);
      expect(row.capH, JSON.stringify(row)).toBeGreaterThanOrEqual(10);
      expect(row.captionFits, row.text ?? "").toBe(true);
    }
    await page.screenshot({ path: `${SHOTS}/p4-popup-${size.width}x${size.height}.png`, animations: "disabled" });
  }
});

test("Übung gewählt und die anderen Modale behalten die Ist-Maße", async ({ page }) => {
  test.setTimeout(90_000);
  await held1(page);
  await page.getByTestId("nav-capture").click();
  await page.getByTestId("tile-PUSHUP").click();
  await expect(page.locator(".capture-board")).toHaveClass(/is-picked/);
  await expect(page.locator(".stil-modal-heading")).toHaveText("Liegestütz");
  const floors = [
    { width: 412, height: 915, rest: 226 },
    { width: 412, height: 892, rest: 226 },
    { width: 360, height: 640, rest: 64 },
  ] as const;
  for (const size of floors) {
    await page.setViewportSize({ width: size.width, height: size.height });
    const measured = await page.evaluate(readBlock);
    expect(measured, JSON.stringify(measured)).not.toBeNull();
    if (!measured) {
      return;
    }
    expect(measured.restClient).toBeGreaterThanOrEqual(size.rest);
    expect(measured.restScroll).toBeGreaterThanOrEqual(226);
    expect(measured.tileH).toBe(76);
    expect(measured.iconW).toBe(48);
    expect(measured.closeW).toBe(56);
    expect(measured.names[0]?.size).toBe("11px");
  }
  await page.setViewportSize({ width: 915, height: 412 });
  const landscape = await page.evaluate(readBlock);
  expect(landscape?.tileH).toBe(76);
  expect(landscape?.closeW).toBe(56);
  expect(landscape?.titleH).toBe(56);
  expect(landscape?.restClient).toBeGreaterThanOrEqual(0);

  await page.setViewportSize({ width: 412, height: 915 });
  await page.getByRole("button", { name: "Schließen" }).click();
  await expect(page.locator(".capture-layer")).toHaveCount(0);

  await page.getByTestId("record-PUSHUP").click();
  await expect(page.locator(".record-layer .stil-close")).toHaveCSS("width", "56px");
  await expect(page.locator(".record-layer .stil-modal")).toHaveCSS("top", "64px");
  await page.locator(".record-layer .stil-close").click();
  await expect(page.locator(".record-layer")).toHaveCount(0);

  await page.getByTestId("stat-shields").click();
  await expect(page.locator(".shield-layer .stil-close")).toHaveCSS("width", "56px");
  await expect(page.locator(".shield-layer .stil-close")).toHaveCSS("height", "56px");
  await page.locator(".shield-layer .stil-close").click();
  await expect(page.locator(".shield-layer")).toHaveCount(0);

  await page.getByTestId("attr-STR").click();
  await expect(page.locator(".werte-layer .stil-close")).toHaveCSS("width", "56px");
  await expect(page.locator(".werte-layer .stil-modal")).toHaveCSS("top", "64px");
  await page.locator(".werte-layer .stil-close").click();
  await expect(page.locator(".werte-layer")).toHaveCount(0);

  await page.goto("/bausteine.html");
  await expect(page.getByRole("button", { name: "Schließen" })).toHaveCSS("width", "56px");
  await expect(page.getByRole("button", { name: "Schließen" })).toHaveCSS("height", "56px");
});

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import type { Page } from "@playwright/test";
import { canonicalEventJson } from "../src/engine";
import { exerciseEvent } from "../src/ui/journal";
import { passHero } from "./pass-hero";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";
const HEIGHTS = [915, 892] as const;

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

test("the fight stands on one ground line with labeled skills", async ({ page }) => {
  test.setTimeout(240_000);
  const measures: Measure[] = [];
  for (const height of HEIGHTS) {
    for (const motion of ["no-preference", "reduce"] as const) {
      await page.setViewportSize({ width: 412, height });
      await page.emulateMedia({ reducedMotion: motion });
      await freshWho(page);
      await page.getByTestId("person-Held1").click();
      await passHero(page);
      await page.getByTestId("nav-quests").click();
      await hooks(page, 1, null);
      await page.evaluate(() => {
        (window as unknown as Record<string, number>).__califitManual = 1;
      });
      await page.getByTestId("mission-go").click();
      await expect(page.getByTestId("mission-stage")).toHaveAttribute("data-phase", "run");
      await expect(page.getByTestId("auto-toggle")).toHaveCount(0);
      await expect(page.getByTestId("skill-3")).toBeDisabled();
      await expect(page.getByTestId("skill-4")).toBeDisabled();
      await expect(page.getByTestId("skill-3")).toHaveAttribute("data-locked", "1");
      await expect(page.getByTestId("skill-4")).toHaveAttribute("data-locked", "1");
      await page.getByTestId("skill-3").click({ force: true });
      await page.getByTestId("skill-4").click({ force: true });
      await expect(page.getByTestId("skill-1")).toBeEnabled();
      await expect(page.getByTestId("skill-2")).toBeEnabled();
      await expect(page.getByTestId("mission-stage")).toHaveAttribute("data-phase", "run");
      await assertLabels(page, 412);
      await expect.poll(async () => foeOnScreen(page), { timeout: 15_000 }).toBe(true);
      const tag = motion === "reduce" ? "-reduced" : "";
      const foeShot = `${SHOTS}/p2fix-gegner1-412x${height}${tag}.png`;
      await page.screenshot({ path: foeShot });
      await assertSky(page, foeShot);
      if (motion === "reduce") {
        await expect(page.locator(".mission-foe.wobble")).toHaveCount(0);
      } else {
        await expect(page.locator(".mission-foe.wobble")).toHaveCount(1);
      }
      await page.screenshot({ path: `${SHOTS}/p2fix-auto-aus-412x${height}${tag}.png` });
      await page.getByTestId("skill-1").click();
      await expect(page.getByTestId("skill-1")).toBeDisabled();
      await expect(page.getByTestId("skill-1").locator(".mission-ring")).toBeVisible();
      await page.screenshot({ path: `${SHOTS}/p2fix-ring-412x${height}${tag}.png` });
      await page.getByTestId("skill-2").click();
      await expect(page.getByTestId("skill-2")).toBeDisabled();
      measures.push({ height, motion, kind: "foe", ...(await footGaps(page)) });

      await page.goBack();
      await expect(page.getByTestId("mission-go")).toBeVisible();
      await page.evaluate(() => {
        delete (window as unknown as Record<string, number>).__califitManual;
      });
      await hooks(page, 12, null);
      await page.getByTestId("mission-go").click();
      await expect.poll(async () => bossOnScreen(page), { timeout: 20_000 }).toBe(true);
      measures.push({ height, motion, kind: "boss", ...(await footGaps(page)) });
      await page.screenshot({ path: `${SHOTS}/p2fix-boss-412x${height}${tag}.png` });
      await expect(page.getByTestId("mission-banner")).toHaveText("GESCHAFFT!", { timeout: 20_000 });
      await page.screenshot({ path: `${SHOTS}/p2fix-sieg-412x${height}${tag}.png`, animations: "disabled" });
    }
  }

  await page.setViewportSize({ width: 360, height: 800 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await freshWho(page);
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await page.getByTestId("nav-quests").click();
  await hooks(page, 1, null);
  await page.getByTestId("mission-go").click();
  await expect(page.getByTestId("mission-stage")).toBeVisible();
  await assertFaces(page, 360);
  await assertLabels(page, 360);

  writeFileSync(`${SHOTS}/p2fix-boden.json`, JSON.stringify(measures, null, 2));
  for (const row of measures) {
    expect(Math.abs(row.shoe)).toBeLessThanOrEqual(4);
    expect(Math.abs(row.body)).toBeLessThanOrEqual(4);
    expect(Math.abs(row.bbox)).toBeLessThanOrEqual(4);
  }
});

test("a fresh person and a trained person both open stage 1", async ({ page }) => {
  test.setTimeout(120_000);
  for (const height of HEIGHTS) {
    await page.setViewportSize({ width: 412, height });
    await freshWho(page);
    await page.getByTestId("person-Held1").click();
    await passHero(page);
    await page.getByTestId("nav-quests").click();
    await expect(page.getByTestId("mission-level")).toHaveText("1");
    await expectFlagsInside(page);
    await page.screenshot({ path: `${SHOTS}/p2fix-a5-frisch-412x${height}.png`, animations: "disabled" });

    await seedDays(page);
    await page.getByTestId("nav-quests").click();
    await expect(page.getByTestId("mission-level")).toHaveText("1");
    await expectFlagsInside(page);
    await page.screenshot({ path: `${SHOTS}/p2fix-a5-training-412x${height}.png`, animations: "disabled" });
  }
});

type Measure = { height: number; motion: string; kind: string; shoe: number; body: number; bbox: number };

async function foeOnScreen(page: Page): Promise<boolean> {
  const box = await page.locator(".mission-foe").boundingBox();
  return box !== null && box.x < 340 && box.x + box.width > 80;
}

async function bossOnScreen(page: Page): Promise<boolean> {
  const boss = page.locator("[data-boss='1']");
  if ((await boss.count()) === 0) {
    return false;
  }
  const box = await boss.boundingBox();
  return box !== null && box.x < 330 && box.x + box.width > 120;
}

async function footGaps(page: Page): Promise<{ shoe: number; body: number; bbox: number }> {
  return page.evaluate(() => {
    const style = document.createElement("style");
    style.textContent = ".mission-runner, .mission-foe { animation: none !important; translate: none !important; rotate: none !important; }";
    document.head.appendChild(style);
    const line = document.querySelector("[data-testid='mission-groundline']");
    const shoe = document.querySelector(".mission-runner .layer-schuhe");
    const body = document.querySelector(".slime-body");
    if (!(line instanceof HTMLElement) || !(shoe instanceof SVGGraphicsElement) || !(body instanceof SVGGraphicsElement)) {
      style.remove();
      return { shoe: 99, body: 99, bbox: 99 };
    }
    const lineY = line.getBoundingClientRect().top;
    const shoeGap = shoe.getBoundingClientRect().bottom - lineY;
    const bodyGap = body.getBoundingClientRect().bottom - lineY;
    const box = body.getBBox();
    const point = new DOMPoint(box.x, box.y + box.height).matrixTransform(body.getScreenCTM() ?? undefined);
    style.remove();
    return { shoe: shoeGap, body: bodyGap, bbox: point.y - lineY };
  });
}

async function assertLabels(page: Page, width: number): Promise<void> {
  const ids = ["label-charge", "label-breath"] as const;
  const boxes = [];
  for (const id of ids) {
    const label = page.getByTestId(id);
    await expect(label).toBeVisible();
    const text = id === "label-charge" ? "Ansturm" : "Heilung";
    await expect(label).toHaveText(text);
    const font = await label.evaluate((node) => {
      const style = getComputedStyle(node);
      return { size: parseFloat(style.fontSize), weight: Number(style.fontWeight) };
    });
    expect(font.size).toBeGreaterThanOrEqual(14);
    expect(font.weight).toBeGreaterThanOrEqual(700);
    const box = await label.boundingBox();
    expect(box).not.toBeNull();
    if (box === null) {
      return;
    }
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width + 0.5);
    boxes.push(box);
  }
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      const a = boxes[i];
      const b = boxes[j];
      const apart = a.x + a.width <= b.x + 0.5 || b.x + b.width <= a.x + 0.5 || a.y + a.height <= b.y + 0.5 || b.y + b.height <= a.y + 0.5;
      expect(apart).toBe(true);
    }
  }
}

async function assertFaces(page: Page, width: number): Promise<void> {
  const faces = page.locator(".mission-skill-face");
  await expect(faces).toHaveCount(4);
  for (const face of await faces.all()) {
    const box = await face.boundingBox();
    expect(box).not.toBeNull();
    if (box === null) {
      return;
    }
    expect(box.width).toBeGreaterThanOrEqual(56);
    expect(box.height).toBeGreaterThanOrEqual(56);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width + 0.5);
  }
}

async function assertSky(page: Page, shot: string): Promise<void> {
  const hillTop = await page.locator(".mission-hills.back").first().evaluate((node) => node.getBoundingClientRect().top);
  expect(hillTop).toBeGreaterThan(40);
  const png = decodePng(readFileSync(shot));
  const view = page.viewportSize();
  const scaleX = png.width / (view?.width ?? 412);
  const scaleY = png.height / (view?.height ?? 915);
  const x = Math.round(24 * scaleX);
  const limit = Math.floor(hillTop * scaleY);
  for (let y = 0; y < limit; y += 1) {
    const index = (y * png.width + x) * 4;
    const red = png.data[index] ?? 0;
    const green = png.data[index + 1] ?? 0;
    const blue = png.data[index + 2] ?? 0;
    const hill = green > red + 25 && green > blue + 25 && green > 140 && red > 70;
    expect(hill, `Grün ${red},${green},${blue} bei ${x},${y}`).toBe(false);
  }
}

function decodePng(buf: Buffer): { width: number; height: number; data: Uint8Array } {
  let offset = 8;
  let width = 0;
  let height = 0;
  let colorType = 0;
  const chunks: Buffer[] = [];
  while (offset < buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.toString("ascii", offset + 4, offset + 8);
    const data = buf.subarray(offset + 8, offset + 8 + length);
    offset += 12 + length;
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      colorType = data[9] ?? 0;
    } else if (type === "IDAT") {
      chunks.push(data);
    } else if (type === "IEND") {
      break;
    }
  }
  const inflated = inflateSync(Buffer.concat(chunks));
  const channels = colorType === 6 ? 4 : 3;
  const stride = width * channels;
  const out = new Uint8Array(width * height * 4);
  let cursor = 0;
  const prior = new Uint8Array(stride);
  const row = new Uint8Array(stride);
  for (let y = 0; y < height; y += 1) {
    const filter = inflated[cursor] ?? 0;
    cursor += 1;
    for (let x = 0; x < stride; x += 1) {
      const raw = inflated[cursor] ?? 0;
      cursor += 1;
      const left = x >= channels ? (row[x - channels] ?? 0) : 0;
      const up = prior[x] ?? 0;
      const upperLeft = x >= channels ? (prior[x - channels] ?? 0) : 0;
      let value = raw;
      if (filter === 1) {
        value = (raw + left) & 255;
      } else if (filter === 2) {
        value = (raw + up) & 255;
      } else if (filter === 3) {
        value = (raw + Math.floor((left + up) / 2)) & 255;
      } else if (filter === 4) {
        value = (raw + paeth(left, up, upperLeft)) & 255;
      }
      row[x] = value;
    }
    prior.set(row);
    for (let x = 0; x < width; x += 1) {
      const source = x * channels;
      const dest = (y * width + x) * 4;
      out[dest] = row[source] ?? 0;
      out[dest + 1] = row[source + 1] ?? 0;
      out[dest + 2] = row[source + 2] ?? 0;
      out[dest + 3] = channels === 4 ? (row[source + 3] ?? 255) : 255;
    }
  }
  return { width, height, data: out };
}

function paeth(left: number, up: number, upperLeft: number): number {
  const estimate = left + up - upperLeft;
  const leftDelta = Math.abs(estimate - left);
  const upDelta = Math.abs(estimate - up);
  const upperLeftDelta = Math.abs(estimate - upperLeft);
  if (leftDelta <= upDelta && leftDelta <= upperLeftDelta) {
    return left;
  }
  if (upDelta <= upperLeftDelta) {
    return up;
  }
  return upperLeft;
}

async function expectFlagsInside(page: Page): Promise<void> {
  const width = page.viewportSize()?.width ?? 412;
  const sleep = await page.getByTestId("mission-flag-sleep").boundingBox();
  const hero = await page.getByTestId("mission-flag-hero").boundingBox();
  expect(sleep).not.toBeNull();
  expect(hero).not.toBeNull();
  if (sleep === null || hero === null) {
    return;
  }
  for (const box of [sleep, hero]) {
    expect(box.x).toBeGreaterThanOrEqual(-0.5);
    expect(box.x + box.width).toBeLessThanOrEqual(width + 0.5);
    expect(box.y).toBeGreaterThanOrEqual(-0.5);
  }
  const apart =
    sleep.x + sleep.width <= hero.x + 0.5 ||
    hero.x + hero.width <= sleep.x + 0.5 ||
    sleep.y + sleep.height <= hero.y + 0.5 ||
    hero.y + hero.height <= sleep.y + 0.5;
  expect(apart).toBe(true);
}

async function seedDays(page: Page): Promise<void> {
  const plan = [
    ["PUSHUP", 40],
    ["SQUAT", 40],
    ["SITUP", 40],
    ["PLANK", 60],
    ["JOG", 600],
  ] as const;
  const rows = ["2026-11-20", "2026-11-21", "2026-11-22"].flatMap((day) =>
    plan.map(([exercise, amount]) => {
      const event = exerciseEvent({
        personId: "Held1",
        deviceId: "01ADMNADMNADMNADMNADMNADMN",
        exercise,
        amount,
        localDate: day,
        nowMs: Date.parse(`${day}T08:00:00Z`) + amount,
      });
      return { id: event.id, body: canonicalEventJson(event) };
    }),
  );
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

async function hooks(page: Page, scale: number, stage: number | null): Promise<void> {
  await page.evaluate(
    ({ nextScale, nextStage }) => {
      const host = window as unknown as Record<string, number | undefined>;
      host.__califitFightScale = nextScale;
      host.__califitFightSeed = 1;
      if (nextStage === null) {
        delete host.__califitStage;
      } else {
        host.__califitStage = nextStage;
      }
    },
    { nextScale: scale, nextStage: stage },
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

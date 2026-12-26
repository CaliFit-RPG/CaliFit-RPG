import type { Page } from "@playwright/test";
import { canonicalEventJson, type GameEvent } from "../src/engine";
import { skillLoadoutEvent, skillUnlockEvent } from "../src/ui/journal";
import { passHero } from "./pass-hero";
import { expect, test } from "./pixel8-fixture";

const PORTRAIT = [
  { width: 412, height: 915 },
  { width: 412, height: 892 },
  { width: 360, height: 640 },
] as const;

const WHO = { personId: "Held1" as const, deviceId: "01ADMNADMNADMNADMNADMNADMN" };

test("a sideways touch swaps two slots and does not scroll", async ({ page }) => {
  test.setTimeout(120_000);
  for (const size of PORTRAIT) {
    await openBoard(page);
    await page.setViewportSize(size);
    const before = await count(page, "SkillLoadoutChosen");
    const scroll = await boardScroll(page);
    await dragSlot(page, 0, 2, 0);
    await expect.poll(() => slotOrder(page)).toEqual(["", "breath", "charge", ""]);
    expect(await count(page, "SkillLoadoutChosen")).toBe(before + 1);
    expect(await boardScroll(page)).toBe(scroll);
    const slots = await lastSlots(page);
    expect(slots).toEqual(["", "breath", "charge", ""]);
  }
});

test("a downward touch scrolls and writes nothing", async ({ page }) => {
  await openBoard(page);
  await page.setViewportSize({ width: 360, height: 640 });
  const before = await count(page, "SkillLoadoutChosen");
  const start = await boardScroll(page);
  const from = await center(page, "skill-slot-0");
  await touchPath(page, [from, { x: from.x, y: from.y + 160 }]);
  expect(await count(page, "SkillLoadoutChosen")).toBe(before);
  expect(await slotOrder(page)).toEqual(["charge", "breath", "", ""]);
  // Chromium's synthetic touch cancels the pointer for a vertical pan but does not
  // move an overflow div. The scroll gesture at the same point is the pan that does.
  if ((await boardScroll(page)) === start) {
    const scrollCdp = await page.context().newCDPSession(page);
    await scrollCdp.send("Input.synthesizeScrollGesture", { x: from.x, y: from.y + 80, yDistance: -140, speed: 500 });
    await scrollCdp.detach();
  }
  expect(await boardScroll(page)).toBeGreaterThan(start);
  expect(await count(page, "SkillLoadoutChosen")).toBe(before);
  expect(await slotOrder(page)).toEqual(["charge", "breath", "", ""]);
});

test("Tipp direkt nach Zug öffnet die Karte", async ({ page }) => {
  await openBoard(page);
  await page.setViewportSize({ width: 412, height: 915 });
  await dragSlot(page, 0, 2, 0);
  await expect.poll(() => slotOrder(page)).toEqual(["", "breath", "charge", ""]);
  // Chromium liefert den Klick nach einem Touch-Zug erst einen Moment später.
  await page.waitForTimeout(1_000);
  const moved = await center(page, "skill-slot-2");
  await page.touchscreen.tap(moved.x, moved.y);
  await expect(page.getByRole("dialog", { name: "Ansturm" })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.setViewportSize({ width: 360, height: 640 });
  const from = await center(page, "skill-slot-1");
  await touchPath(page, [from, { x: from.x, y: from.y + 140 }]);
  await page.waitForTimeout(1_000);
  const again = await center(page, "skill-slot-1");
  await page.touchscreen.tap(again.x, again.y);
  await expect(page.getByRole("dialog", { name: "Heilung" })).toBeVisible();
});

test("a tap opens the card and a short or outside release does not swap", async ({ page }) => {
  await openBoard(page);
  await page.setViewportSize({ width: 412, height: 915 });
  const before = await count(page, "SkillLoadoutChosen");
  const from = await center(page, "skill-slot-0");
  await page.touchscreen.tap(from.x, from.y);
  await expect(page.getByRole("dialog", { name: "Ansturm" })).toBeVisible();
  await page.keyboard.press("Escape");
  expect(await count(page, "SkillLoadoutChosen")).toBe(before);

  await touchPath(page, [from, { x: from.x + 16, y: from.y }]);
  expect(await slotOrder(page)).toEqual(["charge", "breath", "", ""]);
  expect(await count(page, "SkillLoadoutChosen")).toBe(before);
  await expect(page.getByTestId("detail-card")).toHaveCount(0);

  await touchPath(page, [from, { x: from.x + 24, y: from.y }, { x: from.x + 24, y: from.y + 220 }]);
  expect(await slotOrder(page)).toEqual(["charge", "breath", "", ""]);
  expect(await count(page, "SkillLoadoutChosen")).toBe(before);
});

test("arrow keys swap with the neighbour and the edge stays", async ({ page }) => {
  await openBoard(page);
  await page.setViewportSize({ width: 412, height: 915 });
  const slot = page.getByTestId("skill-slot-0");
  await slot.focus();
  await page.keyboard.press("ArrowLeft");
  expect(await slotOrder(page)).toEqual(["charge", "breath", "", ""]);
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => slotOrder(page)).toEqual(["breath", "charge", "", ""]);
  await expect(page.locator(":focus")).toHaveAttribute("aria-label", "Ansturm, Platz 2 von 4");
  await expect(page.locator(".skill-live")).toHaveText("Ansturm, Platz 2");
  expect(await count(page, "SkillLoadoutChosen")).toBe(1);
});

test("reduced motion does not transition the dragged slot", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openBoard(page);
  await page.setViewportSize({ width: 412, height: 915 });
  const from = await center(page, "skill-slot-0");
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: from.x, y: from.y, id: 0 }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: from.x + 36, y: from.y, id: 0 }] });
  const style = await page.getByTestId("skill-slot-0").evaluate((node) => {
    const computed = getComputedStyle(node);
    return {
      transition: computed.transitionDuration,
      animation: computed.animationName,
      running: node.getAnimations().length,
      transform: computed.transform,
    };
  });
  expect(style.transition).toBe("0s");
  expect(style.animation).toBe("none");
  expect(style.running).toBe(0);
  expect(style.transform.includes("matrix")).toBe(true);
  expect(style.transform.includes("1.06")).toBe(false);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
});

test("a reload keeps the order and an empty slot can be the target", async ({ page }) => {
  await openBoard(page);
  await page.setViewportSize({ width: 412, height: 915 });
  await dragSlot(page, 0, 2, 0);
  await expect.poll(() => slotOrder(page)).toEqual(["", "breath", "charge", ""]);
  await page.reload();
  await passHero(page);
  await page.getByTestId("nav-skills").click();
  await expect.poll(() => slotOrder(page)).toEqual(["", "breath", "charge", ""]);

  await openBoard(page, [
    skillUnlockEvent({ ...WHO, nowMs: 1_700_000_000_100, skillId: "wirbel", goldSpent: 500 }),
    skillLoadoutEvent({ ...WHO, nowMs: 1_700_000_000_200, slots: ["charge", "wirbel", null, null] }),
  ]);
  await page.setViewportSize({ width: 412, height: 915 });
  const before = await count(page, "SkillLoadoutChosen");
  await dragSlot(page, 1, 3, 0);
  await expect.poll(() => slotOrder(page)).toEqual(["charge", "", "", "wirbel"]);
  expect(await count(page, "SkillLoadoutChosen")).toBe(before + 1);
});

async function openBoard(page: Page, extra: GameEvent[] = []): Promise<void> {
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
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  if (extra.length > 0) {
    const rows = extra.map((event) => ({ id: event.id, body: canonicalEventJson(event) }));
    await page.evaluate(async (stored) => {
      await new Promise<void>((ok, reject) => {
        const request = indexedDB.open("califit", 4);
        request.onerror = () => reject(request.error ?? new Error("open"));
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction("events", "readwrite");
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
  await page.getByTestId("nav-skills").click();
  await expect(page.getByTestId("skill-board")).toBeVisible();
}

async function dragSlot(page: Page, fromIndex: number, toIndex: number, dy: number): Promise<void> {
  const from = await center(page, `skill-slot-${fromIndex}`);
  const to = await center(page, `skill-slot-${toIndex}`);
  await touchPath(page, [from, { x: to.x, y: to.y + dy }]);
}

async function center(page: Page, testId: string): Promise<{ x: number; y: number }> {
  const box = await page.getByTestId(testId).boundingBox();
  expect(box).toBeTruthy();
  return { x: (box?.x ?? 0) + (box?.width ?? 0) / 2, y: (box?.y ?? 0) + (box?.height ?? 0) / 2 };
}

async function touchPath(page: Page, points: { x: number; y: number }[]): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const first = points[0];
  if (first === undefined) {
    return;
  }
  const finger = (x: number, y: number) => ({ x, y, id: 0, radiusX: 1, radiusY: 1, force: 1 });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [finger(first.x, first.y)] });
  await page.waitForTimeout(32);
  for (let index = 1; index < points.length; index += 1) {
    const point = points[index];
    if (point === undefined) {
      continue;
    }
    const previous = points[index - 1] ?? first;
    const steps = 8;
    for (let step = 1; step <= steps; step += 1) {
      const x = previous.x + ((point.x - previous.x) * step) / steps;
      const y = previous.y + ((point.y - previous.y) * step) / steps;
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [finger(x, y)] });
      await page.waitForTimeout(16);
    }
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

async function slotOrder(page: Page): Promise<string[]> {
  return page.locator(".skill-place").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-skill") ?? ""));
}

async function boardScroll(page: Page): Promise<number> {
  return page.locator(".skill-board").evaluate((node) => node.scrollTop);
}

async function count(page: Page, type: string): Promise<number> {
  return page.evaluate((needle) => {
    return new Promise<number>((ok, reject) => {
      const request = indexedDB.open("califit", 4);
      request.onerror = () => reject(request.error ?? new Error("open"));
      request.onsuccess = () => {
        const db = request.result;
        const all = db.transaction("events", "readonly").objectStore("events").getAll();
        all.onsuccess = () => {
          const rows = all.result as { body: string }[];
          db.close();
          ok(rows.filter((row) => row.body.includes(`"${needle}"`)).length);
        };
      };
    });
  }, type);
}

async function lastSlots(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    return new Promise<string[]>((ok, reject) => {
      const request = indexedDB.open("califit", 4);
      request.onerror = () => reject(request.error ?? new Error("open"));
      request.onsuccess = () => {
        const db = request.result;
        const all = db.transaction("events", "readonly").objectStore("events").getAll();
        all.onsuccess = () => {
          const rows = all.result as { body: string }[];
          db.close();
          const hit = [...rows].reverse().find((row) => row.body.includes("SkillLoadoutChosen"));
          const slots = hit === undefined ? [] : ((JSON.parse(hit.body) as { payload?: { slots?: string[] } }).payload?.slots ?? []);
          ok(slots.map((slot) => slot ?? ""));
        };
      };
    });
  });
}

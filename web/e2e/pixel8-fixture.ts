import { test as base, devices, type BrowserContextOptions } from "@playwright/test";

/** Zielgerät: Pixel 8 (412×915, DPR 2,625), CPU 2× über CDP. */
export const pixel8Context: BrowserContextOptions = {
  ...(devices["Pixel 8"] ?? devices["Pixel 7"]),
  viewport: { width: 412, height: 915 },
  deviceScaleFactor: 2.625,
  isMobile: true,
  hasTouch: true,
};

const verifyMode = !!process.env.PLAYWRIGHT_VERIFY;

export const test = verifyMode
  ? base
  : base.extend({
      context: async ({ browser }, use) => {
        const context = await browser.newContext(pixel8Context);
        await use(context);
        await context.close();
      },
      page: async ({ page }, use) => {
        const cdp = await page.context().newCDPSession(page);
        await cdp.send("Emulation.setCPUThrottlingRate", { rate: 2 });
        await use(page);
      },
    });

export { expect } from "@playwright/test";
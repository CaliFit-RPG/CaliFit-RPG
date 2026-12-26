import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { defineConfig } from "@playwright/test";
import { pixel8Context } from "./e2e/pixel8-fixture";

const PORT = 8794;
const PROD_PORT = 8797;
const verifyMode = !!process.env.PLAYWRIGHT_VERIFY;
const verifyViewport = process.env.VERIFY_VIEWPORT ?? "pixel10";
const verifySuite = process.env.VERIFY_SUITE ?? "full";
const layoutOnly = verifyMode && verifySuite === "layout";
const externalServer = !!process.env.VERIFY_EXTERNAL_SERVER;
const localOnly =
  process.env.BASE_URL === undefined ||
  process.env.BASE_URL.includes("127.0.0.1") ||
  process.env.BASE_URL.includes("localhost");

const pixel10Viewport = {
  viewport: { width: 412, height: 915 },
  deviceScaleFactor: 2.625,
  isMobile: true,
  hasTouch: true,
};

const pixel8Viewport = {
  viewport: { width: 412, height: 892 },
  deviceScaleFactor: 2.625,
  isMobile: true,
  hasTouch: true,
};
const contract = JSON.parse(readFileSync(new URL("../relay-worker/contract/cases.json", import.meta.url), "utf8")) as {
  fixtures: { adminToken: string; familyToken: string };
};
const familyHash = createHash("sha256").update(contract.fixtures.familyToken).digest("hex");
const vars = `--var ADMIN_TOKEN:${contract.fixtures.adminToken} --var FAMILY_TOKEN_HASH:${familyHash} --var TRACE_BATCH:1`;

const verifyUse =
  verifyViewport === "pixel8"
    ? { baseURL: `http://127.0.0.1:${PORT}`, trace: "off", screenshot: "only-on-failure", ...pixel8Viewport }
  : { baseURL: `http://127.0.0.1:${PORT}`, trace: "off", screenshot: "only-on-failure", ...pixel10Viewport };

const devServer = {
  command: `npm --prefix ../web run build:probe && npx wrangler dev --port ${PORT} --local --ip 127.0.0.1 --live-reload=false --persist-to .wrangler/e2e --assets ../web/dist-probe ${vars}`,
  cwd: "../relay-worker",
  url: `http://127.0.0.1:${PORT}/`,
  reuseExistingServer: verifyMode || !process.env.CI,
  timeout: 120_000,
  env: { WRANGLER_SEND_METRICS: "false" },
};

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: layoutOnly,
  workers: layoutOnly ? 2 : 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  outputDir: verifyMode ? "../verify-artifacts/playwright-results" : "test-results",
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  projects: verifyMode
    ? [
        {
          name: "verify",
          testMatch: layoutOnly ? "**/verify-layout-pixel8.spec.ts" : undefined,
          testIgnore: layoutOnly
            ? undefined
            : ["**/prod-smoke.spec.ts", "**/remote-family.spec.ts", "**/verify-layout-pixel8.spec.ts"],
          use: verifyUse,
        },
      ]
    : [
        { name: "app", testIgnore: ["**/prod-smoke.spec.ts", "**/remote-family.spec.ts"] },
        { name: "prod", testMatch: "**/prod-smoke.spec.ts", use: { baseURL: `http://127.0.0.1:${PROD_PORT}` } },
        {
          name: "remote-family",
          testMatch: "**/remote-family.spec.ts",
          use: {
            baseURL: process.env.BASE_URL ?? `http://127.0.0.1:${PORT}`,
            trace: "off",
            screenshot: "off",
            video: "off",
            ...pixel8Context,
          },
        },
      ],
  ...(verifyMode
    ? {}
    : {
        use: {
          baseURL: `http://127.0.0.1:${PORT}`,
          trace: "on-first-retry",
          screenshot: "only-on-failure",
          ...pixel8Context,
        },
      }),
  webServer: localOnly && !externalServer
    ? verifyMode
      ? [devServer]
      : [
          devServer,
          {
            command: `npm --prefix ../web run build && npx wrangler dev --port ${PROD_PORT} --local --ip 127.0.0.1 --live-reload=false --persist-to .wrangler/e2e-prod --assets ../web/dist ${vars}`,
            cwd: "../relay-worker",
            url: `http://127.0.0.1:${PROD_PORT}/`,
            reuseExistingServer: !process.env.CI,
            timeout: 120_000,
            env: { WRANGLER_SEND_METRICS: "false" },
          },
        ]
    : undefined,
});
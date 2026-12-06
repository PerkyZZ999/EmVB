import type { PlaywrightTestConfig } from "@playwright/test";

// A-09: use the system Chromium instead of downloading Playwright's browsers.
const executablePath = process.env["EMVB_CHROMIUM"] ?? "/usr/bin/chromium";

// Astro 7 auto-backgrounds `astro dev` when an AI agent runs it (am-i-vibing), so the webServer
// process exits immediately ("Process from config.webServer exited early"). Astro's own
// ASTRO_DEV_BACKGROUND opt-out keeps the dev servers in the foreground where Playwright manages them.
const foregroundDevEnv = {
  ...Object.fromEntries(
    Object.entries(process.env).filter((e): e is [string, string] => e[1] !== undefined),
  ),
  ASTRO_DEV_BACKGROUND: "1",
};

/** Optional shorter action timeout used ONLY on warm mutated seeded-bug attempts (falls back cold at full 60 s). */
const seedActionTimeout = Number(process.env["EMVB_SEED_ACTION_TIMEOUT"] ?? 0);

/** Run settings both suites share: one worker, no retries, system Chromium. */
export const baseConfig = {
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env["CI"]),
  retries: 0,
  reporter: [["list"]],
  timeout: seedActionTimeout > 0 ? Math.max(25_000, seedActionTimeout + 10_000) : 60_000,
  expect: { timeout: 10_000 },
  use: {
    launchOptions: { executablePath },
    trace: "retain-on-failure",
    ...(seedActionTimeout > 0
      ? { actionTimeout: seedActionTimeout, navigationTimeout: seedActionTimeout }
      : {}),
  },
} satisfies PlaywrightTestConfig;

/**
 * A demo server Playwright starts on its own data (W-1035) and waits on at the site root. It
 * reuses a server already on the port only when asked (`EMVB_REUSE_SERVER=1`: the seeded-bug
 * runner's warm lanes, which name their data folder); a developer's own demo has their data.
 */
export const server = (command: string, port: number, timeout: number, data: string) => ({
  command,
  // The site root, not an EmVB route, so a broken plugin fails tests instead of server startup.
  url: `http://127.0.0.1:${port}/`,
  reuseExistingServer: process.env["EMVB_REUSE_SERVER"] === "1",
  timeout,
  stdout: "ignore" as const,
  stderr: "pipe" as const,
  env: { ...foregroundDevEnv, EMVB_DEMO_DATA: data },
});

/**
 * W-1168/W-1169: the race and fault specs run at night (`verify:nightly`), W-1173's pairwise
 * matrix and W-1185's ecosystem fixtures (sites.e2e.ts) weekly, or any of them with
 * EMVB_E2E_NIGHTLY=1; the day-to-day suite leaves them out.
 */
export const nightlySpecs: RegExp[] =
  process.env["EMVB_E2E_NIGHTLY"] === "1" ? [] : [/(^|[/\\])(races|faults|matrix|sites)\.e2e\.ts$/];

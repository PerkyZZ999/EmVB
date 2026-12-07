import { defineConfig, devices, type Project } from "@playwright/test";
import { readFileSync } from "node:fs";
import devConfig from "./playwright.config.ts";
import prodConfig from "./playwright.prod.config.ts";
import { nightlySpecs } from "./playwright.shared.ts";

/**
 * W-1172: the e2e specs in Firefox, WebKit and Playwright's own Chromium, plus touch phones.
 *
 *   bun run e2e:browsers [files] [--project=node-firefox]       dev servers (`*.e2e.ts`)
 *   bun run e2e:browsers:prod [--project=node-public-webkit]     production builds (`*.prod.ts`)
 *
 * The demos, the setup (sign-in, on the system Chromium) and the test runner stay on the host, as
 * in the two base configs this one extends; only the browsers run in the official Playwright
 * image (`mcr.microsoft.com/playwright`, its tag the installed @playwright/test version), through
 * Playwright's `run-server`. Playwright needs its own patched Firefox and WebKit builds, and their
 * system libraries exist for Ubuntu only, not for this Arch host. The container sits on an
 * internal Podman network (no route out); the browsers reach the host's demos because
 * `exposeNetwork: "<loopback>"` tunnels their 127.0.0.1 requests back through the test runner.
 *
 * `EMVB_BROWSERS_LOCAL=1` launches the engines on this machine instead (CI, after
 * `playwright install --with-deps firefox webkit chromium`). There is no Microsoft Edge on Linux
 * in the image: `chromium` is the Chromium-engine stand-in for Edge, not Edge itself. Real Safari
 * and real iOS/Android devices are not covered: WebKit and the touch projects are emulation.
 */

// The image and the mounted playwright-core must be the installed @playwright/test's version.
const VERSION = (
  JSON.parse(readFileSync("package.json", "utf8")) as { devDependencies: Record<string, string> }
).devDependencies["@playwright/test"];
const IMAGE = `mcr.microsoft.com/playwright:v${VERSION}-noble`;
const serverPort = Number(process.env["EMVB_PW_SERVER_PORT"] ?? 3555);
const local = process.env["EMVB_BROWSERS_LOCAL"] === "1";
const prod = process.env["EMVB_BROWSERS_BASE"] === "prod";
const base = prod ? prodConfig : devConfig;

/** Engine projects: each base project (not the sign-in setup) once per engine. */
const ENGINES = {
  firefox: devices["Desktop Firefox"],
  webkit: devices["Desktop Safari"],
  chromium: devices["Desktop Chrome"],
} as const;

/** Touch phones with mobile emulation where the engine has it (Firefox has no `isMobile`). */
const PHONES = {
  "webkit-iphone": devices["iPhone 15"],
  "chromium-pixel": devices["Pixel 7"],
  "firefox-phone": {
    ...devices["Desktop Firefox"],
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  },
} as const;

const connect = (browserName: string) =>
  local
    ? {}
    : {
        connectOptions: {
          wsEndpoint: `ws://127.0.0.1:${serverPort}/`,
          exposeNetwork: "<loopback>",
          // The first launch of each engine in a fresh container takes a few seconds.
          timeout: 60_000,
        },
        browserName,
      };

const baseProjects = base.projects ?? [];
const setups = baseProjects.filter((p) => p.name?.endsWith("-setup"));
const tests = baseProjects.filter((p) => !p.name?.endsWith("-setup"));

/**
 * What the container's engines can't run, with why: limits of these builds in a GPU-less
 * container, not EmVB defects (each was checked on the engine itself; see CONTRIBUTING).
 */
const ENGINE_LIMITS: Record<string, Pick<Project, "testIgnore" | "grepInvert">> = {
  // Firefox here has no WebGL 2 at all (its software GL is blocklisted); the image editor renders
  // with WebGL 2 only. WebKitGTK has none inside a worker, so the editor renders on the main
  // thread there (W1172-2).
  firefox: {
    // The image editor's own specs, and W-745's nested editor: "Couldn't open the picture" here.
    // A project's testIgnore replaces the config's, so the nightly specs stay ignored here too.
    testIgnore: [/(image-editor\.prod|image-save-recovery\.e2e)\.ts$/, ...nightlySpecs],
    // Playwright's Firefox content process crashes ("Page crashed") while axe-core scans the
    // open UIkit modal; WebKit and Chromium pass it. The same crash, every run, after axe's
    // label-title-only rule or Playwright's own label lookup reads a Kumo field, or a screenshot
    // follows them (bisected 2026-12-07: no prefs, memory or a11y-service setting avoids it).
    grepInvert: new RegExp(
      [
        "W-1144: UIkit's Modal opens",
        "W-745: picking an image and closing the nested image editor",
        "W-1074: WordPress block markup becomes a page",
        "W-963: a published page exports as HTML",
        "W-963: published pages copy into a collection",
        "W-945: an Elementor template becomes a page",
        "W-1091 \\(#27\\): an Elementor form says it needs connecting",
        "W-734: bound color saves retain focus",
      ].join("|"),
    ),
  },
  webkit: {
    // W-1169's lost-answer specs pass the first upload through route.fetch(); Playwright's WebKit
    // drops the File part of an intercepted multipart body (505 bytes sent, a 0-byte item stored),
    // so the stored copy can't match the retry's real one. Chromium keeps the bytes and passes.
    grepInvert: /W-1169: Retry after a (lost|stored) answer reuses the copy/,
  },
};

const variant = (p: Project, suffix: string, device: (typeof PHONES)[keyof typeof PHONES]) => {
  const { defaultBrowserType, ...use } = device;
  return {
    ...p,
    ...ENGINE_LIMITS[defaultBrowserType],
    name: `${p.name}-${suffix}`,
    use: {
      ...p.use,
      ...use,
      launchOptions: {},
      // The container runs in UTC; the specs (on the host) compute local times in the host's zone.
      timezoneId: Intl.DateTimeFormat().resolvedOptions().timeZone,
      browserName: defaultBrowserType,
      ...connect(defaultBrowserType),
    },
  } satisfies Project;
};

/**
 * The browsers' container: on the internal network, memory-capped, removed when Playwright stops
 * it. `--init` passes the stop signal on to run-server. The host's playwright-core (same version
 * as the image, see VERSION) is mounted read-only, so nothing is downloaded at run time.
 */
const container = {
  command: [
    `mkdir -p test-results;`,
    `podman network exists emvb-browsers || podman network create --internal emvb-browsers >/dev/null;`,
    `exec podman run --rm --init --name emvb-browsers-${serverPort} --network emvb-browsers`,
    `-p 127.0.0.1:${serverPort}:${serverPort} --memory 8g --memory-swap 8g --shm-size 1g --ipc=private`,
    `-v "$PWD/node_modules/.bun/playwright-core@${VERSION}/node_modules/playwright-core:/pw:ro"`,
    // Specs open files they wrote (an HTML export) by their host path: same path, read-only.
    `-v "$PWD/test-results:$PWD/test-results:ro"`,
    `${IMAGE} node /pw/cli.js run-server --port ${serverPort} --host 0.0.0.0`,
  ].join(" "),
  url: `http://127.0.0.1:${serverPort}/`,
  reuseExistingServer: process.env["EMVB_PW_SERVER_REUSE"] === "1",
  timeout: 120_000,
  stdout: "ignore" as const,
  stderr: "pipe" as const,
  gracefulShutdown: { signal: "SIGTERM" as const, timeout: 10_000 },
};

const baseServers = base.webServer ? [base.webServer].flat() : [];

export default defineConfig({
  ...base,
  // Out of the base configs' folders, so a browsers run never clears a Chromium run's results.
  outputDir: "test-results/browsers",
  globalTeardown: [base.globalTeardown, "./e2e/support/browsers-teardown.ts"]
    .flat()
    .filter((file): file is string => typeof file === "string"),
  projects: [
    ...setups,
    ...tests.flatMap((p) =>
      Object.entries(ENGINES).map(([engine, device]) => variant(p, engine, device)),
    ),
    ...tests.flatMap((p) =>
      // Phones run the tests tagged @touch only; the desktop engines run everything.
      Object.entries(PHONES).map(([phone, device]) =>
        Object.assign(variant(p, phone, device), { grep: /@touch/ }),
      ),
    ),
  ],
  webServer: local ? baseServers : [container, ...baseServers],
});

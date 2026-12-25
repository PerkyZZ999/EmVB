import { defineConfig } from "@playwright/test";
import { authFile, platformDataDir, pruneStaleRuns } from "./e2e/support/demo-data.ts";
import { baseConfig, server } from "./playwright.shared.ts";

// W-1035: this run's own demo data, shared by each platform's dev and production servers.
platformDataDir("node");
pruneStaleRuns();

// The dev server creates the sign-in session. The production server handles both authoring and
// reads after sign-in, so separate workerd processes do not contend for the same local D1 file.
// W-986: the seeded-bug runner's e2e lanes each use their own ports, as in playwright.config.ts.
const port = (name: string, fallback: number) => Number(process.env[name] ?? fallback);
const platforms = [
  {
    name: "node",
    script: "demo:node",
    dir: "demos/node",
    dev: port("EMVB_E2E_NODE_PORT", 4411),
    prod: port("EMVB_E2E_NODE_PROD_PORT", 4421),
    defaults: [4411, 4421],
  },
  {
    name: "cloudflare",
    script: "demo:cf",
    dir: "demos/cloudflare",
    dev: port("EMVB_E2E_CF_PORT", 4412),
    prod: port("EMVB_E2E_CF_PROD_PORT", 4422),
    defaults: [4412, 4422],
  },
] as const;

type Platform = (typeof platforms)[number];
const custom = (p: Platform) => p.dev !== p.defaults[0] || p.prod !== p.defaults[1];
const devCommand = (p: Platform) =>
  custom(p)
    ? `bun run --cwd ${p.dir} astro dev --host 127.0.0.1 --port ${p.dev} --ignore-lock`
    : `bun run ${p.script}`;
/**
 * The node build bakes the run's database path in (its config reads EMVB_DEMO_DATA at build time);
 * The Cloudflare one reads EMVB_DEMO_DATA when `astro preview` starts, to find the dev server's local
 * D1 and R2. ASTRO_PREVIEW_BACKGROUND=1 keeps it in the foreground under a coding agent.
 */
const prodCommand = (p: Platform) => {
  if (!custom(p)) return `bun run ${p.script}:prod`;
  return p.name === "node"
    ? `cd ${p.dir} && HOST=127.0.0.1 PORT=${p.prod} bun ./dist/server/entry.mjs`
    : `cd ${p.dir} && ASTRO_PREVIEW_BACKGROUND=1 bunx astro preview --host 127.0.0.1 --port ${p.prod}`;
};

/**
 * W-986: `--project=node-public` (as the seeded-bug runner passes it) builds and starts only the
 * Node demo's servers; a run without --project starts both platforms' servers, as before.
 */
const requested = new Set(
  process.argv.flatMap((arg, i) =>
    arg.startsWith("--project=")
      ? [arg.slice("--project=".length)]
      : arg === "--project" && process.argv[i + 1]
        ? [process.argv[i + 1] as string]
        : [],
  ),
);
// The platform is the name's first part: node-setup, node-public, node-public-webkit (W-1172).
const servers = platforms.filter(
  (p) => requested.size === 0 || [...requested].some((name) => name.split("-")[0] === p.name),
);

export default defineConfig({
  ...baseConfig,
  testDir: "./e2e",
  globalTeardown: "./e2e/support/demo-data.ts",
  projects: platforms.flatMap(({ name, dev, prod }) => [
    {
      name: `${name}-setup`,
      testMatch: /auth\.setup\.ts$/,
      use: { baseURL: `http://127.0.0.1:${dev}` },
      metadata: { stopDevAfterAuth: true },
    },
    {
      name: `${name}-public`,
      testMatch: /.*\.prod\.ts$/,
      dependencies: [`${name}-setup`],
      use: { baseURL: `http://127.0.0.1:${prod}` },
      metadata: { auth: authFile(name) },
    },
  ]),
  // Playwright starts these in order. The builds come first: an `astro build` running next to a
  // warm `astro dev` in the same project left the dev admin unable to hydrate (VALIDATION W-011).
  webServer: [
    ...servers.map((p) =>
      server(
        `bun run ${p.script}:build && ${prodCommand(p)}`,
        p.prod,
        300_000,
        platformDataDir(p.name),
      ),
    ),
    ...servers.map((p) =>
      Object.assign(
        server(
          `bun e2e/support/prod-auth.ts ${devCommand(p)}`,
          p.dev,
          180_000,
          platformDataDir(p.name),
        ),
        {
          reuseExistingServer: false,
          gracefulShutdown: { signal: "SIGTERM" as const, timeout: 5_000 },
        },
      ),
    ),
  ],
});

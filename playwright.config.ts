import { defineConfig } from "@playwright/test";
import { authFile, platformDataDir, pruneStaleRuns } from "./e2e/support/demo-data.ts";
import { baseConfig, nightlySpecs, server } from "./playwright.shared.ts";

// W-1035: this run's own demo data; leftovers of interrupted runs go first.
platformDataDir("node");
pruneStaleRuns();

/**
 * W-985: the seeded-bug runner's parallel e2e lanes each use their own demo port. W-1096: so do
 * e2e:full's parallel runs, several in one demo folder: Astro 7.4 allows one dev server per folder
 * unless it is started with --ignore-lock (which also leaves `astro dev stop` to the usual one).
 */
const nodePort = Number(process.env["EMVB_E2E_NODE_PORT"] ?? 4411);
const cfPort = Number(process.env["EMVB_E2E_CF_PORT"] ?? 4412);
const allPlatforms = [
  {
    name: "node",
    port: nodePort,
    command:
      nodePort === 4411
        ? "bun run demo:node"
        : `bun run --cwd demos/node astro dev --host 127.0.0.1 --port ${nodePort} --ignore-lock`,
  },
  {
    name: "cloudflare",
    port: cfPort,
    command:
      cfPort === 4412
        ? "bun run demo:cf"
        : `bun run --cwd demos/cloudflare astro dev --host 127.0.0.1 --port ${cfPort} --ignore-lock`,
  },
] as const;

/**
 * `EMVB_E2E_PLATFORM=node` (or `cloudflare`) runs one platform and starts only its demo server,
 * so `bun run e2e:full` can run both side by side, each with its own server and data.
 */
const only = process.env["EMVB_E2E_PLATFORM"];

/**
 * W-960: `--project=node` (as the seeded-bug runner and single-spec runs pass it) starts only the
 * node demo server, not both; a run without --project starts both.
 */
function requestedPlatforms(argv: readonly string[]): Set<string> | undefined {
  const names: string[] = [];
  argv.forEach((arg, i) => {
    if (arg.startsWith("--project=")) names.push(arg.slice("--project=".length));
    else if (arg === "--project" && argv[i + 1]) names.push(argv[i + 1] as string);
  });
  if (names.length === 0) return undefined;
  // The platform is the name's first part: node, node-setup, node-firefox (W-1172).
  return new Set(names.map((name) => name.split("-")[0] as string));
}
const requested = requestedPlatforms(process.argv);
const platforms = allPlatforms.filter((p) => !only || p.name === only);
// Only the servers: workers re-read this file without the CLI flags, so the projects stay the same.
const servers = platforms.filter((p) => !requested || requested.has(p.name));

export default defineConfig({
  ...baseConfig,
  testDir: "./e2e",
  testMatch: /.*\.e2e\.ts$/,
  testIgnore: nightlySpecs,
  globalTeardown: "./e2e/support/demo-data.ts",
  projects: platforms.flatMap(({ name, port }) => [
    {
      name: `${name}-setup`,
      testMatch: /auth\.setup\.ts$/,
      use: { baseURL: `http://127.0.0.1:${port}` },
    },
    {
      name,
      dependencies: [`${name}-setup`],
      use: { baseURL: `http://127.0.0.1:${port}`, storageState: authFile(name) },
    },
  ]),
  webServer: servers.map(({ name, port, command }) =>
    server(command, port, 180_000, platformDataDir(name)),
  ),
});

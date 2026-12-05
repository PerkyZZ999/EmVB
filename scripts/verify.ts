/**
 * W-1096: one command for every gate, run side by side within a memory budget.
 *
 *   bun run verify            day to day: everything `bun run check` runs, the whole e2e suite on
 *                             both demos, and the seeded bugs of files changed since main
 *   bun run verify:release    a release: the same, with the seeded bugs changed since the last
 *                             release, plus e2e:prod, pack:smoke and the release tarballs, the stock
 *                             EmDash install smoke and the box round
 *
 *   bun run verify --profile pr|quality|nightly|weekly|battle   (W-1160; scripts verify:quality,
 *                             verify:nightly, verify:weekly, verify:battle)
 *     pr       today's verify plus the generative tests (properties, models, fuzzing) at 100 runs
 *     quality  only the generative tests, at 100 runs
 *     nightly  today's verify plus the generative tests at 10,000 runs, seeded from the date
 *     weekly   one part of the weekly jobs (--part n, default by weekday, Monday part 1); each
 *              part fits one 03:00–05:00 night
 *     battle   verify:release plus every profile's jobs (all weekly parts)
 *   With no profile, verify and verify:release run exactly the jobs they ran before W-1160.
 *
 *   Options: --since <ref> (seeds changed since; default main's merge-base, or the last release)
 *            --all-seeds   (the whole manifest)        --logs <dir>  (default .verify/<time>)
 *            --budget <GB> (memory for all jobs, 24)   --cpu <n>     (cores to fill, all)
 *            --only a,b / --skip a,b (job names)       --dry-run     (print the plan)
 *            --e2e-shards 2,2 (e2e runs for the node and Cloudflare demos), --seed-jobs n,
 *            --seed-lanes n, --no-cap (no systemd memory caps), --part n (weekly),
 *            --fc-seed n (the generative tests' seed; default random, nightly the date),
 *            --soak-minutes n (W-1179: the soak's time box, 60; 1 to 1440 on request)
 *
 * Each job runs in its own systemd scope with its memory cap (MemoryMax, no swap) and its own log
 * in the logs folder; a job starts only when its cap fits in the budget, and its cores in the
 * machine's, beside the running ones (scripts/verify-plan.ts). At the end it prints each job's
 * start, minutes, peak memory and cores, the peak of all jobs together and the machine's lowest
 * available memory, and exits non-zero if any job failed. Run it under the shared heavy-run lock
 * where there is one (`flock <lock> bun run verify:release`), without an outer memory cap.
 */
import { closeSync, existsSync, openSync, readFileSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { availableParallelism } from "node:os";
import { join, resolve } from "node:path";
import { writeReport } from "./quality/report.ts";
import {
  nightlySeed,
  planProblems,
  previousRelease,
  profileJobs,
  PROFILES,
  propertyRuns,
  startable,
  summaryJson,
  summaryTable,
  weeklyPart,
  type Budget,
  type Job,
  type Outcome,
  type Profile,
  type RunInfo,
} from "./verify-plan.ts";

const ROOT = join(import.meta.dir, "..");

function option(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  if (i !== -1) return process.argv[i + 1];
  const inline = process.argv.find((a) => a.startsWith(`--${name}=`));
  return inline?.slice(name.length + 3);
}
const flag = (name: string) => process.argv.includes(`--${name}`);
const list = (name: string) => (option(name) ?? "").split(",").filter(Boolean);

async function git(...args: string[]): Promise<string> {
  const proc = Bun.spawn(["git", ...args], { cwd: ROOT, stdout: "pipe", stderr: "pipe" });
  const out = await new Response(proc.stdout).text();
  if ((await proc.exited) !== 0) throw new Error(`git ${args.join(" ")} failed`);
  return out.trim();
}

const profileOption = option("profile");
if (profileOption !== undefined && !(PROFILES as readonly string[]).includes(profileOption)) {
  throw new Error(`--profile must be one of ${PROFILES.join(", ")}`);
}
const profile = profileOption as Profile | undefined;
const release = flag("release") || profile === "battle";
const version = (
  JSON.parse(readFileSync(join(ROOT, "packages/emvb/package.json"), "utf8")) as { version: string }
).version;
const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const logs = resolve(option("logs") ?? join(ROOT, ".verify", stamp));
const budget: Budget = {
  memGB: Number(option("budget") ?? 24),
  // No more than the machine has: with half again as many, unit tests and unit seeds beside the
  // Cloudflare e2e slowed its editor loads past their timeouts (5 failures, 2026-11-21).
  cpu: Number(option("cpu") ?? availableParallelism()),
};
const capped = !flag("no-cap") && Bun.which("systemd-run") !== null;

async function seedBase(): Promise<string | undefined> {
  if (flag("all-seeds")) return undefined;
  const given = option("since");
  if (given) return given;
  if (release) {
    const base = previousRelease(await git("log", "--format=%H %s", "-n", "2000"), version);
    if (!base) throw new Error("no earlier release commit found: pass --since <ref>");
    return base;
  }
  return git("merge-base", "HEAD", "main").catch(() => "HEAD");
}

const since = await seedBase();
/**
 * e2e runs per demo (W-1096, measured on the 16-core machine): a node run (dev server, Chromium,
 * runner) holds about 4 GB (its dev server reaches 3–4 GB while Vite optimises dependencies), a
 * Cloudflare one (Vite, workerd) about 5.5 GB, and Cloudflare's suite is the longer one; two runs
 * each end about together. Each demo is its own job, so the node demo's memory goes to the next
 * jobs as soon as its runs end.
 */
const [nodeShards = 2, cfShards = nodeShards] = (option("e2e-shards") ?? "2,2")
  .split(",")
  .map(Number);
const seedJobs = Number(option("seed-jobs") ?? 4);
const seedLanes = Number(option("seed-lanes") ?? 2);
const unitWorkers = Math.max(2, Math.min(8, Math.floor(availableParallelism() / 2)));
const seedSince = since ? ["--changed-since", since] : [];
const seedCache = release && since ? ["--cache"] : [];
const seedsWhat = since ? `changed since ${since.slice(0, 12)}` : "all";
const e2eJob = (platform: "node" | "cloudflare", shards: number, perRunGB: number): Job => ({
  name: platform === "node" ? "e2e-node" : "e2e-cf",
  title: `e2e suite on the ${platform} demo, ${shards} runs`,
  // 4811 + 10k: clear of the seed lanes (4411 + 100n), e2e:prod (64xx), PostgreSQL's 5432.
  command: [
    "bun",
    "scripts/e2e-full.ts",
    "--platform",
    platform,
    "--shards",
    String(shards),
    "--port-base",
    "4811",
  ],
  memGB: Math.ceil(shards * perRunGB + 2),
  cpu: shards * 1.5,
});

// Caps from the 2026-11-21 runs: each job's resident peak plus 10–30 % (a dev server reaches
// 3.3 GB while Vite optimises dependencies). Longest jobs first.
const jobs: Job[] = [
  e2eJob("cloudflare", cfShards, 5),
  e2eJob("node", nodeShards, 4.5),
  {
    name: "seeds-e2e",
    title: `seeded bugs on the demos (${seedsWhat}), ${seedLanes} warm lanes`,
    // --jobs 2 keeps every lane in a worktree, away from this checkout's servers and builds.
    command: [
      "bun",
      "scripts/seeded-bug.ts",
      ...seedSince,
      ...seedCache,
      "--kind",
      "e2e",
      "--jobs",
      "2",
      "--e2e-lanes",
      String(seedLanes),
    ],
    memGB: seedLanes * 5 + 2,
    cpu: seedLanes * 2,
  },
  {
    // Unit seeds need little memory and none of the demos' ports; they go wherever they fit.
    name: "seeds-unit",
    title: `seeded bugs without the demos (${seedsWhat}), ${seedJobs} worktrees`,
    command: [
      "bun",
      "scripts/seeded-bug.ts",
      ...seedSince,
      ...seedCache,
      "--kind",
      "unit",
      "--jobs",
      String(seedJobs),
    ],
    // 1.6: folder-wide seeds also run the kits' tests; 0.5 GB a lane hit the OOM killer at 4 GB, and 1.6 peaked at 5.9.
    memGB: Math.ceil(seedJobs * 1.5 + 2),
    // Its lanes, plus bun test --parallel=4 for a folder-wide seed.
    cpu: seedJobs + 4,
    short: true,
  },
  {
    name: "unit",
    title: `bun test, ${unitWorkers} processes`,
    // bun keeps each file's last duration there and starts the slowest files first.
    command: [
      "bun",
      "test",
      `--parallel=${unitWorkers}`,
      `--timings=${join(ROOT, ".verify", "bun-timings.json")}`,
      "--update-timings",
      "./packages",
      "./scripts",
      "./test",
      "./examples",
    ],
    memGB: Math.ceil(unitWorkers * 0.5),
    cpu: unitWorkers,
    short: true,
  },
  {
    name: "astro",
    title: "Astro component tests",
    command: ["bun", "run", "test:astro"],
    memGB: 2,
    cpu: 1,
    short: true,
  },
  { name: "lint", title: "oxlint", command: ["bun", "run", "lint"], memGB: 2, cpu: 2, short: true },
  {
    name: "format",
    title: "oxfmt --check",
    command: ["bun", "run", "fmt:check"],
    memGB: 1,
    cpu: 1,
    short: true,
  },
  {
    name: "types",
    title: "type check",
    command: ["bun", "run", "typecheck"],
    memGB: 3,
    cpu: 2,
    short: true,
  },
  {
    name: "fallow",
    title: "dead code and boundaries",
    command: ["bun", "run", "fallow"],
    memGB: 2,
    cpu: 2,
    short: true,
  },
  {
    name: "runtime",
    title: "Node exceptions",
    command: ["bun", "run", "check:runtime"],
    memGB: 1,
    cpu: 1,
    short: true,
  },
  {
    name: "anchors",
    title: "every seed still applies",
    command: ["bun", "run", "check:seeds"],
    memGB: 1,
    cpu: 1,
    short: true,
  },
];

{
  const tarballs = join(logs, "tarballs");
  const releaseJobs: Job[] = [
    ...(["node", "cloudflare"] as const).map((platform): Job => ({
      name: `e2e-prod-${platform === "node" ? "node" : "cf"}`,
      title: `public pages on the ${platform} demo's production build`,
      command: [
        "bun",
        "run",
        "e2e:prod",
        `--project=${platform}-public`,
        `--output=test-results/prod-${platform}`,
      ],
      // It builds its demo in this checkout: never beside that demo's other dev servers (e2e on
      // it, and the box round on the node demo). Cloudflare's dev and production workerd share one
      // local D1 file, and beside the e2e seed lanes a read hit SQLITE_BUSY (2 of 3 runs): alone.
      excludes: platform === "node" ? ["e2e-node", "box"] : ["e2e-cf", "seeds-e2e"],
      env: {
        CI: "1",
        EMVB_E2E_NODE_PORT: "6411",
        EMVB_E2E_CF_PORT: "6412",
        EMVB_E2E_NODE_PROD_PORT: "6421",
        EMVB_E2E_CF_PROD_PORT: "6422",
        // Its dev server uses the demo's usual Vite cache, warm from the e2e runs (never beside
        // them): a cold one took a Cloudflare dev server to 4.4 GB.
      },
      // A build, a production server, a dev server and Chromium: 2.6–5.4 GB measured (node),
      // up to 6.8 (Cloudflare, cold cache).
      memGB: platform === "node" ? 7 : 9,
      cpu: 3,
    })),
    {
      name: "pack",
      title: `pack:smoke and the ${version} tarballs`,
      command: ["bun", "scripts/release.ts", "pack", version, "--out", tarballs],
      memGB: 2,
      cpu: 1,
      short: true,
    },
    {
      name: "stock",
      title: "stock EmDash installs, Node and Cloudflare, dev and production",
      command: [
        "bun",
        "scripts/stock-smoke.ts",
        "--tarballs",
        tarballs,
        "--logs",
        join(logs, "stock"),
        // Two sites at a time: each runs a dev server, a build and Chromium.
        "--parallel",
        "2",
      ],
      after: ["pack"],
      // 9.4–11.6 GB measured for two sites at a time.
      memGB: 13,
      cpu: 4,
    },
    {
      name: "box",
      title: "box round: axe, overflow and console on the node demo",
      command: ["bun", "scripts/box-round.ts", "--logs", join(logs, "box"), "--port", "6511"],
      // Its node demo dev server must not run beside a node demo build.
      excludes: ["e2e-prod-node"],
      env: { EMVB_VITE_CACHE: "node_modules/.vite-box" },
      memGB: 7,
      cpu: 2,
    },
  ];
  // W-1181: the tarballs pack the same twice, a CycloneDX SBOM, the licence allowlist.
  releaseJobs.push({
    name: "sbom",
    title: "reproducible tarballs, SBOM and licence allowlist",
    command: ["bun", "scripts/quality/sbom.ts", "--out", join(logs, "sbom")],
    memGB: 2,
    cpu: 1,
    short: true,
  });
  for (const job of releaseJobs) job.tags = ["release"];
  jobs.push(...releaseJobs);
}

/**
 * W-1160: the generative tests (fast-check properties, models, fuzz targets: `*.property.test.ts`,
 * `*.model.test.ts`, `*.fuzz.test.ts`), with this run's size and seed. The seed is always set and
 * logged: random for a pull request, the date at night, so a failure replays from the summary.
 */
const fcRuns = propertyRuns(profile);
const nightly = profile === "nightly" || profile === "battle";
const fcSeed = Number(
  option("fc-seed") ?? (nightly ? nightlySeed(new Date()) : Math.floor(Math.random() * 2 ** 31)),
);
jobs.push({
  name: "properties",
  title: `property, model and fuzz tests, ${fcRuns} runs each, seed ${fcSeed}`,
  // A path filter per kind; at 10,000 runs one property takes minutes, not bun's 5 s default.
  command: [
    "bun",
    "test",
    "--timeout",
    String(nightly ? 20 * 60_000 : 60_000),
    ".property.test.",
    ".model.test.",
    ".fuzz.test.",
  ],
  env: { EMVB_FC_RUNS: String(fcRuns), EMVB_FC_SEED: String(fcSeed) },
  memGB: 3,
  cpu: 1,
  short: !nightly,
  maxMinutes: nightly ? 90 : 15,
  tags: ["quality"],
});

/**
 * W-1166: at night, every fuzz target (`*.fuzz.test.ts`) in a time box with the night's seed, then
 * the grey-box fuzzer (W-1166b) on each target. A failure is saved to `test/corpus/<target>/`.
 */
jobs.push({
  name: "fuzz",
  title: `fuzz targets 180 s each, then the grey-box fuzzer 120 s each, seed ${fcSeed}`,
  command: [
    "sh",
    "-c",
    `bun test .fuzz.test. && bun scripts/quality/greybox.ts --all --seconds 120 --seed ${fcSeed}`,
  ],
  env: { EMVB_FUZZ_SECONDS: "180", EMVB_FC_SEED: String(fcSeed) },
  memGB: 4,
  cpu: 1,
  maxMinutes: 75,
  tags: ["nightly"],
});

/**
 * W-1168/W-1169: at night, the race and fault specs (left out of the day-to-day e2e) on both
 * demos, one run each, on ports of their own.
 */
jobs.push({
  name: "e2e-races",
  title: "race and fault specs on the node and Cloudflare demos",
  command: [
    "bun",
    "scripts/e2e-full.ts",
    "e2e/races.e2e.ts",
    "e2e/faults.e2e.ts",
    "--shards",
    "1",
    "--port-base",
    "5011",
  ],
  env: { EMVB_E2E_NIGHTLY: "1" },
  // One run per demo (4 and 5.5 GB) plus the restart spec's own node dev server.
  memGB: 15,
  cpu: 3,
  maxMinutes: 40,
  tags: ["nightly"],
});

/**
 * W-1187: contracts and executable docs at pull-request size: the guides' code blocks against the
 * real exports and CLIs, the MCP tool contract against every release, the JSON Schema exports
 * against the zod validators. (Also in the unit run; here they report as their own method.)
 */
jobs.push({
  name: "contracts",
  title: "guides' code blocks, MCP contract across releases, JSON Schema vs zod",
  command: [
    "bun",
    "test",
    // `./`: a bare path is a filter that also matches copies under scratch/seed-worktrees.
    // The layout property is ~80 ms per layout alone; beside the e2e lanes it outgrows bun's 5 s.
    "--timeout",
    "60000",
    "./test/docs/guides-code.test.ts",
    "./packages/emvb/test/server/mcp-contract.test.ts",
    "./packages/emvb/src/core/json-schema.property.test.ts",
  ],
  memGB: 2,
  cpu: 1,
  short: true,
  maxMinutes: 5,
  tags: ["quality"],
});

/**
 * W-1180: the performance budgets (scripts/quality/budgets.json) on every pull-request-size run,
 * the editor part on a node demo of its own (port 6611); Lighthouse on the node demo's production
 * build at night. Both run their node demo in this checkout: never beside a build of it.
 */
jobs.push(
  {
    name: "bench",
    title: "performance budgets: render, CSS, large page, image editor, editor",
    command: ["bun", "scripts/quality/bench.ts", "--out", join(logs, "bench"), "--port", "6611"],
    env: { EMVB_VITE_CACHE: "node_modules/.vite-bench" },
    excludes: ["e2e-prod-node", "lighthouse"],
    // A dev server and Chromium: about the box round's.
    memGB: 6,
    cpu: 2,
    maxMinutes: 20,
    tags: ["quality"],
  },
  {
    name: "lighthouse",
    title: "Lighthouse CI on published fixture pages, node production build",
    command: [
      "bun",
      "scripts/quality/lighthouse.ts",
      "--out",
      join(logs, "lighthouse"),
      "--port",
      "6711",
    ],
    env: { EMVB_VITE_CACHE: "node_modules/.vite-lighthouse" },
    // It builds the node demo in this checkout.
    excludes: ["e2e-node", "e2e-prod-node", "box", "bench", "flaky-e2e"],
    memGB: 7,
    cpu: 3,
    maxMinutes: 30,
    tags: ["nightly"],
  },
);

/**
 * W-1183: at night, the unit suite in a random order seeded from the date (an order-dependent test
 * fails there and passes in file order: filed as flaky), and the e2e specs changed in the last day
 * (or on this branch) three times each on the node demo. Both add to the ledger .verify/flaky.json.
 */
const orderSeed = nightlySeed(new Date());
jobs.push(
  {
    name: "flaky",
    title: `bun test in a random order, seed ${orderSeed}`,
    command: [
      "bun",
      "scripts/quality/flaky.ts",
      "unit",
      "--parallel",
      String(unitWorkers),
      "--out",
      join(logs, "flaky"),
    ],
    env: { EMVB_ORDER_SEED: String(orderSeed) },
    memGB: Math.ceil(unitWorkers * 0.5) + 1,
    cpu: unitWorkers,
    maxMinutes: 20,
    tags: ["nightly"],
  },
  {
    name: "flaky-e2e",
    title: "changed e2e specs three times each on the node demo",
    command: [
      "bun",
      "scripts/quality/flaky.ts",
      "e2e",
      "--repeat",
      "3",
      "--port-base",
      "4911",
      "--out",
      join(logs, "flaky"),
    ],
    memGB: 7,
    cpu: 2,
    maxMinutes: 60,
    tags: ["nightly"],
  },
);

/**
 * W-1186: at night, the editor's accessibility check against axe on every element and the night's
 * generated layouts (no server), and the deep box round on a node demo of its own: every admin
 * screen and dialog and the editor's panels through axe in light, dark, French and the
 * pseudo-locale, forced colours, reduced motion, 320 px reflow and 400 % zoom, right to left.
 */
jobs.push(
  {
    name: "a11y-axe",
    title: `core/a11y against axe: every element and 200 generated layouts, seed ${fcSeed}`,
    command: [
      "bun",
      "scripts/quality/a11y-axe.ts",
      "--layouts",
      "200",
      "--seed",
      String(fcSeed),
      "--out",
      join(logs, "a11y-axe"),
    ],
    memGB: 3,
    cpu: 1,
    maxMinutes: 20,
    tags: ["nightly"],
  },
  {
    name: "a11y",
    title: "deep box round: admin, editor and pages through axe, locales, zoom, RTL",
    command: [
      "bun",
      "scripts/box-round.ts",
      "--deep",
      "--logs",
      join(logs, "a11y"),
      "--port",
      "7011",
    ],
    env: { EMVB_VITE_CACHE: "node_modules/.vite-a11y" },
    excludes: ["e2e-prod-node", "lighthouse"],
    memGB: 7,
    cpu: 2,
    maxMinutes: 45,
    tags: ["nightly"],
  },
);

/**
 * W-1172: other engines (Firefox, WebKit, Playwright's Chromium as the Edge stand-in, touch
 * phones) from the Playwright container (playwright.browsers.config.ts). Nightly: the production
 * pages on both demos, and the editor smoke, touch widgets and Bombadil's widget checks on the
 * node demo. Each has its own demo ports, container port and sign-in folder. The container's own
 * 8 GB cap is outside the job's scope, so it is counted in the job's memory.
 * W-1171: the differential (generated layouts in canvas, preview, page, export) at 40 layouts on
 * both demos, seeded with the night's seed.
 */
const ownPorts = (base: number, server: number) => ({
  CI: "1",
  EMVB_E2E_NODE_PORT: String(base),
  EMVB_E2E_CF_PORT: String(base + 1),
  EMVB_E2E_NODE_PROD_PORT: String(base + 10),
  EMVB_E2E_CF_PROD_PORT: String(base + 11),
  EMVB_E2E_AUTH_DIR: `e2e/.auth-${base}`,
  EMVB_PW_SERVER_PORT: String(server),
});
jobs.push(
  {
    name: "browsers-public",
    title: "production pages in Firefox, WebKit and Chromium (container), both demos",
    command: ["bun", "run", "e2e:browsers:prod", "--output=test-results/browsers-public"],
    env: ownPorts(6611, 3555),
    // It builds both demos in this checkout, as e2e:prod does.
    excludes: ["e2e-node", "e2e-cf", "e2e-prod-node", "e2e-prod-cf", "box", "seeds-e2e"],
    memGB: 9 + 8,
    cpu: 4,
    maxMinutes: 60,
    tags: ["nightly"],
  },
  {
    name: "browsers-editor",
    title: "editor smoke, touch widgets and Bombadil's checks in every engine, node demo",
    command: [
      "bun",
      "run",
      "e2e:browsers",
      "e2e/engines.e2e.ts",
      "e2e/bombadil.e2e.ts",
      "--project=node-*",
      "--output=test-results/browsers-editor",
    ],
    env: { ...ownPorts(6711, 3556), EMVB_VITE_CACHE: "node_modules/.vite-browsers" },
    excludes: ["e2e-prod-node", "browsers-public"],
    memGB: 5 + 8,
    cpu: 3,
    maxMinutes: 45,
    tags: ["nightly"],
  },
  {
    name: "differential",
    title: `generated layouts in canvas, preview, page and export, 40 layouts, seed ${fcSeed}`,
    command: [
      "bun",
      "run",
      "e2e",
      "e2e/parity.e2e.ts",
      "-g",
      "W-1171",
      "--output=test-results/differential",
    ],
    env: {
      ...ownPorts(6811, 3557),
      EMVB_VITE_CACHE: "node_modules/.vite-differential",
      EMVB_DIFF_LAYOUTS: "40",
      EMVB_DIFF_SEED: String(fcSeed),
    },
    excludes: ["e2e-prod-node", "e2e-prod-cf", "browsers-public"],
    memGB: 11,
    cpu: 3,
    maxMinutes: 60,
    tags: ["nightly"],
  },
);

/**
 * W-1174: the editor and published screens compared by look (compat:look --screens), the base
 * commit's node demo beside this checkout's in one browser: on a pull-request-size run only the
 * screens the changed files draw, at night every screen. Two dev servers and Chromium.
 */
jobs.push({
  name: "look",
  title: `editor and published screens, base vs this checkout${nightly ? ", every screen" : ", changed areas"}`,
  command: [
    "bun",
    "scripts/compat-look.ts",
    "--screens",
    ...(nightly ? ["--all"] : []),
    "--out",
    join(logs, "look"),
  ],
  env: { EMVB_VITE_CACHE: "node_modules/.vite-look" },
  // Its head demo serves this checkout's demos/node: never beside a build of it.
  excludes: ["e2e-prod-node", "lighthouse", "browsers-public"],
  memGB: 11,
  cpu: 3,
  maxMinutes: nightly ? 45 : 30,
  tags: ["quality"],
});

/**
 * W-1184: at night, Bombadil explores as four of the eight personas (scripts/explore/campaigns.ts,
 * rotating night by night, so each comes round every other night), 10 minutes each, one after
 * another, each on a node demo of its own (a free port, a throwaway database). A violation is an
 * unverified finding: the job fails and its findings.md says how to replay it.
 */
const explorePerNight = Number(option("explore-personas") ?? 4);
jobs.push({
  name: "explore",
  title: `Bombadil exploration: ${explorePerNight} personas, 10 min each`,
  command: [
    "bun",
    "scripts/explore/explore.ts",
    "nightly",
    "--per-night",
    String(explorePerNight),
    "--seconds",
    "600",
    "--out",
    join(logs, "explore"),
  ],
  env: { EMVB_VITE_CACHE: "node_modules/.vite-explore" },
  // Its node demo dev server must not run beside a node demo build.
  excludes: ["e2e-prod-node"],
  // A node dev server (3–4 GB), the sign-in Chromium, Bombadil's Chromium.
  memGB: 7,
  cpu: 3,
  // 10 minutes and about 1.5 to start and provision, per persona.
  maxMinutes: explorePerNight * 12 + 10,
  tags: ["nightly"],
});

/**
 * W-1160: the weekly jobs, one part a night. Part 1 is AGENTS.md's uncached sweep of every unit
 * seed, part 2 of every e2e seed; later items add theirs (mutation testing, soak) to a part.
 */
jobs.push(
  {
    name: "seeds-all-unit",
    title: "every seeded bug without the demos, uncached",
    command: ["bun", "scripts/seeded-bug.ts", "--kind", "unit", "--jobs", String(seedJobs)],
    excludes: ["seeds-unit"],
    memGB: Math.ceil(seedJobs * 1.5 + 2),
    cpu: seedJobs + 4,
    maxMinutes: 115,
    tags: ["weekly"],
    part: 1,
  },
  {
    name: "seeds-all-e2e",
    title: `every seeded bug on the demos, uncached, ${seedLanes} warm lanes`,
    command: [
      "bun",
      "scripts/seeded-bug.ts",
      "--kind",
      "e2e",
      "--jobs",
      "2",
      "--e2e-lanes",
      String(seedLanes),
    ],
    // The same lane ports and worktrees as seeds-e2e.
    excludes: ["seeds-e2e"],
    memGB: seedLanes * 5 + 2,
    cpu: seedLanes * 2,
    maxMinutes: 115,
    tags: ["weekly"],
    part: 2,
  },
);
/**
 * W-1167: weekly part 3, mutation testing: first every seeded bug on the critical modules against
 * the module's Stryker test command (each must be killed), then Stryker itself, incremental
 * (.verify/mutation/<module>.incremental.json), failing a module under its floor.
 */
jobs.push({
  name: "mutation",
  title: "seeded bugs as mutants, then Stryker on the critical core modules (incremental)",
  command: [
    "sh",
    "-c",
    `bun scripts/quality/mutation.ts --seeds --jobs 4 --out ${join(logs, "mutation")} && bun scripts/quality/mutation.ts --concurrency 6 --out ${join(logs, "mutation")}`,
  ],
  excludes: ["seeds-all-unit"],
  memGB: 8,
  cpu: 6,
  maxMinutes: 110,
  tags: ["weekly"],
  part: 3,
});
// W-1172: the whole dev-server suite in Firefox and WebKit on the node demo, one night a week.
jobs.push({
  name: "browsers-full",
  title: "whole e2e suite in Firefox and WebKit (container), node demo",
  command: [
    "bun",
    "run",
    "e2e:browsers",
    "--project=node-firefox",
    "--project=node-webkit",
    "--output=test-results/browsers-full",
  ],
  env: { ...ownPorts(6911, 3558), EMVB_VITE_CACHE: "node_modules/.vite-browsers-full" },
  memGB: 5 + 8,
  cpu: 3,
  maxMinutes: 115,
  tags: ["weekly"],
  part: 3,
});
/**
 * W-1178: weekly part 1, the DAST scan: OWASP ZAP (container, no network but the demo's port)
 * against the node demo's production build, signed in, baseline + EmVB route inventory + active
 * scan (time box 40 min); an alert outside scripts/quality/zap-triage.json fails it. It builds
 * the node demo in this checkout.
 */
jobs.push({
  name: "zap",
  title: "ZAP baseline, API and signed-in active scan of the node production demo",
  command: ["bun", "scripts/quality/zap.ts", "--out", join(logs, "zap"), "--port", "6811"],
  env: { EMVB_VITE_CACHE: "node_modules/.vite-zap" },
  excludes: ["e2e-node", "e2e-prod-node", "box", "bench", "flaky-e2e", "lighthouse"],
  // The 4 GB container, the production server and Chromium.
  memGB: 7,
  cpu: 4,
  maxMinutes: 70,
  tags: ["weekly"],
  part: 1,
});
/**
 * W-1170: the historical upgrade matrix, in weekly part 2 (beside the e2e seeds: 12 + 10 GB) and
 * every release. Each 1.x release's real site (the corpus `bun run check:upgrade fixtures` builds
 * once into .verify/upgrade-fixtures) upgraded straight, release by release, with EmDash,
 * interrupted and restored, then edited; any loss fails it. Two sites at a time, each a dev server
 * and Chromium: 19 runs in 18 minutes on the 16-core machine (2026-12-05).
 */
jobs.push({
  name: "upgrade",
  title: "upgrade matrix: every 1.x release's site upgraded to this checkout, nothing lost",
  command: [
    "bun",
    "scripts/upgrade-check.ts",
    "matrix",
    "--logs",
    join(logs, "upgrade"),
    "--parallel",
    "2",
  ],
  memGB: 10,
  cpu: 4,
  maxMinutes: 60,
  tags: ["weekly", "release"],
  part: 2,
});
/**
 * W-1179: the soak (scripts/quality/soak.ts) in weekly part 1, beside the unit seeds and ZAP (8 +
 * 7 + 8 GB): an hour on a node dev server of its own (port 7411), its budgets in
 * scripts/quality/budgets.json. A release can ask for a long run, 1 to 24 hours:
 * `--soak-minutes 1440` (only when asked: it holds the machine and the heavy lock that long).
 * W-1185: the ecosystem fixtures (e2e/sites.e2e.ts) on both demos in weekly part 2, the blog at
 * 10,000 posts; it starts once the upgrade matrix leaves room beside the e2e seeds.
 */
const soakMinutes = Number(option("soak-minutes") ?? 60);
if (!(soakMinutes >= 1 && soakMinutes <= 1440)) throw new Error("--soak-minutes must be 1 to 1440");
jobs.push(
  {
    name: "soak",
    title: `stress, soak and memory for ${soakMinutes} min: editor, large pages, 10k-post blog, MCP load, save and io loops`,
    command: [
      "bun",
      "scripts/quality/soak.ts",
      "--minutes",
      String(soakMinutes),
      "--out",
      join(logs, "soak"),
      "--port",
      "7411",
    ],
    env: { EMVB_VITE_CACHE: "node_modules/.vite-soak" },
    // Its node demo serves this checkout's demos/node: never beside a build of it.
    excludes: ["e2e-prod-node", "lighthouse", "browsers-public"],
    memGB: 8,
    cpu: 3,
    maxMinutes: soakMinutes + 30,
    tags: ["weekly"],
    part: 1,
  },
  {
    name: "sites",
    title: "ecosystem fixtures on both demos, the blog at 10,000 posts (2,000 on Cloudflare)",
    command: ["bun", "run", "e2e", "e2e/sites.e2e.ts", "--output=test-results/sites"],
    env: {
      ...ownPorts(7511, 3559),
      EMVB_E2E_NIGHTLY: "1",
      EMVB_SITES_POSTS: "10000",
      // Local D1 seeds posts too slowly for 10,000 in a night (over 20 minutes for a part).
      EMVB_SITES_POSTS_CLOUDFLARE: "2000",
      EMVB_VITE_CACHE: "node_modules/.vite-sites",
    },
    excludes: ["e2e-prod-node", "e2e-prod-cf", "browsers-public"],
    memGB: 10,
    cpu: 3,
    maxMinutes: 90,
    tags: ["weekly"],
    part: 2,
  },
);
/**
 * W-1173: weekly part 1, one smoke per pairwise row (scripts/quality/pairwise.ts) in its engine
 * (Chromium, Firefox, WebKit from the Playwright container) and runtime (both dev demos).
 */
jobs.push({
  name: "matrix",
  title: "pairwise matrix: one smoke per row, 3 engines, node and Cloudflare demos",
  command: [
    "bun",
    "run",
    "e2e:browsers",
    "e2e/matrix.e2e.ts",
    ...["node", "cloudflare"].flatMap((demo) =>
      ["chromium", "firefox", "webkit"].map((engine) => `--project=${demo}-${engine}`),
    ),
    "--output=test-results/matrix",
  ],
  env: {
    ...ownPorts(7011, 3559),
    EMVB_E2E_NIGHTLY: "1",
    EMVB_VITE_CACHE: "node_modules/.vite-matrix",
  },
  // Both dev demos (4 + 5.5 GB) and the browsers' container (8 GB).
  memGB: 4 + 6 + 8,
  cpu: 4,
  maxMinutes: 90,
  tags: ["weekly"],
  part: 1,
});
const weeklyParts = Math.max(1, ...jobs.map((j) => j.part ?? 1));
const part =
  profile === "weekly" ? Number(option("part") ?? weeklyPart(new Date(), weeklyParts)) : undefined;
if (part !== undefined && !(part >= 1 && part <= weeklyParts)) {
  throw new Error(`--part must be 1 to ${weeklyParts}`);
}

const only = list("only");
const skipped = list("skip");
const plan = profileJobs(jobs, profile, release, part).filter(
  (j) => (only.length === 0 || only.includes(j.name)) && !skipped.includes(j.name),
);
// Keep `after` and `excludes` to jobs in this run.
for (const job of plan) {
  const names = new Set(plan.map((j) => j.name));
  job.after = job.after?.filter((n) => names.has(n));
  job.excludes = job.excludes?.filter((n) => names.has(n));
}
const problems = planProblems(plan, budget);
if (problems.length > 0) throw new Error(problems.join("\n"));

const print = (line: string) => process.stdout.write(`${line}\n`);
const runName: RunInfo["profile"] = profile ?? (release ? "release" : "verify");
print(
  `verify${profile ? ` --profile ${profile}${part ? ` part ${part}/${weeklyParts}` : ""}` : release ? ":release" : ""} ${version}: ${plan.length} jobs, budget ${budget.memGB} GB / ${budget.cpu} cores${capped ? "" : " (no memory caps: systemd-run missing or --no-cap)"}; logs in ${logs}`,
);
if (flag("dry-run")) {
  for (const job of plan)
    print(
      `  ${job.name.padEnd(14)} ${String(job.memGB).padStart(3)} GB  ${Object.entries(job.env ?? {})
        .filter(([key]) => key.startsWith("EMVB_FC_"))
        .map(([key, value]) => `${key}=${value} `)
        .join("")}${job.command.join(" ")}`,
    );
  process.exit(0);
}
await mkdir(logs, { recursive: true });
await mkdir(join(ROOT, ".verify"), { recursive: true });

/** The scope's cgroup and, at the end, its memory.peak and CPU time, written by the job's shell. */
const WRAP = [
  'stats="$1"; shift',
  'cg="/sys/fs/cgroup$(cut -d: -f3 /proc/self/cgroup)"',
  'echo "$cg" > "$stats.cgroup"',
  '"$@"; rc=$?',
  '{ cat "$cg/memory.peak" 2>/dev/null || echo 0; sed -n "s/^usage_usec //p" "$cg/cpu.stat" 2>/dev/null; } > "$stats"',
  "exit $rc",
].join("\n");

type Live = {
  job: Job;
  proc: ReturnType<typeof Bun.spawn>;
  started: number;
  stats: string;
  timer?: ReturnType<typeof setTimeout>;
  timedOut?: boolean;
};
const live = new Map<string, Live>();
const outcomes = new Map<string, Outcome>();
const done = new Set<string>();
const failed = new Set<string>();
const t0 = performance.now();
const elapsed = () => (performance.now() - t0) / 1000;

function launch(job: Job): Live {
  const stats = join(logs, `${job.name}.stats`);
  // One descriptor for both streams, so their lines interleave instead of overwriting each other.
  const log = openSync(join(logs, `${job.name}.log`), "w");
  const command = capped
    ? [
        "systemd-run",
        "--user",
        "--scope",
        "-q",
        "-p",
        `MemoryMax=${job.memGB}G`,
        "-p",
        "MemorySwapMax=0",
        "--",
        "sh",
        "-c",
        WRAP,
        "sh",
        stats,
        ...job.command,
      ]
    : job.command;
  const proc = Bun.spawn(command, {
    cwd: job.cwd ?? ROOT,
    env: { ...process.env, ...job.env },
    stdout: log,
    stderr: log,
  });
  closeSync(log);
  print(`[${(elapsed() / 60).toFixed(1)} min] start ${job.name}: ${job.command.join(" ")}`);
  const run: Live = { job, proc, started: elapsed(), stats };
  if (job.maxMinutes !== undefined) {
    run.timer = setTimeout(() => {
      run.timedOut = true;
      void stop(run);
    }, job.maxMinutes * 60_000);
  }
  return run;
}

async function finish(run: Live) {
  const { job, proc, started, stats } = run;
  const code = await proc.exited;
  clearTimeout(run.timer);
  const seconds = elapsed() - started;
  const numbers = existsSync(stats) ? (await readFile(stats, "utf8")).trim().split("\n") : [];
  const peakGB = numbers[0] ? Number(numbers[0]) / 2 ** 30 : undefined;
  const cpuS = numbers[1] ? Number(numbers[1]) / 1e6 : undefined;
  const tail = (await readFile(join(logs, `${job.name}.log`), "utf8").catch(() => ""))
    .trim()
    .split("\n")
    .slice(-1)[0];
  const status = code === 0 ? "passed" : "failed";
  (code === 0 ? done : failed).add(job.name);
  outcomes.set(job.name, {
    job,
    status,
    startedS: started,
    seconds,
    peakGB: residentPeak.get(job.name) ?? peakGB,
    cgroupPeakGB: peakGB,
    cpuS,
    detail:
      code === 0
        ? undefined
        : run.timedOut
          ? `stopped after ${job.maxMinutes} min`
          : `exit ${code}: ${tail?.slice(0, 160) ?? ""}`,
  });
  print(
    `[${(elapsed() / 60).toFixed(1)} min] ${status === "passed" ? "ok" : "FAILED"} ${job.name} in ${(seconds / 60).toFixed(1)} min${residentPeak.has(job.name) ? `, peak ${(residentPeak.get(job.name) ?? 0).toFixed(1)} GB` : ""}${status === "passed" ? "" : ` (log: ${join(logs, `${job.name}.log`)})`}`,
  );
}

/**
 * A job's memory now, without the file cache the kernel drops before it runs out (memory.stat:
 * anon + shmem + kernel). memory.peak counts that cache too, so it overstates what a job needs.
 */
async function residentGB(stats: string): Promise<number> {
  const cg = (await readFile(`${stats}.cgroup`, "utf8").catch(() => "")).trim();
  if (!cg) return 0;
  const text = await readFile(join(cg, "memory.stat"), "utf8").catch(() => "");
  const field = (name: string) => Number(text.match(new RegExp(`^${name} (\\d+)$`, "m"))?.[1] ?? 0);
  return (field("anon") + field("shmem") + field("kernel")) / 2 ** 30;
}
const residentPeak = new Map<string, number>();

/** The running jobs' memory now, each job's highest so far, and their sum. */
async function currentTotalGB(): Promise<number> {
  const now = await Promise.all(
    [...live.values()].map(async ({ job, stats }) => {
      const gb = await residentGB(stats);
      residentPeak.set(job.name, Math.max(residentPeak.get(job.name) ?? 0, gb));
      return gb;
    }),
  );
  return now.reduce((sum, gb) => sum + gb, 0);
}

/** Stops a job's whole scope, not just its first process. */
async function stop({ stats, proc }: Live) {
  const cg = await readFile(`${stats}.cgroup`, "utf8").catch(() => "");
  const unit = cg.trim().split("/").at(-1);
  if (unit?.endsWith(".scope"))
    Bun.spawnSync(["systemctl", "--user", "stop", unit], { stdout: "ignore", stderr: "ignore" });
  else proc.kill("SIGTERM");
}

// Stop every job on Ctrl+C.
async function stopAll() {
  for (const run of live.values()) await stop(run);
}
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    void stopAll().finally(() => process.exit(130));
  });
}

/** MemAvailable from /proc/meminfo, in GB: how much the whole machine still has. */
const available = () =>
  Number(readFileSync("/proc/meminfo", "utf8").match(/^MemAvailable:\s+(\d+)/m)?.[1] ?? 0) /
  2 ** 20;
const availableAtStart = existsSync("/proc/meminfo") ? available() : 0;
let lowestAvailable = availableAtStart;
let pending = [...plan];
let peakTotal = 0;
const sampler = setInterval(() => {
  void currentTotalGB().then((gb) => {
    peakTotal = Math.max(peakTotal, gb);
  });
  if (availableAtStart > 0) lowestAvailable = Math.min(lowestAvailable, available());
}, 2000);
const finishing = new Set<Promise<void>>();
while (pending.length > 0 || live.size > 0) {
  const { start, skip } = startable(
    pending,
    { done, failed, running: [...live.values()].map((l) => l.job) },
    budget,
  );
  for (const job of skip) {
    failed.add(job.name);
    outcomes.set(job.name, {
      job,
      status: "skipped",
      detail: `skipped: ${job.after?.join(", ")} failed`,
    });
  }
  pending = pending.filter((j) => !start.includes(j) && !skip.includes(j));
  for (const job of start) {
    const run = launch(job);
    live.set(job.name, run);
    const settled: Promise<void> = finish(run).finally(() => {
      live.delete(job.name);
      finishing.delete(settled);
    });
    finishing.add(settled);
  }
  if (live.size === 0 && start.length === 0) {
    // Nothing can start and nothing runs: whatever is left waits on a job that never ran.
    for (const job of pending)
      outcomes.set(job.name, { job, status: "skipped", detail: "skipped: never startable" });
    break;
  }
  if (finishing.size > 0) await Promise.race(finishing);
}
clearInterval(sampler);

const ordered = plan.map(
  (job) => outcomes.get(job.name) ?? ({ job, status: "skipped" } satisfies Outcome),
);
const machine =
  availableAtStart > 0
    ? `machine: ${availableAtStart.toFixed(1)} GB available at the start, ${lowestAvailable.toFixed(1)} GB at the lowest (${(availableAtStart - lowestAvailable).toFixed(1)} GB taken)`
    : "";
const summary = `${summaryTable(ordered, elapsed(), capped ? peakTotal : undefined)}\n${machine}`;
print(`\n${summary}`);
await writeFile(join(logs, "summary.txt"), `${summary}\n`);
const run: RunInfo = {
  profile: runName,
  version,
  gitSha: await git("rev-parse", "HEAD"),
  ...(since ? { since } : {}),
  ...(part ? { part } : {}),
  budget,
  wallS: Math.round(elapsed()),
  ...(capped ? { peakTotalGB: Number(peakTotal.toFixed(2)) } : {}),
  ...(availableAtStart > 0
    ? {
        availableAtStartGB: Number(availableAtStart.toFixed(2)),
        lowestAvailableGB: Number(lowestAvailable.toFixed(2)),
      }
    : {}),
};
await writeFile(
  join(logs, "summary.json"),
  `${JSON.stringify(summaryJson(run, ordered), null, 2)}\n`,
);
// W-1188: the run's QA report (JSON and Markdown) beside the summary.
await writeReport(logs);
print(`QA report: ${join(logs, "quality", "report.md")}`);
process.exit(ordered.every((o) => o.status === "passed") ? 0 : 1);

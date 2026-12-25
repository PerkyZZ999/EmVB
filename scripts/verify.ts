/**
 * W-1096: one command for every gate, run side by side within a memory budget.
 *
 *   bun run verify:dev        development inner loop: lint, format, typecheck, fallow, runtime,
 *                             seed anchors, Astro tests, and full parallel unit test suite (~30 s)
 *   bun run verify:prod       regular gate: verify + release + quality checks (e2e on both demos,
 *                             prod builds, changed seeds, stock installs, upgrade matrix, pack,
 *                             SBOM, box round, bench, visual look, contracts, 100-run properties)
 *   bun run verify:test       full bug-hunting suite: everything together (verify + release +
 *                             quality + nightly + all weekly parts, deduplicated and LPT-scheduled
 *                             to finish in ~1 hour alongside the 60-minute soak)
 *   bun run verify            day to day: everything `bun run check` runs, the whole e2e suite on
 *                             both demos, and the seeded bugs of files changed since main
 *   bun run verify:release    a release: the same, with the seeded bugs changed since the last
 *                             release, plus e2e:prod, pack:smoke and the release tarballs, the stock
 *                             EmDash install smoke and the box round
 *
 *   bun run verify --profile dev|prod|test|pr|quality|nightly|weekly|battle   (W-1160)
 *     dev      fast development checks: static gates + Astro + parallel unit tests
 *     prod     verify + release + quality checks at 100 property runs
 *     test     everything together (verify + release + quality + nightly + all weekly parts)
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
import { availableParallelism, totalmem } from "node:os";
import { join, resolve } from "node:path";
import { writeReport } from "./quality/report.ts";
import {
  dedupeSuperseded,
  nightlySeed,
  orderPlan,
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
const release = flag("release") || profile === "battle" || profile === "prod" || profile === "test";
const allSuite = profile === "battle" || profile === "test";
const version = (
  JSON.parse(readFileSync(join(ROOT, "packages/emvb/package.json"), "utf8")) as { version: string }
).version;
const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const logs = resolve(option("logs") ?? join(ROOT, ".verify", stamp));
const defaultBudgetGB = Math.max(24, Math.min(28, Math.floor((totalmem() / 2 ** 30) * 0.72)));
const budget: Budget = {
  memGB: Number(option("budget") ?? defaultBudgetGB),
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
 * e2e runs per demo (W-1096, measured on the 16-core machine): with warm reflinked Vite caches and
 * traces off, a node shard holds ~2.3 GB resident and a Cloudflare shard ~3.2 GB resident. Regular
 * runs use 4 shards per demo for minimum latency; full `test`/`battle` runs use 3 shards per demo
 * so both demos bin-pack alongside the 60-minute soak and other heavy jobs within the memory budget.
 */
const defaultE2eShards = allSuite ? "3,3" : "4,4";
const [nodeShards = 3, cfShards = nodeShards] = (option("e2e-shards") ?? defaultE2eShards)
  .split(",")
  .map(Number);
const seedJobs = Number(
  // Each seed job is a worktree running bun test or a demo build (2-3 GB): 4 fit their cap.
  option("seed-jobs") ?? 4,
);
const seedLanes = Number(
  // A warm e2e lane is a demo dev server (up to 4 GB while it builds) plus a browser.
  option("seed-lanes") ?? 2,
);
const unitWorkers = Math.max(4, Math.min(12, availableParallelism() - 4));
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
  excludes:
    platform === "node" ? ["e2e-prod-node", "browsers-public"] : ["e2e-prod-cf", "browsers-public"],
  memGB: Math.ceil(shards * perRunGB + 2),
  cpu: Math.ceil(shards * 1.5),
  estMinutes: platform === "node" ? (shards >= 4 ? 8 : 10) : shards >= 4 ? 9.5 : 12,
});

// Caps calibrated from measured cgroup peaks on the 16-core machine with warm reflinked Vite
// caches. `orderPlan` sorts longest critical-path jobs first using `estMinutes`.
const jobs: Job[] = [
  // Caps per run are measured peaks plus headroom (W-1160 run 2026-12-06: 14 jobs hit lower caps).
  e2eJob("cloudflare", cfShards, 5),
  e2eJob("node", nodeShards, 4.5),
  {
    name: "seeds-e2e",
    title: `seeded bugs on the demos (${seedsWhat}), ${seedLanes} warm lanes`,
    // --jobs >= 2 keeps every lane in a worktree, away from this checkout's servers and builds.
    command: [
      "bun",
      "scripts/seeded-bug.ts",
      ...seedSince,
      ...seedCache,
      "--kind",
      "e2e",
      "--jobs",
      String(Math.max(2, seedLanes)),
      "--e2e-lanes",
      String(seedLanes),
    ],
    // Each warm lane holds a demo dev server plus a browser: ~3.5 GB, more while lanes build at once.
    memGB: Math.ceil(seedLanes * 5 + 2),
    cpu: Math.ceil(seedLanes * 1.25),
    supersededBy: ["seeds-all-e2e"],
    estMinutes: 4,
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
    memGB: Math.ceil(seedJobs + 2),
    cpu: seedJobs,
    short: true,
    supersededBy: ["seeds-all-unit"],
    estMinutes: 1,
  },
  {
    name: "unit",
    title: `bun test, ${unitWorkers} processes`,
    // bun keeps each file's last duration there and starts the slowest files first.
    command: [
      "bun",
      "test",
      `--parallel=${unitWorkers}`,
      // Isolated: --no-isolate halved the time but let files leak DOM and fake timers into each other (2026-12-06).
      `--timings=${join(ROOT, ".verify", "bun-timings.json")}`,
      "--update-timings",
      "./packages",
      "./scripts",
      "./test",
      "./examples",
    ],
    memGB: Math.ceil(unitWorkers * 0.55 + 1),
    cpu: Math.min(8, unitWorkers),
    short: true,
    tags: ["dev", "verify"],
    estMinutes: 0.6,
  },
  {
    name: "astro",
    title: "Astro component tests",
    command: ["bun", "run", "test:astro"],
    memGB: 2,
    cpu: 1,
    short: true,
    tags: ["dev", "verify"],
    estMinutes: 0.1,
  },
  {
    name: "lint",
    title: "bun lint",
    command: ["bun", "run", "lint"],
    memGB: 2,
    cpu: 2,
    short: true,
    tags: ["dev", "verify"],
    estMinutes: 0.05,
  },
  {
    name: "format",
    title: "bun fmt --check",
    command: ["bun", "run", "fmt:check"],
    memGB: 1,
    cpu: 1,
    short: true,
    tags: ["dev", "verify"],
    estMinutes: 0.02,
  },
  {
    name: "types",
    title: "type check",
    command: ["bun", "run", "typecheck"],
    memGB: 3,
    cpu: 2,
    short: true,
    tags: ["dev", "verify"],
    estMinutes: 0.05,
  },
  {
    name: "fallow",
    title: "dead code and boundaries",
    command: ["bun", "run", "fallow"],
    memGB: 2,
    cpu: 2,
    short: true,
    tags: ["dev", "verify"],
    estMinutes: 0.05,
  },
  {
    name: "runtime",
    title: "Node exceptions",
    command: ["bun", "run", "check:runtime"],
    memGB: 1,
    cpu: 1,
    short: true,
    tags: ["dev", "verify"],
    estMinutes: 0.02,
  },
  {
    name: "anchors",
    title: "every seed still applies",
    command: ["bun", "run", "check:seeds"],
    memGB: 1,
    cpu: 1,
    short: true,
    tags: ["dev", "verify"],
    estMinutes: 0.02,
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
        "--trace=off",
        `--output=test-results/prod-${platform}`,
      ],
      // It builds its demo in this checkout: never beside that demo's other dev servers (isolated
      // quality demos no longer touch demos/node). Cloudflare's dev and prod workerd share local D1.
      excludes:
        platform === "node"
          ? [
              "e2e-node",
              "browsers-public",
              "browsers-editor",
              "browsers-full",
              "differential",
              "sites",
              "matrix",
            ]
          : [
              "e2e-cf",
              "seeds-e2e",
              "seeds-all-e2e",
              "browsers-public",
              "differential",
              "sites",
              "matrix",
            ],
      env: {
        CI: "1",
        EMVB_E2E_NODE_PORT: "6411",
        EMVB_E2E_CF_PORT: "6412",
        EMVB_E2E_NODE_PROD_PORT: "6421",
        EMVB_E2E_CF_PROD_PORT: "6422",
      },
      // Measured cgroup peak: 2.7 GB (node), 4.25 GB (Cloudflare).
      memGB: platform === "node" ? 5 : 9,
      cpu: 2,
      short: true,
      estMinutes: platform === "node" ? 3 : 3.5,
    })),
    {
      name: "pack",
      title: `pack:smoke and the ${version} tarballs`,
      command: ["bun", "scripts/release.ts", "pack", version, "--out", tarballs],
      memGB: 2,
      cpu: 2,
      short: true,
      estMinutes: 0.05,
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
        // Two at a time: three (Cloudflare dev servers among them) ran the 10 GB cap out once the
        // 1.5/1.6 Cloudflare sites built again (2026-12-07).
        "--parallel",
        "2",
      ],
      after: ["pack"],
      memGB: 10,
      cpu: 4,
      short: true,
      estMinutes: 6,
    },
    {
      name: "box",
      title: "box round: axe, overflow and console on the node demo",
      command: ["bun", "scripts/box-round.ts", "--logs", join(logs, "box"), "--port", "6511"],
      memGB: 6,
      cpu: 2,
      short: true,
      supersededBy: ["a11y"],
      estMinutes: 0.8,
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
    estMinutes: 0.1,
  });
  for (const job of releaseJobs) job.tags = ["release"];
  jobs.push(...releaseJobs);
}

/**
 * Discovers generative test files strictly inside the workspace source directories (`./packages`,
 * `./scripts`, `./test`, `./examples`) so Bun never scans worktree copies under `scratch/`.
 * Splits `.fuzz.test.` into time-boxed `fuzz(...)` targets (which `fuzz` runs for 180 s each with
 * the exact same `EMVB_FC_SEED`) and `fcParams()` adversarial tests.
 */
function discoverGenerativeFiles() {
  const roots = ["packages", "scripts", "test", "examples"] as const;
  const scan = (kind: "property" | "model" | "fuzz") => {
    const out: string[] = [];
    const glob = new Bun.Glob(`**/*.${kind}.test.{ts,tsx}`);
    for (const dir of roots) {
      if (!existsSync(join(ROOT, dir))) continue;
      for (const file of glob.scanSync({ cwd: join(ROOT, dir) })) {
        out.push(`./${dir}/${file}`);
      }
    }
    return out.toSorted();
  };
  const properties = scan("property");
  const models = scan("model");
  const fuzzAll = scan("fuzz");
  const fuzzBoxed: { file: string; targets: number }[] = [];
  const fuzzFc: string[] = [];
  for (const file of fuzzAll) {
    const text = readFileSync(join(ROOT, file), "utf8");
    const count = (text.match(/\bfuzz\(/g) ?? []).length;
    if (count > 0) fuzzBoxed.push({ file, targets: count });
    else fuzzFc.push(file);
  }
  // Multi-target files (e.g. svg.fuzz.test.ts: 2 x 180 s = 360 s) start first under --parallel=6.
  const fuzzBoxedSorted = fuzzBoxed
    .toSorted((a, b) => b.targets - a.targets || a.file.localeCompare(b.file))
    .map((entry) => entry.file);
  // Put the heaviest property/model files first so --parallel=8 finishes longest-first.
  const heavyOrder = [
    "clipboard.property.test.ts",
    "arrange.property.test.ts",
    "server.model.test.ts",
    "json-schema.property.test.ts",
    "render.property.test.ts",
    "editor.model.test.ts",
  ];
  const rank = (file: string) => {
    const idx = heavyOrder.findIndex((name) => file.endsWith(name));
    return idx === -1 ? heavyOrder.length : idx;
  };
  const propertyAndModel = [...properties, ...models, ...fuzzFc].toSorted(
    (a, b) => rank(a) - rank(b) || a.localeCompare(b),
  );
  return {
    propertyAndModel,
    fuzzBoxed: fuzzBoxedSorted,
    fuzzAll: [...fuzzBoxedSorted, ...fuzzFc],
  };
}
const genFiles = discoverGenerativeFiles();

/**
 * W-1160: the generative tests (fast-check properties, models, fuzz targets: `*.property.test.ts`,
 * `*.model.test.ts`, `*.fuzz.test.ts`), with this run's size and seed. The seed is always set and
 * logged: random for a pull request, the date at night, so a failure replays from the summary.
 */
const fcRuns = propertyRuns(profile);
const nightly = profile === "nightly" || profile === "battle" || profile === "test";
const fcSeed = Number(
  option("fc-seed") ?? (nightly ? nightlySeed(new Date()) : Math.floor(Math.random() * 2 ** 31)),
);
const propertiesCommand = (includeFuzzBoxed: boolean) => [
  "bun",
  "test",
  "--parallel=8",
  "--timeout",
  String(nightly ? 20 * 60_000 : 60_000),
  ...genFiles.propertyAndModel,
  ...(includeFuzzBoxed ? genFiles.fuzzBoxed : []),
];
jobs.push({
  name: "properties",
  title: `property, model and fuzz tests, ${fcRuns} runs each, seed ${fcSeed}`,
  command: propertiesCommand(true),
  env: { EMVB_FC_RUNS: String(fcRuns), EMVB_FC_SEED: String(fcSeed) },
  memGB: 6,
  cpu: 6,
  short: true,
  maxMinutes: nightly ? 30 : 10,
  tags: ["quality"],
  estMinutes: nightly ? 5.5 : 0.5,
});

/**
 * W-1166: at night, every fuzz target (`*.fuzz.test.ts`) in a time box with the night's seed, then
 * the grey-box fuzzer (W-1166b) on each target in parallel. A failure is saved to `test/corpus/`.
 */
jobs.push({
  name: "fuzz",
  title: `fuzz targets 180 s each (parallel), then grey-box fuzzer 120 s each (parallel), seed ${fcSeed}`,
  command: [
    "sh",
    "-c",
    `bun test --parallel=6 ${genFiles.fuzzAll.join(" ")} && bun scripts/quality/greybox.ts --all --seconds 120 --parallel 5 --seed ${fcSeed}`,
  ],
  env: { EMVB_FUZZ_SECONDS: "180", EMVB_FC_SEED: String(fcSeed) },
  memGB: 4,
  cpu: 5,
  short: true,
  maxMinutes: 30,
  tags: ["nightly"],
  estMinutes: 10,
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
  memGB: 15,
  cpu: 3,
  short: true,
  maxMinutes: 20,
  tags: ["nightly"],
  estMinutes: 2,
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
  estMinutes: 0.15,
});

/**
 * W-1180: the performance budgets (scripts/quality/budgets.json) on every pull-request-size run,
 * and Lighthouse on an isolated node demo's production build at night. Both use isolated demo
 * folders so they never collide with demos/node builds or dev servers.
 */
jobs.push(
  {
    name: "bench",
    title: "performance budgets: render, CSS, large page, image editor, editor",
    command: ["bun", "scripts/quality/bench.ts", "--out", join(logs, "bench"), "--port", "6631"],
    memGB: 6,
    cpu: 2,
    short: true,
    maxMinutes: 15,
    tags: ["quality"],
    estMinutes: 1,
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
      "6731",
    ],
    memGB: 6,
    cpu: 2,
    short: true,
    maxMinutes: 20,
    tags: ["nightly"],
    estMinutes: 2,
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
    memGB: Math.ceil(unitWorkers * 0.8 + 1),
    cpu: Math.min(8, unitWorkers),
    short: true,
    maxMinutes: 15,
    tags: ["nightly"],
    estMinutes: 0.6,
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
      "--shards",
      "3",
      "--port-base",
      "4911",
      "--out",
      join(logs, "flaky"),
    ],
    memGB: 12,
    cpu: 4,
    short: true,
    maxMinutes: 40,
    tags: ["nightly"],
    estMinutes: 7,
  },
);

/**
 * W-1186: at night, the editor's accessibility check against axe on every element and the night's
 * generated layouts (no server, 6 parallel tabs), and the deep box round on an isolated node demo:
 * every admin screen and dialog and the editor's panels through axe in light, dark, French and the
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
      "--parallel",
      "6",
      "--seed",
      String(fcSeed),
      "--out",
      join(logs, "a11y-axe"),
    ],
    memGB: 2,
    cpu: 3,
    short: true,
    maxMinutes: 10,
    tags: ["nightly"],
    estMinutes: 0.5,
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
      "7111",
    ],
    memGB: 10,
    cpu: 2,
    short: true,
    maxMinutes: 25,
    tags: ["nightly"],
    estMinutes: 2.5,
  },
);

/**
 * W-1172: other engines (Firefox, WebKit, Playwright's Chromium as the Edge stand-in, touch
 * phones) from one Playwright container per job (`scripts/e2e-browsers.ts`), with independent
 * shards running side by side and traces off.
 * W-1171: the differential (generated layouts in canvas, preview, page, export) at 40 layouts on
 * both demos in parallel (`scripts/e2e-full.ts`), seeded with the night's seed.
 */
jobs.push(
  {
    name: "browsers-public",
    title: "production pages in Firefox, WebKit and Chromium (container), both demos in parallel",
    command: [
      "bun",
      "scripts/e2e-browsers.ts",
      "--mode",
      "public",
      "--port-base",
      "6611",
      "--server-port",
      "3555",
      "--output",
      "test-results/browsers-public",
    ],
    // It builds both demos in this checkout, as e2e:prod does.
    excludes: [
      "e2e-node",
      "e2e-cf",
      "e2e-prod-node",
      "e2e-prod-cf",
      "seeds-e2e",
      "seeds-all-e2e",
      "browsers-editor",
      "browsers-full",
      "differential",
      "sites",
      "matrix",
    ],
    memGB: 9,
    cpu: 4,
    maxMinutes: 30,
    tags: ["nightly"],
    estMinutes: 7,
  },
  {
    name: "browsers-editor",
    title: "editor smoke, touch widgets and Bombadil's checks in every engine, node demo",
    command: [
      "bun",
      "scripts/e2e-browsers.ts",
      "--mode",
      "editor",
      "--parallel",
      "3",
      "--port-base",
      "6711",
      "--server-port",
      "3556",
      "--output",
      "test-results/browsers-editor",
    ],
    excludes: ["e2e-prod-node", "browsers-public"],
    memGB: 8,
    cpu: 3,
    short: true,
    maxMinutes: 20,
    tags: ["nightly"],
    estMinutes: 1.5,
  },
  {
    name: "differential",
    title: `generated layouts in canvas, preview, page and export, 40 layouts, seed ${fcSeed}`,
    command: [
      "bun",
      "scripts/e2e-full.ts",
      "--shards",
      "1",
      "--port-base",
      "6811",
      "e2e/parity.e2e.ts",
      "-g",
      "W-1171",
    ],
    env: {
      EMVB_DIFF_LAYOUTS: "40",
      EMVB_DIFF_SEED: String(fcSeed),
    },
    excludes: ["e2e-prod-node", "e2e-prod-cf", "browsers-public"],
    memGB: 11,
    cpu: 3,
    short: true,
    maxMinutes: 25,
    tags: ["nightly"],
    estMinutes: 2.5,
  },
);

/**
 * W-1174: the editor and published screens compared by look (compat:look --screens), both demos
 * isolated from demos/node and captured in parallel: on a pull-request-size run only the screens
 * the changed files draw, at night every screen.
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
  memGB: 16,
  cpu: 3,
  short: true,
  maxMinutes: nightly ? 25 : 15,
  tags: ["quality"],
  estMinutes: 3,
});

/**
 * W-1184: at night, Bombadil explores as four of the eight personas (scripts/explore/campaigns.ts,
 * rotating night by night, so each comes round every other night), 10 minutes each, in parallel on
 * isolated node demos. A violation is an unverified finding: the job fails and its findings.md
 * says how to replay it.
 */
const explorePerNight = Number(option("explore-personas") ?? 4);
// One at a time: a persona alone peaked at 8.6 GB (dev server ~3.5 GB, editor renderer up to
// 4.4 GB); two at once ran a 16 GB cap out mid-run on 2026-12-07.
const exploreParallel = 1;
jobs.push({
  name: "explore",
  title: `Bombadil exploration: ${explorePerNight} personas, 10 min each (${exploreParallel} parallel)`,
  command: [
    "bun",
    "scripts/explore/explore.ts",
    "nightly",
    "--per-night",
    String(explorePerNight),
    "--parallel",
    String(exploreParallel),
    "--seconds",
    "600",
    "--out",
    join(logs, "explore"),
  ],
  memGB: 11,
  cpu: exploreParallel,
  maxMinutes: Math.ceil(explorePerNight / exploreParallel) * 14 + 10,
  tags: ["nightly"],
  estMinutes: Math.ceil(explorePerNight / exploreParallel) * 11.5,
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
    // The last seeds build a demo and drive Chromium (~2.5 GB each): OOM at 1.5 GB per job.
    memGB: Math.ceil(seedJobs * 2.5 + 2),
    cpu: seedJobs,
    short: true,
    maxMinutes: 45,
    tags: ["weekly"],
    part: 1,
    estMinutes: 5,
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
      String(Math.max(2, seedLanes)),
      "--e2e-lanes",
      String(seedLanes),
    ],
    // The same lane ports and worktrees as seeds-e2e.
    excludes: ["seeds-e2e"],
    // Each warm lane holds a demo dev server plus a browser: ~3.5 GB, more while lanes build at once.
    memGB: Math.ceil(seedLanes * 5 + 2),
    cpu: Math.ceil(seedLanes * 1.25),
    maxMinutes: 90,
    tags: ["weekly"],
    part: 2,
    estMinutes: 25,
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
    `bun scripts/quality/mutation.ts --seeds --jobs ${seedJobs} --out ${join(logs, "mutation")} && bun scripts/quality/mutation.ts --concurrency 4 --parallel-modules 2 --out ${join(logs, "mutation")}`,
  ],
  excludes: ["seeds-all-unit"],
  memGB: 8,
  cpu: 5,
  short: true,
  maxMinutes: 60,
  tags: ["weekly"],
  part: 3,
  estMinutes: 8,
});
// W-1172: the whole dev-server suite in Firefox and WebKit on the node demo, sharded in parallel.
jobs.push({
  name: "browsers-full",
  title: "whole e2e suite in Firefox and WebKit (container), node demo",
  command: [
    "bun",
    "scripts/e2e-browsers.ts",
    "--mode",
    "full",
    "--shards",
    "2",
    "--parallel",
    allSuite ? "2" : "4",
    "--port-base",
    "6911",
    "--server-port",
    "3558",
    "--output",
    "test-results/browsers-full",
  ],
  excludes: ["e2e-prod-node", "browsers-public"],
  memGB: 13,
  cpu: allSuite ? 3 : 4,
  maxMinutes: 60,
  tags: ["weekly"],
  part: 3,
  estMinutes: allSuite ? 14 : 9,
});
/**
 * W-1178: weekly part 1, the DAST scan: OWASP ZAP (container, no network but the demo's port)
 * against an isolated node demo's production build, signed in, baseline + EmVB route inventory +
 * active scan (time box 40 min); an alert outside scripts/quality/zap-triage.json fails it.
 */
jobs.push({
  name: "zap",
  title: "ZAP baseline, API and signed-in active scan of the node production demo",
  command: ["bun", "scripts/quality/zap.ts", "--out", join(logs, "zap"), "--port", "7211"],
  memGB: 7,
  cpu: 3,
  maxMinutes: 60,
  tags: ["weekly"],
  part: 1,
  estMinutes: 20,
});
/**
 * W-1170: the historical upgrade matrix, in weekly part 2 and every release. Each 1.x release's
 * real site (.verify/upgrade-fixtures) upgraded straight, release by release, with EmDash,
 * interrupted and restored, then edited; any loss fails it.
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
    allSuite ? "3" : "4",
  ],
  memGB: 14,
  cpu: 4,
  maxMinutes: 45,
  tags: ["weekly", "release"],
  part: 2,
  estMinutes: allSuite ? 8 : 6.5,
});
/**
 * W-1179: the soak (scripts/quality/soak.ts) in weekly part 1: an hour on an isolated node dev
 * server (port 7411), its budgets in scripts/quality/budgets.json. A release can ask for a long
 * run, 1 to 24 hours: `--soak-minutes 1440`.
 * W-1185: the ecosystem fixtures (e2e/sites.e2e.ts) on both demos in parallel in weekly part 2,
 * the blog at 10,000 posts (2,000 on Cloudflare).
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
    memGB: 7,
    cpu: 2,
    maxMinutes: soakMinutes + 20,
    tags: ["weekly"],
    part: 1,
    estMinutes: soakMinutes + 1.5,
  },
  {
    name: "sites",
    title: "ecosystem fixtures on both demos, the blog at 10,000 posts (2,000 on Cloudflare)",
    command: [
      "bun",
      "scripts/e2e-full.ts",
      "--shards",
      "1",
      "--port-base",
      "7511",
      "e2e/sites.e2e.ts",
    ],
    env: {
      EMVB_E2E_NIGHTLY: "1",
      EMVB_SITES_POSTS: "10000",
      // Local D1 seeds posts too slowly for 10,000 in a night (over 20 minutes for a part).
      EMVB_SITES_POSTS_CLOUDFLARE: "2000",
    },
    excludes: ["e2e-prod-node", "e2e-prod-cf", "browsers-public"],
    memGB: 12,
    cpu: 3,
    short: true,
    maxMinutes: 45,
    tags: ["weekly"],
    part: 2,
    estMinutes: 3.5,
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
    "scripts/e2e-browsers.ts",
    "--mode",
    "matrix",
    "--parallel",
    "3",
    "--port-base",
    "7011",
    "--server-port",
    "3559",
    "--output",
    "test-results/matrix",
  ],
  excludes: ["e2e-prod-node", "e2e-prod-cf", "browsers-public"],
  memGB: 9,
  cpu: 3,
  short: true,
  maxMinutes: 45,
  tags: ["weekly"],
  part: 1,
  estMinutes: 2.5,
});
const weeklyParts = Math.max(1, ...jobs.map((j) => j.part ?? 1));
const part =
  profile === "weekly" ? Number(option("part") ?? weeklyPart(new Date(), weeklyParts)) : undefined;
if (part !== undefined && !(part >= 1 && part <= weeklyParts)) {
  throw new Error(`--part must be 1 to ${weeklyParts}`);
}

const only = list("only");
const skipped = list("skip");
const selected = profileJobs(jobs, profile, release, part).filter(
  (j) => (only.length === 0 || only.includes(j.name)) && !skipped.includes(j.name),
);
const plan = orderPlan(dedupeSuperseded(selected));
// When `fuzz` runs in the same plan with the exact same EMVB_FC_SEED, its 180 s time-boxed fuzz()
// targets strictly supersede the 60 s fuzz() pass inside `properties`; keep the fcParams() files.
if (plan.some((j) => j.name === "fuzz")) {
  const propJob = plan.find((j) => j.name === "properties");
  if (propJob) propJob.command = propertiesCommand(false);
}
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

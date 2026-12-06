/**
 * The whole e2e suite, fast (W-942, W-1096): both platforms at once, each split over several
 * Playwright runs (shards). Every run starts its own demo server on its own port, data folder
 * (W-1035), sign-in and Vite cache, so no two runs share a site: one worker per run, as the specs
 * expect, and many runs side by side. Spec files go to shards by their last measured duration.
 *
 *   bun run e2e:full [--shards n] [--platform node,cloudflare] [--port-base 4411]
 *                    [--only-shard k] [playwright args...]
 *     e.g. `bun run e2e:full e2e/devices.e2e.ts -g W-956`
 *
 *   --shards n      runs per platform (default EMVB_E2E_SHARDS, else from cores and memory; 1 is
 *                   the W-942 behaviour), or per platform: `--shards node=3,cloudflare=2`. A
 *                   file:line filter, `--shard` or a non-file filter
 *                   always runs one shard.
 *   --only-shard k  runs only shard k (1-based) of n on each platform (CI splits jobs this way).
 *   --port-base p   shard k's servers listen on p + 10k (node) and p + 10k + 1 (Cloudflare).
 *
 * Output goes to e2e/.results/<platform>.log (every shard's log, one after the other; also
 * <platform>-<k>.log per shard) and test-results/<platform>[-<k>]/; failures are listed at the end.
 * Measured file durations go to e2e/.results/timings.json (the next split uses them, over
 * e2e/timings.json). Traces are off unless you pass --trace. Exits non-zero when any run fails.
 */
import { existsSync, statSync } from "node:fs";
import { mkdir, rename, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { availableParallelism, totalmem } from "node:os";
import { join } from "node:path";
import { nightlySpecs } from "../playwright.shared.ts";
import {
  groupSeconds,
  mergeTimings,
  namedFiles,
  parseListTimings,
  partition,
  shardPorts,
  splitArgs,
  START_S,
  startGates,
  takeStartLock,
  type Timings,
} from "./e2e-shards.ts";

const root = join(import.meta.dir, "..");
const out = join(root, "e2e/.results");
await mkdir(out, { recursive: true });
const args = splitArgs(process.argv.slice(2));
const platforms = (args.platforms ?? ["node", "cloudflare"]) as ("node" | "cloudflare")[];
const portBase = args.portBase ?? 4411;

/**
 * Runs per platform when none is asked for: a quarter of the cores, at most 4, and one per 8 GB
 * of the machine's memory per platform (a node run holds about 4 GB, a Cloudflare one about
 * 5.5 GB, W-1096): 2 each on a 16-core, 39 GB machine, 1 on a CI runner.
 */
function defaultShards(): number {
  const env = Number(process.env["EMVB_E2E_SHARDS"]);
  if (env > 0) return env;
  const byCpu = Math.floor(availableParallelism() / 4);
  const byMemory = Math.floor(totalmem() / (8 * 2 ** 30) / platforms.length);
  return Math.max(1, Math.min(4, byCpu, byMemory));
}

const named = namedFiles(args.playwright);
const specs = (await Array.fromAsync(new Bun.Glob("e2e/*.e2e.ts").scan({ cwd: root })))
  .filter((spec) => !nightlySpecs.some((pattern) => pattern.test(spec)))
  .toSorted();
const filesNamed = named.files.length > 0;
const splittable = !named.lines && named.files.every((f) => existsSync(join(root, f)));
/** Runs for `platform`: as asked (`--shards 3` or `--shards node=3,cloudflare=2`), else the default. */
const shardsFor = (platform: string): number => {
  if (!splittable) return 1;
  const asked = typeof args.shards === "number" ? args.shards : args.shards?.[platform];
  return asked !== undefined && asked > 0 ? asked : defaultShards();
};
const split = platforms.some((p) => shardsFor(p) > 1);
const files = filesNamed ? named.files : specs;
// Positional arguments are the files; the rest (options, -g) go to every run.
const options = filesNamed
  ? args.playwright.filter((a) => !named.files.includes(a))
  : args.playwright;

const readTimings = async (path: string): Promise<Timings> => {
  if (!existsSync(path)) return {};
  try {
    return (await Bun.file(path).json()) as Timings;
  } catch {
    return {};
  }
};
const localTimings = join(out, "timings.json");
const timings = mergeTimings(
  await readTimings(join(root, "e2e/timings.json")),
  await readTimings(localTimings),
);

type Run = { platform: "node" | "cloudflare"; shard: number; files: string[] };
const runs: Run[] = platforms.flatMap((platform) => {
  const shards = shardsFor(platform);
  const groups =
    shards > 1
      ? partition(files, shards, timings[platform] ?? {}, START_S)
      : [filesNamed ? files : []];
  if (shards > 1) {
    const predicted = groupSeconds(groups, timings[platform] ?? {}).join(", ");
    process.stdout.write(`${platform}: ${groups.length} shards, predicted ${predicted} s\n`);
  }
  return groups
    .map((group, shard) => ({ platform, shard, files: group }))
    .filter((run) => args.only === undefined || run.shard === args.only - 1);
});

/**
 * Resolves once the run has signed in (its setup project wrote `auth` after `since`: the admin
 * loaded cleanly twice, so its server is past its first dependency optimisation), it has ended,
 * or `ms` have passed.
 */
async function warmedUp(auth: string, since: number, exited: Promise<number>, ms = 300_000) {
  const state = { ended: false };
  void exited.then(() => {
    state.ended = true;
  });
  const until = Date.now() + ms;
  while (Date.now() < until && !state.ended) {
    if (existsSync(auth) && statSync(auth).mtimeMs >= since) return;
    // oxlint-disable-next-line no-await-in-loop -- polls until the sign-in is saved
    await Bun.sleep(500);
  }
}

/** Whether nothing listens on `port` (a busy port would make Vite quietly pick the next one). */
const portFree = (port: number) =>
  new Promise<boolean>((resolve) => {
    const probe = createServer()
      .once("error", () => resolve(false))
      .once("listening", () => probe.close(() => resolve(true)))
      .listen(port, "127.0.0.1");
  });

/**
 * A shard's own Vite cache starts as a copy of the first shard's (copy-on-write where the disk
 * can), taken again whenever that one is newer: by then the first shard has signed in, so its
 * cache holds every dependency the admin needs and the copy's own server optimises nothing
 * (a node dev server takes 3–4 GB while it does). Vite checks the copy's hash anyway.
 */
/** When a Vite cache last optimised its dependencies; -1 when it hasn't. */
const stamp = (dir: string) => {
  const meta = join(dir, "deps", "_metadata.json");
  return existsSync(meta) ? statSync(meta).mtimeMs : -1;
};
async function seedViteCache(platform: "node" | "cloudflare", shard: number, cacheRel?: string) {
  const demo = join(root, "demos", platform === "node" ? "node" : "cloudflare");
  const from = join(demo, "node_modules/.vite");
  const to = cacheRel ? join(demo, cacheRel) : join(demo, `node_modules/.vite-e2e-${shard + 1}`);
  if ((!cacheRel && shard === 0) || to === from || stamp(from) < 0 || stamp(to) >= stamp(from))
    return;
  await rm(to, { recursive: true, force: true });
  await Bun.spawn(["cp", "-a", "--reflink=auto", from, to]).exited;
}

// W-1096: a platform's runs start one after another, each once the one before has signed in on
// its warm server: six dev servers optimising their dependencies at once ran a 15 GB cap out of
// memory.
const turn = startGates();
const started = Date.now();
const jsonOut = process.env["PLAYWRIGHT_JSON_OUTPUT_NAME"];
const customBase = portBase !== 4411;
const shardJsonPath = (shardIndex: number, name: string) =>
  jsonOut && runs.length > 1
    ? jsonOut.replace(/(\.json)?$/, `.${name}-${shardIndex}.json`)
    : jsonOut;
const results = await Promise.all(
  runs.map(async ({ platform, shard, files: group }, runIndex) => {
    const name = split ? `${platform}-${shard + 1}` : platform;
    const tag = customBase ? `p${portBase}-${name}` : name;
    const ports = shardPorts(portBase, shard);
    const done = await turn(platform);
    // One server starting at a time across every e2e:full on the machine (verify runs each demo
    // as its own); given back once this run has signed in, like the platform's turn.
    const unlock = await takeStartLock(join(out, ".start.lock"));
    const port = platform === "node" ? ports.node : ports.cloudflare;
    if (!(await portFree(port))) {
      done();
      unlock();
      const message = `port ${port} is in use: stop what listens there or pass another --port-base`;
      return {
        platform,
        name,
        code: 1,
        summary: message,
        failures: [],
        minutes: "0.0",
        stdout: message,
      };
    }
    const viteCache = customBase
      ? `node_modules/.vite-e2e-${portBase}-${shard + 1}`
      : shard > 0
        ? `node_modules/.vite-e2e-${shard + 1}`
        : undefined;
    await seedViteCache(platform, shard, viteCache);
    const runStarted = Date.now();
    const authDir = customBase
      ? `e2e/.auth-${portBase}/shard-${shard + 1}`
      : shard > 0
        ? `e2e/.auth/shard-${shard + 1}`
        : "e2e/.auth";
    const shardJson = shardJsonPath(runIndex, name);
    const child = Bun.spawn(
      [
        "bunx",
        "playwright",
        "test",
        `--project=${platform}`,
        // Each run has its own results folder: one cleaning it must not break another.
        `--output=test-results/${tag}`,
        // Recording a trace for every test costs about a third of the CPU; re-run one with --trace on.
        ...(options.some((arg) => arg.startsWith("--trace")) ? [] : ["--trace=off"]),
        ...options,
        ...group,
      ],
      {
        cwd: root,
        env: {
          ...process.env,
          EMVB_E2E_PLATFORM: platform,
          CI: process.env["CI"] ?? "1",
          EMVB_E2E_NODE_PORT: String(ports.node),
          EMVB_E2E_CF_PORT: String(ports.cloudflare),
          ...(shardJson ? { PLAYWRIGHT_JSON_OUTPUT_NAME: shardJson } : {}),
          // Shard 0 on default portBase keeps the usual sign-in file and Vite cache; others get their own.
          ...(customBase || shard > 0 ? { EMVB_E2E_AUTH_DIR: authDir } : {}),
          ...(viteCache ? { EMVB_VITE_CACHE: viteCache } : {}),
        },
        stdout: "pipe",
        stderr: "pipe",
      },
    );
    void warmedUp(join(root, authDir, `${platform}.json`), runStarted, child.exited).then(() => {
      unlock();
      done();
    });
    const [stdout, stderr] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
    ]);
    const code = await child.exited;
    await Bun.write(join(out, `${tag}.log`), stdout + stderr);
    const summary = (stdout.match(/^\s+\d+ (passed|failed|flaky|skipped|did not run).*$/gm) ?? [])
      .map((line) => line.trim())
      .join(", ");
    const failures = stdout.match(/^\s+✘.*$/gm) ?? [];
    const minutes = ((Date.now() - runStarted) / 60_000).toFixed(1);
    return { platform, name, code, summary, failures, minutes, stdout: stdout + stderr, shardJson };
  }),
);

// Merge per-shard Playwright JSON reports back into PLAYWRIGHT_JSON_OUTPUT_NAME when sharded.
if (jsonOut && runs.length > 1) {
  const suites: unknown[] = [];
  const errors: unknown[] = [];
  let baseReport: Record<string, unknown> | undefined;
  for (const r of results) {
    const file = "shardJson" in r ? r.shardJson : undefined;
    if (!file || !existsSync(file)) continue;
    // oxlint-disable-next-line no-await-in-loop -- a handful of shard files
    const parsed = (await Bun.file(file).json()) as {
      suites?: unknown[];
      errors?: unknown[];
    } & Record<string, unknown>;
    baseReport ??= parsed;
    if (Array.isArray(parsed.suites)) suites.push(...parsed.suites);
    if (Array.isArray(parsed.errors)) errors.push(...parsed.errors);
    // oxlint-disable-next-line no-await-in-loop -- clean up shard fragment
    await rm(file, { force: true });
  }
  if (baseReport) {
    await Bun.write(jsonOut, JSON.stringify({ ...baseReport, suites, errors }, null, 2));
  }
}

const fresh: Timings = {};
for (const result of results) {
  fresh[result.platform] = { ...fresh[result.platform], ...parseListTimings(result.stdout) };
}
const timingsTmp = `${localTimings}.${process.pid}.tmp`;
await Bun.write(
  timingsTmp,
  `${JSON.stringify(mergeTimings(await readTimings(localTimings), fresh), null, 2)}\n`,
);
await rename(timingsTmp, localTimings);
if (split) {
  // The usual per-platform log, for anyone who reads e2e/.results/<platform>.log.
  for (const platform of platforms) {
    const logs = results.filter((r) => r.platform === platform).map((r) => r.stdout);
    if (logs.length > 0) await Bun.write(join(out, `${platform}.log`), logs.join("\n"));
  }
}

const minutes = ((Date.now() - started) / 60_000).toFixed(1);
const print = (line: string) => process.stdout.write(`${line}\n`);
for (const { name, code, summary, failures, minutes: took } of results) {
  print(
    `${name}: ${code === 0 ? "ok" : `exit ${code}`} — ${summary || "no summary"} [${took} min]`,
  );
  for (const line of failures) print(`  ${line.trim()}`);
}
print(`e2e:full finished in ${minutes} min; logs in e2e/.results/`);
process.exit(results.every((r) => r.code === 0) ? 0 : 1);

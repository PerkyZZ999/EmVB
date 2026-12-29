/**
 * W-1166b: a small grey-box fuzzer for EmVB's pure-TS untrusted-input targets
 * (`packages/emvb/test/fuzz/targets.ts`), with no new dependency:
 *
 *   bun run fuzz:greybox --target svg-upload --seconds 60 [--seed 1] [--strategy greybox|plain]
 *   bun run fuzz:greybox --all --seconds 120 [--parallel 5] (nightly: each target, up to N at once)
 *   bun run fuzz:greybox --compare --target svg-upload --seconds 60 --trials 5
 *
 * Feedback: block coverage through `node:inspector`'s `Profiler.takePreciseCoverage` (call counts;
 * each take resets them). Bun 1.4 implements it on JSC and runs this ~40 % faster than Node; the
 * plan's Node 24+/V8 works too (`node scripts/quality/greybox.ts …`, native type stripping), and
 * the test runs both. The blocks of `packages/emvb/src` an input ran, with AFL-style hit-count
 * buckets, are its features; an input that reaches a new one is kept in the queue. `--feedback
 * cost` also keeps an input that is the slowest per byte so far (PerfFuzz-style), which climbs
 * towards ReDoS shapes that coverage can't see (a regex's work is native). New inputs come from
 * the target's fast-check arbitrary and the corpus (`test/corpus/<target>/`), then from
 * mutations: string splices with the target's tokens, slice repetition, deletion and crossover;
 * JSON values through the same structural mutations as `mutatedArb`. A failed oracle stops the
 * target, saves the input to the corpus (unless `--no-save`) and exits 1. `--strategy plain` is
 * plain fast-check sampling on the same budget. `--json` prints one JSON line per target.
 */
import { spawn, spawnSync } from "node:child_process";
import { Session } from "node:inspector/promises";
import * as fc from "fast-check";
import {
  mutateJson,
  mutationArb,
  cloneValue,
  jsonPaths,
} from "../../packages/emvb/test/arbitraries/untrusted.ts";
import { corpusEntries, saveCorpusEntry } from "../../packages/emvb/test/fuzz/corpus.ts";
import { OracleError, TARGETS, type FuzzTarget } from "../../packages/emvb/test/fuzz/targets.ts";

/** Deterministic 32-bit PRNG (mulberry32): the same seed replays the same run. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** AFL's hit-count buckets: 1, 2, 3, 4–7, 8–15, 16–31, 32–127, 128+. */
export function bucket(count: number): number {
  if (count <= 3) return count;
  if (count < 8) return 4;
  if (count < 16) return 5;
  if (count < 32) return 6;
  return count < 128 ? 7 : 8;
}

type ScriptCoverage = {
  scriptId: string;
  url: string;
  functions: { ranges: { startOffset: number; endOffset: number; count: number }[] }[];
};

/** The (block, bucket) features of one run, for scripts whose URL `keep` accepts. */
export function coverageFeatures(
  scripts: readonly ScriptCoverage[],
  keep: (url: string) => boolean,
): Set<string> {
  const out = new Set<string>();
  for (const script of scripts) {
    if (!keep(script.url)) continue;
    for (const fn of script.functions)
      for (const r of fn.ranges)
        if (r.count > 0)
          out.add(`${script.scriptId}:${r.startOffset}:${r.endOffset}:${bucket(r.count)}`);
  }
  return out;
}

const pick = <T>(list: readonly T[], r: () => number): T =>
  list[Math.floor(r() * list.length)] as T;

/**
 * One to four stacked string mutations: a token or a slice of another input inserted, a slice
 * repeated (2–64 times), a slice deleted, a character replaced, or a crossover with `others`.
 */
export function mutateString(
  s: string,
  r: () => number,
  tokens: readonly string[],
  others: readonly string[],
): string {
  let out = s;
  const ops = 1 + Math.floor(r() * 4);
  for (let k = 0; k < ops; k++) {
    const at = Math.floor(r() * (out.length + 1));
    const end = Math.min(out.length, at + 1 + Math.floor(r() * 16));
    const other = others.length > 0 ? pick(others, r) : "";
    switch (Math.floor(r() * 6)) {
      case 0:
        out = out.slice(0, at) + (tokens.length > 0 ? pick(tokens, r) : "<") + out.slice(at);
        break;
      case 1:
        out =
          out.slice(0, at) + out.slice(at, end).repeat(2 + Math.floor(r() * 63)) + out.slice(end);
        break;
      case 2:
        out = out.slice(0, at) + out.slice(end);
        break;
      case 3:
        out = out.slice(0, at) + String.fromCharCode(Math.floor(r() * 128)) + out.slice(at + 1);
        break;
      case 4: {
        const from = Math.floor(r() * (other.length + 1));
        out = out.slice(0, at) + other.slice(from, from + 1 + Math.floor(r() * 32)) + out.slice(at);
        break;
      }
      default:
        out = out.slice(0, at) + other.slice(Math.floor(r() * (other.length + 1)));
    }
  }
  return out.slice(0, 16 * 1024);
}

const kindOf = (v: unknown) => (Array.isArray(v) ? "array" : v === null ? "null" : typeof v);
/** The same kind of root and, for an object, the same keys holding the same kinds. */
function sameShape(a: unknown, b: unknown): boolean {
  if (kindOf(a) !== kindOf(b)) return false;
  if (kindOf(a) !== "object") return true;
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  const keys = Object.keys(y);
  return Object.keys(x).length === keys.length && keys.every((k) => kindOf(x[k]) === kindOf(y[k]));
}

/**
 * A JSON input with one to three structural mutations, or a subtree grafted from `others`. The
 * root and its own keys keep their kinds (a target reads its input's named parts), so only what's
 * inside them changes.
 */
export async function mutateValue(
  value: unknown,
  r: () => number,
  others: readonly unknown[],
): Promise<unknown> {
  let out = cloneValue(value);
  const ops = 1 + Math.floor(r() * 3);
  for (let k = 0; k < ops; k++) {
    if (others.length > 0 && r() < 0.25) {
      const donor = pick(others, r);
      const paths = jsonPaths(donor);
      const from = pick(paths, r);
      const graft = from.reduce<unknown>(
        (v, step) => (v as Record<string | number, unknown>)?.[step],
        donor,
      );
      out = mutateJson(out, { kind: "set", at: Math.floor(r() * 1e9), leaf: graft, times: 1 });
    } else {
      // oxlint-disable-next-line no-await-in-loop -- each mutation applies to the last one's result
      const [m] = await fc.sample(mutationArb, { seed: Math.floor(r() * 2 ** 31), numRuns: 1 });
      if (m) out = mutateJson(out, m);
    }
    if (!sameShape(out, value)) out = cloneValue(value);
  }
  return out;
}

export type TargetRun = {
  target: string;
  strategy: "greybox" | "plain";
  feedback: "coverage" | "cost";
  seed: number;
  runs: number;
  /** Inputs kept for new coverage (greybox only). */
  kept: number;
  features: number;
  /** Ms from start to the first failed oracle; null when none failed within the budget. */
  msToFind: number | null;
  error?: string;
  saved?: string;
};

const PRODUCT = (url: string) => url.includes("/packages/emvb/src/") && !/\.test\.tsx?$/.test(url);

/** Runs one target for `seconds`; stops at the first failed oracle. */
export async function fuzzTarget(
  target: FuzzTarget,
  opts: {
    seconds: number;
    seed: number;
    strategy: "greybox" | "plain";
    feedback?: "coverage" | "cost";
    save?: boolean;
  },
): Promise<TargetRun> {
  const r = rng(opts.seed);
  const feedback = opts.feedback ?? "coverage";
  const result: TargetRun = {
    target: target.name,
    strategy: opts.strategy,
    feedback,
    seed: opts.seed,
    runs: 0,
    kept: 0,
    features: 0,
    msToFind: null,
  };
  const session = new Session();
  if (opts.strategy === "greybox") {
    session.connect();
    await session.post("Profiler.enable");
    await session.post("Profiler.startPreciseCoverage", { callCount: true, detailed: true });
    // The first take holds everything module loading ran; start from a clean count.
    await session.post("Profiler.takePreciseCoverage");
  }
  const seen = new Set<string>();
  const queue: unknown[] = [];
  let slowest = 0;
  const fresh = (n: number) =>
    fc.sample(target.arb, { seed: Math.floor(r() * 2 ** 31), numRuns: n });
  const pending: unknown[] =
    opts.strategy === "greybox"
      ? [...corpusEntries(target.name).map((e) => e.input), ...(await fresh(32))]
      : [];
  const start = performance.now();
  const deadline = start + opts.seconds * 1000;
  try {
    // At least one run: a slow start must not report a clean target that never ran.
    while (result.runs === 0 || performance.now() < deadline) {
      let input: unknown;
      if (pending.length > 0) input = pending.shift();
      else if (opts.strategy === "plain" || queue.length === 0 || r() < 0.1) {
        pending.push(...(await fresh(16)));
        continue;
      } else {
        // Favour recent finds: they sit at the frontier.
        const parent = queue[Math.floor(queue.length * Math.sqrt(r()))];
        input =
          target.kind === "string"
            ? mutateString(
                String(parent),
                r,
                target.tokens ?? [],
                queue.filter((q) => typeof q === "string") as string[],
              )
            : await mutateValue(parent, r, queue);
      }
      result.runs++;
      const t0 = performance.now();
      try {
        // oxlint-disable-next-line no-await-in-loop -- one input at a time: coverage is per input
        await target.run(cloneValue(input));
      } catch (error) {
        result.msToFind = Math.round(performance.now() - start);
        result.error = String((error as Error)?.message ?? error).slice(0, 300);
        if (!(error instanceof OracleError)) result.error = `harness: ${result.error}`;
        if (opts.save !== false)
          result.saved = saveCorpusEntry({
            target: target.name,
            found: `W-1166b greybox (${opts.strategy}, seed ${opts.seed}): ${result.error.slice(0, 160)}`,
            input,
          });
        break;
      }
      const cost = (performance.now() - t0) / Math.max(1, JSON.stringify(input)?.length ?? 1);
      if (opts.strategy !== "greybox") continue;
      // oxlint-disable-next-line no-await-in-loop -- coverage of the input that just ran
      const { result: scripts } = (await session.post("Profiler.takePreciseCoverage")) as {
        result: ScriptCoverage[];
      };
      let novel = false;
      for (const f of coverageFeatures(scripts, PRODUCT))
        if (!seen.has(f)) {
          seen.add(f);
          novel = true;
        }
      if (feedback === "cost" && cost > slowest * 1.1) {
        slowest = cost;
        novel = true;
      }
      if (novel) {
        queue.push(input);
        result.kept++;
      }
    }
  } finally {
    if (opts.strategy === "greybox") {
      await session.post("Profiler.stopPreciseCoverage");
      session.disconnect();
    }
  }
  result.features = seen.size;
  return result;
}

const median = (xs: readonly number[]): number => {
  const s = xs.toSorted((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? (s[mid] as number) : ((s[mid - 1] as number) + (s[mid] as number)) / 2;
};

/** Per strategy: trials, how many found the bug, and the median time to find (a miss counts as the budget). */
export function summarize(
  runs: readonly TargetRun[],
  seconds: number,
): Record<string, { trials: number; found: number; medianMsToFind: number; medianRuns: number }> {
  const out: Record<
    string,
    { trials: number; found: number; medianMsToFind: number; medianRuns: number }
  > = {};
  for (const key of new Set(runs.map((x) => `${x.strategy}/${x.feedback}`))) {
    const mine = runs.filter((x) => `${x.strategy}/${x.feedback}` === key);
    out[key] = {
      trials: mine.length,
      found: mine.filter((x) => x.msToFind !== null).length,
      medianMsToFind: median(mine.map((x) => x.msToFind ?? seconds * 1000)),
      medianRuns: median(mine.map((x) => x.runs)),
    };
  }
  return out;
}

const print = (line: string) => process.stdout.write(`${line}\n`);

function option(args: readonly string[], name: string): string | undefined {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
}

/** Runs `items` with at most `limit` concurrent workers, preserving input order in results. */
export async function runPool<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const out = Array.from<R>({ length: items.length });
  let next = 0;
  const slots = Math.max(1, Math.min(limit, items.length));
  await Promise.all(
    Array.from({ length: slots }, async () => {
      while (next < items.length) {
        const index = next++;
        // oxlint-disable-next-line no-await-in-loop -- one item per worker slot at a time
        out[index] = await worker(items[index] as T);
      }
    }),
  );
  return out;
}

function spawnTarget(
  name: string,
  opts: {
    seconds: number;
    seed: number;
    strategy: "greybox" | "plain";
    feedback: "coverage" | "cost";
    json: boolean;
    save: boolean;
  },
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(
      process.execPath,
      [
        import.meta.filename,
        "--target",
        name,
        "--seconds",
        String(opts.seconds),
        "--seed",
        String(opts.seed),
        "--strategy",
        opts.strategy,
        "--feedback",
        opts.feedback,
        ...(opts.json ? ["--json"] : []),
        ...(opts.save ? [] : ["--no-save"]),
      ],
      { stdio: ["ignore", "pipe", "pipe"] },
    );
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.on("close", (code) => resolve({ code: code ?? 1, stdout, stderr }));
  });
}

async function main(args: readonly string[]): Promise<number> {
  const seconds = Number(option(args, "seconds") ?? 30);
  const seed = Number(option(args, "seed") ?? Date.now() % 2 ** 31);
  const strategy = option(args, "strategy") === "plain" ? "plain" : "greybox";
  const feedback = option(args, "feedback") === "cost" ? "cost" : "coverage";
  const parallel = Math.max(1, Number(option(args, "parallel") ?? 1) || 1);
  const json = args.includes("--json");
  const save = !args.includes("--no-save");
  const names = args.includes("--all")
    ? Object.keys(TARGETS)
    : (option(args, "targets") ?? option(args, "target") ?? "").split(",").filter(Boolean);
  const targets = TARGETS as Record<string, FuzzTarget>;
  for (const name of names)
    if (!targets[name]) throw new Error(`no target "${name}": ${Object.keys(TARGETS).join(", ")}`);

  if (args.includes("--compare")) {
    // Each trial in its own process, so JIT warm-up and module state don't carry over.
    const trials = Number(option(args, "trials") ?? 5);
    const runs: TargetRun[] = [];
    for (const [s, f] of [
      ["plain", "coverage"],
      ["greybox", "coverage"],
      ["greybox", "cost"],
    ] as const)
      for (let k = 0; k < trials; k++) {
        const child = spawnSync(
          process.execPath,
          [
            import.meta.filename,
            "--target",
            names[0] ?? "",
            "--seconds",
            String(seconds),
            "--seed",
            String(seed + k),
            "--strategy",
            s,
            "--feedback",
            f,
            "--json",
            "--no-save",
          ],
          { encoding: "utf8", timeout: (seconds + 120) * 1000 },
        );
        const line = child.stdout.trim().split("\n").at(-1) ?? "";
        const run = JSON.parse(line) as TargetRun;
        runs.push(run);
        print(JSON.stringify(run));
      }
    print(JSON.stringify({ compare: names[0], seconds, summary: summarize(runs, seconds) }));
    return 0;
  }

  if (parallel > 1 && names.length > 1) {
    // Each target gets its own process and inspector coverage session, up to `parallel` at once.
    const results = await runPool(names, parallel, (name) =>
      spawnTarget(name, { seconds, seed, strategy, feedback, json, save }),
    );
    for (const r of results) {
      if (r.stdout) process.stdout.write(r.stdout);
      if (r.stderr) process.stderr.write(r.stderr);
    }
    return results.every((r) => r.code === 0) ? 0 : 1;
  }

  let failed = false;
  for (const name of names) {
    // oxlint-disable-next-line no-await-in-loop -- targets run one after the other, each in its box
    const run = await fuzzTarget(targets[name] as FuzzTarget, {
      seconds,
      seed,
      strategy,
      feedback,
      save,
    });
    failed ||= run.msToFind !== null;
    print(
      json
        ? JSON.stringify(run)
        : `${name}: ${run.runs} runs, ${run.kept} kept, ${run.features} features${run.msToFind === null ? "" : `; FAILED after ${run.msToFind} ms: ${run.error}${run.saved ? `\n  saved to ${run.saved}` : ""}`}`,
    );
  }
  return failed ? 1 : 0;
}

if (import.meta.main) process.exit(await main(process.argv.slice(2)));

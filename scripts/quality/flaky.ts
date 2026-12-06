/**
 * W-1183: flakiness hunting, nightly.
 *
 *   bun scripts/quality/flaky.ts unit [--seed n] [--orders k] [--parallel n] [--out <dir>] [paths…]
 *     `bun test --randomize --seed=<seed + i>` for i < k (default: the date as YYYYMMDD, 1 order,
 *     the whole unit suite). A test that fails is run again in file order: passing there makes it
 *     order-dependent (class "flaky"); failing there too makes it a plain failure ("unverified":
 *     not a flake, a defect to triage).
 *   bun scripts/quality/flaky.ts e2e [--since <ref>] [--repeat 3] [--out <dir>] [specs…]
 *     Playwright `--repeat-each` on the e2e specs changed since <ref> (default: main's merge-base,
 *     or the last commit a day ago when that is older),
 *     on the node demo through e2e-full. A test that fails some repeats is "flaky"; every repeat,
 *     "unverified".
 *
 * Both print the seed and exact command, write `<out>/run.json` (tests, failures, flake rate) and
 * add what they found to the ledger (`--ledger`, default `.verify/flaky.json`): one entry per test: class, how
 * it failed, first and last seen, how often. Exit 1 when anything failed.
 */
import { existsSync, readFileSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import type { DefectClass } from "./report.ts";
import { nightlySeed } from "../verify-plan.ts";

const ROOT = join(import.meta.dir, "../..");
const UNIT_PATHS = ["./packages", "./scripts", "./test", "./examples"];

/** `timedOut`: it failed on bun's per-test time limit, not an assertion. */
export type Case = { file: string; name: string; failed: boolean; timedOut?: boolean };

const unxml = (s: string) =>
  s
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replaceAll("&#10;", "\n")
    .replaceAll("&amp;", "&");

/** The test cases of a bun junit report (`--reporter=junit`), failed or not. */
export function junitCases(xml: string): Case[] {
  const cases: Case[] = [];
  for (const m of xml.matchAll(/<testcase ([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g)) {
    const attrs = Object.fromEntries(
      [...(m[1] ?? "").matchAll(/(\w+)="([^"]*)"/g)].map((a) => [a[1], unxml(a[2] ?? "")]),
    );
    const name = [attrs["classname"], attrs["name"]].filter(Boolean).join(" > ");
    const body = m[3] ?? "";
    cases.push({
      file: attrs["file"] ?? "",
      name,
      failed: /<failure|<error/.test(body),
      ...(/type="TimeoutError"/.test(body) ? { timedOut: true } : {}),
    });
  }
  return cases;
}

type PwResult = { status: string };
type PwTest = { results: PwResult[]; status?: string };
type PwSpec = { title: string; file: string; tests: PwTest[] };
type PwSuite = { title: string; specs?: PwSpec[]; suites?: PwSuite[] };

/** Per test of a Playwright JSON report (repeats grouped): how many runs failed of how many. */
export function playwrightRepeats(report: {
  suites: PwSuite[];
}): { file: string; name: string; runs: number; failed: number }[] {
  const out = new Map<string, { file: string; name: string; runs: number; failed: number }>();
  const walk = (suite: PwSuite, path: string[]) => {
    for (const spec of suite.specs ?? []) {
      const name = [...path, spec.title].filter(Boolean).join(" > ");
      const key = `${spec.file}::${name}`;
      const entry = out.get(key) ?? { file: spec.file, name, runs: 0, failed: 0 };
      for (const t of spec.tests) {
        // A test's last result is its outcome (retries are off here: one result per repeat).
        const last = t.results.at(-1)?.status;
        if (last === undefined || last === "skipped") continue;
        entry.runs++;
        if (last !== "passed") entry.failed++;
      }
      out.set(key, entry);
    }
    for (const child of suite.suites ?? []) walk(child, [...path, child.title]);
  };
  for (const suite of report.suites) walk(suite, []);
  return [...out.values()].filter((e) => e.runs > 0);
}

export type Finding = {
  id: string;
  kind: "unit-order" | "e2e-repeat";
  class: DefectClass;
  detail: string;
};

/**
 * Unit: a failure under a random order that passes in file order is order-dependent (flaky); one
 * that fails in file order too is a real failure, left unverified for triage.
 */
export function classifyUnit(
  randomFailures: readonly (Case & { seed: number })[],
  fileOrder: readonly Case[],
): Finding[] {
  const seen = new Map<string, Finding>();
  for (const f of randomFailures) {
    const id = `${f.file} > ${f.name}`;
    if (seen.has(id)) continue;
    const again = fileOrder.find((c) => c.file === f.file && c.name === f.name);
    seen.set(
      id,
      again && !again.failed
        ? {
            id,
            kind: "unit-order",
            class: "flaky",
            // A timeout in the loaded random-order run that passes alone is a slow test, not an
            // order dependence.
            detail: f.timedOut
              ? `timed out with bun test --randomize --seed=${f.seed} (a loaded parallel run), passes in file order: too slow, not order-dependent`
              : `order-dependent: fails with bun test --randomize --seed=${f.seed}, passes in file order`,
          }
        : {
            id,
            kind: "unit-order",
            class: "unverified",
            detail: `fails with --seed=${f.seed} and in file order too: a failure, not a flake`,
          },
    );
  }
  return [...seen.values()];
}

export function classifyRepeats(
  repeats: readonly { file: string; name: string; runs: number; failed: number }[],
): Finding[] {
  return repeats
    .filter((r) => r.failed > 0)
    .map((r) => ({
      id: `${r.file} > ${r.name}`,
      kind: "e2e-repeat",
      class: r.failed < r.runs ? "flaky" : "unverified",
      detail:
        r.failed < r.runs
          ? `failed ${r.failed} of ${r.runs} repeats`
          : `failed all ${r.runs} repeats: a failure, not a flake`,
    }));
}

export type LedgerEntry = Finding & {
  firstSeen: string;
  lastSeen: string;
  lastRun: string;
  count: number;
};
export type Ledger = { entries: LedgerEntry[] };

/** Adds a run's findings to the ledger: new tests get an entry, known ones a later date and count. */
export function updateLedger(
  ledger: Ledger,
  findings: readonly Finding[],
  runName: string,
  at: string,
): Ledger {
  const entries = ledger.entries.map((e) => ({ ...e }));
  for (const f of findings) {
    const known = entries.find((e) => e.id === f.id && e.kind === f.kind);
    if (known) Object.assign(known, f, { lastSeen: at, lastRun: runName, count: known.count + 1 });
    else entries.push({ ...f, firstSeen: at, lastSeen: at, lastRun: runName, count: 1 });
  }
  return { entries };
}

function arg(argv: readonly string[], name: string): string | undefined {
  const i = argv.indexOf(`--${name}`);
  return i === -1 ? undefined : argv[i + 1];
}
const positional = (argv: readonly string[]) =>
  argv.filter((a, i) => !a.startsWith("--") && !(argv[i - 1] ?? "").startsWith("--"));

const print = (line: string) => process.stdout.write(`${line}\n`);

async function run(command: string[], env: Record<string, string> = {}): Promise<number> {
  print(`$ ${command.join(" ")}`);
  return Bun.spawn(command, {
    cwd: ROOT,
    env: { ...process.env, ...env },
    stdout: "inherit",
    stderr: "inherit",
  }).exited;
}

async function unit(argv: string[], out: string) {
  const seed = Number(
    arg(argv, "seed") ?? process.env["EMVB_ORDER_SEED"] ?? nightlySeed(new Date()),
  );
  const orders = Number(arg(argv, "orders") ?? 1);
  const parallel = arg(argv, "parallel");
  const paths = positional(argv.slice(1));
  const targets = paths.length > 0 ? paths : UNIT_PATHS;
  const failures: (Case & { seed: number })[] = [];
  let tests = 0;
  for (let i = 0; i < orders; i++) {
    const xml = join(out, `unit-${seed + i}.xml`);
    // oxlint-disable-next-line no-await-in-loop -- one order after another
    await run([
      "bun",
      "test",
      "--randomize",
      `--seed=${seed + i}`,
      ...(parallel ? [`--parallel=${parallel}`, "--no-isolate"] : []),
      "--reporter=junit",
      `--reporter-outfile=${xml}`,
      ...targets,
    ]);
    // oxlint-disable-next-line no-await-in-loop -- same
    const cases = existsSync(xml) ? junitCases(await readFile(xml, "utf8")) : [];
    if (cases.length === 0) throw new Error(`no junit report from the --seed=${seed + i} run`);
    tests += cases.length;
    for (const c of cases) if (c.failed) failures.push({ ...c, seed: seed + i });
  }
  let fileOrder: Case[] = [];
  if (failures.length > 0) {
    const files = [...new Set(failures.map((f) => f.file))];
    const xml = join(out, "unit-file-order.xml");
    await run([
      "bun",
      "test",
      "--reporter=junit",
      `--reporter-outfile=${xml}`,
      ...files.map((f) => (/^[./]/.test(f) ? f : `./${f}`)),
    ]);
    fileOrder = existsSync(xml) ? junitCases(await readFile(xml, "utf8")) : [];
  }
  return {
    what: { seed, orders, paths: targets },
    tests,
    findings: classifyUnit(failures, fileOrder),
  };
}

async function changedSpecs(since: string): Promise<string[]> {
  const proc = Bun.spawn(["git", "diff", "--name-only", since, "--", "e2e"], {
    cwd: ROOT,
    stdout: "pipe",
  });
  const text = await new Response(proc.stdout).text();
  await proc.exited;
  return text.split("\n").filter((f) => f.endsWith(".e2e.ts") && existsSync(join(ROOT, f)));
}

const git = async (...args: string[]) => {
  const proc = Bun.spawn(["git", ...args], { cwd: ROOT, stdout: "pipe", stderr: "ignore" });
  const text = (await new Response(proc.stdout).text()).trim();
  return (await proc.exited) === 0 ? text : "";
};

/**
 * The older of main's merge-base (a branch's own changes) and the last commit a day ago (a night
 * on main, where the merge-base is HEAD itself).
 */
async function defaultSince(): Promise<string> {
  const base = (await git("merge-base", "HEAD", "main")) || "HEAD";
  const dayAgo = await git("rev-list", "-1", "--before=24 hours ago", "HEAD");
  return dayAgo ? (await git("merge-base", base, dayAgo)) || base : base;
}

async function e2e(argv: string[], out: string) {
  const repeat = Number(arg(argv, "repeat") ?? 3);
  const shards = Math.max(1, Number(arg(argv, "shards") ?? 1) || 1);
  const given = positional(argv.slice(1));
  let since = arg(argv, "since");
  if (given.length === 0 && since === undefined) since = await defaultSince();
  const specs = given.length > 0 ? given : await changedSpecs(since ?? "HEAD");
  if (specs.length === 0) {
    print(`flaky e2e: no spec changed since ${since}`);
    return { what: { since, repeat, specs }, tests: 0, findings: [] };
  }
  const json = join(out, "e2e.json");
  await run(
    [
      "bun",
      "scripts/e2e-full.ts",
      "--platform",
      "node",
      "--shards",
      String(Math.min(shards, specs.length)),
      "--port-base",
      arg(argv, "port-base") ?? "4911",
      ...specs,
      `--repeat-each=${repeat}`,
      "--reporter=list,json",
    ],
    { PLAYWRIGHT_JSON_OUTPUT_NAME: json, CI: "1" },
  );
  if (!existsSync(json)) throw new Error("no Playwright JSON report");
  const repeats = playwrightRepeats(
    JSON.parse(await readFile(json, "utf8")) as { suites: PwSuite[] },
  );
  return {
    what: { since, repeat, specs },
    tests: repeats.reduce((n, r) => n + r.runs, 0),
    findings: classifyRepeats(repeats),
  };
}

async function main(argv: string[]): Promise<number> {
  const mode = argv[0];
  if (mode !== "unit" && mode !== "e2e") throw new Error("usage: flaky.ts unit|e2e [options]");
  const out = resolve(arg(argv, "out") ?? join(ROOT, ".verify", "flaky"));
  await mkdir(out, { recursive: true });
  const result = mode === "unit" ? await unit(argv, out) : await e2e(argv, out);
  const flaky = result.findings.filter((f) => f.class === "flaky").length;
  const summary = {
    mode,
    ...result.what,
    tests: result.tests,
    failures: result.findings.length,
    flaky,
    // Target < 0.5 % (PLAN_1.7).
    flakeRatePct: result.tests === 0 ? 0 : Number(((100 * flaky) / result.tests).toFixed(3)),
    findings: result.findings,
  };
  // verify.ts runs each job in its own folder under the run: the run's name keys the ledger entries.
  const runName = basename(resolve(out, ".."));
  const ledgerPath = resolve(arg(argv, "ledger") ?? join(ROOT, ".verify", "flaky.json"));
  const ledger = (
    existsSync(ledgerPath) ? JSON.parse(readFileSync(ledgerPath, "utf8")) : { entries: [] }
  ) as Ledger;
  await mkdir(dirname(ledgerPath), { recursive: true });
  // shortcut: read-modify-write without a lock; the unit and e2e jobs finish minutes apart.
  await writeFile(
    ledgerPath,
    `${JSON.stringify(updateLedger(ledger, result.findings, runName, new Date().toISOString()), null, 2)}\n`,
  );
  await writeFile(
    join(out, `run${mode === "e2e" ? "-e2e" : ""}.json`),
    `${JSON.stringify(summary, null, 2)}\n`,
  );
  for (const f of result.findings) print(`${f.class.padEnd(10)} ${f.id}: ${f.detail}`);
  print(
    `flaky ${mode}: ${result.tests} tests, ${result.findings.length} failed, ${flaky} flaky (${summary.flakeRatePct} %); ledger ${ledgerPath}`,
  );
  return result.findings.length === 0 ? 0 : 1;
}

if (import.meta.main) process.exit(await main(process.argv.slice(2)));

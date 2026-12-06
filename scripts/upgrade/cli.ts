/**
 * W-1170: `bun run check:upgrade fixtures|matrix` (scripts/upgrade-check.ts hands these modes
 * here).
 *
 *   fixtures [--only 1.0.0,1.6.0-emdash-1.6.0] [--parallel 3]   build the historical corpus
 *   matrix   [--scenarios direct,together,sequential,interrupted,backup] [--only …] [--parallel 2]
 *
 *   --out       the corpus (default .verify/upgrade-fixtures; gitignored, rebuilt by `fixtures`)
 *   --sites     where the throwaway sites go (default EMVB_UPGRADE_SITES, else .verify/upgrade-sites)
 *   --templates the stock-smoke templates (default EMVB_STOCK_SITES/.templates, else
 *               .verify/stock-sites/.templates; made with the network when missing)
 *   --logs      logs, screenshots and report.json (default .verify/upgrade/<time>)
 *   --port-base first dev server port (default 7811 + 40 × (pid mod 25), so runs started side by
 *               side, such as two seeded bugs, rarely meet; two ports per parallel slot)
 *
 * `fixtures` writes scripts/upgrade/fixtures.sha256.json, the checksum of each fixture's snapshot;
 * `matrix` refuses fixtures that don't match it (commit the file when the corpus is rebuilt).
 * Exits non-zero on any finding: every difference not explained by a documented migration.
 */
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import * as core from "../../packages/emvb/src/core/index.ts";
import { run } from "../stock-smoke/process.ts";
import {
  buildFixture,
  FIXTURES,
  fixtureChecksums,
  fixtureName,
  releaseTarballs,
} from "./fixtures.ts";
import {
  backup,
  direct,
  fixtureDirs,
  interrupted,
  readFixture,
  sequential,
  type Context,
  type Result,
} from "./matrix.ts";
import { ROOT } from "./site.ts";

const CHECKSUMS = join(import.meta.dir, "fixtures.sha256.json");
const SCENARIOS = ["direct", "together", "sequential", "interrupted", "backup"] as const;
const say = (line: string) => process.stdout.write(`${line}\n`);

/** This checkout's tarballs, as a release packs them (emvb, icons, the five kits, hello). */
async function packCurrent(dir: string): Promise<{ current: string[]; hello: string }> {
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  const kits = ["bulma", "carbon", "uikit", "pure", "spectrum"].map(
    (k) => `examples/emvb-ext-${k}`,
  );
  const pkgs = ["packages/emvb-icons", "packages/emvb", ...kits, "examples/emvb-ext-hello"];
  await Promise.all(
    pkgs.map(async (pkg) => {
      const log = join(dir, `pack-${pkg.replaceAll("/", "-")}.log`);
      if (
        (await run(
          ["bun", "pm", "pack", "--destination", dir, "--quiet"],
          join(ROOT, pkg),
          log,
        )) !== 0
      )
        throw new Error(`packing ${pkg} failed (${log})`);
    }),
  );
  const files = (await readdir(dir)).filter((f) => f.endsWith(".tgz")).map((f) => join(dir, f));
  const hello = files.find((f) => f.includes("emvb-ext-hello"));
  if (!hello || files.length !== 8)
    throw new Error(`expected 8 tarballs in ${dir}, found ${files.length}`);
  return { current: [...files.filter((f) => f !== hello), hello], hello };
}

/**
 * `.verify/<name>` of this checkout, else of the primary checkout: a seeded-bug worktree
 * (scratch/seed-worktrees/) uses the corpus and templates the primary checkout built.
 */
async function defaultDir(name: string): Promise<string> {
  const own = join(ROOT, ".verify", name);
  if (existsSync(own)) return own;
  const proc = Bun.spawn(["git", "rev-parse", "--path-format=absolute", "--git-common-dir"], {
    cwd: ROOT,
    stdout: "pipe",
  });
  const common = (await new Response(proc.stdout).text()).trim();
  const primary = join(common, "..", ".verify", name);
  return common && existsSync(primary) ? primary : own;
}

/** Runs `tasks` `parallel` at a time; each gets its slot number (for its ports). */
async function pool<T>(tasks: ((slot: number) => Promise<T>)[], parallel: number): Promise<T[]> {
  const out: T[] = [];
  const queue = [...tasks];
  await Promise.all(
    Array.from({ length: Math.min(parallel, queue.length) }, async (_, slot) => {
      for (let task = queue.shift(); task; task = queue.shift()) {
        // oxlint-disable-next-line no-await-in-loop -- one task at a time per slot
        out.push(await task(slot));
      }
    }),
  );
  return out;
}

export async function main(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      out: { type: "string" },
      sites: { type: "string" },
      templates: { type: "string" },
      logs: { type: "string" },
      only: { type: "string" },
      scenarios: { type: "string" },
      parallel: { type: "string" },
      "port-base": { type: "string" },
    },
  });
  const mode = positionals[0];
  const out = resolve(
    values.out ?? process.env["EMVB_UPGRADE_FIXTURES"] ?? (await defaultDir("upgrade-fixtures")),
  );
  const sites = resolve(
    values.sites ?? process.env["EMVB_UPGRADE_SITES"] ?? join(ROOT, ".verify", "upgrade-sites"),
  );
  const templates = resolve(
    values.templates ??
      join(process.env["EMVB_STOCK_SITES"] ?? (await defaultDir("stock-sites")), ".templates"),
  );
  const logs = resolve(
    values.logs ??
      join(ROOT, ".verify", "upgrade", new Date().toISOString().replaceAll(":", "-").slice(0, 19)),
  );
  const only = (values.only ?? "").split(",").filter(Boolean);
  const parallel = Math.max(1, Number(values.parallel ?? (mode === "fixtures" ? 3 : 2)) || 1);
  const portBase = Number(values["port-base"] ?? 7811 + 40 * (process.pid % 25));
  await mkdir(logs, { recursive: true });
  await mkdir(sites, { recursive: true });
  await mkdir(templates, { recursive: true });
  const { current, hello } = await packCurrent(join(logs, "tarballs"));
  const cache = join(out, ".npm-tarballs");
  const started = performance.now();

  if (mode === "fixtures") {
    const specs = FIXTURES.filter(
      (f) => only.length === 0 || only.includes(f.release) || only.includes(fixtureName(f)),
    );
    const results = await pool(
      specs.map((spec) => async (slot: number) => {
        const result = await buildFixture({
          spec,
          out,
          sites,
          templates,
          logs,
          port: portBase + 2 * slot,
          tarballs: await releaseTarballs(spec.release, cache, hello),
        }).catch((error: unknown) => ({ ok: false, seconds: 0, detail: String(error) }));
        say(
          `${result.ok ? "ok  " : "FAIL"} fixture ${fixtureName(spec)} in ${result.seconds} s: ${result.detail}`,
        );
        return result.ok;
      }),
      parallel,
    );
    const sums = {
      ...(existsSync(CHECKSUMS)
        ? (JSON.parse(await readFile(CHECKSUMS, "utf8")) as Record<string, string>)
        : {}),
      ...(await fixtureChecksums(out)),
    };
    await writeFile(CHECKSUMS, `${JSON.stringify(sums, null, 2)}\n`);
    say(
      `fixtures: ${results.filter(Boolean).length}/${results.length} in ${Math.round((performance.now() - started) / 1000)} s; corpus ${out}; checksums ${CHECKSUMS}`,
    );
    return results.every(Boolean) ? 0 : 1;
  }
  if (mode !== "matrix")
    throw new Error(
      "usage: upgrade-check.ts fixtures|matrix [options] (see scripts/upgrade/cli.ts)",
    );

  const sums = existsSync(CHECKSUMS)
    ? (JSON.parse(await readFile(CHECKSUMS, "utf8")) as Record<string, string>)
    : {};
  const actual = await fixtureChecksums(out);
  const fixtures: Awaited<ReturnType<typeof readFixture>>[] = [];
  for (const dir of await fixtureDirs(out)) {
    const name = dir.split("/").at(-1) as string;
    if (sums[name] !== actual[name]) {
      say(
        `FAIL fixture ${name}: its snapshot doesn't match scripts/upgrade/fixtures.sha256.json (rebuild with \`fixtures\` and commit the checksums)`,
      );
      return 1;
    }
    // oxlint-disable-next-line no-await-in-loop -- small files
    fixtures.push(await readFixture(dir));
  }
  if (fixtures.length === 0) {
    say(`no fixtures in ${out}: run \`bun run check:upgrade fixtures\` first`);
    return 1;
  }
  const ctx: Context = {
    fixtures: out,
    sites,
    templates,
    logs,
    current,
    cache,
    hello,
    core,
    setup: await import("../../packages/emvb/src/admin/setup/run.ts"),
  };
  const scenarios = (values.scenarios ?? SCENARIOS.join(",")).split(
    ",",
  ) as (typeof SCENARIOS)[number][];
  const pick = (name: string) => fixtures.find((f) => f.name === name);
  const wanted = (f: { name: string; manifest: { release: string } }) =>
    only.length === 0 || only.includes(f.name) || only.includes(f.manifest.release);
  const tasks: { label: string; run: (slot: number) => Promise<Result> }[] = [];
  const port = (slot: number) => portBase + 2 * slot;
  for (const scenario of scenarios) {
    if (scenario === "direct")
      for (const f of fixtures.filter(wanted))
        tasks.push({ label: `direct ${f.name}`, run: (s) => direct(ctx, f, port(s)) });
    if (scenario === "together")
      for (const f of fixtures.filter(
        (x) =>
          wanted(x) &&
          x.manifest.emdash === "1.4.0" &&
          ["1.4.0", "1.5.1", "1.6.0"].includes(x.manifest.release),
      ))
        tasks.push({
          label: `together ${f.name}`,
          run: (s) => direct(ctx, f, port(s), "1.6.0", "together"),
        });
    const one = (
      name: string,
      fn: (c: Context, f: NonNullable<ReturnType<typeof pick>>, p: number) => Promise<Result>,
    ) => {
      const f = pick(name);
      if (f && wanted(f))
        tasks.push({ label: `${scenario} ${f.name}`, run: (s) => fn(ctx, f, port(s)) });
    };
    if (scenario === "sequential") one("1.0.0-emdash-1.4.0", sequential);
    if (scenario === "interrupted") one("1.6.0-emdash-1.4.0", interrupted);
    if (scenario === "backup") one("1.6.0-emdash-1.6.0", backup);
  }
  const results = await pool(
    tasks.map((task) => async (slot: number) => {
      const [scenario = "", fixture = ""] = task.label.split(" ");
      const result = await task.run(slot).catch((error: unknown): Result => ({
        scenario,
        fixture,
        seconds: 0,
        findings: [{ check: "crash", where: "", detail: String(error) }],
        notes: [],
      }));
      say(
        `${result.findings.length === 0 ? "ok  " : "FAIL"} ${result.scenario} ${result.fixture} in ${result.seconds} s${result.findings.length ? `: ${result.findings.length} finding(s)` : ""}`,
      );
      for (const f of result.findings.slice(0, 20))
        say(`       ${f.check} ${f.where}: ${f.detail}`);
      return result;
    }),
    parallel,
  );
  await writeFile(join(logs, "report.json"), `${JSON.stringify(results, null, 2)}\n`);
  const failed = results.filter((r) => r.findings.length > 0).length;
  say(
    `upgrade matrix: ${results.length - failed}/${results.length} clean in ${Math.round((performance.now() - started) / 1000)} s; report ${join(logs, "report.json")}`,
  );
  return failed === 0 ? 0 : 1;
}

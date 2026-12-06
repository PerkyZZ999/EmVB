/**
 * W-1167: mutation testing (StrykerJS, its built-in command runner) on EmVB's critical
 * deterministic core modules. Each module is mutated on its own against the bun tests that guard
 * it; a mutant counts as killed when that `bun test` exits non-zero (or times out).
 *
 *   bun run mutation [--modules tree-ops,validate] [--out <dir>] [--concurrency 6]
 *   bun run mutation --seeds [--modules …]   (every seeded bug on these modules, run against the
 *                                            module's test command: each one must be killed)
 *   bun run mutation --list                  (the modules, their files and tests)
 *
 * Results go to `<out>` (default `.verify/mutation/`): `<module>.json` (Stryker's report) and
 * `summary.json` (score per module, survivors). Stryker's incremental file is kept per module and
 * test set in `.verify/mutation/<module>.<tests hash>.incremental.json`, so a weekly run re-tests
 * only changed mutants, and every mutant again once the module's tests change.
 * Generators run with a fixed seed (`EMVB_FC_SEED=1`, `EMVB_FC_RUNS=100`) so a kill is
 * reproducible. Exits 1 if a module scores under its `floor` (the measured baseline) or a seed
 * escapes. Stryker runs on Bun (`bun --bun`): no Node exception needed.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import type { Seed } from "../seeded-bug.ts";

const ROOT = join(import.meta.dir, "../..");
const CORE = "packages/emvb/src/core";

export type MutationModule = {
  name: string;
  /** Files Stryker mutates. */
  mutate: string[];
  /** Test files or folders run against every mutant (each seed's catcher is among them). */
  tests: string[];
  /**
   * The lowest score accepted (percent): the 2026-12-05 score after W-1167's new tests, less two
   * points for timeouts that come and go on a loaded machine.
   */
  floor: number;
  /**
   * Test names left out: wall-time budgets (ReDoS guards), which fail on Stryker's instrumented
   * code (4x slower) before any mutant runs. Their regressions are the fuzz job's to catch.
   */
  skipTests?: string;
  /** Seeds only those left-out tests catch: the manifest drops them (they would escape by design). */
  skipSeeds?: string[];
};

const c = (path: string) => `${CORE}/${path}`;

export const MODULES: MutationModule[] = [
  {
    name: "tree-ops",
    mutate: [c("tree-ops.ts")],
    tests: [c("tree-ops.test.ts"), c("extensions/slots.test.ts"), c("arrange.test.ts")],
    floor: 86,
  },
  {
    name: "arrange",
    mutate: [c("arrange.ts")],
    tests: [
      c("arrange.test.ts"),
      c("arrange-forms.test.ts"),
      c("arrange-golden.test.ts"),
      c("arrange-keyboard-in.test.ts"),
      c("arrange-social.test.ts"),
      c("arrange-tabs.test.ts"),
      c("arrange-wrap.test.ts"),
      c("arrange.property.test.ts"),
      c("nesting.test.ts"),
      c("saved-sections.test.ts"),
      c("features-w332.test.ts"),
      c("elements/menu.test.ts"),
      c("elements/widgets.test.ts"),
      c("recipes/recipes.test.ts"),
      c("render/collection-loop.test.ts"),
      c("render/form-steps.test.ts"),
      c("render/section.test.ts"),
      "packages/emvb/src/admin/editor/store.test.ts",
      "packages/emvb/src/admin/editor/panels/add-panel.test.tsx",
    ],
    floor: 90,
  },
  {
    name: "clipboard",
    mutate: [c("clipboard.ts")],
    tests: [
      c("clipboard.test.ts"),
      c("clipboard.property.test.ts"),
      c("elements/icon-svg.test.ts"),
      c("sanitize/svg-images.test.ts"),
    ],
    floor: 88,
  },
  {
    name: "validate",
    mutate: [c("validate.ts")],
    tests: [
      c("validate.test.ts"),
      c("validate-bounds.test.ts"),
      c("validate.fuzz.test.ts"),
      c("contract.test.ts"),
      c("migrate/migrate.test.ts"),
      "packages/emvb/test/fuzz/corpus-replay.test.ts",
    ],
    floor: 90,
  },
  {
    name: "migrate",
    mutate: [c("migrate/index.ts"), c("migrate/v18.ts")],
    tests: [
      c("migrate"),
      c("contract.test.ts"),
      c("css/laptop.test.ts"),
      c("design/classes.test.ts"),
      "packages/emvb/test/compat",
    ],
    floor: 85,
  },
  {
    name: "sanitize-css",
    mutate: [c("sanitize/css.ts")],
    tests: [
      c("sanitize"),
      c("css"),
      c("design/cascade.test.ts"),
      c("elements/icon-style.test.ts"),
      c("render/device-layers.test.ts"),
      c("render/wave.test.ts"),
      c("schema/design-variables.test.ts"),
      "packages/emvb/src/admin/editor/panels/settings/box-control.test.tsx",
      "packages/emvb/test/compat",
    ],
    floor: 85,
  },
  {
    name: "sanitize-svg",
    mutate: [c("sanitize/svg.ts")],
    tests: [
      c("sanitize/svg.test.ts"),
      c("sanitize/svg-mutation.test.ts"),
      c("sanitize/svg-allowlist.test.ts"),
      c("sanitize/svg-golden.test.ts"),
      c("sanitize/svg-images.test.ts"),
      c("sanitize/svg.fuzz.test.ts"),
      "packages/emvb/test/fuzz/corpus-replay.test.ts",
      "packages/emvb/test/compat",
    ],
    floor: 88,
  },
  {
    name: "sanitize-svg-upload",
    mutate: [c("sanitize/svg-upload.ts")],
    tests: [
      c("sanitize/svg-upload.test.ts"),
      c("sanitize/svg.fuzz.test.ts"),
      "packages/emvb/test/fuzz/corpus-replay.test.ts",
    ],
    skipTests: "cost time in proportion to their size",
    skipSeeds: ["W-988/prefixed-regex", "W-988/style-has-rescans"],
    floor: 65,
  },
  {
    name: "sanitize-embed-url",
    mutate: [c("sanitize/embed-url.ts")],
    tests: [
      c("sanitize/embed-url.test.ts"),
      c("sanitize/embed-url.fuzz.test.ts"),
      c("sanitize/embed-bare-host.test.ts"),
      c("sanitize/embed-bare-word.test.ts"),
      c("sanitize/embed-playlist.test.ts"),
      c("sanitize/embed-start.test.ts"),
      c("sanitize/embed-vimeo-hash.test.ts"),
      c("elements/elements.test.ts"),
    ],
    floor: 83,
  },
  {
    name: "css-scope",
    mutate: [c("css/scope.ts")],
    tests: [
      c("css/scope.test.ts"),
      c("css/scope-mask.test.ts"),
      c("css/scope-extension.test.ts"),
      c("css/css.property.test.ts"),
      c("css/font-face.test.ts"),
      c("features-w332.test.ts"),
      c("render/adversarial.fuzz.test.ts"),
    ],
    floor: 78,
  },
  {
    name: "extensions-safe-nodes",
    mutate: [c("extensions/safe-nodes.ts")],
    tests: [c("extensions")],
    floor: 87,
  },
  {
    name: "extensions-scope-ids",
    mutate: [c("extensions/scope-ids.ts")],
    tests: [c("extensions")],
    floor: 94,
  },
  {
    name: "proposals-safety",
    mutate: [c("proposals-safety.ts")],
    tests: [
      c("proposals-safety.test.ts"),
      c("proposals.test.ts"),
      "packages/emvb/test/server/proposal-redteam.test.ts",
    ],
    floor: 91,
  },
];

/** Fixed generator size and seed: a mutant a property kills is killed on every run. */
export const MUTATION_ENV = { EMVB_FC_SEED: "1", EMVB_FC_RUNS: "100" } as const;

export const testCommand = (module: MutationModule): string[] => [
  "bun",
  "test",
  "--bail",
  ...(module.skipTests ? ["-t", `^(?!.*${module.skipTests})`] : []),
  ...module.tests.map((t) => `./${t}`),
];

/** A command as one shell line (Stryker's command runner runs it through the shell). */
export const shellLine = (command: readonly string[]): string =>
  command.map((a) => (/^[\w./=:-]+$/.test(a) ? a : `'${a.replaceAll("'", "'\\''")}'`)).join(" ");

/** The Stryker configuration for one module (written to a file, then `stryker run <file>`). */
/**
 * What a module's mutants were tested with: its test files and the shared fixtures, hashed.
 * Stryker's command runner can't tell which tests changed, so its incremental report would reuse
 * a "survived" after a new test kills that mutant; one incremental file per hash avoids that.
 * shortcut: other source files the module imports are not hashed; delete .verify/mutation/ for a
 * full run after a change there.
 */
export function testsHash(module: MutationModule, root = ROOT): string {
  const hasher = new Bun.CryptoHasher("sha256");
  hasher.update(testCommand(module).join(" "));
  const paths = [...module.tests, "packages/emvb/test/fixtures", "packages/emvb/test/arbitraries"];
  for (const path of paths) {
    const full = join(root, path);
    if (!existsSync(full)) continue;
    const files = statSync(full).isDirectory()
      ? [...new Bun.Glob("**/*").scanSync({ cwd: full })].toSorted().map((f) => join(full, f))
      : [full];
    for (const file of files) {
      hasher.update(relative(root, file));
      hasher.update(readFileSync(file));
    }
  }
  return hasher.digest("hex").slice(0, 12);
}

export function strykerConfig(
  module: MutationModule,
  out: string,
  concurrency: number,
  hash = testsHash(module),
) {
  return {
    testRunner: "command",
    commandRunner: { command: shellLine(testCommand(module)) },
    mutate: module.mutate,
    coverageAnalysis: "off",
    concurrency,
    reporters: ["json", "progress-append-only"],
    jsonReporter: { fileName: relative(ROOT, join(out, `${module.name}.json`)) },
    incremental: true,
    incrementalFile: `.verify/mutation/${module.name}.${hash}.incremental.json`,
    tempDirName: `.verify/stryker-tmp-${module.name}`,
    // Only what bun test needs is copied to the sandbox (node_modules are symlinked).
    ignorePatterns: [
      "/demos",
      "/site",
      "/e2e",
      "/docs",
      "/.verify",
      "/scratch",
      "/test-results",
      "/examples",
      "/assets",
      "/spikes",
    ],
    // TypeScript 7 has no JS API for Stryker's tsconfig rewrite; bun ignores types anyway.
    tsconfigFile: "no-tsconfig-for-stryker.json",
    disableTypeChecks: true,
    cleanTempDir: true,
    timeoutMS: 10_000,
    // Stryker's default is 0.5 thresholds.break; ours is checked from the floor below.
    thresholds: { high: 85, low: 60, break: null },
  };
}

type ReportMutant = {
  id: string;
  mutatorName: string;
  replacement?: string;
  status: string;
  location: { start: { line: number; column: number } };
};
type Report = { files: Record<string, { mutants: ReportMutant[] }> };

export type ModuleScore = {
  module: string;
  killed: number;
  timeout: number;
  survived: number;
  noCoverage: number;
  errors: number;
  /** (killed + timeout) / (killed + timeout + survived + no coverage), percent, 2 decimals. */
  score: number;
  floor: number;
  survivors: { file: string; line: number; mutator: string; replacement: string }[];
};

/** A Stryker JSON report summed up for one module. */
export function scoreReport(module: MutationModule, report: Report): ModuleScore {
  const n = { killed: 0, timeout: 0, survived: 0, noCoverage: 0, errors: 0 };
  const survivors: ModuleScore["survivors"] = [];
  for (const [file, { mutants }] of Object.entries(report.files)) {
    for (const m of mutants) {
      if (m.status === "Killed") n.killed++;
      else if (m.status === "Timeout") n.timeout++;
      else if (m.status === "Survived" || m.status === "NoCoverage") {
        if (m.status === "Survived") n.survived++;
        else n.noCoverage++;
        survivors.push({
          file,
          line: m.location.start.line,
          mutator: m.mutatorName,
          replacement: (m.replacement ?? "").slice(0, 120),
        });
      } else if (m.status !== "Ignored" && m.status !== "Pending") n.errors++;
    }
  }
  const detected = n.killed + n.timeout;
  const valid = detected + n.survived + n.noCoverage;
  return {
    module: module.name,
    ...n,
    score: valid === 0 ? 100 : Number(((100 * detected) / valid).toFixed(2)),
    floor: module.floor,
    survivors,
  };
}

/**
 * The seeded bugs that edit a module's files, each with its command replaced by the module's
 * test command: the manifest `seeded-bug.ts --manifest` runs to prove Stryker's command kills
 * every known-real mutant. A seed on several modules goes to the first.
 */
export function seedManifest(seeds: readonly Seed[], modules: readonly MutationModule[]): Seed[] {
  const out: Seed[] = [];
  for (const seed of seeds) {
    const files = new Set([
      ...(seed.edits ?? []).map((e) => e.file),
      ...(seed.creates ?? []).map((e) => e.file),
    ]);
    const module = modules.find((m) => m.mutate.some((f) => files.has(f)));
    if (!module || module.skipSeeds?.includes(seed.id)) continue;
    out.push({
      ...seed,
      id: `${seed.id}@mutation`,
      command: testCommand(module),
      // A seed's own generator seed wins: its catch may depend on it (W-1166 fuzz seeds).
      env: { ...MUTATION_ENV, ...seed.env },
      expect: "\\(fail\\)|\\d+ fail|error",
    });
  }
  return out;
}

export function scoreTable(scores: readonly ModuleScore[]): string {
  const head = "module                   killed  timeout  survived  nocov  score  floor";
  const rows = scores.map(
    (s) =>
      `${s.module.padEnd(24)} ${String(s.killed).padStart(6)}  ${String(s.timeout).padStart(7)}  ${String(s.survived).padStart(8)}  ${String(s.noCoverage).padStart(5)}  ${s.score.toFixed(1).padStart(5)}  ${String(s.floor).padStart(5)}${s.score < s.floor ? "  UNDER FLOOR" : ""}`,
  );
  return [head, ...rows].join("\n");
}

function arg(argv: readonly string[], name: string): string | undefined {
  const i = argv.indexOf(`--${name}`);
  return i === -1 ? undefined : argv[i + 1];
}

const print = (line: string) => process.stdout.write(`${line}\n`);

async function main(argv: string[]): Promise<number> {
  const wanted = (arg(argv, "modules") ?? "").split(",").filter(Boolean);
  const unknown = wanted.filter((w) => !MODULES.some((m) => m.name === w));
  if (unknown.length > 0) throw new Error(`unknown modules: ${unknown.join(", ")}`);
  const modules = wanted.length ? MODULES.filter((m) => wanted.includes(m.name)) : MODULES;
  const out = resolve(ROOT, arg(argv, "out") ?? ".verify/mutation");
  await mkdir(out, { recursive: true });

  if (argv.includes("--list")) {
    for (const m of modules)
      print(`${m.name}: ${m.mutate.join(" ")}\n  ${testCommand(m).join(" ")}`);
    return 0;
  }

  if (argv.includes("--seeds")) {
    const { seeds } = JSON.parse(
      await readFile(join(ROOT, "scripts/seeded-bugs.json"), "utf8"),
    ) as { seeds: Seed[] };
    const manifest = join(out, "seeds.json");
    const derived = seedManifest(seeds, modules);
    await writeFile(manifest, `${JSON.stringify({ seeds: derived }, null, 1)}\n`);
    print(`mutation: ${derived.length} seeded bugs against their module's test command`);
    const proc = Bun.spawn(
      [
        "bun",
        "scripts/seeded-bug.ts",
        "--manifest",
        manifest,
        "--jobs",
        arg(argv, "jobs") ?? "4",
        ...(argv.includes("--cache") ? ["--cache"] : []),
      ],
      { cwd: ROOT, stdout: "inherit", stderr: "inherit" },
    );
    return proc.exited;
  }

  const concurrency = Number(arg(argv, "concurrency") ?? 6);
  const parallelModules = Math.max(1, Number(arg(argv, "parallel-modules") ?? 1) || 1);
  const scores = Array.from<ModuleScore | undefined>({ length: modules.length });
  let next = 0;
  let failedModule = false;
  const slots = Math.min(parallelModules, modules.length);
  await Promise.all(
    Array.from({ length: slots }, async () => {
      while (next < modules.length && !failedModule) {
        const index = next++;
        const module = modules[index] as MutationModule;
        const config = join(out, `${module.name}.stryker.json`);
        const hash = testsHash(module);
        const kept = join(ROOT, ".verify/mutation");
        // An incremental file from other tests is stale for good: drop it.
        if (existsSync(kept))
          for (const old of new Bun.Glob(`${module.name}.*.incremental.json`).scanSync(kept))
            if (!old.includes(hash))
              // oxlint-disable-next-line no-await-in-loop -- clean stale incremental file
              await rm(join(kept, old), { force: true });
        // oxlint-disable-next-line no-await-in-loop -- write config per module
        await writeFile(
          config,
          JSON.stringify(strykerConfig(module, out, concurrency, hash), null, 2),
        );
        const started = performance.now();
        print(`mutation: ${module.name} (${testCommand(module).join(" ")})`);
        // oxlint-disable-next-line no-await-in-loop -- run one module per slot
        const code = await Bun.spawn(
          ["bun", "--bun", "node_modules/@stryker-mutator/core/bin/stryker.js", "run", config],
          {
            cwd: ROOT,
            env: { ...process.env, ...MUTATION_ENV },
            stdout: "inherit",
            stderr: "inherit",
          },
        ).exited;
        const reportPath = join(out, `${module.name}.json`);
        if (code !== 0 || !existsSync(reportPath)) {
          print(`mutation: ${module.name}: stryker exited ${code}`);
          failedModule = true;
          return;
        }
        // oxlint-disable-next-line no-await-in-loop -- read module report
        const score = scoreReport(module, JSON.parse(await readFile(reportPath, "utf8")) as Report);
        scores[index] = score;
        print(
          `mutation: ${module.name} ${score.score} % in ${((performance.now() - started) / 60_000).toFixed(1)} min`,
        );
      }
    }),
  );
  if (failedModule) return 1;
  const completed = scores.filter((s): s is ModuleScore => s !== undefined);
  const table = scoreTable(completed);
  print(`\n${table}`);
  await writeFile(
    join(out, "summary.json"),
    `${JSON.stringify({ modules: completed }, null, 2)}\n`,
  );
  await writeFile(join(out, "summary.txt"), `${table}\n`);
  return completed.every((s) => s.score >= s.floor) ? 0 : 1;
}

if (import.meta.main) process.exit(await main(process.argv.slice(2)));

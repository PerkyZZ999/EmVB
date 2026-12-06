import { describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Seed } from "../seeded-bug.ts";
import {
  MODULES,
  scoreReport,
  seedManifest,
  strykerConfig,
  testCommand,
  testsHash,
} from "./mutation.ts";

const ROOT = join(import.meta.dir, "../..");
const tree = MODULES.find((m) => m.name === "tree-ops");
if (!tree) throw new Error("tree-ops module missing");

describe("mutation testing (W-1167)", () => {
  test("every module names real files, and the plan's critical modules are all there", () => {
    for (const m of MODULES)
      for (const path of [...m.mutate, ...m.tests])
        expect(`${path}: ${existsSync(join(ROOT, path))}`).toBe(`${path}: true`);
    const mutated = MODULES.flatMap((m) =>
      m.mutate.map((f) => f.replace("packages/emvb/src/core/", "")),
    );
    for (const file of [
      "tree-ops.ts",
      "arrange.ts",
      "clipboard.ts",
      "validate.ts",
      "migrate/index.ts",
      "migrate/v18.ts",
      "sanitize/css.ts",
      "sanitize/svg.ts",
      "sanitize/svg-upload.ts",
      "sanitize/embed-url.ts",
      "css/scope.ts",
      "extensions/safe-nodes.ts",
      "extensions/scope-ids.ts",
      "proposals-safety.ts",
    ])
      expect(mutated).toContain(file);
  });

  test("the score counts killed and timed-out mutants over every valid one", () => {
    const at = (line: number) => ({ start: { line, column: 1 } });
    const mutant = (status: string, line: number) => ({
      id: String(line),
      mutatorName: "EqualityOperator",
      replacement: "a !== b",
      status,
      location: at(line),
    });
    const score = scoreReport(tree, {
      files: {
        "a.ts": {
          mutants: [
            mutant("Killed", 1),
            mutant("Killed", 2),
            mutant("Timeout", 3),
            mutant("Survived", 4),
            mutant("NoCoverage", 5),
            mutant("CompileError", 6),
            mutant("Ignored", 7),
          ],
        },
      },
    });
    expect(score).toMatchObject({
      killed: 2,
      timeout: 1,
      survived: 1,
      noCoverage: 1,
      errors: 1,
      score: 60,
    });
    expect(score.survivors.map((s) => s.line)).toEqual([4, 5]);
    expect(scoreReport(tree, { files: {} }).score).toBe(100);
  });

  test("a seed on a module runs against that module's test command, with fixed generators", () => {
    const seed: Seed = {
      id: "X/1",
      requirement: "X",
      description: "d",
      edits: [{ file: tree.mutate[0] ?? "", search: "a", replace: "b" }],
      command: ["bun", "run", "e2e", "e2e/x.e2e.ts"],
      expect: "x",
    };
    const other: Seed = {
      ...seed,
      id: "X/2",
      edits: [{ file: "README.md", search: "a", replace: "b" }],
    };
    const [derived, ...rest] = seedManifest([seed, other], MODULES);
    expect(rest).toEqual([]);
    expect(derived?.id).toBe("X/1@mutation");
    expect(derived?.command).toEqual(testCommand(tree));
    expect(derived?.env).toEqual({ EMVB_FC_SEED: "1", EMVB_FC_RUNS: "100" });
    const [own] = seedManifest([{ ...seed, env: { EMVB_FC_SEED: "3" } }], MODULES);
    expect(own?.env).toEqual({ EMVB_FC_SEED: "3", EMVB_FC_RUNS: "100" });
    expect(new RegExp(derived?.expect ?? "$^").test("(fail) a test")).toBe(true);
    // A seed only a left-out wall-time test catches stays out of the manifest.
    const svg = MODULES.find((m) => m.name === "sanitize-svg-upload");
    const timing = {
      ...seed,
      id: "W-988/prefixed-regex",
      edits: [{ file: svg?.mutate[0] ?? "", search: "a", replace: "b" }],
    };
    expect(seedManifest([timing], MODULES)).toEqual([]);
  });

  test("Stryker runs the module's bun tests on Bun, incrementally, without Stryker's own break", () => {
    const config = strykerConfig(tree, join(ROOT, ".verify/mutation"), 6);
    expect(config.commandRunner.command).toBe(
      "bun test --bail ./packages/emvb/src/core/tree-ops.test.ts ./packages/emvb/src/core/extensions/slots.test.ts ./packages/emvb/src/core/arrange.test.ts",
    );
    expect(config.mutate).toEqual(["packages/emvb/src/core/tree-ops.ts"]);
    expect(config.incremental).toBe(true);
    expect(config.incrementalFile).toMatch(
      /^\.verify\/mutation\/tree-ops\.[0-9a-f]{12}\.incremental\.json$/,
    );
    expect(config.jsonReporter.fileName).toBe(".verify/mutation/tree-ops.json");
    expect(config.thresholds.break).toBeNull();
    const script = readFileSync(join(import.meta.dir, "mutation.ts"), "utf8");
    expect(script).toContain('"bun", "--bun", "node_modules/@stryker-mutator/core/bin/stryker.js"');
  });

  test("the incremental file follows the module's tests: a changed test file starts over", () => {
    const dir = mkdtempSync(join(tmpdir(), "emvb-mutation-"));
    try {
      const module = { name: "m", mutate: ["src.ts"], tests: ["a.test.ts"], floor: 0 };
      writeFileSync(join(dir, "a.test.ts"), "test 1");
      const first = testsHash(module, dir);
      expect(testsHash(module, dir)).toBe(first);
      writeFileSync(join(dir, "a.test.ts"), "test 2");
      expect(testsHash(module, dir)).not.toBe(first);
      expect(testsHash({ ...module, tests: ["a.test.ts", "b.test.ts"] }, dir)).not.toBe(
        testsHash(module, dir),
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("wall-time tests are left out under Stryker, and the shell line keeps the pattern whole", () => {
    const upload = MODULES.find((m) => m.name === "sanitize-svg-upload");
    if (!upload) throw new Error("sanitize-svg-upload missing");
    const line = strykerConfig(upload, join(ROOT, ".verify/mutation"), 6, "h").commandRunner
      .command;
    expect(line).toContain("-t '^(?!.*cost time in proportion to their size)' ./packages");
    // Run the line on the file that holds the wall-time tests only: with the module's fuzz tests
    // it took over bun's 5 s in a loaded parallel run, and the pattern is what is under test.
    const short = `${line.slice(0, line.indexOf(" ./packages"))} ./packages/emvb/src/core/sanitize/svg-upload.test.ts`;
    const run = Bun.spawnSync(["sh", "-c", short], { cwd: ROOT, stdout: "pipe", stderr: "pipe" });
    const out = run.stderr.toString();
    expect(out).toMatch(/\d+ filtered out/);
    expect(out).not.toContain("cost time in proportion");
    expect(run.exitCode).toBe(0);
  });
});

import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  cacheInputs,
  runSeed,
  selectSeeds,
  failedTest,
  failedUnitFile,
  fastUnitSeed,
  hintedSeed,
  inParallel,
  isHeavySeed,
  nextSeed,
  holdsHeavySlot,
  startsTwoDemos,
  ownerConflict,
  passedTests,
  startsDemos,
  warmServer,
  withoutTrace,
  probeShows,
  servedFiles,
  withoutReloadStamps,
  selfCheck,
  verifySeeds,
  warmPlatform,
  type Seed,
} from "./seeded-bug.ts";

let root = "";
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "emvb-seeds-"));
  await writeFile(join(root, "value.txt"), "value=good\n");
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

// The "check" under test: fails with a message when value.txt no longer says "good".
const check = ["sh", "-c", "grep -q 'value=good' value.txt || { echo 'bad value'; exit 1; }"];
const seed = (overrides: Partial<Seed>): Seed => ({
  id: "t",
  requirement: "N-001",
  description: "test seed",
  edits: [{ file: "value.txt", search: "value=good", replace: "value=bad" }],
  command: check,
  expect: "bad value",
  ...overrides,
});

test("a mutation that makes the check fail is reported as caught, and the file is restored", async () => {
  const result = await runSeed(root, seed({}));
  expect(result).toMatchObject({ status: "caught", exitCode: 1, detail: "bad value" });
  expect(await readFile(join(root, "value.txt"), "utf8")).toBe("value=good\n");
});

test("a mutation that the check does not notice is reported as not caught", async () => {
  const result = await runSeed(
    root,
    seed({ edits: [{ file: "value.txt", search: "\n", replace: "\n\n" }] }),
  );
  expect(result.status).toBe("not-caught");
  expect(await readFile(join(root, "value.txt"), "utf8")).toBe("value=good\n");
});

test("a failure with the wrong message does not count as caught", async () => {
  const result = await runSeed(root, seed({ expect: "some other error" }));
  expect(result.status).toBe("wrong-failure");
});

test("a seed whose search text no longer matches is reported as stale", async () => {
  const result = await runSeed(
    root,
    seed({ edits: [{ file: "value.txt", search: "missing", replace: "x" }] }),
  );
  expect(result.status).toBe("stale");
});

test("files created by a seed are removed afterwards", async () => {
  const result = await runSeed(
    root,
    seed({
      edits: [],
      creates: [{ file: "extra/marker.txt", content: "x" }],
      command: ["sh", "-c", "test -f extra/marker.txt && echo 'bad value' && exit 1"],
    }),
  );
  expect(result.status).toBe("caught");
  expect(await Bun.file(join(root, "extra/marker.txt")).exists()).toBe(false);
});

test("verify reports nothing for seeds that still apply, and leaves files alone", async () => {
  const chained = seed({
    id: "chained",
    edits: [
      { file: "value.txt", search: "value=good", replace: "value=bad" },
      { file: "value.txt", search: "value=bad", replace: "value=worse" },
    ],
  });
  expect(await verifySeeds(root, [seed({}), chained])).toEqual([]);
  expect(await readFile(join(root, "value.txt"), "utf8")).toBe("value=good\n");
});

test("verify names each seed that drifted, and why", async () => {
  await writeFile(join(root, "twice.txt"), "x x\n");
  const problems = await verifySeeds(root, [
    seed({ id: "gone", edits: [{ file: "value.txt", search: "missing", replace: "x" }] }),
    seed({ id: "twice", edits: [{ file: "twice.txt", search: "x", replace: "y" }] }),
    seed({ id: "nofile", edits: [{ file: "nope.txt", search: "a", replace: "b" }] }),
    seed({ id: "exists", edits: [], creates: [{ file: "value.txt", content: "" }] }),
    seed({ id: "regex", expect: "(" }),
    seed({ id: "twice" }),
  ]);
  expect(problems).toEqual([
    'gone: "missing" occurs 0 times in value.txt',
    'twice: "x" occurs 2 times in twice.txt',
    "nofile: nope.txt does not exist",
    "exists: value.txt already exists",
    "regex: expect is not a valid regex: (",
    "twice: duplicate id",
  ]);
});

test("W-917: --changed-since keeps only seeds that edit or create a changed file", () => {
  const fake = (id: string, file: string, creates = false): Seed => ({
    id,
    requirement: "W-917",
    description: id,
    ...(creates
      ? { creates: [{ file, content: "" }] }
      : { edits: [{ file, search: "a", replace: "b" }] }),
    command: ["true"],
    expect: "x",
  });
  const seeds = [
    fake("W-1/a", "src/a.ts"),
    fake("W-2/b", "src/b.ts"),
    fake("W-3/c", "src/c.ts", true),
  ];
  const files = new Set(["src/b.ts", "src/c.ts"]);
  expect(selectSeeds(seeds, { files }).map((s) => s.id)).toEqual(["W-2/b", "W-3/c"]);
  expect(selectSeeds(seeds, { only: "W-2", files }).map((s) => s.id)).toEqual(["W-2/b"]);
  expect(selectSeeds(seeds, {}).length).toBe(3);
  expect(selectSeeds(seeds, { files: new Set() })).toEqual([]);
});

test("W-1096: a gate with no matching seed batch succeeds", async () => {
  const manifest = join(root, "manifest.json");
  await writeFile(manifest, JSON.stringify({ seeds: [seed({})] }));
  const command = [
    "bun",
    join(import.meta.dir, "seeded-bug.ts"),
    "--root",
    root,
    "--manifest",
    manifest,
  ];
  const exit = (args: string[]) =>
    Bun.spawn([...command, ...args], { stdout: "ignore", stderr: "inherit" }).exited;
  expect(await exit(["--kind", "e2e"])).toBe(0);
  expect(await exit(["--only", "not-a-seed"])).toBe(1);
});

test("W-1096: cached catches depend on fixtures and runtime configuration", async () => {
  expect(Bun.spawnSync(["git", "init", "-q"], { cwd: root }).exitCode).toBe(0);
  await writeFile(join(root, "bun.lock"), "dependencies\n");
  await writeFile(join(root, "bunfig.toml"), "[test]\n");
  const initial = await cacheInputs(root);
  expect(initial).toHaveLength(64);
  expect(await cacheInputs(root)).toBe(initial);
  await writeFile(join(root, "value.txt"), "value=edit\n");
  const changedFixture = await cacheInputs(root);
  expect(changedFixture).not.toBe(initial);
  await writeFile(join(root, "bunfig.toml"), "[test]\npreload = []\n");
  const changedConfig = await cacheInputs(root);
  expect(changedConfig).not.toBe(changedFixture);
  await writeFile(join(root, "bun.lock"), "dependencies updated\n");
  expect(await cacheInputs(root)).not.toBe(changedConfig);
});

test("W-985: the self-check needs a caught seed and an escaping no-op", async () => {
  expect(await selfCheck(root, seed({}))).toBeNull();
  // A runner that couldn't tell them apart (every run fails) is refused.
  const alwaysFails = seed({ command: ["sh", "-c", "echo 'bad value'; exit 1"] });
  expect(await selfCheck(root, alwaysFails)).toContain("no-op seed should escape");
  // A seed its check doesn't notice is refused too.
  const blind = seed({ edits: [{ file: "value.txt", search: "\n", replace: "\n\n" }] });
  expect(await selfCheck(root, blind)).toContain("should be caught");
});

test("W-985: only dev-server e2e seeds share a warm server, by platform", () => {
  const e2e = (command: string) => seed({ command: command.split(" ") });
  expect(warmPlatform(e2e("bun run e2e e2e/a.e2e.ts --project=node -g x"))).toBe("node");
  expect(warmPlatform(e2e("bun run e2e e2e/a.e2e.ts --project=cloudflare"))).toBe("cloudflare");
  expect(warmPlatform(e2e("bun run e2e e2e/a.e2e.ts"))).toBe("both");
  expect(warmPlatform(e2e("bun run e2e:prod e2e/a.prod.ts"))).toBeNull();
  expect(warmPlatform(e2e("bun test packages/x.test.ts"))).toBeNull();
});

const state = (
  instance: string,
  files: Record<string, string>,
  client: Record<string, string>,
) => ({ instance, files, client });

test("W-986: a mutation counts as applied only once every signal of the file moved", () => {
  const f = ["/w/a.ts"];
  const base = state("i", { "/w/a.ts": "0" }, { "/w/a.ts": "h0" });
  // Neither moved yet; only the browser module; only the server module; both.
  expect(probeShows("applied", base, base, base, f)).toBe(false);
  expect(
    probeShows("applied", base, base, state("i", { "/w/a.ts": "0" }, { "/w/a.ts": "h1" }), f),
  ).toBe(false);
  expect(
    probeShows("applied", base, base, state("i", { "/w/a.ts": "1" }, { "/w/a.ts": "h0" }), f),
  ).toBe(false);
  expect(
    probeShows("applied", base, base, state("i", { "/w/a.ts": "1" }, { "/w/a.ts": "h1" }), f),
  ).toBe(true);
  // A mutation that breaks the module's import counts; so does a restarted server.
  expect(
    probeShows(
      "applied",
      base,
      base,
      state("i", { "/w/a.ts": "error: x" }, { "/w/a.ts": "h1" }),
      f,
    ),
  ).toBe(true);
  expect(
    probeShows("applied", base, base, state("j", { "/w/a.ts": "0" }, { "/w/a.ts": "h1" }), f),
  ).toBe(true);
});

test("W-986: a restore counts only when the server re-evaluated it and the browser module is clean", () => {
  const f = ["/w/a.ts"];
  const base = state("i", { "/w/a.ts": "0" }, { "/w/a.ts": "h0" });
  const mutated = state("i", { "/w/a.ts": "1" }, { "/w/a.ts": "h1" });
  // The server still has the mutated module, or the browser module isn't the clean one yet.
  expect(probeShows("restored", base, mutated, mutated, f)).toBe(false);
  expect(
    probeShows("restored", base, mutated, state("i", { "/w/a.ts": "1" }, { "/w/a.ts": "h0" }), f),
  ).toBe(false);
  expect(
    probeShows("restored", base, mutated, state("i", { "/w/a.ts": "2" }, { "/w/a.ts": "h1" }), f),
  ).toBe(false);
  expect(
    probeShows(
      "restored",
      base,
      mutated,
      state("i", { "/w/a.ts": "error: x" }, { "/w/a.ts": "h0" }),
      f,
    ),
  ).toBe(false);
  expect(
    probeShows("restored", base, mutated, state("i", { "/w/a.ts": "2" }, { "/w/a.ts": "h0" }), f),
  ).toBe(true);
  // After a mutation that broke the import, any newer evaluation than the clean one.
  const broken = state("i", { "/w/a.ts": "error: x" }, { "/w/a.ts": "h1" });
  expect(
    probeShows("restored", base, broken, state("i", { "/w/a.ts": "1" }, { "/w/a.ts": "h0" }), f),
  ).toBe(true);
});

test("W-986: a file the probe can't see proves nothing, and specs need no proof", () => {
  const f = ["/w/a.ts"];
  const blind = state(
    "i",
    { "/w/a.ts": "error: window is not defined" },
    { "/w/a.ts": "status 404" },
  );
  const moved = state("j", { "/w/a.ts": "error: other" }, { "/w/a.ts": "status 404" });
  expect(probeShows("applied", blind, blind, moved, f)).toBe(false);
  expect(probeShows("restored", blind, moved, moved, f)).toBe(false);
  // Only the server module can be imported: that signal alone decides.
  const server = state("i", { "/w/a.ts": "0" }, { "/w/a.ts": "status 500" });
  expect(
    probeShows(
      "applied",
      server,
      server,
      state("i", { "/w/a.ts": "1" }, { "/w/a.ts": "status 500" }),
      f,
    ),
  ).toBe(true);
  expect(
    servedFiles(
      "/w",
      seed({
        edits: [
          { file: "e2e/a.e2e.ts", search: "a", replace: "b" },
          { file: "packages/x.ts", search: "a", replace: "b" },
        ],
      }),
    ),
  ).toEqual(["/w/packages/x.ts"]);
});

test("W-986: the clean re-run takes the test that failed, never the sign-in setup", () => {
  expect(
    failedTest(
      "  ✓  1 [node-setup] › e2e/auth.setup.ts:4:1 › sign in\n  ✘  2 [node] › e2e/editor.e2e.ts:47:1 › canvas width (2.1s)\n",
    ),
  ).toBe("e2e/editor.e2e.ts:47");
  expect(failedTest("  ✘  1 [node-setup] › e2e/auth.setup.ts:4:1 › sign in\n")).toBeUndefined();
  expect(failedTest("  ✓  1 [node] › e2e/a.e2e.ts:3:1 › fine\n")).toBeUndefined();
});

test("W-986: a restored browser module matches its clean one despite Vite's reload stamps", () => {
  const clean = 'import * as m from "/@fs/w/LengthRow.tsx";\nimport x from "/@fs/w/x.ts?v=ab";';
  const restored =
    'import * as m from "/@fs/w/LengthRow.tsx?t=1794419931752";\nimport x from "/@fs/w/x.ts?t=12&v=ab";';
  expect(withoutReloadStamps(restored)).toBe(clean);
  expect(withoutReloadStamps('const t = "/a.ts?v=ab&t=4";')).toBe('const t = "/a.ts?v=ab";');
});

test("W-1096: a clean re-run accepts each seed whose own test passed, not the whole group or none", () => {
  const output = [
    "  ✓  1 [node] › e2e/editor.e2e.ts:47:1 › canvas width (2.1s)",
    "  ✘  2 [node] › e2e/editor.e2e.ts:90:1 › zoom (3.0s)",
    "  ✓  3 [node] › e2e/access.e2e.ts:49:3 › subscriber (1.0s)",
    "  ✘  4 [node] › e2e/access.e2e.ts:49:3 › author (1.0s)",
    "  ✓  5 [node-setup] › e2e/auth.setup.ts:4:1 › sign in (5.0s)",
  ].join("\n");
  const tests = [
    "e2e/editor.e2e.ts:47",
    "e2e/editor.e2e.ts:90",
    "e2e/access.e2e.ts:49",
    "e2e/never-ran.e2e.ts:1",
    "e2e/auth.setup.ts:4",
  ];
  // A test that failed, or that one of a line's parametrised cases failed, or that never ran, or
  // the sign-in, never counts as passed.
  expect([...passedTests(output, tests)]).toEqual(["e2e/editor.e2e.ts:47"]);
  expect(passedTests("", tests).size).toBe(0);
});

test("W-1096: a seed that runs a whole folder of unit tests is heavy; one test file is not", () => {
  const unit = (command: string[]) => seed({ command });
  expect(isHeavySeed(unit(["bun", "test", "./packages/emvb/src/admin"]))).toBe(true);
  expect(isHeavySeed(unit(["bun", "test"]))).toBe(true);
  expect(isHeavySeed(unit(["bun", "test", "./a.test.ts", "./packages/emvb/src/core"]))).toBe(true);
  expect(isHeavySeed(unit(["bun", "test", "./packages/x/a.test.tsx", "-t", "cascade"]))).toBe(
    false,
  );
  expect(isHeavySeed(unit(["bun", "run", "e2e", "e2e/a.e2e.ts"]))).toBe(false);
  expect(isHeavySeed(unit(["bun", "run", "lint"]))).toBe(false);
});

test("W-1096: while a heavy seed runs, lanes take light seeds around it, and wait when only heavy ones are left", () => {
  const heavy = (id: string) => seed({ id, command: ["bun", "test", "./packages/emvb/src/admin"] });
  const light = (id: string) => seed({ id, command: ["bun", "test", "./a.test.ts"] });
  const queue = [heavy("h1"), light("l1"), heavy("h2"), light("l2")];
  expect(nextSeed(queue, false)?.id).toBe("h1");
  expect(nextSeed(queue, true)?.id).toBe("l1");
  expect(nextSeed(queue, true)?.id).toBe("l2");
  expect(nextSeed(queue, true)).toBeUndefined();
  expect(queue.map((s) => s.id)).toEqual(["h2"]);
  expect(nextSeed(queue, false)?.id).toBe("h2");
  expect(queue).toHaveLength(0);
});

test("W-1096: a heavy seed is sped up with bun's --parallel; anything else runs as written", () => {
  const heavy = seed({ command: ["bun", "test", "./packages/emvb/src/admin"] });
  expect(inParallel(heavy, 4).command).toEqual([
    "bun",
    "test",
    "--parallel=4",
    "./packages/emvb/src/admin",
  ]);
  expect(inParallel(heavy, 1)).toBe(heavy);
  const light = seed({ command: ["bun", "test", "./a.test.ts", "-t", "x"] });
  expect(inParallel(light, 4)).toBe(light);
  const already = seed({ command: ["bun", "test", "--parallel=2", "./packages"] });
  expect(inParallel(already, 4)).toBe(already);
});

test("W-1096: a restarted warm server signs in (and warms up) again before it is used", async () => {
  const calls: string[] = [];
  let signIns = 0;
  const warm = warmServer({
    start: async () => void calls.push("start"),
    stop: async () => void calls.push("stop"),
    // The first sign-in fails (a cold server), the retry works.
    signIn: async () => {
      calls.push("sign-in");
      signIns += 1;
      return signIns % 2 === 0;
    },
  });
  expect(await warm.ready()).toBe(true);
  expect(await warm.ready()).toBe(true);
  expect(calls).toEqual(["start", "sign-in", "sign-in"]);
  await warm.stop();
  await warm.stop();
  expect(await warm.ready()).toBe(true);
  expect(calls).toEqual(["start", "sign-in", "sign-in", "stop", "start", "sign-in", "sign-in"]);
  const never = warmServer({
    start: async () => undefined,
    stop: async () => undefined,
    signIn: async () => false,
  });
  expect(await never.ready()).toBe(false);
});

test("W-1160: demo-building scripts share the heavy slot; a light script and a single test file don't", () => {
  const run = (command: string[]) => holdsHeavySlot(seed({ command }));
  expect(run(["bun", "scripts/upgrade-check.ts", "matrix", "--scenarios", "direct"])).toBe(true);
  expect(run(["bun", "scripts/quality/zap.ts", "--quick", "--port", "6851"])).toBe(true);
  expect(run(["bun", "scripts/quality/a11y-axe.ts", "--layouts", "100"])).toBe(true);
  expect(run(["bun", "scripts/quality/soak.ts", "--only", "editor", "--minutes", "2"])).toBe(true);
  expect(
    run(["bun", "scripts/explore/explore.ts", "replay", "scripts/explore/corpus/a.json"]),
  ).toBe(true);
  expect(run(["bun", "test", "./packages/emvb/src/admin"])).toBe(true);
  expect(run(["bun", "scripts/quality/sbom.ts"])).toBe(false);
  expect(run(["bun", "test", "./a.test.ts"])).toBe(false);
  const zap = seed({ id: "z", command: ["bun", "scripts/quality/zap.ts", "--quick"] });
  const queue = [zap, seed({ id: "l", command: ["bun", "test", "./a.test.ts"] })];
  expect(nextSeed(queue, true)?.id).toBe("l");
});

test("W-1160: only the screens look check starts two demos, so its cold seeds run one at a time", () => {
  const run = (command: string[]) => startsTwoDemos(seed({ command }));
  expect(run(["bun", "run", "compat:look", "--screens", "--screen", "panel-add"])).toBe(true);
  expect(run(["bun", "run", "e2e:browsers", "e2e/engines.e2e.ts"])).toBe(false);
});

test("W-1096: only seeds that start the demos wait for demo ports; a unit test named e2e doesn't", () => {
  const run = (command: string[]) => startsDemos(seed({ command }));
  expect(run(["bun", "run", "e2e", "e2e/a.e2e.ts", "--project=node"])).toBe(true);
  expect(run(["bun", "run", "e2e:prod", "--project=node-public"])).toBe(true);
  expect(run(["bunx", "playwright", "test", "-c", "playwright.prod.config.ts"])).toBe(true);
  expect(run(["bun", "test", "./scripts/e2e-shards.test.ts"])).toBe(false);
  expect(run(["bun", "test", "test/e2e-demo-data.test.ts"])).toBe(false);
  // W-1174: the screens look check runs its own demos; the compat corpus check runs none.
  expect(run(["bun", "run", "compat:look", "--screens", "--screen", "panel-add"])).toBe(true);
  expect(run(["bun", "run", "compat:look", "--all"])).toBe(false);
});

test("W-1096: --kind splits a selection into the seeds that start the demos and those that don't", () => {
  const unit = seed({ id: "u", command: ["bun", "test", "./scripts/e2e-shards.test.ts"] });
  const e2e = seed({ id: "e", command: ["bun", "run", "e2e", "e2e/a.e2e.ts", "--project=node"] });
  const prod = seed({ id: "p", command: ["bun", "run", "e2e:prod", "--project=node-public"] });
  const all = [unit, e2e, prod];
  expect(selectSeeds(all, { kind: "unit" }).map((s) => s.id)).toEqual(["u"]);
  expect(selectSeeds(all, { kind: "e2e" }).map((s) => s.id)).toEqual(["e", "p"]);
  expect(selectSeeds(all, {}).map((s) => s.id)).toEqual(["u", "e", "p"]);
});

test("W-1096: a seed worktree another live run holds is refused; a dead or missing owner is not", () => {
  const alive = (pid: number) => pid === 42;
  expect(ownerConflict("42 /w/main\n", 7, alive)).toBe(
    "in use by another seeded-bug run (pid 42, /w/main)",
  );
  expect(ownerConflict("42 /w/main", 42, alive)).toBeUndefined();
  expect(ownerConflict("99 /w/old", 7, alive)).toBeUndefined();
  expect(ownerConflict(undefined, 7, alive)).toBeUndefined();
  expect(ownerConflict("", 7, alive)).toBeUndefined();
});

test("fastUnitSeed adds --bail and anchors bare paths, and keeps parallel heavy seeds isolated", () => {
  const bare = seed({
    command: ["bun", "test", "packages/emvb/src/a.test.ts", "-t", "packages/x"],
  });
  expect(fastUnitSeed(bare, 4).command).toEqual([
    "bun",
    "test",
    "--bail",
    "./packages/emvb/src/a.test.ts",
    "-t",
    "packages/x",
  ]);
  const heavy = seed({ command: ["bun", "test", "packages/emvb/src/admin"] });
  expect(fastUnitSeed(heavy, 4).command).toEqual([
    "bun",
    "test",
    "--bail",
    "--parallel=4",
    "./packages/emvb/src/admin",
  ]);
  const nonBun = seed({ command: ["bun", "run", "lint"] });
  expect(fastUnitSeed(nonBun, 4)).toBe(nonBun);
});

test("withoutTrace appends --trace=off to Playwright e2e commands unless already set", () => {
  const e2e = seed({ command: ["bun", "run", "e2e", "e2e/a.e2e.ts", "--project=node"] });
  expect(withoutTrace(e2e).command).toEqual([
    "bun",
    "run",
    "e2e",
    "e2e/a.e2e.ts",
    "--project=node",
    "--trace=off",
  ]);
  const withTrace = seed({ command: ["bun", "run", "e2e", "--trace=on"] });
  expect(withoutTrace(withTrace)).toBe(withTrace);
  const unit = seed({ command: ["bun", "test", "./a.test.ts"] });
  expect(withoutTrace(unit)).toBe(unit);
});

test("failedUnitFile and hintedSeed narrow folder-wide unit seeds and whole-spec e2e seeds safely", () => {
  const out = [
    "packages/emvb/src/admin/a.test.ts:",
    "(pass) fine [1ms]",
    "packages/emvb/src/admin/b.test.ts:",
    "(fail) catches bug [2ms]",
  ].join("\n");
  expect(failedUnitFile(out)).toBe("packages/emvb/src/admin/b.test.ts");
  const folder = seed({ command: ["bun", "test", "./packages/emvb/src/admin"] });
  expect(hintedSeed(folder, "packages/emvb/src/admin/b.test.ts")?.command).toEqual([
    "bun",
    "test",
    "--bail",
    "./packages/emvb/src/admin/b.test.ts",
  ]);
  // Hint outside the seed's folder is rejected.
  expect(hintedSeed(folder, "packages/emvb/src/core/c.test.ts")).toBeUndefined();
  // Whole-spec warm e2e seed narrows to file:line; a seed with -g is left alone.
  const spec = seed({ command: ["bun", "run", "e2e", "e2e/editing.e2e.ts", "--project=node"] });
  expect(hintedSeed(spec, "e2e/editing.e2e.ts:42")?.command).toEqual([
    "bun",
    "run",
    "e2e",
    "e2e/editing.e2e.ts:42",
    "--project=node",
  ]);
  expect(hintedSeed(spec, "e2e/other.e2e.ts:42")).toBeUndefined();
  const filtered = seed({
    command: ["bun", "run", "e2e", "e2e/editing.e2e.ts", "--project=node", "-g", "W-1"],
  });
  expect(hintedSeed(filtered, "e2e/editing.e2e.ts:42")).toBeUndefined();
});

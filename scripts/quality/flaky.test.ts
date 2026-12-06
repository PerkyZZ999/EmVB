import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  classifyRepeats,
  classifyUnit,
  junitCases,
  playwrightRepeats,
  updateLedger,
  type Ledger,
} from "./flaky.ts";

const SCRIPT = join(import.meta.dir, "flaky.ts");

/** A test file whose last test passes only after the first has run: an order dependence. */
const ORDER_DEPENDENT = `import { expect, test } from "bun:test";
let ready = false;
test("sets up", () => { ready = true; });
test("independent", () => { expect(1 + 1).toBe(2); });
test("needs set up first", () => { expect(ready).toBe(true); });
`;

function runFlaky(args: string[], dir: string) {
  const proc = Bun.spawnSync(
    [
      "bun",
      SCRIPT,
      ...args,
      "--out",
      join(dir, "run", "flaky"),
      "--ledger",
      join(dir, "flaky.json"),
    ],
    {
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  return { code: proc.exitCode, out: proc.stdout.toString() + proc.stderr.toString() };
}

describe("flakiness hunting (W-1183)", () => {
  test("an order-dependent test is caught under random orders and classified flaky", () => {
    const dir = mkdtempSync(join(tmpdir(), "emvb-flaky-"));
    try {
      const file = join(dir, "order.test.ts");
      writeFileSync(file, ORDER_DEPENDENT);
      // Three orders from seed 1: bun's seed 1 runs "needs set up first" before "sets up".
      const { code, out } = runFlaky(["unit", "--seed", "1", "--orders", "3", file], dir);
      expect(out).toContain("--randomize --seed=1");
      expect(code).toBe(1);
      expect(out).toMatch(
        /flaky\s+.*needs set up first: order-dependent: fails with bun test --randomize --seed=\d+/,
      );
      const ledger = JSON.parse(readFileSync(join(dir, "flaky.json"), "utf8")) as Ledger;
      expect(ledger.entries.map((e) => [e.class, e.kind, e.lastRun, e.count])).toEqual([
        ["flaky", "unit-order", "run", 1],
      ]);
      const run = JSON.parse(readFileSync(join(dir, "run", "flaky", "run.json"), "utf8")) as {
        tests: number;
        flaky: number;
      };
      expect(run.tests).toBe(9);
      expect(run.flaky).toBe(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("a test that fails in every order is a failure, not a flake", () => {
    const dir = mkdtempSync(join(tmpdir(), "emvb-flaky-"));
    try {
      const file = join(dir, "broken.test.ts");
      writeFileSync(
        file,
        `import { expect, test } from "bun:test";\ntest("always", () => { expect(1).toBe(2); });\n`,
      );
      const { code, out } = runFlaky(["unit", "--seed", "7", file], dir);
      expect(code).toBe(1);
      expect(out).toMatch(/unverified .*always: fails with --seed=7 and in file order too/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("junit cases keep describe names, files and failures", () => {
    const xml = `<testsuites><testsuite name="a.test.ts" file="a.test.ts">
<testsuite name="group &amp; co"><testcase name="x &lt;1&gt;" classname="group &amp; co" file="a.test.ts" line="3" />
<testcase name="y" classname="group &amp; co" file="a.test.ts" line="4"><failure type="E" message="m">E</failure></testcase>
</testsuite></testsuite></testsuites>`;
    expect(junitCases(xml)).toEqual([
      { file: "a.test.ts", name: "group & co > x <1>", failed: false },
      { file: "a.test.ts", name: "group & co > y", failed: true },
    ]);
  });

  test("unit failures are flaky only when the file order passes", () => {
    const failures = [
      { file: "a.test.ts", name: "t1", failed: true, seed: 5 },
      { file: "a.test.ts", name: "t1", failed: true, seed: 6 },
      { file: "b.test.ts", name: "t2", failed: true, seed: 5 },
    ];
    const found = classifyUnit(failures, [
      { file: "a.test.ts", name: "t1", failed: false },
      { file: "b.test.ts", name: "t2", failed: true },
    ]);
    expect(found.map((f) => [f.id, f.class])).toEqual([
      ["a.test.ts > t1", "flaky"],
      ["b.test.ts > t2", "unverified"],
    ]);
  });

  test("a timeout that passes in file order is reported as too slow, not order-dependent", () => {
    const [timedOut] = junitCases(
      `<testcase name="t1" classname="s" file="a.test.ts"><failure type="TimeoutError" message="test timed out" /></testcase>`,
    );
    expect(timedOut).toEqual({ file: "a.test.ts", name: "s > t1", failed: true, timedOut: true });
    const [found] = classifyUnit(
      [{ file: "a.test.ts", name: "s > t1", failed: true, timedOut: true, seed: 5 }],
      [{ file: "a.test.ts", name: "s > t1", failed: false }],
    );
    expect(found?.class).toBe("flaky");
    expect(found?.detail).toStartWith("timed out with bun test --randomize --seed=5");
  });

  test("Playwright repeats group per test: some failed is flaky, all failed is a failure", () => {
    const spec = (title: string, statuses: string[]) => ({
      title,
      file: "e2e/a.e2e.ts",
      tests: statuses.map((s) => ({ results: [{ status: s }] })),
    });
    const repeats = playwrightRepeats({
      suites: [
        {
          title: "a.e2e.ts",
          specs: [spec("steady", ["passed", "passed", "passed"])],
          suites: [
            {
              title: "group",
              specs: [
                spec("wobbly", ["passed", "failed", "passed"]),
                spec("broken", ["timedOut", "failed", "failed"]),
                spec("skipped", ["skipped", "skipped", "skipped"]),
              ],
            },
          ],
        },
      ],
    });
    expect(repeats.map((r) => [r.name, r.runs, r.failed])).toEqual([
      ["steady", 3, 0],
      ["group > wobbly", 3, 1],
      ["group > broken", 3, 3],
    ]);
    expect(classifyRepeats(repeats).map((f) => [f.id, f.class, f.detail])).toEqual([
      ["e2e/a.e2e.ts > group > wobbly", "flaky", "failed 1 of 3 repeats"],
      [
        "e2e/a.e2e.ts > group > broken",
        "unverified",
        "failed all 3 repeats: a failure, not a flake",
      ],
    ]);
  });

  test("the ledger counts a known flake again and keeps its first sighting", () => {
    const finding = { id: "x", kind: "unit-order" as const, class: "flaky" as const, detail: "d1" };
    const one = updateLedger({ entries: [] }, [finding], "r1", "2026-12-01");
    const two = updateLedger(one, [{ ...finding, detail: "d2" }], "r2", "2026-12-02");
    expect(two.entries).toEqual([
      {
        ...finding,
        detail: "d2",
        firstSeen: "2026-12-01",
        lastSeen: "2026-12-02",
        lastRun: "r2",
        count: 2,
      },
    ]);
    expect(one.entries[0]?.count).toBe(1);
  });
});

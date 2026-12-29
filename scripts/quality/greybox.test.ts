import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import * as fc from "fast-check";
import {
  bucket,
  coverageFeatures,
  fuzzTarget,
  mutateString,
  mutateValue,
  rng,
  runPool,
  summarize,
  type TargetRun,
} from "./greybox.ts";

describe("greybox fuzzer (W-1166b)", () => {
  test("the PRNG replays from its seed and stays in [0, 1)", () => {
    const a = rng(7);
    const b = rng(7);
    const xs = Array.from({ length: 1000 }, () => a());
    expect(Array.from({ length: 1000 }, () => b())).toEqual(xs);
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
    expect(new Set(xs).size).toBeGreaterThan(990);
  });

  test("hit counts fall into AFL's buckets", () => {
    expect([1, 2, 3, 4, 7, 8, 15, 16, 31, 32, 127, 128, 10_000].map(bucket)).toEqual([
      1, 2, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8,
    ]);
  });

  test("a feature is a product block run, with its bucket", () => {
    const scripts = [
      {
        scriptId: "1",
        url: "file:///repo/packages/emvb/src/core/a.ts",
        functions: [
          {
            ranges: [
              { startOffset: 0, endOffset: 50, count: 1 },
              { startOffset: 10, endOffset: 20, count: 0 },
              { startOffset: 30, endOffset: 40, count: 9 },
            ],
          },
        ],
      },
      {
        scriptId: "2",
        url: "file:///repo/node_modules/fast-check/x.js",
        functions: [{ ranges: [{ startOffset: 0, endOffset: 5, count: 3 }] }],
      },
    ];
    const keep = (url: string) => url.includes("/packages/emvb/src/");
    expect([...coverageFeatures(scripts, keep)].toSorted()).toEqual(["1:0:50:1", "1:30:40:5"]);
    // The same block run more often is a new feature (a loop going round more).
    const more = structuredClone(scripts);
    const loop = more[0]?.functions[0]?.ranges[2];
    if (loop) loop.count = 40;
    expect(coverageFeatures(more, keep).has("1:30:40:7")).toBe(true);
  });

  test("string mutations replay from the seed, splice tokens and stay bounded", () => {
    const out = (seed: number) => mutateString("<svg><g/></svg>", rng(seed), ["<!--"], ["<a:b>"]);
    expect(out(3)).toBe(out(3));
    const many = Array.from({ length: 300 }, (_, i) => out(i));
    expect(many.some((s) => s.includes("<!--"))).toBe(true);
    expect(many.some((s) => s.includes("<a:b"))).toBe(true);
    expect(new Set(many).size).toBeGreaterThan(200);
    const r = rng(1);
    let s = "ab";
    for (let i = 0; i < 200; i++) s = mutateString(s, r, ["x".repeat(200)], [s]);
    expect(s.length).toBeLessThanOrEqual(16 * 1024);
  });

  test("JSON mutations leave the parent as it was", async () => {
    const parent = JSON.parse(
      '{"root":{"id":"a","children":[{"id":"b"}]},"amp":{"n":1}}',
    ) as unknown;
    const before = JSON.stringify(parent);
    const children = await Promise.all(
      Array.from({ length: 50 }, (_, i) => mutateValue(parent, rng(i), [parent])),
    );
    expect(JSON.stringify(parent)).toBe(before);
    expect(children.some((c) => JSON.stringify(c) !== before)).toBe(true);
    // A target reads the root's fields: it stays an object.
    expect(
      children.every((c) => {
        const { root, amp } = c as { root?: unknown; amp?: unknown };
        return typeof root === "object" && root !== null && typeof amp === "object" && amp !== null;
      }),
    ).toBe(true);
  });

  test("a comparison counts a miss as the whole budget", () => {
    const run = (strategy: "greybox" | "plain", msToFind: number | null): TargetRun => ({
      target: "t",
      strategy,
      feedback: "coverage",
      seed: 1,
      runs: 10,
      kept: 0,
      features: 0,
      msToFind,
    });
    expect(
      summarize(
        [run("plain", 1000), run("plain", null), run("plain", 3000), run("greybox", 500)],
        60,
      ),
    ).toEqual({
      "plain/coverage": { trials: 3, found: 2, medianMsToFind: 3000, medianRuns: 10 },
      "greybox/coverage": { trials: 1, found: 1, medianMsToFind: 500, medianRuns: 10 },
    });
  });

  // Bun is the default; Node is the plan's runtime (V8 coverage), kept working.
  for (const runtime of [process.execPath, "node"])
    test(`runs a target with coverage feedback (${runtime === "node" ? "Node" : "Bun"})`, () => {
      const child = spawnSync(
        runtime,
        [
          "scripts/quality/greybox.ts",
          "--target",
          "embed-url",
          "--seconds",
          "1",
          "--seed",
          "1",
          "--json",
          "--no-save",
        ],
        { encoding: "utf8", timeout: 60_000 },
      );
      expect(child.stderr).not.toContain("Error");
      const run = JSON.parse(child.stdout.trim()) as TargetRun;
      expect(child.status).toBe(0);
      expect(run.runs).toBeGreaterThan(20);
      expect(run.features).toBeGreaterThan(20);
      expect(run.kept).toBeGreaterThan(0);
      expect(run.msToFind).toBeNull();
    }, 30_000);

  test("a target runs at least once, even when its time is already up", async () => {
    let ran = 0;
    const result = await fuzzTarget(
      { name: "one-run", kind: "string", arb: fc.string(), run: async () => void ran++ },
      { seconds: 0, seed: 1, strategy: "plain", save: false },
    );
    expect([result.runs, ran]).toEqual([1, 1]);
  });

  test("runPool caps concurrency and preserves input order", async () => {
    let active = 0;
    let peak = 0;
    const out = await runPool([40, 10, 30, 5, 20], 2, async (ms) => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, ms));
      active--;
      return ms * 2;
    });
    expect(peak).toBe(2);
    expect(out).toEqual([80, 20, 60, 10, 40]);
  });

  test("--targets --parallel runs multiple targets concurrently and reports each", () => {
    const child = spawnSync(
      process.execPath,
      [
        "scripts/quality/greybox.ts",
        "--targets",
        "embed-url,css,share-link",
        "--seconds",
        "0.5",
        "--seed",
        "1",
        "--parallel",
        "3",
        "--json",
        "--no-save",
      ],
      { encoding: "utf8", timeout: 60_000 },
    );
    expect(child.status).toBe(0);
    const lines = child.stdout
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as TargetRun);
    expect(lines.map((r) => r.target)).toEqual(["embed-url", "css", "share-link"]);
    expect(lines.every((r) => r.runs > 0 && r.msToFind === null)).toBe(true);
  }, 30_000);
});

import { expect, test } from "bun:test";
import {
  dedupeSuperseded,
  nightlySeed,
  orderPlan,
  planProblems,
  previousRelease,
  profileJobs,
  propertyRuns,
  startable,
  summaryJson,
  summaryTable,
  weeklyPart,
  type Job,
  type Progress,
} from "./verify-plan.ts";

// W-1096: verify runs every gate side by side, never past the run's memory budget.

const job = (name: string, memGB: number, extra: Partial<Job> = {}): Job => ({
  name,
  title: name,
  command: ["true"],
  memGB,
  cpu: 1,
  ...extra,
});
const idle = (running: Job[] = [], done: string[] = [], failed: string[] = []): Progress => ({
  done: new Set(done),
  failed: new Set(failed),
  running,
});
const names = (jobs: Job[]) => jobs.map((j) => j.name);

test("W-1096: jobs start in plan order while their caps fit in the budget", () => {
  const plan = [job("e2e", 15), job("seeds", 12), job("unit", 6), job("lint", 2)];
  // seeds doesn't fit beside e2e and keeps its share, so the later jobs wait for it too.
  expect(names(startable(plan, idle(), { memGB: 24, cpu: 16 }).start)).toEqual(["e2e"]);
  const roomy = startable(plan, idle(), { memGB: 40, cpu: 16 });
  expect(names(roomy.start)).toEqual(["e2e", "seeds", "unit", "lint"]);
});

test("W-1096: short jobs use what is free now, even if a waiting bigger job keeps it", () => {
  const plan = [
    job("e2e", 15),
    job("seeds", 12),
    job("unit", 6, { short: true }),
    job("lint", 2, { short: true }),
    job("types", 3, { short: true }),
  ];
  // 15 + 6 + 2 fit in 24; types (3) would go past it.
  expect(names(startable(plan, idle(), { memGB: 24, cpu: 16 }).start)).toEqual([
    "e2e",
    "unit",
    "lint",
  ]);
});

test("W-1096: the caps of running and starting jobs never add up past the budget", () => {
  const plan = [job("a", 10), job("b", 8), job("c", 5), job("d", 3), job("e", 1)];
  const budget = { memGB: 20, cpu: 16 };
  const running: Job[] = [];
  let pending = [...plan];
  const done: string[] = [];
  // Finish the oldest job each round until everything ran.
  for (let round = 0; round < 20 && (pending.length > 0 || running.length > 0); round++) {
    const { start } = startable(pending, idle(running, done), budget);
    running.push(...start);
    pending = pending.filter((j) => !start.includes(j));
    expect(running.reduce((sum, j) => sum + j.memGB, 0)).toBeLessThanOrEqual(budget.memGB);
    const finished = running.shift();
    if (finished) done.push(finished.name);
  }
  expect(done.toSorted()).toEqual(["a", "b", "c", "d", "e"]);
});

test("W-1096: a job alone always starts, under its own cap, even past the budget", () => {
  expect(names(startable([job("big", 30)], idle(), { memGB: 24, cpu: 16 }).start)).toEqual(["big"]);
});

test("W-1096: a job waits for its after jobs and is skipped when one failed", () => {
  const plan = [job("stock", 10, { after: ["pack"] }), job("lint", 1)];
  expect(names(startable(plan, idle(), { memGB: 24, cpu: 16 }).start)).toEqual(["lint"]);
  expect(names(startable(plan, idle([], ["pack"]), { memGB: 24, cpu: 16 }).start)).toEqual([
    "stock",
    "lint",
  ]);
  const failed = startable(plan, idle([], [], ["pack"]), { memGB: 24, cpu: 16 });
  expect(names(failed.skip)).toEqual(["stock"]);
  expect(names(failed.start)).toEqual(["lint"]);
});

test("W-1096: jobs that share folders never run side by side, whichever names the other", () => {
  const prod = job("e2e-prod", 10, { excludes: ["e2e", "box"] });
  const budget = { memGB: 64, cpu: 64 };
  expect(names(startable([prod], idle([job("e2e", 15)]), budget).start)).toEqual([]);
  expect(names(startable([job("box", 3)], idle([prod]), budget).start)).toEqual([]);
  expect(names(startable([prod, job("box", 3)], idle(), budget).start)).toEqual(["e2e-prod"]);
});

test("W-1096: CPU is shared like memory", () => {
  const plan = [job("a", 1, { cpu: 10 }), job("b", 1, { cpu: 10 }), job("c", 1, { cpu: 4 })];
  expect(names(startable(plan, idle(), { memGB: 64, cpu: 16 }).start)).toEqual(["a"]);
});

test("W-1096: the plan check names unknown jobs, cycles and caps over the budget", () => {
  const problems = planProblems(
    [
      job("a", 30, { after: ["b"] }),
      job("b", 1, { after: ["a"] }),
      job("c", 1, { excludes: ["nope"] }),
      job("c", 1),
    ],
    { memGB: 24, cpu: 16 },
  );
  expect(problems).toContain("a: its 30 GB cap is over the 24 GB budget");
  expect(problems).toContain("c: unknown job nope");
  expect(problems).toContain("c: duplicate name");
  expect(problems).toContain("a: circular after");
  expect(problems).toContain("b: circular after");
  expect(planProblems([job("x", 1), job("y", 1, { after: ["x"] })], { memGB: 2, cpu: 2 })).toEqual(
    [],
  );
});

test("W-1096: the release base is the newest release commit of another version", () => {
  // Made-up versions: release.test.ts refuses any tracked file that quotes the current one.
  const log = [
    "aaaa0004 chore(W-9003): release 7.8.9",
    "aaaa0003 test(W-9002): a fix after the bump",
    "aaaa0002 docs: 7.8.8 release checks (W-9001)",
    "aaaa0001 chore(W-9001): release 7.8.8",
    "aaaa0000 chore: release 7.7.0 (prepared; gate pending)",
  ].join("\n");
  expect(previousRelease(log, "7.8.9")).toBe("aaaa0001");
  // Before the bump, the current version is still the last release's.
  expect(previousRelease(log.split("\n").slice(1).join("\n"), "7.8.8")).toBe("aaaa0000");
  expect(previousRelease("abc docs: release notes", "7.0.0")).toBeUndefined();
});

test("W-1096: the summary lists every job with its times and memory, and what failed", () => {
  const text = summaryTable(
    [
      {
        job: job("e2e", 15),
        status: "passed",
        startedS: 0,
        seconds: 360,
        peakGB: 11.2,
        cpuS: 2880,
      },
      { job: job("stock", 10), status: "skipped", detail: "skipped: pack failed" },
      { job: job("pack", 2), status: "failed", startedS: 60, seconds: 30, detail: "exit 1: boom" },
    ],
    900,
    19.4,
  );
  expect(text).toContain("e2e");
  expect(text).toMatch(/ok\s+e2e\s+0\.0\s+6\.0\s+11\.2\s+15\s+8\.0/);
  expect(text).toContain("skipped: pack failed");
  expect(text).toContain("exit 1: boom");
  expect(text).toContain(
    "wall 15.0 min, peak of all jobs together 19.4 GB; 2 not passed: stock, pack",
  );
});

// W-1160: profiles pick jobs by tag; no profile keeps verify and verify:release as they were.
const tagged: Job[] = [
  job("unit", 4),
  job("lint", 2, { tags: ["verify"] }),
  job("stock", 13, { tags: ["release"] }),
  job("properties", 3, { tags: ["quality"] }),
  job("fuzz-long", 4, { tags: ["nightly"] }),
  job("sweep-unit", 8, { tags: ["weekly"], part: 1 }),
  job("sweep-e2e", 12, { tags: ["weekly"], part: 2 }),
];

test("W-1160: without a profile, verify and verify:release take only their own jobs", () => {
  expect(names(profileJobs(tagged, undefined, false))).toEqual(["unit", "lint"]);
  expect(names(profileJobs(tagged, undefined, true))).toEqual(["unit", "lint", "stock"]);
});

test("W-1160: each profile takes the jobs of its tags", () => {
  expect(names(profileJobs(tagged, "pr", false))).toEqual(["unit", "lint", "properties"]);
  expect(names(profileJobs(tagged, "quality", false))).toEqual(["properties"]);
  expect(names(profileJobs(tagged, "nightly", false))).toEqual([
    "unit",
    "lint",
    "properties",
    "fuzz-long",
  ]);
  expect(names(profileJobs(tagged, "battle", true))).toEqual(names(tagged));
  // --release adds the release jobs to a profile.
  expect(names(profileJobs(tagged, "pr", true))).toEqual(["unit", "lint", "stock", "properties"]);
});

test("W-1160: a weekly run takes one part, so each night fits", () => {
  expect(names(profileJobs(tagged, "weekly", false, 1))).toEqual(["sweep-unit"]);
  expect(names(profileJobs(tagged, "weekly", false, 2))).toEqual(["sweep-e2e"]);
});

test("W-1160: weekly parts rotate by weekday, Monday first", () => {
  // 2026-12-07 is a Monday.
  const day = (d: number) => new Date(2026, 11, d, 3);
  expect([7, 8, 9, 10, 11, 12, 13].map((d) => weeklyPart(day(d), 2))).toEqual([
    1, 2, 1, 2, 1, 2, 1,
  ]);
  expect([7, 8, 9, 10, 11, 12, 13].map((d) => weeklyPart(day(d), 7))).toEqual([
    1, 2, 3, 4, 5, 6, 7,
  ]);
  expect(weeklyPart(day(9), 1)).toBe(1);
});

test("W-1160: properties run 100 times for a pull request and 10,000 at night", () => {
  expect(propertyRuns(undefined)).toBe(100);
  expect(propertyRuns("pr")).toBe(100);
  expect(propertyRuns("quality")).toBe(100);
  expect(propertyRuns("nightly")).toBe(10_000);
  expect(propertyRuns("battle")).toBe(10_000);
});

test("W-1160: the nightly seed is the date, so it changes every night and replays from it", () => {
  expect(nightlySeed(new Date(2026, 11, 4, 3, 0))).toBe(20_261_204);
  expect(nightlySeed(new Date(2026, 11, 5, 3, 0))).toBe(20_261_205);
  expect(nightlySeed(new Date(2026, 11, 4, 23, 59))).toBe(20_261_204);
});

test("W-1160: summary.json has the run and, per job, result, duration, peak memory and seeds", () => {
  const props = job("properties", 3, {
    tags: ["quality"],
    env: { EMVB_FC_SEED: "20261204", EMVB_FC_RUNS: "10000", OTHER: "x" },
  });
  const summary = summaryJson(
    {
      profile: "nightly",
      version: "9.9.9",
      gitSha: "abc123",
      budget: { memGB: 24, cpu: 16 },
      wallS: 61,
    },
    [
      { job: props, status: "passed", startedS: 1.234, seconds: 60.06, peakGB: 0.456, cpuS: 90 },
      { job: job("lint", 2), status: "failed", seconds: 3, detail: "exit 1: x" },
    ],
  );
  expect(summary).toMatchObject({
    profile: "nightly",
    gitSha: "abc123",
    version: "9.9.9",
    wallS: 61,
  });
  expect(summary.jobs).toEqual([
    {
      job: "properties",
      title: "properties",
      result: "passed",
      startedS: 1.2,
      durationS: 60.1,
      peakGB: 0.46,
      cgroupPeakGB: null,
      capGB: 3,
      cpuS: 90,
      tags: ["quality"],
      seeds: { EMVB_FC_SEED: "20261204", EMVB_FC_RUNS: "10000" },
    },
    {
      job: "lint",
      title: "lint",
      result: "failed",
      startedS: null,
      durationS: 3,
      peakGB: null,
      cgroupPeakGB: null,
      capGB: 2,
      cpuS: null,
      tags: ["verify"],
      seeds: {},
      detail: "exit 1: x",
    },
  ]);
  expect(JSON.parse(JSON.stringify(summary))).toEqual(summary);
});

test("dev, prod and test profiles select their expected job tiers and property run counts", () => {
  const plan: Job[] = [
    job("lint", 2, { tags: ["dev", "verify"] }),
    job("unit", 3, { tags: ["dev", "verify"] }),
    job("e2e-node", 8, { tags: ["verify"] }),
    job("stock", 11, { tags: ["release"] }),
    job("properties", 4, { tags: ["quality"] }),
    job("fuzz", 4, { tags: ["nightly"] }),
    job("soak", 4, { tags: ["weekly"], part: 1 }),
  ];
  expect(names(profileJobs(plan, "dev", false))).toEqual(["lint", "unit"]);
  expect(names(profileJobs(plan, "prod", false))).toEqual([
    "lint",
    "unit",
    "e2e-node",
    "stock",
    "properties",
  ]);
  expect(names(profileJobs(plan, "test", false))).toEqual(names(plan));
  // Plain verify still takes only verify-tagged jobs (including dev+verify).
  expect(names(profileJobs(plan, undefined, false))).toEqual(["lint", "unit", "e2e-node"]);
  expect(propertyRuns("dev")).toBe(100);
  expect(propertyRuns("prod")).toBe(100);
  expect(propertyRuns("test")).toBe(10_000);
});

test("dedupeSuperseded drops strict subset jobs only when their superset is in the plan", () => {
  const box = job("box", 5, { supersededBy: ["a11y"] });
  const a11y = job("a11y", 5);
  const seedsUnit = job("seeds-unit", 6, { supersededBy: ["seeds-all-unit"] });
  const seedsAllUnit = job("seeds-all-unit", 6);
  expect(names(dedupeSuperseded([box, a11y, seedsUnit, seedsAllUnit]))).toEqual([
    "a11y",
    "seeds-all-unit",
  ]);
  // Without the superset (e.g. prod or --skip a11y), the subset stays.
  expect(names(dedupeSuperseded([box, seedsUnit]))).toEqual(["box", "seeds-unit"]);
});

test("orderPlan starts longest jobs first and hoists prerequisites above their dependents", () => {
  const plan = [
    job("lint", 1, { estMinutes: 0.1 }),
    job("pack", 2, { estMinutes: 0.2 }),
    job("stock", 10, { after: ["pack"], estMinutes: 4 }),
    job("soak", 4, { estMinutes: 60 }),
    job("e2e", 8, { estMinutes: 8 }),
  ];
  expect(names(orderPlan(plan))).toEqual(["soak", "e2e", "pack", "stock", "lint"]);
});

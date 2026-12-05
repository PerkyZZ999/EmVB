import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  buildReport,
  DEFECT_CLASSES,
  machine,
  methodOf,
  reportMarkdown,
  reportProblems,
  toolVersions,
  writeReport,
  type Summary,
} from "./report.ts";

const summary: Summary = {
  profile: "nightly",
  version: "1.7.0",
  gitSha: "0123456789abcdef0123456789abcdef01234567",
  wallS: 3600,
  budget: { memGB: 24, cpu: 16 },
  jobs: [
    {
      job: "unit",
      title: "bun test",
      result: "passed",
      startedS: 0,
      durationS: 60,
      peakGB: 2,
      capGB: 4,
      tags: ["verify"],
      seeds: {},
    },
    {
      job: "properties",
      title: "properties",
      result: "failed",
      startedS: 0,
      durationS: 600,
      peakGB: 1,
      capGB: 3,
      tags: ["quality"],
      seeds: { EMVB_FC_SEED: "20261205", EMVB_FC_RUNS: "10000" },
      detail: "exit 1: (fail) layout ids stay unique",
    },
  ],
};

const report = () =>
  buildReport(summary, {
    machine: machine(),
    tools: toolVersions(),
    ledger: [{ id: "e2e/a.e2e.ts:3", class: "flaky", method: "flakiness", detail: "2 of 3" }],
    artifacts: {},
    createdAt: "2026-12-05T03:00:00.000Z",
  });

describe("QA report (W-1188)", () => {
  test("a report from a summary has every field, with seeds, methods and defects", () => {
    const r = report();
    expect(reportProblems(r)).toEqual([]);
    expect(r.sha).toBe(summary.gitSha);
    expect(r.seeds).toEqual({ properties: { EMVB_FC_SEED: "20261205", EMVB_FC_RUNS: "10000" } });
    expect(r.results.passed).toBe(false);
    expect(r.results.byMethod["property, model and fuzz tests"]).toEqual({
      passed: 0,
      failed: 1,
      skipped: 0,
      jobs: ["properties"],
    });
    expect(r.defects.byClass).toEqual({
      "product defect": 0,
      "test infra": 0,
      environment: 0,
      flaky: 1,
      unverified: 1,
    });
    expect(r.durations.jobs).toEqual({ unit: 60, properties: 600 });
    expect(r.tools.bun).toBe(Bun.version);
    expect(r.tools["fast-check"]).toMatch(/^\d+\.\d+\.\d+$/);
    expect(r.machine.cores).toBeGreaterThan(0);
  });

  test("dropping any field makes the report incomplete", () => {
    const full = report() as unknown as Record<string, unknown>;
    for (const key of Object.keys(full).filter((k) => k !== "part")) {
      const { [key]: _gone, ...rest } = full;
      expect(reportProblems(rest)).toContain(`missing ${key}`);
    }
    const noCpu = { ...full, machine: { ...(full["machine"] as object), cpu: "" } };
    expect(reportProblems(noCpu)).toEqual(["missing machine.cpu"]);
    const r = report();
    const { flaky: _f, ...byClass } = r.defects.byClass;
    expect(reportProblems({ ...r, defects: { ...r.defects, byClass } })).toEqual([
      "missing defects.byClass.flaky",
    ]);
    expect(DEFECT_CLASSES).toHaveLength(5);
  });

  test("every verify job has a method", async () => {
    const plan = await Bun.file(join(import.meta.dir, "../verify.ts")).text();
    const names = [...plan.matchAll(/name: "([a-z0-9-]+)"/g)].map((m) => m[1] ?? "");
    expect(names.length).toBeGreaterThan(10);
    expect(names.filter((n) => methodOf(n) === "other")).toEqual([]);
  });

  test("the Markdown names the commit, the seeds and every defect class", () => {
    const md = reportMarkdown(report());
    expect(md).toContain(summary.gitSha);
    expect(md).toContain("EMVB_FC_SEED=20261205");
    for (const c of DEFECT_CLASSES) expect(md).toContain(`| ${c} |`);
    expect(md).toContain("| properties | failed | 10.0 | exit 1: (fail) layout ids stay unique |");
  });

  test("writeReport writes report.json and report.md into the run's quality folder", async () => {
    const run = mkdtempSync(join(tmpdir(), "emvb-report-"));
    const root = mkdtempSync(join(tmpdir(), "emvb-report-root-"));
    try {
      writeFileSync(join(run, "summary.json"), JSON.stringify(summary));
      await writeReport(run, root);
      const json = JSON.parse(readFileSync(join(run, "quality", "report.json"), "utf8")) as unknown;
      expect(reportProblems(json)).toEqual([]);
      expect(readFileSync(join(run, "quality", "report.md"), "utf8")).toContain("# EmVB QA report");
    } finally {
      rmSync(run, { recursive: true, force: true });
      rmSync(root, { recursive: true, force: true });
    }
  });
});

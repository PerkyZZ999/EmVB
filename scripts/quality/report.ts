/**
 * W-1188: one QA report per verify run, as JSON (for a future emvb.dev QA page) and Markdown (for
 * people), built from the run's `summary.json` (scripts/verify-plan.ts `summaryJson`) and what its
 * jobs left in the run folder (mutation scores, bench results, the flake ledger, the SBOM).
 *
 *   bun scripts/quality/report.ts <run folder>      (writes <run>/quality/report.{json,md})
 *
 * verify.ts writes it at the end of every run. `reportProblems` lists the fields a report is
 * missing; the test fails on any, so the shape can't drift silently.
 */
import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { arch, cpus, release as osRelease, totalmem, type } from "node:os";
import { basename, join } from "node:path";

const ROOT = join(import.meta.dir, "../..");

const REPORT_VERSION = 1;
export const DEFECT_CLASSES = [
  "product defect",
  "test infra",
  "environment",
  "flaky",
  "unverified",
] as const;
export type DefectClass = (typeof DEFECT_CLASSES)[number];

/** What each verify job tests, so results group by method rather than by job. */
const METHODS: Record<string, string> = {
  unit: "unit and component tests",
  astro: "unit and component tests",
  lint: "static analysis",
  format: "static analysis",
  types: "static analysis",
  fallow: "static analysis",
  runtime: "static analysis",
  anchors: "seeded bugs",
  "seeds-unit": "seeded bugs",
  "seeds-e2e": "seeded bugs",
  "seeds-all-unit": "seeded bugs",
  "seeds-all-e2e": "seeded bugs",
  "e2e-node": "end to end",
  "e2e-cf": "end to end",
  "e2e-prod-node": "end to end",
  "e2e-prod-cf": "end to end",
  "e2e-races": "races and faults",
  "browsers-public": "cross-browser",
  "browsers-editor": "cross-browser",
  "browsers-full": "cross-browser",
  differential: "differential",
  look: "visual regression",
  properties: "property, model and fuzz tests",
  fuzz: "property, model and fuzz tests",
  mutation: "mutation testing",
  bench: "performance budgets",
  lighthouse: "performance budgets",
  flaky: "flakiness",
  "flaky-e2e": "flakiness",
  sbom: "supply chain",
  pack: "release packaging",
  stock: "release packaging",
  box: "accessibility and layout round",
  a11y: "accessibility, languages and time",
  "a11y-axe": "accessibility, languages and time",
  upgrade: "historical upgrade and data integrity",
  zap: "dynamic security scanning (DAST)",
  contracts: "contracts and executable docs",
  soak: "stress, soak and memory",
  sites: "real-world ecosystem fixtures",
  explore: "exploratory (Bombadil personas)",
  matrix: "combinatorial (pairwise matrix)",
};
export const methodOf = (job: string): string => METHODS[job] ?? "other";

export type SummaryJob = {
  job: string;
  title: string;
  result: "passed" | "failed" | "skipped";
  startedS: number | null;
  durationS: number | null;
  peakGB: number | null;
  capGB: number;
  tags: string[];
  seeds: Record<string, string>;
  detail?: string;
};
export type Summary = {
  profile: string;
  version: string;
  gitSha: string;
  since?: string;
  part?: number;
  wallS: number;
  budget: { memGB: number; cpu: number };
  jobs: SummaryJob[];
};

export type Defect = { id: string; class: DefectClass; method: string; detail: string };

export type Machine = { os: string; arch: string; cpu: string; cores: number; memGB: number };

export function machine(): Machine {
  const list = cpus();
  return {
    os: `${type()} ${osRelease()}`,
    arch: arch(),
    cpu: list[0]?.model.trim() ?? "unknown",
    cores: list.length,
    memGB: Math.round(totalmem() / 2 ** 30),
  };
}

const TOOLS = [
  "@playwright/test",
  "fast-check",
  "@stryker-mutator/core",
  "@lhci/cli",
  "typescript",
  "oxlint",
  "emdash",
  "astro",
] as const;

/** The versions of the runtimes and test tools this checkout runs with. */
export function toolVersions(root = ROOT): Record<string, string> {
  const version = (pkg: string) => {
    for (const dir of [root, join(root, "packages/emvb"), join(root, "demos/node")]) {
      const file = join(dir, "node_modules", pkg, "package.json");
      if (existsSync(file))
        return (JSON.parse(readFileSync(file, "utf8")) as { version: string }).version;
    }
    return "missing";
  };
  const node = Bun.spawnSync(["node", "--version"], { stdout: "pipe", stderr: "ignore" });
  return {
    bun: Bun.version,
    node: node.success ? node.stdout.toString().trim().replace(/^v/, "") : "missing",
    ...Object.fromEntries(TOOLS.map((pkg) => [pkg, version(pkg)])),
  };
}

/** A failed job is a defect of unknown class until someone triages it; the ledger has the rest. */
function defectsFrom(summary: Summary, ledger: readonly Defect[]): Defect[] {
  const failed = summary.jobs
    .filter((j) => j.result === "failed")
    .map((j): Defect => ({
      id: `${j.job}@${summary.gitSha.slice(0, 12)}`,
      class: "unverified",
      method: methodOf(j.job),
      detail: j.detail ?? "failed",
    }));
  return [...ledger, ...failed];
}

const readJson = (file: string): unknown =>
  existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as unknown) : undefined;

/** What the run's jobs left beside their logs, summed up (absent when the job didn't run). */
function artifacts(run: string): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const mutation = readJson(join(run, "mutation", "summary.json")) as
    | { modules: { module: string; score: number; floor: number; survived: number }[] }
    | undefined;
  if (mutation)
    out["mutation"] = mutation.modules.map(({ module, score, floor, survived }) => ({
      module,
      score,
      floor,
      survived,
    }));
  const bench = readJson(join(run, "bench", "bench.json"));
  if (bench) out["bench"] = bench;
  const flaky = readJson(join(run, "flaky", "run.json"));
  if (flaky) out["flaky"] = flaky;
  const flakyE2e = readJson(join(run, "flaky", "run-e2e.json"));
  if (flakyE2e) out["flakyE2e"] = flakyE2e;
  const sbom = readJson(join(run, "sbom", "sbom.cdx.json")) as
    | { components?: unknown[] }
    | undefined;
  if (sbom) out["sbom"] = { components: sbom.components?.length ?? 0 };
  return out;
}

export type Report = ReturnType<typeof buildReport>;

export function buildReport(
  summary: Summary,
  extra: {
    machine: Machine;
    tools: Record<string, string>;
    ledger: readonly Defect[];
    artifacts: Record<string, unknown>;
    createdAt: string;
  },
) {
  const byMethod: Record<
    string,
    { passed: number; failed: number; skipped: number; jobs: string[] }
  > = {};
  for (const j of summary.jobs) {
    const m = (byMethod[methodOf(j.job)] ??= { passed: 0, failed: 0, skipped: 0, jobs: [] });
    m[j.result]++;
    m.jobs.push(j.job);
  }
  const defects = defectsFrom(summary, extra.ledger);
  return {
    reportVersion: REPORT_VERSION,
    createdAt: extra.createdAt,
    sha: summary.gitSha,
    version: summary.version,
    profile: summary.profile,
    ...(summary.part === undefined ? {} : { part: summary.part }),
    // Every job's generator seeds, so the run replays (EMVB_FC_SEED and the like).
    seeds: Object.fromEntries(
      summary.jobs.filter((j) => Object.keys(j.seeds).length > 0).map((j) => [j.job, j.seeds]),
    ),
    tools: extra.tools,
    machine: extra.machine,
    budget: summary.budget,
    durations: {
      wallS: summary.wallS,
      jobs: Object.fromEntries(summary.jobs.map((j) => [j.job, j.durationS])),
    },
    results: {
      passed: summary.jobs.every((j) => j.result === "passed"),
      byMethod,
      jobs: summary.jobs.map((j) => ({
        job: j.job,
        method: methodOf(j.job),
        result: j.result,
        ...(j.detail ? { detail: j.detail } : {}),
      })),
    },
    defects: {
      byClass: Object.fromEntries(
        DEFECT_CLASSES.map((c) => [c, defects.filter((d) => d.class === c).length]),
      ) as Record<DefectClass, number>,
      list: defects,
    },
    artifacts: extra.artifacts,
  };
}

const REQUIRED = [
  "reportVersion",
  "createdAt",
  "sha",
  "version",
  "profile",
  "seeds",
  "tools",
  "tools.bun",
  "tools.node",
  "machine",
  "machine.os",
  "machine.cpu",
  "machine.cores",
  "machine.memGB",
  "budget",
  "durations",
  "durations.wallS",
  "durations.jobs",
  "results",
  "results.passed",
  "results.byMethod",
  "results.jobs",
  "defects",
  "defects.byClass",
  "defects.list",
  "artifacts",
] as const;

/** The required fields a report lacks (dotted paths); empty when it is complete. */
export function reportProblems(report: unknown): string[] {
  const problems: string[] = REQUIRED.filter((path) => {
    let v: unknown = report;
    for (const key of path.split(".")) {
      if (v === null || typeof v !== "object" || !(key in v)) return true;
      v = (v as Record<string, unknown>)[key];
    }
    return v === undefined || v === null || v === "";
  }).map((path) => `missing ${path}`);
  const byClass = (report as Report | undefined)?.defects?.byClass;
  if (byClass)
    for (const c of DEFECT_CLASSES)
      if (!(c in byClass)) problems.push(`missing defects.byClass.${c}`);
  return problems;
}

export function reportMarkdown(r: Report): string {
  const lines = [
    `# EmVB QA report: ${r.profile}${r.part === undefined ? "" : ` part ${r.part}`}, ${r.version}`,
    "",
    `- Commit: \`${r.sha}\``,
    `- Run: ${r.createdAt}, ${(r.durations.wallS / 60).toFixed(1)} min, ${r.results.passed ? "**all passed**" : "**not all passed**"}`,
    `- Machine: ${r.machine.cpu}, ${r.machine.cores} cores, ${r.machine.memGB} GB, ${r.machine.os} (${r.machine.arch})`,
    `- Tools: ${Object.entries(r.tools)
      .map(([k, v]) => `${k} ${v}`)
      .join(", ")}`,
    `- Seeds: ${
      Object.entries(r.seeds)
        .map(
          ([job, s]) =>
            `${job} ${Object.entries(s)
              .map(([k, v]) => `${k}=${v}`)
              .join(" ")}`,
        )
        .join("; ") || "none"
    }`,
    "",
    "## Results by method",
    "",
    "| Method | Passed | Failed | Skipped | Jobs |",
    "| --- | --- | --- | --- | --- |",
    ...Object.entries(r.results.byMethod).map(
      ([m, v]) => `| ${m} | ${v.passed} | ${v.failed} | ${v.skipped} | ${v.jobs.join(", ")} |`,
    ),
    "",
    "## Jobs",
    "",
    "| Job | Result | Minutes | Detail |",
    "| --- | --- | --- | --- |",
    ...r.results.jobs.map((j) => {
      const s = r.durations.jobs[j.job];
      return `| ${j.job} | ${j.result} | ${typeof s === "number" ? (s / 60).toFixed(1) : "-"} | ${(j.detail ?? "").replaceAll("|", "\\|")} |`;
    }),
    "",
    "## Defects by class",
    "",
    "| Class | Count |",
    "| --- | --- |",
    ...Object.entries(r.defects.byClass).map(([c, n]) => `| ${c} | ${n} |`),
    ...(r.defects.list.length === 0
      ? []
      : [
          "",
          "| Id | Class | Method | Detail |",
          "| --- | --- | --- | --- |",
          ...r.defects.list.map(
            (d) => `| ${d.id} | ${d.class} | ${d.method} | ${d.detail.replaceAll("|", "\\|")} |`,
          ),
        ]),
  ];
  if (Object.keys(r.artifacts).length > 0)
    lines.push("", "## Artifacts", "", "```json", JSON.stringify(r.artifacts, null, 2), "```");
  return `${lines.join("\n")}\n`;
}

/** Builds and writes `<run>/quality/report.{json,md}`, with this run's entries of `.verify/flaky.json`. */
export async function writeReport(run: string, root = ROOT): Promise<Report> {
  const summary = JSON.parse(readFileSync(join(run, "summary.json"), "utf8")) as Summary;
  const ledgerFile = readJson(join(root, ".verify", "flaky.json")) as
    | { entries?: { id: string; class: DefectClass; detail: string; lastRun: string }[] }
    | undefined;
  // This run's sightings only: the ledger keeps every run's.
  const ledger = (ledgerFile?.entries ?? [])
    .filter((e) => e.lastRun === basename(run))
    .map((e): Defect => ({
      id: e.id,
      class: e.class,
      method: "flakiness",
      detail: e.detail,
    }));
  const report = buildReport(summary, {
    machine: machine(),
    tools: toolVersions(root),
    ledger,
    artifacts: artifacts(run),
    createdAt: new Date().toISOString(),
  });
  const problems = reportProblems(report);
  if (problems.length > 0) throw new Error(`QA report incomplete: ${problems.join(", ")}`);
  await mkdir(join(run, "quality"), { recursive: true });
  await writeFile(join(run, "quality", "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  await writeFile(join(run, "quality", "report.md"), reportMarkdown(report));
  return report;
}

if (import.meta.main) {
  const run = process.argv[2];
  if (!run) throw new Error("usage: bun scripts/quality/report.ts <run folder>");
  await writeReport(run);
  process.stdout.write(`QA report: ${join(run, "quality", "report.md")}\n`);
}

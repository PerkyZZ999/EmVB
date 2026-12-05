/**
 * W-1184: what a Bombadil run found, read from its trace (`bombadil trace --json`, one state per
 * line), and the findings report. A finding is UNVERIFIED until a replay on a fresh fixture shows
 * it again (`reproduced`), and done only when it is reduced to a deterministic regression test in
 * the suite (`regressionTest`). Pure functions: explore.ts does the running.
 */
import { campaigns, OPEN_CAMPAIGNS, type Campaign, type RecordedStep } from "./campaigns.ts";

export type Failure = { property: string; operation: string; message: string };

/** One state of a 0.8 trace as `bombadil trace --json` prints it (0.7 traces had no `metadata`). */
type TraceLine = {
  index?: number;
  metadata?: TraceEntry;
} & TraceEntry;
type TraceEntry = {
  timestamp?: number;
  action?: { Custom?: { name: string; arguments: unknown[] } } | string | null;
  state?: { url?: string; screenshot?: string | null };
  snapshots?: { name: string; value: unknown }[];
  violations?: unknown[];
};

export type TraceReport = {
  steps: RecordedStep[];
  /** Steps the page itself counted as done (its journal), the last state's. */
  completed: number;
  seconds: number;
  states: number;
  violations: unknown[];
  failure: Failure | null;
  /** The first state with a violation or a recorded failure, and its page. */
  failedAt: number | null;
  url: string | null;
  /** The extracted values (journal, console, failed requests) at that state, or the last. */
  snapshot: Record<string, unknown>;
};

const STEP_ACTIONS = new Set(["editor-step", "probe-step"]);

/** Reads a trace: its recorded steps, the page's own failure record and Bombadil's violations. */
export function parseTrace(text: string, campaign: Campaign): TraceReport {
  const operations = new Set<string>(campaigns[campaign]);
  const maxIndex = campaign === "editor" ? 7 : 25;
  const steps: RecordedStep[] = [];
  const violations: unknown[] = [];
  let failure: Failure | null = null;
  let completed = 0;
  let states = 0;
  let startedAt: number | undefined;
  let lastStepAt = 0;
  let failedAt: number | null = null;
  let url: string | null = null;
  let snapshot: Record<string, unknown> = {};
  for (const line of text.split("\n").filter(Boolean)) {
    const raw = JSON.parse(line) as TraceLine;
    const entry: TraceEntry = raw.metadata ?? raw;
    const index = raw.index ?? states;
    states += 1;
    const custom = typeof entry.action === "object" ? entry.action?.Custom : undefined;
    if (custom && STEP_ACTIONS.has(custom.name)) {
      const [operation, at] = custom.arguments;
      if (
        typeof operation !== "string" ||
        !operations.has(operation) ||
        !Number.isInteger(at) ||
        (at as number) < 0 ||
        (at as number) > maxIndex
      ) {
        throw new Error("Trace contains an invalid step");
      }
      steps.push([operation, at as number]);
      startedAt ??= entry.timestamp;
      lastStepAt = entry.timestamp ?? lastStepAt;
    }
    const values: Record<string, unknown> = {};
    for (const { name, value } of entry.snapshots ?? []) values[name] = value;
    let failedHere = (entry.violations?.length ?? 0) > 0;
    violations.push(...(entry.violations ?? []));
    for (const value of Object.values(values)) {
      const v = value as { failure?: Failure | null; steps?: number } | null;
      if (v?.failure) {
        failure ??= v.failure;
        failedHere = true;
      }
      if (typeof v?.steps === "number") completed = v.steps;
    }
    if (failedAt === null) {
      snapshot = values;
      url = entry.state?.url ?? url;
      if (failedHere) failedAt = index;
    }
  }
  const seconds = Math.ceil((lastStepAt - (startedAt ?? lastStepAt)) / 1_000_000);
  return { steps, completed, seconds, states, violations, failure, failedAt, url, snapshot };
}

/** Names of the properties a violation record breaks (0.8 records carry `name`). */
function violatedProperties(report: TraceReport): string[] {
  const names = report.violations.map((v) =>
    typeof v === "object" && v !== null && "name" in v
      ? String((v as { name: unknown }).name)
      : "?",
  );
  if (report.failure) names.unshift(report.failure.property);
  return [...new Set(names)];
}

export type Environment = {
  emvbCommit: string;
  bombadil: string;
  platform: string;
  demo: string;
  viewport: string;
  date: string;
};

/** The findings report: one per violated run (PLAN_1.7 W-1184, brief §2.15). */
export type Finding = {
  id: string;
  status: "unverified" | "reproduced" | "not-reproduced";
  persona: string;
  campaign: Campaign;
  properties: string[];
  /** The operations up to the failure (step campaigns); open campaigns replay their trace. */
  steps: RecordedStep[];
  expected: string;
  actual: string;
  /** The failing state's screenshot, extracted from the trace. */
  screenshot: string | null;
  console: string[];
  network: string[];
  /** The page's own model or journal at the failure, and its URL. */
  state: { url: string | null; values: Record<string, unknown> };
  environment: Environment;
  trace: string;
  /** The smallest step list that still fails, once `reduce` ran. */
  minimized: RecordedStep[] | null;
  /** The command that replays it on a fresh fixture. */
  replay: string;
  /** The deterministic test that now guards it (`file › name`), once someone wrote it. */
  regressionTest: string | null;
};

/** What each property promises, for "expected". */
export const PROPERTY_PROMISES: Record<string, string> = {
  editor: "The canvas shows the headings the editor model expects after each edit.",
  history: "Undo and Redo restore the model's layouts and their availability matches history.",
  dirty: "The unsaved-changes dot shows whenever the canvas differs from the saved draft.",
  draft: "A draft save stores exactly the canvas layout.",
  published: "A draft save leaves the published layout and status alone.",
  reopen: "Reopening the editor shows the last saved draft.",
  noUncaughtExceptions: "No uncaught exception in the page.",
  noUnhandledPromiseRejections: "No unhandled promise rejection in the page.",
  noServerErrors: "No response of HTTP 500 or more.",
  editorStaysUp: "The editor and its canvas stay mounted on the editor page.",
  noInjectedScript: "Typed markup and script never run.",
  extensionsRender: "Every installed extension's element renders on the canvas.",
  focusOnVisibleControl: "Keyboard focus is never on a hidden or aria-hidden element.",
  agentWrites: "Every agent proposal over MCP is accepted for review and listed on the page.",
};

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];

export function buildFinding(input: {
  id: string;
  persona: string;
  campaign: Campaign;
  report: TraceReport;
  environment: Environment;
  trace: string;
  screenshot: string | null;
  replay: string;
  extraProblems?: Failure[];
}): Finding {
  const { report } = input;
  const properties = [
    ...new Set([
      ...violatedProperties(report),
      ...(input.extraProblems ?? []).map((p) => p.property),
    ]),
  ];
  const seen = (report.snapshot["seen"] ?? {}) as Record<string, unknown>;
  const actual =
    report.failure?.message ??
    input.extraProblems?.[0]?.message ??
    JSON.stringify(report.violations[0] ?? "no record").slice(0, 2000);
  return {
    id: input.id,
    status: "unverified",
    persona: input.persona,
    campaign: input.campaign,
    properties,
    steps: OPEN_CAMPAIGNS.has(input.campaign) ? [] : report.steps,
    expected: properties.map((p) => PROPERTY_PROMISES[p] ?? p).join(" "),
    actual,
    screenshot: input.screenshot,
    console: strings(seen["console"]),
    network: strings(seen["failed"]),
    state: { url: report.url, values: report.snapshot },
    environment: input.environment,
    trace: input.trace,
    minimized: null,
    replay: input.replay,
    regressionTest: null,
  };
}

const list = (items: readonly string[]) =>
  items.length ? items.map((i) => `- \`${i.replaceAll("`", "'")}\``).join("\n") : "- none";

/** The human-readable report of a night's (or a run's) findings. */
export function findingsMarkdown(findings: readonly Finding[]): string {
  if (findings.length === 0) return "# Exploratory findings\n\nNo property was violated.\n";
  const sections = findings.map((f) =>
    [
      `## ${f.id}: ${f.properties.join(", ")} (${f.status.toUpperCase()})`,
      "",
      `Persona **${f.persona}**, campaign \`${f.campaign}\`.`,
      "",
      "**Steps**",
      "",
      f.steps.length
        ? f.steps.map(([op, i], n) => `${n + 1}. ${op} ${i}`).join("\n")
        : `Bombadil's own actions: see the trace (\`${f.trace}\`).`,
      "",
      `**Expected** ${f.expected}`,
      "",
      `**Actual** ${f.actual}`,
      "",
      `**Screenshot** ${f.screenshot ?? "none"}`,
      "",
      "**Console errors**",
      "",
      list(f.console),
      "",
      "**Failed requests**",
      "",
      list(f.network),
      "",
      `**State** ${f.state.url ?? "?"}`,
      "",
      "```json",
      JSON.stringify(f.state.values, null, 2).slice(0, 4000),
      "```",
      "",
      `**Environment** EmVB ${f.environment.emvbCommit}, Bombadil ${f.environment.bombadil}, ${f.environment.demo}, ${f.environment.viewport}, ${f.environment.platform}, ${f.environment.date}`,
      "",
      `**Minimized repro** ${
        f.minimized
          ? f.minimized.map(([op, i]) => `${op} ${i}`).join(", ")
          : "not reduced yet (`explore.ts reduce`)"
      }`,
      "",
      `**Replay** \`${f.replay}\``,
      "",
      `**Regression test** ${f.regressionTest ?? "none yet: the finding stays unverified until one fails on it"}`,
    ].join("\n"),
  );
  return `# Exploratory findings\n\nFindings are unverified until replayed on a fresh fixture and reduced to a deterministic regression test.\n\n${sections.join("\n\n")}\n`;
}

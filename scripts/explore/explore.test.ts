import { describe, expect, test } from "bun:test";
import { campaigns, isCampaign, nightPlan, PERSONA_NAMES, PERSONAS } from "./campaigns.ts";
import { buildFinding, findingsMarkdown, parseTrace, PROPERTY_PROMISES } from "./findings.ts";

const environment = {
  emvbCommit: "abc",
  bombadil: "0.8.1",
  platform: "linux-x64",
  demo: "node demo",
  viewport: "1400x900",
  date: "2026-12-05",
};

/** A 0.8 trace line (`bombadil trace --json`) for an editor step. */
const line = (index: number, step: [string, number] | null, state: Record<string, unknown>) =>
  JSON.stringify({
    index,
    metadata: {
      timestamp: 1_000_000 * (index + 1),
      action: step ? { Custom: { name: "editor-step", arguments: step } } : "Wait",
      state: { url: `http://127.0.0.1/editor?entry=${index}`, screenshot: "jpeg" },
      snapshots: [{ index: 0, name: "state", value: state }],
      violations: [],
    },
  });

describe("exploratory runs (W-1184)", () => {
  test("a 0.8 trace gives the recorded steps, the page's failure and the failing state", () => {
    const failure = { property: "dirty", operation: "move-down", message: "clean draft" };
    const trace = [
      line(0, null, { steps: 0, failure: null }),
      line(1, ["duplicate", 2], { steps: 1, failure: null }),
      line(2, ["save", 0], { steps: 2, failure: null }),
      line(3, ["move-down", 1], { steps: 3, failure }),
      line(4, null, { steps: 3, failure }),
    ].join("\n");
    const report = parseTrace(trace, "editor");
    expect(report.steps).toEqual([
      ["duplicate", 2],
      ["save", 0],
      ["move-down", 1],
    ]);
    expect(report.completed).toBe(3);
    expect(report.failure).toEqual(failure);
    expect(report.failedAt).toBe(3);
    expect(report.url).toContain("entry=3");
    expect(report.seconds).toBe(2);
    expect(() => parseTrace(line(0, ["drop-table", 0], {}), "editor")).toThrow("invalid step");
    // 0.7 traces had the entry at the top level.
    const old = JSON.stringify({
      action: { Custom: { name: "editor-step", arguments: ["undo", 0] } },
    });
    expect(parseTrace(old, "editor").steps).toEqual([["undo", 0]]);
  });

  test("a violation becomes an unverified finding with every report field", () => {
    const trace = [
      line(0, null, { steps: 0, failure: null }),
      JSON.stringify({
        index: 1,
        metadata: {
          action: "Wait",
          state: { url: "http://127.0.0.1/editor" },
          snapshots: [{ name: "seen", value: { console: ["boom"], failed: ["500 /api"] } }],
          violations: [{ name: "noServerErrors", violation: {} }],
        },
      }),
    ].join("\n");
    const report = parseTrace(trace, "first-steps");
    const finding = buildFinding({
      id: "f1",
      persona: "first-time-user",
      campaign: "first-steps",
      report,
      environment,
      trace: "/tmp/trace.bin",
      screenshot: "/tmp/1.jpeg",
      replay: "bun scripts/explore/explore.ts replay /tmp/run",
    });
    expect(finding).toMatchObject({
      status: "unverified",
      properties: ["noServerErrors"],
      expected: PROPERTY_PROMISES["noServerErrors"],
      console: ["boom"],
      network: ["500 /api"],
      screenshot: "/tmp/1.jpeg",
      minimized: null,
      regressionTest: null,
      // Open campaigns replay their trace, not steps.
      steps: [],
    });
    const markdown = findingsMarkdown([finding]);
    for (const part of [
      "UNVERIFIED",
      "**Steps**",
      "**Expected**",
      "**Actual**",
      "**Screenshot**",
      "**Console errors**",
      "**Failed requests**",
      "**State**",
      "**Environment**",
      "**Minimized repro**",
      "**Regression test**",
    ])
      expect(markdown).toContain(part);
    expect(findingsMarkdown([])).toContain("No property was violated");
  });

  test("personas: each has campaigns, and the nights rotate through all of them", () => {
    expect(PERSONA_NAMES).toHaveLength(8);
    for (const name of PERSONA_NAMES)
      for (const campaign of PERSONAS[name].campaigns) expect(isCampaign(campaign)).toBe(true);
    const start = new Date("2026-12-07T03:00:00");
    const nights = Array.from({ length: 2 }, (_, d) =>
      nightPlan(new Date(start.getTime() + d * 86_400_000), 4),
    );
    for (const night of nights) {
      expect(night).toHaveLength(4);
      expect(new Set(night.map((r) => r.persona)).size).toBe(4);
    }
    expect(new Set(nights.flat().map((r) => r.persona))).toEqual(new Set(PERSONA_NAMES));
    expect(nightPlan(start, 4)).toEqual(nightPlan(new Date("2026-12-07T23:00:00"), 4));
    // Over a fortnight the visitor gets to every one of its campaigns at least once.
    const visits = Array.from({ length: 16 }, (_, d) =>
      nightPlan(new Date(start.getTime() + d * 86_400_000), 4),
    )
      .flat()
      .filter((r) => r.persona === "visitor")
      .map((r) => r.campaign);
    expect(new Set(visits)).toEqual(new Set(PERSONAS.visitor.campaigns));
    expect(nightPlan(start, 99)).toHaveLength(8);
    expect(Object.keys(campaigns)).toContain("agent-editor");
  });
});

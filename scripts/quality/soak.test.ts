import { describe, expect, test } from "bun:test";
import budgets from "./budgets.json";
import {
  detachedNodes,
  overBudget,
  overloadProblems,
  percentile,
  slope,
  type Answer,
  type Measure,
} from "./soak.ts";

const answer = (sentAt: number, extra: Partial<Answer> = {}): Answer => ({
  sentAt,
  ms: 10,
  status: 200,
  limited: false,
  ...extra,
});

describe("W-1179: the soak's verdicts", () => {
  test("percentiles by nearest rank", () => {
    const values = Array.from({ length: 100 }, (_, i) => 100 - i);
    expect(percentile(values, 50)).toBe(50);
    expect(percentile(values, 95)).toBe(95);
    expect(percentile(values, 99)).toBe(99);
    expect(percentile([7], 99)).toBe(7);
    expect(percentile([], 50)).toBeNaN();
  });

  test("a slope is the least-squares growth per step", () => {
    expect(slope([0, 1, 2, 3], [10, 12, 14, 16])).toBe(2);
    expect(slope([0, 1, 2, 3], [5, 5, 5, 5])).toBe(0);
    expect(slope([1], [3])).toBe(0);
    // Noise around a flat line stays near zero.
    expect(Math.abs(slope([0, 1, 2, 3, 4, 5], [50, 52, 49, 51, 50, 50]))).toBeLessThan(0.5);
  });

  test("detached DOM nodes are counted from a heap snapshot", () => {
    const strings = ["", "HTMLDivElement", "Detached HTMLSpanElement", "Object"];
    // Chrome 92+: the detachedness field (2 = detached) decides.
    const modern = {
      snapshot: { meta: { node_fields: ["type", "name", "id", "detachedness"] } },
      nodes: [3, 1, 1, 2, 3, 1, 2, 1, 3, 3, 3, 0, 3, 1, 4, 2],
      strings,
    };
    expect(detachedNodes(modern)).toBe(2);
    // Older snapshots name them.
    const legacy = {
      snapshot: { meta: { node_fields: ["type", "name", "id"] } },
      nodes: [3, 1, 1, 3, 2, 2, 3, 3, 3],
      strings,
    };
    expect(detachedNodes(legacy)).toBe(1);
  });

  test("an overload run passes only when the limit refused what it had to, and nothing broke", () => {
    const minute = 60_000;
    const limit = 3;
    // Five calls in one window: three accepted, two refused.
    const fine = [0, 1, 2]
      .map((t) => answer(t))
      .concat([3, 4].map((t) => answer(t, { limited: true })));
    expect(overloadProblems(fine, limit, minute)).toEqual([]);
    // Nothing refused: the limit is off.
    const open = [0, 1, 2, 3, 4].map((t) => answer(t));
    expect(overloadProblems(open, limit, minute)).toEqual([
      "accepted beyond the rate limit: 5 calls in 1 windows of 3",
      "nothing was refused as RATE_LIMITED",
    ]);
    // A run over two windows may accept twice the limit.
    const twoWindows = [0, 1, 2, minute, minute + 1, minute + 2].map((t) => answer(t));
    expect(overloadProblems(twoWindows, limit, minute)).toEqual([]);
    // A server error or a dropped connection is never a graceful refusal.
    const broken = [
      ...fine,
      answer(5, { status: 503 }),
      answer(6, { status: 0, error: "ECONNRESET" }),
    ];
    expect(overloadProblems(broken, limit, minute)).toEqual(["2 calls failed (503)"]);
  });

  test("a measure that couldn't be taken is over budget, and floors are floors", () => {
    const m = (value: number, min?: boolean): Measure => ({
      part: "mcp",
      name: "x",
      value,
      budget: 10,
      unit: "ms",
      ...(min ? { min } : {}),
    });
    expect(overBudget(m(9))).toBe(false);
    expect(overBudget(m(11))).toBe(true);
    expect(overBudget(m(Number.NaN))).toBe(true);
    expect(overBudget(m(11, true))).toBe(false);
    expect(overBudget(m(9, true))).toBe(true);
    expect(overBudget(m(Number.NaN, true))).toBe(true);
  });

  test("the overload runs over the limit, the supported run under it", () => {
    const { mcp } = budgets.soak;
    expect(mcp.supportedRate * 60).toBeLessThan(mcp.readLimit);
    // In one window the overload sends more than the limit lets through.
    expect(mcp.overloadRate * mcp.overloadSeconds).toBeGreaterThan(mcp.readLimit);
    expect(mcp.overloadSeconds).toBeLessThan(58);
  });
});

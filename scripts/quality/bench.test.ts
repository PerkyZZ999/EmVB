import { describe, expect, test } from "bun:test";
import { cpuMedianMs, overBudget, PARTS, type Measure } from "./bench.ts";
import budgets from "./budgets.json";

/** Busy for `ms` of this thread's CPU time, however loaded the machine is. */
const spin = (ms: number) => {
  const start = process.threadCpuUsage();
  for (;;) {
    const used = process.threadCpuUsage(start);
    if ((used.user + used.system) / 1000 >= ms) return;
  }
};

describe("performance budgets (W-1180)", () => {
  test("the CPU median counts this thread's work, not sleeping", async () => {
    const busy = cpuMedianMs(() => spin(2), 1, 7);
    expect(busy).toBeGreaterThan(1.5);
    expect(busy).toBeLessThan(20);
    const start = performance.now();
    expect(cpuMedianMs(() => Bun.sleepSync(3), 0, 3)).toBeLessThan(1);
    expect(performance.now() - start).toBeGreaterThanOrEqual(9);
  });

  test("a measure is over budget above it, or when it couldn't be taken", () => {
    const m = (value: number): Measure => ({
      part: "render",
      name: "x",
      value,
      budget: 5,
      unit: "ms",
    });
    expect([4.9, 5, 5.1, Number.NaN].map((v) => overBudget(m(v)))).toEqual([
      false,
      false,
      true,
      true,
    ]);
  });

  test("every part has its budgets, and timing budgets sit under N-002's ceiling", () => {
    expect(PARTS).toEqual(["render", "css", "large", "image-editor", "editor"]);
    expect(budgets.render.medianMs).toBe(20);
    expect(budgets.render.cpuMedianMs).toBeLessThan(budgets.render.medianMs);
    expect(budgets.cssGzipBytes).toBe(15 * 1024);
    for (const key of ["openMs", "duplicateMs", "undoMs", "mobileMs", "desktopMs"] as const)
      expect(budgets.editor[key]).toBeGreaterThan(0);
  });
});

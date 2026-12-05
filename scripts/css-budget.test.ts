import { describe, expect, test } from "bun:test";
import { CSS_GZIP_BUDGET, cssGzipBytes, densePageCss, successPageCss } from "./css-budget.ts";

describe("N-002 performance budgets (W-040)", () => {
  test("success and 300-node CSS stay under 15 KB gzipped", () => {
    expect(cssGzipBytes(successPageCss())).toBeLessThanOrEqual(CSS_GZIP_BUDGET);
    expect(cssGzipBytes(densePageCss())).toBeLessThanOrEqual(CSS_GZIP_BUDGET);
  });

  // W-1180: the renderPage time budget is the bench job's (scripts/quality/bench.ts): under the
  // parallel bun test it failed once from load alone (2026-12-04).
});

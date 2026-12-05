import { expect, test } from "bun:test";
import { renderPage, validateLayout } from "../packages/emvb/src/core/index.ts";
import { countNodes, largeLayout } from "./bench-large.ts";
import budgets from "./quality/budgets.json";

test("W-979: the large test pages are valid layouts of about 200, 1,000 and 1,900 elements", () => {
  expect([7, 33, 66].map((n) => countNodes(largeLayout(n)))).toEqual([204, 958, 1915]);
  for (const n of [7, 66]) expect(validateLayout(largeLayout(n)).ok).toBe(true);
});

// W-1180: its render time budget is the bench job's (scripts/quality/bench.ts); sizes stay here.
test("W-979: the largest page renders compact CSS and HTML", () => {
  const { css, html } = renderPage(largeLayout(budgets.large.sections), {
    schemaVersion: 17,
    variables: { colors: [] },
  });
  expect(css.length).toBeLessThan(budgets.large.cssChars);
  expect(html.length).toBeLessThan(budgets.large.htmlChars);
});

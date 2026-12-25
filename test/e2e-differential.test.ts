import { expect, test } from "bun:test";
import { ELEMENTS } from "../packages/emvb/src/core/elements/index.ts";
import { validateLayout } from "../packages/emvb/src/core/validate.ts";
import { eachNode } from "../packages/emvb/test/arbitraries/layout.ts";
import { DATA_TYPES, STRIPPED_FIELDS } from "../e2e/support/differential-allowlist.ts";
import { differences, generatedLayouts, type Entry } from "../e2e/support/differential.ts";

// W-1171: the differential's own parts: its layouts and its comparison.

test("generated layouts are the same for a seed, valid, and free of what the allowlist removes", async () => {
  const layouts = await generatedLayouts(1171, 12);
  expect(layouts).toHaveLength(12);
  expect(JSON.stringify(await generatedLayouts(1171, 12))).toBe(JSON.stringify(layouts));
  for (const layout of layouts) {
    expect(validateLayout(layout).ok).toBe(true);
    eachNode(layout, (node) => {
      expect(DATA_TYPES[node.type]).toBeUndefined();
      for (const field of Object.keys(STRIPPED_FIELDS)) expect(field in node).toBe(false);
      const children = (node as { children?: unknown[] }).children;
      if (children) expect(children.length).toBeGreaterThan(0);
    });
  }
});

test("the allowlist names real element types", () => {
  for (const type of Object.keys(DATA_TYPES)) expect(Object.keys(ELEMENTS)).toContain(type);
});

const entry = (over: Partial<Entry> = {}): Entry => ({
  path: "root",
  tag: "div",
  attrs: { class: "emvb-root" },
  text: "",
  style: { display: "flex" },
  box: [0, 0, 100, 20],
  ...over,
});

test("differences names the element and what differs, within the box tolerance", () => {
  expect(differences([entry()], [entry({ box: [0, 1, 101, 20] })])).toEqual([]);
  // Not rendered on either side: only the (zero) size counts, not where it would be.
  expect(differences([entry({ box: [0, 0, 0, 0] })], [entry({ box: [-8, -8, 0, 0] })])).toEqual([]);
  expect(differences([entry()], [entry({ box: [0, 3, 100, 20] })])).toEqual([
    'root <div class="emvb-root">: box 0,0,100,20 vs 0,3,100,20',
  ]);
  expect(differences([entry()], [entry({ style: { display: "block" } })])).toEqual([
    'root <div class="emvb-root">: display flex vs block',
  ]);
  expect(differences([entry()], [entry({ attrs: { class: "emvb-root", id: "x" } })])).toEqual([
    'root <div class="emvb-root">: attribute id undefined vs "x"',
  ]);
  expect(differences([entry()], [entry(), entry({ path: "root>0" })])).toEqual([
    "element count 1 vs 2",
  ]);
  expect(differences([entry({ text: "a" })], [entry({ text: "b" })])).toEqual([
    'root <div class="emvb-root">: text "a" vs "b"',
  ]);
});

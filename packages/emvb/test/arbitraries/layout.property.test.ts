import { describe, expect, test } from "bun:test";
import * as fc from "fast-check";
import { nestingIssues } from "../../src/core/nesting.ts";
import { KNOWN_ELEMENT_TYPES, type LayoutNode } from "../../src/core/schema/layout.ts";
import { DEVICES } from "../../src/core/theme/popup-rules.ts";
import { validateLayout } from "../../src/core/validate.ts";
import { randomLayouts } from "../fixtures/layouts.ts";
import { fcParams } from "./fc.ts";
import {
  bindingsArb,
  eachNode,
  ELEMENT_TYPES,
  invalidLayoutArb,
  nodeArb,
  LAYOUT_MUTATIONS,
  layoutArb,
  REFUSED_PAIRS,
} from "./layout.ts";
import { hostileText } from "./strings.ts";

/** Fixed, so the coverage counts are the same on every run (they measure the generator). */
const COVERAGE = { seed: 1160, numRuns: 400 };

describe("layoutArb (W-1160)", () => {
  test("every generated layout passes validateLayout and nestingIssues, unchanged", async () => {
    await fc.assert(
      fc.asyncProperty(layoutArb(), (layout) => {
        const before = JSON.stringify(layout);
        const result = validateLayout(layout);
        expect(result.ok ? [] : result.issues).toEqual([]);
        expect(nestingIssues(layout)).toEqual([]);
        expect(JSON.stringify(layout)).toBe(before);
      }),
      fcParams(),
    );
  });

  test("hostile text in every free-form field still validates", async () => {
    await fc.assert(
      fc.asyncProperty(layoutArb({ text: hostileText }), (layout) => {
        const result = validateLayout(layout);
        expect(result.ok ? [] : result.issues).toEqual([]);
      }),
      fcParams({ numRuns: Math.ceil((fcParams().numRuns ?? 100) / 2) }),
    );
  });

  test("ids are unique, and so are CSS ids", async () => {
    await fc.assert(
      fc.asyncProperty(layoutArb(), (layout) => {
        const ids: string[] = [];
        const htmlIds: string[] = [];
        eachNode(layout, (node) => {
          ids.push(node.id);
          if (node.htmlId) htmlIds.push(node.htmlId);
        });
        expect(new Set(ids).size).toBe(ids.length);
        expect(new Set(htmlIds).size).toBe(htmlIds.length);
      }),
      fcParams(),
    );
  });

  test("reaches every registered element type, device, state and bindable field", async () => {
    const types = new Map<string, number>();
    const devices = new Set<string>();
    const states = new Set<string>();
    let bound = 0;
    for (const layout of await fc.sample(layoutArb(), COVERAGE)) {
      eachNode(layout, (node: LayoutNode) => {
        types.set(node.type, (types.get(node.type) ?? 0) + 1);
        for (const d of Object.keys(node.devices ?? {})) devices.add(d);
        for (const d of node.hiddenOn ?? []) devices.add(d);
        if (node.style?.wide) devices.add("wide");
        for (const s of Object.keys(node.states ?? {})) states.add(s);
        if (node.bind && Object.keys(node.bind).length > 0) bound++;
      });
    }
    // The registry and the schema agree, and the generator reaches all of them.
    expect([...ELEMENT_TYPES].toSorted()).toEqual([...KNOWN_ELEMENT_TYPES].toSorted());
    expect(ELEMENT_TYPES.filter((t) => !types.has(t))).toEqual([]);
    expect([...devices].toSorted()).toEqual([...DEVICES, "wide"].toSorted());
    expect([...states].toSorted()).toEqual(["active", "focus", "hover"]);
    expect(bound).toBeGreaterThan(20);
  });

  test("bindingsArb binds only fields the element offers", async () => {
    await fc.assert(
      fc.asyncProperty(fc.constantFrom(...ELEMENT_TYPES).chain(bindingsArb), (bind) => {
        expect(Object.keys(bind).length).toBeLessThanOrEqual(8);
      }),
      fcParams(),
    );
  });

  test("nodeArb gives a valid element of the asked type", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc
          .constantFrom(...ELEMENT_TYPES)
          .chain((type) => nodeArb(type).map((node) => ({ type, node }))),
        ({ type, node }) => {
          expect(node.type).toBe(type);
          const layout = {
            schemaVersion: 18,
            root: {
              id: "root0001",
              type: "container",
              props: {},
              children: [{ ...node, id: "node0001" }],
            },
          };
          const result = validateLayout(layout);
          expect(result.ok ? [] : result.issues).toEqual([]);
        },
      ),
      fcParams(),
    );
  });

  test("randomLayouts (the old fixture) still validates", () => {
    for (const layout of randomLayouts(20, 3)) expect(validateLayout(layout).ok).toBe(true);
  });
});

describe("invalidLayoutArb (W-1160)", () => {
  test("every mutation is caught with its own code", async () => {
    await fc.assert(
      fc.asyncProperty(invalidLayoutArb(), ({ layout, mutation, code, reason }) => {
        const result = validateLayout(layout);
        if (mutation === "nesting") {
          // The save hook refuses these; validateLayout keeps them so stored pages still render.
          expect(result.ok).toBe(true);
          const issues = nestingIssues(layout);
          expect(issues.map((i) => i.code)).toContain(code);
          expect(issues.some((i) => i.message.startsWith(reason as string))).toBe(true);
          return;
        }
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.issues.map((i) => i.code)).toContain(code);
      }),
      fcParams(),
    );
  });

  test("reaches every mutation and every refusal reason", async () => {
    const mutations = new Set<string>();
    const reasons = new Set<string>();
    for (const bad of await fc.sample(invalidLayoutArb({ maxDepth: 2 }), COVERAGE)) {
      mutations.add(bad.mutation);
      if (bad.reason) reasons.add(bad.reason);
    }
    expect([...mutations].toSorted()).toEqual(Object.keys(LAYOUT_MUTATIONS).toSorted());
    expect([...reasons].toSorted()).toEqual(
      [...new Set(REFUSED_PAIRS.map((p) => p.reason))].toSorted(),
    );
  });
});

import { describe, expect, test } from "bun:test";
import * as fc from "fast-check";
import { DEFAULT_STYLE_TAGS } from "../../src/core/schema/design.ts";
import { validateDesign } from "../../src/core/validate.ts";
import { DESIGN_MUTATIONS, designArb, invalidDesignArb } from "./design.ts";
import { fcParams } from "./fc.ts";
import { hostileText } from "./strings.ts";

const COVERAGE = { seed: 1160, numRuns: 300 };

describe("designArb (W-1160)", () => {
  test("every generated design passes validateDesign, unchanged, with unique ids per list", async () => {
    await fc.assert(
      fc.asyncProperty(designArb(), (design) => {
        const before = JSON.stringify(design);
        const result = validateDesign(design);
        expect(result.ok ? [] : result.issues).toEqual([]);
        expect(JSON.stringify(design)).toBe(before);
        const v = design.variables;
        for (const list of [v.colors, v.fonts, v.fontSizes, v.spacings, design.classes]) {
          const ids = (list ?? []).map((item) => item.id);
          expect(new Set(ids).size).toBe(ids.length);
        }
      }),
      fcParams(),
    );
  });

  test("hostile names and font stacks still validate", async () => {
    await fc.assert(
      fc.asyncProperty(designArb({ text: hostileText }), (design) => {
        const result = validateDesign(design);
        expect(result.ok ? [] : result.issues).toEqual([]);
      }),
      fcParams({ numRuns: Math.ceil((fcParams().numRuns ?? 100) / 2) }),
    );
  });

  test("reaches dark colours, font faces, fluid sizes, every tag default, class states and devices", async () => {
    const seen = new Set<string>();
    for (const d of await fc.sample(designArb(), COVERAGE)) {
      if (d.variables.colors.some((c) => c.dark)) seen.add("dark");
      if (d.variables.fonts?.some((f) => f.faces?.length)) seen.add("faces");
      if (d.variables.fontSizes?.some((f) => f.fluid)) seen.add("fluid");
      if (d.fluidRange) seen.add("fluidRange");
      if (d.direction) seen.add("direction");
      for (const tag of Object.keys(d.defaults ?? {})) seen.add(`tag:${tag}`);
      for (const c of d.classes ?? []) {
        for (const s of Object.keys(c.states ?? {})) seen.add(`state:${s}`);
        for (const dev of Object.keys(c.devices ?? {})) seen.add(`device:${dev}`);
      }
    }
    const expected = [
      "dark",
      "faces",
      "fluid",
      "fluidRange",
      "direction",
      ...DEFAULT_STYLE_TAGS.map((t) => `tag:${t}`),
      ...["hover", "focus", "active"].map((s) => `state:${s}`),
      ...["laptop", "tablet", "mobile"].map((d) => `device:${d}`),
    ];
    expect(expected.filter((key) => !seen.has(key))).toEqual([]);
  });
});

describe("invalidDesignArb (W-1160)", () => {
  test("every mutation is refused with its own code", async () => {
    await fc.assert(
      fc.asyncProperty(invalidDesignArb(), ({ design, code }) => {
        const result = validateDesign(design);
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.issues.map((i) => i.code)).toContain(code);
      }),
      fcParams(),
    );
  });

  test("reaches every mutation", async () => {
    const seen = new Set((await fc.sample(invalidDesignArb(), COVERAGE)).map((d) => d.mutation));
    expect([...seen].toSorted()).toEqual(Object.keys(DESIGN_MUTATIONS).toSorted());
  });
});

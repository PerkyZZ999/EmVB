import { describe, expect, test } from "bun:test";
import * as fc from "fast-check";
import { z } from "zod";
import { designArb, invalidDesignArb } from "../../test/arbitraries/design.ts";
import { fcParams } from "../../test/arbitraries/fc.ts";
import { invalidLayoutArb, layoutArb } from "../../test/arbitraries/layout.ts";
import { designJsonSchema, layoutJsonSchema } from "./json-schema.ts";
import { validateDesign, validateLayout } from "./validate.ts";

/**
 * W-1187: the published JSON Schemas (docs/schema, `emvb://schema/*`) say the same as the zod
 * validators. Each schema is read back into a validator with zod's own `fromJSONSchema`, then
 * generated documents must get the same answer from both: a valid one passes the schema, and one
 * broken in a way a JSON Schema can express fails it. The rules a JSON Schema can't state (unique
 * ids, nesting, depth) are `validateLayout`'s alone, so those mutations may pass the schema.
 */

/** JSON Schema patterns are ECMA-262 with Unicode (as Ajv runs them); `fromJSONSchema` drops `u`. */
function fromJsonSchema(schema: Record<string, unknown>): z.ZodType {
  const Native = RegExp;
  globalThis.RegExp = class extends Native {
    constructor(pattern: string, flags?: string) {
      super(pattern, flags ?? "u");
    }
  } as RegExpConstructor;
  try {
    return z.fromJSONSchema(schema as never);
  } finally {
    globalThis.RegExp = Native;
  }
}

const LAYOUT = fromJsonSchema(layoutJsonSchema());
const DESIGN = fromJsonSchema(designJsonSchema());
const issues = (schema: z.ZodType, doc: unknown) =>
  schema.safeParse(doc).error?.issues.slice(0, 3) ?? [];

/** About 80 ms per layout through the read-back schema: a fifth of the runs. */
const layoutRuns = Math.max(10, Math.ceil((fcParams().numRuns ?? 100) / 5));
const SCHEMA_LEVEL_LAYOUT = new Set(["bad-id", "bad-prop", "newer-version"]);

describe("JSON Schema exports agree with the validators (W-1187)", () => {
  test("a valid layout passes the layout schema", () => {
    fc.assert(
      fc.property(layoutArb(), (layout) => {
        expect(validateLayout(layout).ok).toBe(true);
        expect(issues(LAYOUT, layout)).toEqual([]);
      }),
      fcParams({ numRuns: layoutRuns }),
    );
  });

  test("a layout broken at the schema level fails the layout schema too", () => {
    fc.assert(
      fc.property(
        invalidLayoutArb().filter((x) => SCHEMA_LEVEL_LAYOUT.has(x.mutation)),
        ({ layout, mutation }) => {
          expect(validateLayout(layout).ok).toBe(false);
          expect({ mutation, passes: LAYOUT.safeParse(layout).success }).toEqual({
            mutation,
            passes: false,
          });
        },
      ),
      fcParams({ numRuns: layoutRuns }),
    );
  });

  test("a valid design passes the design schema; a broken one fails both", () => {
    fc.assert(
      fc.property(designArb(), (design) => {
        expect(validateDesign(design).ok).toBe(true);
        expect(issues(DESIGN, design)).toEqual([]);
      }),
      fcParams(),
    );
    fc.assert(
      fc.property(invalidDesignArb(), ({ design, mutation }) => {
        expect(validateDesign(design).ok).toBe(false);
        expect({ mutation, passes: DESIGN.safeParse(design).success }).toEqual({
          mutation,
          passes: false,
        });
      }),
      fcParams(),
    );
  });
});

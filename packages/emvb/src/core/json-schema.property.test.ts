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

/**
 * zod reads the `node` anyOf as a plain union, which parses a child under all 74 element branches
 * before their `type` const rules 73 out: exponential in depth (1.4 s for one 19-node layout), so
 * runs timed out under load. A branch whose `type` differs fails anyway: run only the one that
 * matches, and anything else through the whole union. Same verdict, linear time.
 */
function dispatchOnType(layout: z.ZodType): z.ZodType {
  const root = (layout as unknown as { shape: { root: z.ZodObject } }).shape.root;
  const node = (root.shape["children"] as z.ZodArray).element;
  // Children that are not the element union (a broken export) are left as they are.
  if (!(node instanceof z.ZodUnion)) return layout;
  // The container branch is a lazy: the schema refers back to it.
  const typeOf = (o: z.core.$ZodType) =>
    (((o instanceof z.ZodLazy ? o.unwrap() : o) as z.ZodObject).shape["type"] as z.ZodLiteral)
      .value as string;
  // oxlint-disable-next-line no-underscore-dangle -- a parse step lives on zod's internals
  const byType = new Map(node.options.map((o) => [typeOf(o), o._zod.run]));
  // oxlint-disable-next-line no-underscore-dangle -- same
  const union = node._zod;
  const all = union.run;
  union.run = (payload, ctx) =>
    (byType.get((payload.value as { type?: string } | null)?.type ?? "") ?? all)(payload, ctx);
  return layout;
}

const LAYOUT = dispatchOnType(fromJsonSchema(layoutJsonSchema()));
const DESIGN = fromJsonSchema(designJsonSchema());
const issues = (schema: z.ZodType, doc: unknown) =>
  schema.safeParse(doc).error?.issues.slice(0, 3) ?? [];

const SCHEMA_LEVEL_LAYOUT = ["bad-id", "bad-prop", "newer-version"] as const;

describe("JSON Schema exports agree with the validators (W-1187)", () => {
  test("a valid layout passes the layout schema", async () => {
    await fc.assert(
      fc.asyncProperty(layoutArb(), (layout) => {
        expect(validateLayout(layout).ok).toBe(true);
        expect(issues(LAYOUT, layout)).toEqual([]);
      }),
      fcParams(),
    );
  });

  test("a layout broken at the schema level fails the layout schema too", async () => {
    await fc.assert(
      fc.asyncProperty(invalidLayoutArb({}, SCHEMA_LEVEL_LAYOUT), ({ layout, mutation }) => {
        expect(validateLayout(layout).ok).toBe(false);
        expect({ mutation, passes: LAYOUT.safeParse(layout).success }).toEqual({
          mutation,
          passes: false,
        });
      }),
      fcParams(),
    );
  });

  test("a valid design passes the design schema; a broken one fails both", async () => {
    await fc.assert(
      fc.asyncProperty(designArb(), (design) => {
        expect(validateDesign(design).ok).toBe(true);
        expect(issues(DESIGN, design)).toEqual([]);
      }),
      fcParams(),
    );
    await fc.assert(
      fc.asyncProperty(invalidDesignArb(), ({ design, mutation }) => {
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

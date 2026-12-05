import * as fc from "fast-check";
import { DESIGN_SCHEMA_VERSION, DesignSystem } from "../../src/core/schema/design.ts";
import { zodArb, type ZodArbOptions } from "./zod.ts";

/**
 * Design system arbitraries (W-1160), from the `DesignSystem` schema: colour variables with dark
 * values, fonts with custom faces, font sizes and spacings (fluid too), classes with states and
 * devices, tag defaults, fluid range, direction. Ids of each list are made unique, as the editor
 * keeps them. Every value passes `validateDesign` (checked by the self-test).
 */

const OPTS: ZodArbOptions = { keysPerObject: 4 };

type Identified = { id: string };
const uniqueIds = <T extends Identified>(items: T[] | undefined): T[] | undefined => {
  if (!items) return items;
  const seen = new Set<string>();
  return items.filter((item) => !seen.has(item.id) && seen.add(item.id));
};

/** A valid design system. */
export function designArb(
  options: { text?: fc.Arbitrary<string> } = {},
): fc.Arbitrary<DesignSystem> {
  const opts = options.text ? { ...OPTS, text: options.text } : OPTS;
  return (zodArb(DesignSystem, opts) as fc.Arbitrary<DesignSystem>).map((design) => {
    const d = structuredClone(design);
    const v = d.variables;
    v.colors = uniqueIds(v.colors) ?? [];
    v.fonts = uniqueIds(v.fonts);
    v.fontSizes = uniqueIds(v.fontSizes);
    v.spacings = uniqueIds(v.spacings);
    d.classes = uniqueIds(d.classes);
    return d;
  });
}

/** The ways `invalidDesignArb` breaks a valid design, and the issue code `validateDesign` gives. */
export const DESIGN_MUTATIONS = {
  "bad-color": "invalid_format",
  "bad-variable-id": "invalid_format",
  "newer-version": "newer-version",
  "bad-font-src": "invalid_format",
} as const;
export type DesignMutation = keyof typeof DESIGN_MUTATIONS;

/** A valid design broken in one controlled way (see DESIGN_MUTATIONS). */
export function invalidDesignArb(): fc.Arbitrary<{
  design: unknown;
  mutation: DesignMutation;
  code: string;
}> {
  const out = (mutation: DesignMutation) => (design: unknown) => ({
    design,
    mutation,
    code: DESIGN_MUTATIONS[mutation],
  });
  const base = designArb();
  return fc.oneof(
    fc.tuple(base, fc.constantFrom("red", "#12", "#gggggg", "#fff;}", "")).map(([orig, value]) => {
      const d = structuredClone(orig);
      d.variables.colors.push({ id: "broken", name: "Broken", value });
      return out("bad-color")(d);
    }),
    fc
      .tuple(base, fc.constantFrom("Brand", "a b", "", "x".repeat(41), "</style>"))
      .map(([orig, id]) => {
        const d = structuredClone(orig);
        d.variables.colors.push({ id, name: "Broken", value: "#123456" });
        return out("bad-variable-id")(d);
      }),
    base.map((d) => out("newer-version")({ ...d, schemaVersion: DESIGN_SCHEMA_VERSION + 1 })),
    fc
      .tuple(
        base,
        fc.constantFrom("//evil.example/f.woff2", "https://evil.example/f.woff2", "f.woff2"),
      )
      .map(([orig, src]) => {
        const d = structuredClone(orig);
        d.variables.fonts = [
          ...(d.variables.fonts ?? []),
          {
            id: "brokenfont",
            name: "Broken",
            value: "X",
            family: "X",
            faces: [{ weight: 400, style: "normal", src }],
          },
        ];
        return out("bad-font-src")(d);
      }),
  );
}

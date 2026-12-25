import { describe, expect, test } from "bun:test";
import * as fc from "fast-check";
import v1 from "../../../test/compat/cases/v1-qa-node-w088.json";
import v9 from "../../../test/compat/cases/v9-qa-cf-background.json";
import v10 from "../../../test/compat/cases/v10-gradient-entrance.json";
import v12 from "../../../test/compat/cases/v12-qa-node-edge.json";
import v15 from "../../../test/compat/cases/v15-demo-home.json";
import v16 from "../../../test/compat/cases/v16-qa-node-r13-full.json";
import v17 from "../../../test/compat/cases/v17-synthetic-coverage.json";
import v18 from "../../../test/compat/cases/v18-1.5.0-playground-landing.json";
import { fcParams } from "../../../test/arbitraries/fc.ts";
import { legacyDesignArb, legacyLayoutArb } from "../../../test/arbitraries/legacy.ts";
import { DESIGN_SCHEMA_VERSION } from "../schema/design.ts";
import { LAYOUT_SCHEMA_VERSION } from "../schema/layout.ts";
import { validateDesign, validateLayout } from "../validate.ts";
import { DESIGN_MIGRATIONS, upgradeLayout } from "./index.ts";
import { flattenMotion, patchNestedStyle } from "./v18.ts";

/**
 * W-1163: every stored version of a layout (1–18) and a design (1–17), generated from the shapes
 * the compat corpus holds, upgrades to the document it was, loses no text, link or picture,
 * validates, upgrades again to itself, and is never changed in place; newer versions are refused.
 */

const upgradeDesign = (doc: unknown) =>
  upgradeLayout(doc, DESIGN_MIGRATIONS, DESIGN_SCHEMA_VERSION);

describe("layout and design upgrades (W-1163)", () => {
  test("a layout of any schema upgrades to what it was, validates, and upgrades again to itself", async () => {
    await fc.assert(
      fc.asyncProperty(legacyLayoutArb(), ({ doc, version, expected }) => {
        const before = JSON.stringify(doc);
        const up = upgradeLayout(doc);
        expect(up).toEqual({ ok: true, doc: expected, from: version });
        if (!up.ok) return;
        expect(upgradeLayout(up.doc)).toEqual({
          ok: true,
          doc: up.doc,
          from: LAYOUT_SCHEMA_VERSION,
        });
        const stored = validateLayout(doc);
        const current = validateLayout(expected);
        expect(stored.ok ? stored.layout : stored.issues).toEqual(
          current.ok ? current.layout : current.issues,
        );
        expect(JSON.stringify(doc)).toBe(before);
      }),
      fcParams(),
    );
  });

  test("a design of any schema upgrades to what it was, validates, and upgrades again to itself", async () => {
    await fc.assert(
      fc.asyncProperty(legacyDesignArb(), ({ doc, version, expected }) => {
        const before = JSON.stringify(doc);
        const up = upgradeDesign(doc);
        expect(up).toEqual({ ok: true, doc: expected, from: version });
        if (!up.ok) return;
        expect(upgradeDesign(up.doc)).toEqual({
          ok: true,
          doc: up.doc,
          from: DESIGN_SCHEMA_VERSION,
        });
        const stored = validateDesign(doc);
        const current = validateDesign(expected);
        expect(stored.ok ? stored.design : stored.issues).toEqual(
          current.ok ? current.design : current.issues,
        );
        expect(JSON.stringify(doc)).toBe(before);
      }),
      fcParams(),
    );
  });

  test("a newer, missing or malformed version is refused, and nothing else is", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.oneof(
          fc.integer({ min: LAYOUT_SCHEMA_VERSION + 1, max: 10_000 }),
          fc.constantFrom<unknown>(-1, 1.5, "18", null, undefined, Number.NaN),
        ),
        fc.oneof(fc.constant("layout"), fc.constant("design")),
        (schemaVersion, kind) => {
          const current = kind === "layout" ? LAYOUT_SCHEMA_VERSION : DESIGN_SCHEMA_VERSION;
          const doc = {
            schemaVersion,
            root: { id: "root0001", type: "container", props: {}, children: [] },
          };
          const up = kind === "layout" ? upgradeLayout(doc) : upgradeDesign(doc);
          const newer =
            typeof schemaVersion === "number" &&
            Number.isInteger(schemaVersion) &&
            schemaVersion > current;
          expect(up.ok ? "ok" : up.reason).toBe(newer ? "newer-version" : "missing-version");
          for (const notDoc of [null, [doc], "x", 1]) {
            const r = upgradeLayout(notDoc);
            expect(r.ok ? "ok" : r.reason).toBe("not-an-object");
          }
        },
      ),
      fcParams(),
    );
  });

  test("the compat corpus upgrades once to a fixed point, unchanged in place", () => {
    for (const { layout, design } of [v1, v9, v10, v12, v15, v16, v17, v18] as {
      layout: unknown;
      design: unknown;
    }[]) {
      for (const [doc, up] of [
        [layout, upgradeLayout],
        [design, upgradeDesign],
      ] as const) {
        const before = JSON.stringify(doc);
        const once = up(doc);
        expect(once.ok).toBe(true);
        if (!once.ok) continue;
        expect(up(once.doc)).toEqual({ ...once, from: once.doc["schemaVersion"] as number });
        expect(JSON.stringify(doc)).toBe(before);
      }
      const l = validateLayout(layout);
      expect(l.ok ? [] : l.issues).toEqual([]);
      const d = validateDesign(design);
      expect(d.ok ? [] : d.issues).toEqual([]);
    }
  });
});

describe("flat style patches on a nested style (W-1163)", () => {
  const FLAT = [
    "entrance",
    "scrollMotion",
    "transition",
    "iconAnimation",
    "loopMotion",
    "stickyMotion",
  ];
  const value = fc.oneof(fc.constant(undefined), fc.record({ v: fc.nat(9) }));
  const flatArb = fc.dictionary(fc.constantFrom(...FLAT, "color", "width", "opacity"), value, {
    maxKeys: 5,
  });

  test("patching is the same as patching the flat style: set keys set, undefined clears", async () => {
    await fc.assert(
      fc.asyncProperty(flatArb, flatArb, (storedFlat, patch) => {
        const clean = (o: Record<string, unknown>) =>
          Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
        const stored = patchNestedStyle(undefined, clean(storedFlat));
        const want = clean({ ...flattenMotion(stored), ...patch });
        const got = patchNestedStyle(stored, patch);
        expect(flattenMotion(got)).toEqual(want);
        expect(Object.values(got).includes(undefined)).toBe(false);
        const motion = got["motion"] as Record<string, unknown> | undefined;
        if (motion)
          expect(Object.keys(motion).length > 0 && !Object.values(motion).includes(undefined)).toBe(
            true,
          );
      }),
      fcParams(),
    );
  });
});

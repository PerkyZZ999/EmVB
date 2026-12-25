import { describe, expect, test } from "bun:test";
import * as fc from "fast-check";
import { normalizeExtension } from "../../src/core/extensions/normalize.ts";
import { validateConditions } from "../../src/core/theme/conditions.ts";
import { THEME_PART_TYPES } from "../../src/core/theme/part-types.ts";
import { validateTriggers } from "../../src/core/theme/triggers.ts";
import { validateLayout } from "../../src/core/validate.ts";
import { TOOLS } from "../../src/mcp/tools.ts";
import { XSS_CORPUS } from "../fixtures/xss.ts";
import { fcParams } from "./fc.ts";
import { EXTENSION_MUTATIONS, extensionArb, extensionMutationArb } from "./manifest.ts";
import { invalidMcpRequestArb, mcpRequestArb } from "./mcp.ts";
import { hostileCss, hostileText, hostileUrl } from "./strings.ts";
import {
  conditionsArb,
  invalidConditionsArb,
  invalidTriggersArb,
  themePartArb,
  triggersArb,
} from "./theme.ts";

const COVERAGE = { seed: 1160, numRuns: 400 };
const toolOf = (name: string) => TOOLS.find((t) => t.name === name);

describe("theme part arbitraries (W-1160)", () => {
  test("generated conditions and triggers pass their validators; broken ones are refused", async () => {
    await fc.assert(
      fc.asyncProperty(
        conditionsArb,
        triggersArb,
        invalidConditionsArb,
        invalidTriggersArb,
        (c, t, badC, badT) => {
          const conditions = validateConditions(c);
          expect(conditions.ok ? [] : conditions.issues).toEqual([]);
          const triggers = validateTriggers(t);
          expect(triggers.ok ? [] : triggers.issues).toEqual([]);
          const refusedC = validateConditions(badC.doc);
          expect(refusedC.ok ? [] : refusedC.issues.map((i) => i.code)).toEqual([badC.code]);
          const refusedT = validateTriggers(badT.doc);
          expect(refusedT.ok ? [] : refusedT.issues.map((i) => i.code)).toEqual([badT.code]);
        },
      ),
      fcParams(),
    );
  });

  test("parts of every type, with valid layouts; triggers only on popups", async () => {
    const types = new Set<string>();
    await fc.assert(
      fc.asyncProperty(themePartArb({ maxDepth: 3 }), (part) => {
        types.add(part.type);
        expect(validateLayout(part.layout).ok).toBe(true);
        expect(part.triggers !== undefined).toBe(part.type === "popup");
      }),
      fcParams(),
    );
    const sampled = new Set(
      (await fc.sample(themePartArb({ maxDepth: 2 }), COVERAGE)).map((p) => p.type),
    );
    expect([...sampled].toSorted()).toEqual([...THEME_PART_TYPES].toSorted());
  });
});

describe("extension arbitraries (W-1160)", () => {
  test("a valid extension keeps every element, panel and source", async () => {
    await fc.assert(
      fc.asyncProperty(extensionArb, (ext) => {
        const normalized = normalizeExtension(ext);
        expect(normalized?.manifest.elements.map((e) => e.name)).toEqual(
          ext.elements.map((e) => e.name),
        );
        expect(normalized?.manifest.panels.length).toBe(ext.panels?.length ?? 0);
        expect(normalized?.manifest.sources.length).toBe(ext.sources?.length ?? 0);
      }),
      fcParams(),
    );
  });

  test("a broken one is refused, or loses exactly the broken element", async () => {
    await fc.assert(
      fc.asyncProperty(extensionMutationArb, ({ extension, outcome }) => {
        const normalized = normalizeExtension(extension);
        if (outcome === "refused") {
          expect(normalized).toBeUndefined();
          return;
        }
        const kept = extension.elements.slice(1).map((e) => e.name);
        expect(normalized?.manifest.elements.map((e) => e.name)).toEqual(kept);
      }),
      fcParams(),
    );
    const seen = new Set((await fc.sample(extensionMutationArb, COVERAGE)).map((m) => m.mutation));
    expect([...seen].toSorted()).toEqual(Object.keys(EXTENSION_MUTATIONS).toSorted());
  });
});

describe("MCP request arbitraries (W-1160)", () => {
  test("valid requests pass their tool's input schema; invalid ones don't", async () => {
    await fc.assert(
      fc.asyncProperty(mcpRequestArb(), invalidMcpRequestArb(), (ok, bad) => {
        const parsed = toolOf(ok.tool)?.input.safeParse(ok.input);
        expect(parsed?.success ? [] : parsed?.error.issues).toEqual([]);
        expect(toolOf(bad.tool)?.input.safeParse(bad.input).success).toBe(false);
      }),
      fcParams(),
    );
  });

  test("reaches every tool", async () => {
    const seen = new Set((await fc.sample(mcpRequestArb(), COVERAGE)).map((r) => r.tool));
    expect(TOOLS.map((t) => t.name).filter((name) => !seen.has(name))).toEqual([]);
  });
});

describe("hostileText (W-1160)", () => {
  test("covers the XSS corpus, bidi controls and very long strings", async () => {
    const seen = await fc.sample(hostileText, { seed: 1160, numRuns: 3000 });
    expect(XSS_CORPUS.filter((s) => !seen.includes(s))).toEqual([]);
    expect(seen.some((s) => s.includes("‮"))).toBe(true);
    expect(seen.some((s) => s.length > 2000)).toBe(true);
  });

  test("hostileUrl and hostileCss stay in their lanes", async () => {
    const urls = await fc.sample(hostileUrl, { seed: 1160, numRuns: 200 });
    expect(urls.some((u) => /^\s*javascript:/i.test(u))).toBe(true);
    expect(urls.some((u) => u.startsWith("//"))).toBe(true);
    const css = await fc.sample(hostileCss, { seed: 1160, numRuns: 200 });
    expect(css.some((c) => c.includes("}"))).toBe(true);
    expect(css.some((c) => c.includes("</style>"))).toBe(true);
  });
});

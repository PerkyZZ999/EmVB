import { afterEach, describe, expect, test } from "bun:test";
import * as fc from "fast-check";
import { fcParams } from "../../../test/arbitraries/fc.ts";
import { layoutArb } from "../../../test/arbitraries/layout.ts";
import { hostileCss, hostileText, hostileUrl } from "../../../test/arbitraries/strings.ts";
import { mutatedArb } from "../../../test/arbitraries/untrusted.ts";
import { BUDGET_MS, checkCss, checkInertHtml } from "../../../test/fuzz/targets.ts";
import { isExtensionVarValue } from "../extensions/classes.ts";
import { foreignClassSelectors, scopeExtensionCss } from "../css/scope.ts";
import { defineExtension } from "../extensions/define.ts";
import {
  clearExtensions,
  rememberExtensionAssets,
  rememberExtensions,
} from "../extensions/registry.ts";
import { emptyDesign } from "../schema/design.ts";
import { LAYOUT_SCHEMA_VERSION, type Layout } from "../schema/layout.ts";
import { renderPage } from "./index.ts";

/**
 * W-1177: grammar-built XSS, mXSS, SVG, CSS and URL payloads through every text, attribute,
 * style and binding field of every element, and the extension trust boundary (render output
 * through safe-nodes, the class allowlist, reserved `data-<prefix>` attributes, scoped CSS).
 * Every rendered page must stay inert. The export's media copy: `admin/export-api.fuzz.test.ts`.
 */

afterEach(() => clearExtensions());

const render = (layout: Layout) =>
  renderPage(layout, emptyDesign(), { scope: "emvb-adv", extensionPlaceholders: true });

describe("hostile content in every field of every element (W-1177)", () => {
  test("renders inert, with a stylesheet that can't be broken out of", async () => {
    await fc.assert(
      fc.asyncProperty(
        layoutArb({ text: hostileText, keysPerObject: 5, maxDepth: 4 }),
        (layout) => {
          const { html, css } = render(layout);
          checkInertHtml(html, "page");
          checkCss(css, "page");
        },
      ),
      fcParams(),
    );
  });
});

/** A colour function as a kit might pass an editor's text through: long digit runs, unclosed. */
const colorFunction = fc
  .tuple(
    fc.constantFrom("rgb(", "oklch(", "hsl("),
    fc.array(
      fc.integer({ min: 1, max: 48 }).map((n) => "1".repeat(n)),
      { minLength: 3, maxLength: 4 },
    ),
    fc.constantFrom(")", "x)", ""),
  )
  .map(([fn, args, end]) => `${fn}${args.join(" ")}${end}`.slice(0, 200));

/** What a hostile or careless kit's render() returns: built-in nodes, markup nodes, junk. */
const nodeOut = fc.record({
  type: fc.constantFrom(
    "heading",
    "text",
    "button",
    "image",
    "markup",
    "container",
    "html",
    "script",
  ),
  props: fc.record({
    text: hostileText,
    href: hostileUrl,
    src: hostileUrl,
    tag: fc.constantFrom("div", "a", "img", "iframe", "script", "svg", "style", "form", "object"),
    attrs: fc.dictionary(
      fc.constantFrom(
        "href",
        "src",
        "onclick",
        "style",
        "class",
        "id",
        "name",
        "data-emvb-x",
        "data-uk-svg",
        "srcdoc",
        "__proto__",
      ),
      fc.oneof(hostileText, hostileUrl),
    ),
  }),
  attributes: fc.array(
    fc.record({ name: fc.constantFrom("onclick", "data-uk-svg", "style"), value: hostileText }),
    { maxLength: 2 },
  ),
  style: fc.dictionary(fc.constantFrom("color", "background", "width"), hostileCss),
  extClasses: fc.array(
    fc.constantFrom("uk-badge", "uk-card", "emvb-root", 'x" onclick="y', "uk-"),
    { maxLength: 3 },
  ),
  extVars: fc.dictionary(
    fc.constantFrom("--uk-gap", "--x", "color", "__proto__"),
    fc.oneof(hostileCss, fc.constant("4px"), colorFunction),
  ),
});
const kitOutput = mutatedArb(fc.array(nodeOut, { minLength: 1, maxLength: 3 }), 2);

/** Stylesheet grammar: selectors that reach outside the kit, nesting, and breakout tokens. */
const selector = fc.constantFrom(
  "body",
  "html",
  ":root",
  "*",
  ".uk-badge",
  ".uk-card a:hover",
  "a::before",
  "[data-x='}']",
  ":is(body, .uk-x)",
  "& .x",
  ":host",
  "#emvb",
);
const kitCss = fc
  .array(
    fc.oneof(
      fc
        .tuple(fc.array(selector, { minLength: 1, maxLength: 3 }), hostileCss)
        .map(([s, v]) => `${s.join(", ")}{color:${v}}`),
      fc
        .tuple(
          fc.constantFrom(
            "@media (min-width:1px)",
            "@supports (display:grid)",
            "@layer x",
            "@container (width>1px)",
          ),
          selector,
        )
        .map(([at, s]) => `${at}{${s}{color:red}}`),
      fc.constantFrom(
        "}",
        "{",
        "/*",
        "*/",
        "'",
        '"',
        "\\",
        "@import url(x);",
        "<!--",
        "@font-face{font-family:x}",
        "@keyframes k{from{color:red}}",
        ".uk-a{.uk-b{color:red}}",
      ),
    ),
    { maxLength: 6 },
  )
  .map((parts) => parts.join("\n"));

/**
 * The selectors of a scoped stylesheet that a browser applies outside the extension's wrapper:
 * every style rule at the top level and inside grouping at-rules whose selector lacks
 * `:where(.emvb-ext--<token>)`.
 */
function unscopedSelectors(css: string, wrapper: string): string[] {
  const masked = css
    .replace(/\/\*[\s\S]*?(?:\*\/|$)/g, (m) => " ".repeat(m.length))
    .replace(/"(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?/g, (m) => "s".repeat(m.length));
  const bad: string[] = [];
  const walk = (from: number, to: number): void => {
    let start = from;
    for (let i = from; i < to; i++) {
      if (masked[i] !== "{") continue;
      const prelude = masked.slice(start, i).trim();
      let depth = 1;
      let end = i + 1;
      for (; end < to && depth > 0; end++)
        depth += masked[end] === "{" ? 1 : masked[end] === "}" ? -1 : 0;
      if (/^@(?:media|supports|layer|container)\b/i.test(prelude)) walk(i + 1, end - 1);
      // A stray } or ; joins the next rule's prelude, which browsers then drop as invalid.
      else if (!prelude.startsWith("@") && !/[;}]/.test(prelude)) {
        // Split the masked text: a comment is no selector, and a comma in a string splits nothing.
        let at = start;
        for (const s of masked.slice(start, i).split(",")) {
          const real = css.slice(at, at + s.length);
          at += s.length + 1;
          if (s.trim() && !s.includes(wrapper)) bad.push(real.trim().slice(0, 60));
        }
      }
      i = end - 1;
      start = end;
    }
  };
  walk(0, masked.length);
  return bad;
}

describe("the extension trust boundary (W-1177)", () => {
  test("a kit's render output stays inside the allowlist, and editors can't reach its runtime", async () => {
    await fc.assert(
      fc.asyncProperty(
        kitOutput,
        fc.array(
          fc.record({
            name: fc.constantFrom("data-uk-svg", "data-uk-toggle", "data-track"),
            value: hostileText.map((v) => `EDITOR${v}`),
          }),
          { maxLength: 3 },
        ),
        (output, attributes) => {
          clearExtensions();
          rememberExtensions([
            defineExtension({
              id: "emvb-ext-adv",
              classes: { prefix: "uk-", allow: ["uk-badge", "uk-card"] },
              elements: [
                {
                  name: "kit",
                  label: "Kit",
                  schema: { type: "object", properties: {} },
                  fields: [],
                  render: () => output as never,
                },
              ],
            }),
          ]);
          const layout: Layout = {
            schemaVersion: LAYOUT_SCHEMA_VERSION,
            root: {
              id: "root0001",
              type: "container",
              props: {},
              children: [
                { id: "kit00001", type: "ext:emvb-ext-adv/kit", props: {} },
                { id: "head0001", type: "heading", props: { text: "Hi", level: 2 }, attributes },
              ] as Layout["root"]["children"],
            },
          };
          const start = performance.now();
          const { html, css } = render(layout);
          // A render is linear in the page: a kit's output can't make one take seconds.
          expect(Math.round(performance.now() - start) < BUDGET_MS.input).toBe(true);
          checkInertHtml(html, "kit page");
          checkCss(css, "kit page");
          // S17-01: no editor attribute under the kit's prefix reaches the page.
          expect(html.match(/\sdata-uk-[\w-]*="EDITOR/g) ?? []).toEqual([]);
          for (const m of html.matchAll(/\sclass="([^"]*)"/g))
            for (const name of (m[1] ?? "").split(/\s+/).filter(Boolean))
              expect(
                name.startsWith("emvb") || name === "uk-badge" || name === "uk-card" ? "" : name,
              ).toBe("");
        },
      ),
      fcParams(),
    );
  });

  test("a kit's stylesheet is scoped to its own elements, whatever it tries", async () => {
    const wrapper = ":where(.emvb-ext--adv)";
    await fc.assert(
      fc.asyncProperty(kitCss, (css) => {
        // By design a selector ending in a class is left as written (the class is the kit's own);
        // one that names a class without the kit's prefix is reported at build time.
        const foreign = foreignClassSelectors(css, "uk-");
        const escaped = unscopedSelectors(scopeExtensionCss(css, "adv"), wrapper).filter(
          (sel) => !/\.uk-[\w-]/.test(sel) && !foreign.some((name) => sel.includes(`.${name}`)),
        );
        expect(escaped).toEqual([]);
        // Through the registry too: a sheet with </style is refused, any other is scoped.
        clearExtensions();
        rememberExtensionAssets("emvb-ext-adv", { css });
        expect(/<\/style/i.test(scopeExtensionCss(css, "adv")) && !/<\/style/i.test(css)).toBe(
          false,
        );
      }),
      fcParams(),
    );
  });

  test("a long colour-function value is checked in linear time (the pattern the grey-box fuzzer found in svg.ts)", () => {
    const value = `rgb(${"1".repeat(47)} ${"1".repeat(47)} ${"1".repeat(47)} / ${"1".repeat(47)}x)`;
    const start = performance.now();
    expect(isExtensionVarValue(value)).toBe(false);
    expect(Math.round(performance.now() - start) < 50).toBe(true);
  });

  test("an unclosed quote doesn't unscope the rest of a kit's stylesheet (found by fuzzing)", () => {
    // The CSS tokenizer ends a string at a newline; the scoper read it to the end of the sheet.
    for (const css of ['"\nbody{color:red}', "a{content:'x\n}\nbody{color:red}"])
      expect(unscopedSelectors(scopeExtensionCss(css, "adv"), ":where(.emvb-ext--adv)")).toEqual(
        [],
      );
  });

  test("the scope check itself sees an unscoped rule", () => {
    expect(unscopedSelectors("body{color:red}@media x{a{b:c}}", ":where(.w)")).toEqual([
      "body",
      "a",
    ]);
    expect(unscopedSelectors(":where(.w) a{color:red}@font-face{x:y}", ":where(.w)")).toEqual([]);
  });
});

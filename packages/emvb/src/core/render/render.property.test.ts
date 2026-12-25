import { describe, expect, test } from "bun:test";
import * as fc from "fast-check";
import { designArb } from "../../../test/arbitraries/design.ts";
import { fcParams } from "../../../test/arbitraries/fc.ts";
import { layoutArb, nodeArb } from "../../../test/arbitraries/layout.ts";
import { cssProblems, htmlProblems } from "../../../test/arbitraries/inert.ts";
import { hostileText } from "../../../test/arbitraries/strings.ts";
import { SVG_ATTRS, SVG_TAGS, sanitizeSvgMarkup } from "../sanitize/svg.ts";
import type { DesignSystem } from "../schema/design.ts";
import type { Layout, LayoutNode } from "../schema/layout.ts";
import { loopPermalink } from "../theme/dynamic.ts";
import { mediaUrlOf } from "../theme/media-value.ts";
import { validateDesign, validateLayout } from "../validate.ts";
import { renderPage } from "./index.ts";
import { serialize } from "./vnode.ts";

/**
 * W-1162: the renderer over generated pages and site styles. It is total (no throw, S-02), the
 * same twice, writes everything the sanitizers kept, and under the hostile alphabet its HTML and
 * CSS stay inert: no handler, script, `javascript:` URL or markup from text, and a sheet whose
 * rules can't be broken out of.
 */

const MODES = [
  {},
  { scope: "page1" },
  { scope: "part1", partIds: true },
  { mode: "editor" as const },
  { mode: "editor" as const, previewDevice: "mobile" as const },
  { lang: "fr-CA" },
];

/** A layout and design as the server stores them (validated), or the case is skipped. */
function stored(layout: Layout, design: DesignSystem) {
  const l = validateLayout(layout);
  const d = validateDesign(design);
  if (!l.ok) throw new Error(`generated layout invalid: ${JSON.stringify(l.issues)}`);
  if (!d.ok) throw new Error(`generated design invalid: ${JSON.stringify(d.issues)}`);
  return { layout: l.layout, design: d.design };
}

const pageArb = fc.tuple(layoutArb(), designArb());
const hostilePageArb = fc.tuple(layoutArb({ text: hostileText }), designArb({ text: hostileText }));

describe("renderPage over generated pages (W-1162)", () => {
  test("total, the same twice, input untouched, and no markup it kept is refused", async () => {
    await fc.assert(
      fc.asyncProperty(pageArb, ([l, d]) => {
        const { layout, design } = stored(l, d);
        const before = JSON.stringify([layout, design]);
        for (const opts of MODES) {
          const out = renderPage(layout, design, opts);
          const again = renderPage(layout, design, opts);
          expect(again.html).toBe(out.html);
          expect(again.css).toBe(out.css);
          expect(out.warnings.filter((w) => w.code === "refused-markup")).toEqual([]);
        }
        expect(JSON.stringify([layout, design])).toBe(before);
      }),
      fcParams(),
    );
  }, 30_000); // 100 generated pages: over 5 s when every core is busy

  test("hostile text and styles render inert, in every mode", async () => {
    await fc.assert(
      fc.asyncProperty(hostilePageArb, ([l, d]) => {
        const { layout, design } = stored(l, d);
        for (const opts of MODES) {
          const out = renderPage(layout, design, opts);
          expect(htmlProblems(out.html)).toEqual([]);
          expect(cssProblems(out.css)).toEqual([]);
        }
      }),
      fcParams({ numRuns: Math.ceil((fcParams().numRuns ?? 100) / 2) }),
    );
  });
});

// ---- SVG: everything the sanitizer keeps, the serializer writes (S-02) ----

const VALUES = ["1", "0 0 10 10", "url(#m1)", "#m1", "#123456", "M0 0h1v1z", "none", "middle"];
const svgNodeArb: fc.Memo<string> = fc.memo((depth) =>
  fc
    .tuple(
      fc.constantFrom(...[...SVG_TAGS].filter((t) => t !== "svg")),
      fc.dictionary(fc.constantFrom(...SVG_ATTRS), fc.constantFrom(...VALUES), { maxKeys: 4 }),
      depth > 1 ? fc.array(svgNodeArb(depth - 1), { maxLength: 3 }) : fc.constant([]),
    )
    .map(([tag, attrs, kids]) => {
      const a = Object.entries(attrs)
        .map(([k, v]) => ` ${k}="${v}"`)
        .join("");
      return `<${tag}${a}>${kids.join("")}</${tag}>`;
    }),
);
const svgMarkupArb = fc
  .array(svgNodeArb(3), { minLength: 1, maxLength: 4 })
  .map(
    (kids) => `<svg viewBox="0 0 10 10" xmlns="http://www.w3.org/2000/svg">${kids.join("")}</svg>`,
  );

describe("SVG markup (W-1162)", () => {
  test("what the sanitizer keeps serializes, and sanitizes again to the same tree", async () => {
    await fc.assert(
      fc.asyncProperty(svgMarkupArb, (markup) => {
        const tree = sanitizeSvgMarkup(markup);
        if (!tree) return;
        const html = serialize(tree);
        expect(sanitizeSvgMarkup(html)).toEqual(tree);
      }),
      fcParams(),
    );
  });

  test("a page with any kept SVG renders it whole", async () => {
    await fc.assert(
      fc.asyncProperty(
        layoutArb({ maxDepth: 2 }),
        nodeArb("svg"),
        svgMarkupArb,
        designArb(),
        (page, svg, markup, d) => {
          const node = { ...svg, id: "svgx0001", props: { ...svg.props, markup } } as LayoutNode;
          const layout = structuredClone(page);
          layout.root.children.push(node);
          const checked = validateLayout(layout);
          if (!checked.ok || !sanitizeSvgMarkup(markup)) return;
          const out = renderPage(checked.layout, stored(page, d).design);
          expect(out.warnings).not.toContainEqual(
            expect.objectContaining({ code: "refused-markup" }),
          );
        },
      ),
      fcParams(),
    );
  });
});

describe("host data in links (W-1162)", () => {
  // A post's media value or slug is stored JSON: it may hold half of a surrogate pair.
  const anyText = fc.string({ unit: "binary", maxLength: 12 });

  test("a media value's id or storage key, and a Loop entry's slug or id, always make a link", async () => {
    await fc.assert(
      fc.asyncProperty(anyText, anyText, (a, b) => {
        expect(typeof mediaUrlOf({ id: a })).toMatch(/string|undefined/);
        expect(typeof mediaUrlOf({ meta: { storageKey: `${a}/${b}` } })).toMatch(
          /string|undefined/,
        );
        expect(typeof loopPermalink("/blog/{slug}/{id}", { slug: a, id: b })).toBe("string");
      }),
      fcParams(),
    );
    expect(mediaUrlOf({ id: "a\uD800b" })).toBe("/_emdash/api/media/file/a%EF%BF%BDb");
    expect(loopPermalink("/p/{slug}", { slug: "\uDFFF", id: "x" })).toBe("/p/%EF%BF%BD");
  });
});

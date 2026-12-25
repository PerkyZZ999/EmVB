import { describe, expect, test } from "bun:test";
import * as fc from "fast-check";
import { fcParams } from "../../../test/arbitraries/fc.ts";
import { hostileCss, hostileText } from "../../../test/arbitraries/strings.ts";
import { zodArb } from "../../../test/arbitraries/zod.ts";
import {
  isSafeCssValue,
  isSafeFontStack,
  stateDeclarations,
  styleDeclarations,
  type Declaration,
} from "../sanitize/css.ts";
import { sanitizeMediaUrl } from "../sanitize/media-url.ts";
import { StyleProps, StyleStates } from "../schema/style.ts";
import { scopeCss, scopeExtensionCss } from "./scope.ts";

/**
 * W-1162: the CSS a style becomes, and the scoping of a sheet. Every declaration the sanitizer
 * writes passes its own last check again, and none can end a rule, open a tag or load a
 * resource; `scopeCss` prefixes every selector and keeps every body; an extension's sheet loses
 * `@import` and `@scope` and styles nothing outside its wrapper but its own classes.
 */

/** Why `decl` could escape its rule or load something, or undefined when it can't. */
function unsafe({ property, value }: Declaration): string | undefined {
  if (/[{};<>`]|\/\*|@import|expression\(|javascript:|[\n\r]/i.test(value)) return "breaks out";
  if (/^[a-z-]+$/.test(property) === false && !/^--[a-z0-9-]+$/.test(property)) return "property";
  // Pictures: a media URL in quotes, alone or in a list (background layers).
  const urls = [...value.matchAll(/url\(("[^"]*")\)/g)].map((m) => JSON.parse(m[1] ?? '""'));
  if (urls.length > 0) {
    return urls.every((u: string) => sanitizeMediaUrl(u) === u) ? undefined : "url";
  }
  if (property === "font-family") return isSafeFontStack(value) ? undefined : "font";
  if (value.includes("url(")) return "url";
  // Layers and gradients go through the background backstop (4,096 characters), not the 200 cap.
  if (/^(background|--emvb-bg-)/.test(property)) return value.length <= 4096 ? undefined : "value";
  return isSafeCssValue(value) || /^"[^"\\]*"$/.test(value) ? undefined : "value";
}

/** A valid style with one key's value swapped for something hostile. */
const hostileStyleArb = fc
  .tuple(
    zodArb(StyleProps, { text: hostileCss }),
    fc.constantFrom(
      "color",
      "backgroundImage",
      "fontFamily",
      "width",
      "gridTemplateColumns",
      "transform",
      "boxShadow",
      "content",
      "listStyleImage",
      "zIndex",
    ),
    fc.oneof(hostileCss, hostileText, fc.jsonValue({ maxDepth: 2 })),
  )
  // oxlint-disable-next-line no-map-spread -- a fast-check map: a generated value must not be mutated
  .map(([style, key, value]) => ({ ...(style as object), [key]: value }));

describe("style declarations (W-1162)", () => {
  test("every declaration of any style, state or hostile value is safe and checks again", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.oneof(zodArb(StyleProps, { text: hostileCss }), hostileStyleArb),
        zodArb(StyleStates, { text: hostileCss }),
        (style, states) => {
          const own = styleDeclarations(style).declarations;
          const per = Object.values(stateDeclarations(states).states).flat();
          for (const decl of [...own, ...per]) {
            expect(`${decl.property}: ${decl.value} ${unsafe(decl) ?? "ok"}`).toBe(
              `${decl.property}: ${decl.value} ok`,
            );
          }
          // The same style gives the same declarations.
          expect(styleDeclarations(style).declarations).toEqual(own);
        },
      ),
      fcParams(),
    );
  });

  test("a lone breakout character in any style key is never written", () => {
    // Too rare at random: only the free-text keys (a font stack) take a value this bare.
    for (const key of Object.keys(StyleProps.shape)) {
      for (const value of ["Arial}", "Arial;x", "a{", "a<b", "a/*b", "a`b", "a\nb"]) {
        for (const decl of styleDeclarations({ [key]: value }).declarations) {
          expect(`${decl.property}: ${decl.value} ${unsafe(decl) ?? "ok"}`).toBe(
            `${decl.property}: ${decl.value} ok`,
          );
        }
      }
    }
  });
});

// ---- a small CSS reader, independent of scope.ts ----

type Rule =
  | { kind: "style"; selectors: string[]; body: string; within: string }
  | { kind: "at"; name: string; text: string; within: string };

/** Comments blanked to spaces and strings to `_`, same length, so structure reads from the rest. */
const mask = (css: string) =>
  css.replace(/\/\*[\s\S]*?\*\/|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g, (m) =>
    (m.startsWith("/*") ? " " : "_").repeat(m.length),
  );

function closing(masked: string, open: number): number {
  let depth = 0;
  for (let i = open; i < masked.length; i++) {
    if (masked[i] === "{") depth++;
    else if (masked[i] === "}" && --depth === 0) return i;
  }
  return masked.length;
}

/** Top-level commas of a selector list (not inside parentheses, brackets or strings). */
function splitSelectors(text: string, masked: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < masked.length; i++) {
    const ch = masked[i];
    if (ch === "(" || ch === "[") depth++;
    else if (ch === ")" || ch === "]") depth--;
    else if (ch === "," && depth === 0) {
      out.push(text.slice(from, i).trim());
      from = i + 1;
    }
  }
  out.push(text.slice(from).trim());
  return out;
}

const GROUPING = /^@(media|supports|container|layer|starting-style)\b/i;

function readCss(css: string, within = ""): Rule[] {
  const masked = mask(css);
  const rules: Rule[] = [];
  let i = 0;
  while (i < css.length) {
    while (i < css.length && /\s/.test(masked[i] ?? "")) i++;
    if (i >= css.length) break;
    const open = masked.indexOf("{", i);
    const semi = masked.indexOf(";", i);
    if (masked[i] === "@" && semi !== -1 && (open === -1 || semi < open)) {
      const text = css.slice(i, semi + 1).trim();
      rules.push({ kind: "at", name: text.split(/[\s;({]/)[0] ?? "", text, within });
      i = semi + 1;
      continue;
    }
    if (open === -1) break;
    const end = closing(masked, open);
    const prelude = css.slice(i, open).trim();
    const body = css.slice(open + 1, end);
    if (GROUPING.test(prelude)) rules.push(...readCss(body, `${within}${prelude}|`));
    else if (prelude.startsWith("@")) {
      rules.push({
        kind: "at",
        name: prelude.split(/[\s({]/)[0] ?? "",
        text: css.slice(i, end + 1),
        within,
      });
    } else {
      const pre = masked.slice(i, open);
      const lead = pre.length - pre.trimStart().length;
      rules.push({
        kind: "style",
        selectors: splitSelectors(prelude, pre.slice(lead).trimEnd()),
        body,
        within,
      });
    }
    i = end + 1;
  }
  return rules;
}

// ---- generated sheets ----

const selectorArb = fc.constantFrom(
  ".a",
  "#b",
  "h1",
  "div > p",
  "a:hover",
  ":is(.x, .y) span",
  '[data-x="a,b{"]',
  "*",
  "html",
  "body button",
  ":root",
  '[data-theme="dark"] h1',
  ".k-btn:hover",
  ".card h2",
  "button.k-btn",
  ":not(.x)",
  "li:nth-child(2n+1)",
  ".emvb-el-x",
);
const bodyArb = fc
  .array(
    fc.constantFrom(
      "color:red",
      'content:"}{,"',
      'background:url("a{b}.png")',
      "margin:0",
      "--k-gap:4px",
    ),
    { minLength: 1, maxLength: 3 },
  )
  .map((d) => d.join(";"));
const styleRuleArb = fc
  .tuple(fc.array(selectorArb, { minLength: 1, maxLength: 3 }), bodyArb)
  .map(([s, b]) => `${s.join(", ")}{${b}}`);
/**
 * Sheets as EmVB writes them (`own`: lowercase at-rules it uses), or as an extension may (any case,
 * `@starting-style`). `scopeCss` only ever gets EmVB's own.
 */
const sheetArb = (own: boolean): fc.Arbitrary<string> =>
  fc.letrec<{ sheet: string; item: string }>((tie) => ({
    item: fc.oneof(
      { arbitrary: styleRuleArb, weight: 6 },
      fc
        .tuple(
          fc.constantFrom(
            "@media (min-width:1px)",
            "@supports (display:grid)",
            "@container (min-width:1px)",
            "@layer base",
            ...(own ? [] : ["@MEDIA (min-width:1px)", "@starting-style"]),
          ),
          tie("sheet"),
        )
        .map(([p, s]) => `${p}{${s}}`),
      fc.constantFrom(
        "@keyframes k{from{opacity:0}to{opacity:1}}",
        '@font-face{font-family:x;src:url("/f.woff2")}',
        "@layer a,b;",
        '@import url("x.css");',
        "@IMPORT 'y.css';",
        "@scope (.card){h1{color:red}}",
        '@charset "utf-8";',
        "/* a{b}, c */",
      ),
    ),
    sheet: fc
      .array(tie("item"), { minLength: 1, maxLength: 4, depthIdentifier: "sheet" })
      .map((items) => items.join("\n")),
  })).sheet;

const bodies = (rules: Rule[]) => rules.flatMap((r) => (r.kind === "style" ? [r.body] : []));

describe("scoping (W-1162)", () => {
  test("scopeCss puts the scope before every selector and keeps every body and at-rule", async () => {
    await fc.assert(
      fc.asyncProperty(sheetArb(true), fc.constantFrom("page1", "p_2", "Part-3"), (css, token) => {
        const prefix = `:where(.emvb-s-${token}) `;
        const before = readCss(css);
        const after = readCss(scopeCss(css, token));
        expect(after.map((r) => r.kind)).toEqual(before.map((r) => r.kind));
        expect(bodies(after)).toEqual(bodies(before));
        for (const [i, rule] of after.entries()) {
          const was = before[i] as Rule;
          if (rule.kind === "style" && was.kind === "style") {
            expect(rule.selectors).toEqual(was.selectors.map((s) => prefix + s));
          } else {
            expect(rule.kind === "at" && rule.text).toBe(was.kind === "at" && was.text.trim());
          }
        }
      }),
      fcParams(),
    );
  });

  test("an extension's sheet drops @import and @scope and styles only inside its wrapper", async () => {
    await fc.assert(
      fc.asyncProperty(sheetArb(false), (css) => {
        const wrapper = ":where(.emvb-ext--x1)";
        const out = scopeExtensionCss(css, "x1");
        expect(/@(import|scope)\b/i.test(mask(out))).toBe(false);
        for (const rule of readCss(out)) {
          if (rule.kind !== "style" || /@(keyframes|font-face)/i.test(rule.within)) continue;
          for (const selector of rule.selectors) {
            // Its own classes style themselves; theme variables sit on the document root.
            const bare = selector.replace(/:(not|is|where)\([^)]*\)|\[[^\]]*\]/g, "");
            const own = /\.(?!emvb)[A-Za-z_-][\w-]*[^\s>+~]*$/.test(bare);
            const root = /^(:root|\[data-theme="dark"\])$/.test(selector);
            expect(`${selector}: ${selector.includes(wrapper) || own || root}`).toBe(
              `${selector}: true`,
            );
          }
        }
      }),
      fcParams(),
    );
  });
});

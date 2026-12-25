import { describe, expect, test } from "bun:test";
import * as fc from "fast-check";
import { fcParams } from "../../../test/arbitraries/fc.ts";
import { htmlProblems } from "../../../test/arbitraries/inert.ts";
import { layoutArb } from "../../../test/arbitraries/layout.ts";
import { hostileText, hostileUrl } from "../../../test/arbitraries/strings.ts";
import { idsOf, nodesOf, repeatingRandom } from "../../../test/arbitraries/tree.ts";
import { serialize } from "../render/vnode.ts";
import { sanitizeHref } from "../sanitize/href.ts";
import { KNOWN_ELEMENT_TYPES, type Layout, type LayoutNode } from "../schema/layout.ts";
import { validateLayout } from "../validate.ts";
import { markupOf } from "./markup.ts";
import { extensionClassesOf, extensionVarsOf, safeExtensionOutput } from "./safe-nodes.ts";
import { slotNameOf } from "./slots.ts";

/**
 * W-1162: whatever an extension's render() returns, `safeExtensionOutput` keeps only built-in
 * nodes the layout validator takes, with nothing but their props and children, the classes and
 * custom properties the extension may set, markup inside the allowlist, and slot names that are
 * slot names; and a valid tree within the limits comes through whole.
 */

const ALLOW = new Set(["k-btn", "k-card", "k-grid"]);
const VAR_RULE = { prefix: "k-", vars: new Set(["--gap"]) };
const KNOWN = new Set<string>(KNOWN_ELEMENT_TYPES);

const junkKeysArb = fc.record(
  {
    style: fc.oneof(fc.record({ color: hostileText }), fc.constant({ background: "url(//x)" })),
    attributes: fc.constant([{ name: "onclick", value: "alert(1)" }]),
    htmlId: fc.constantFrom("emvb-x1", "main"),
    classes: fc.constant(["card"]),
    extClasses: fc.array(fc.oneof(fc.constantFrom(...ALLOW), hostileText), { maxLength: 4 }),
    extVars: fc.dictionary(
      fc.constantFrom("--k-pad", "--gap", "--x", "color", "--k-"),
      fc.oneof(fc.constantFrom("4px", "1.5", "#fff", "red;}"), hostileText),
      { maxKeys: 3 },
    ),
  },
  { requiredKeys: [] },
);

const markupArb = fc.record({
  type: fc.constant("markup"),
  props: fc.record(
    {
      tag: fc.constantFrom("div", "span", "a", "dialog", "kbd", "script", "style", "iframe", "x"),
      attrs: fc.dictionary(
        fc.constantFrom(
          "href",
          "src",
          "title",
          "aria-label",
          "id",
          "name",
          "onclick",
          "class",
          "data-emvb-id",
          "srcdoc",
          "style",
          "data-k",
        ),
        fc.oneof(hostileUrl, hostileText, fc.constantFrom("ok", "/page", "https://example.com/")),
        { maxKeys: 3 },
      ),
      text: hostileText,
    },
    { requiredKeys: ["tag"] },
  ),
});

/** Anything a render() may return: built-ins with extra keys, markup, slots, junk. */
const rawArb: fc.Arbitrary<unknown> = fc.letrec<{ node: unknown }>((tie) => ({
  node: fc.oneof(
    { depthSize: "small", withCrossShrink: true },
    fc
      .tuple(
        layoutArb({ maxDepth: 2, text: hostileText }).map((l) => l.root.children[0] ?? l.root),
        junkKeysArb,
      )
      // oxlint-disable-next-line no-map-spread -- a fast-check map: a generated value must not be mutated
      .map(([n, junk]) => ({ ...structuredClone(n), ...junk })),
    fc
      .tuple(markupArb, fc.array(tie("node"), { maxLength: 2 }))
      // oxlint-disable-next-line no-map-spread -- a fast-check map: a generated value must not be mutated
      .map(([m, kids]) => ({ ...m, children: kids })),
    fc.record({ type: fc.constant("ext-slot"), name: fc.constantFrom("main", "a b", "Main", "x") }),
    fc.oneof(
      hostileText,
      fc.constant(null),
      fc.integer(),
      fc.record({ type: fc.constantFrom("emvb-ext-x/box", "x", "script") }),
    ),
  ),
})).node;

function checkKept(nodes: readonly LayoutNode[]): void {
  for (const node of nodesOf({ root: { children: nodes } } as unknown as Layout).slice(1)) {
    expect(KNOWN.has(node.type)).toBe(true);
    for (const key of Object.keys(node)) expect(["id", "type", "props", "children"]).toContain(key);
    for (const cls of extensionClassesOf(node) ?? []) expect(ALLOW.has(cls)).toBe(true);
    for (const name of Object.keys(extensionVarsOf(node) ?? {})) {
      expect(name.startsWith("--k-") || VAR_RULE.vars.has(name)).toBe(true);
    }
    const slot = slotNameOf(node);
    if (slot !== undefined) expect(slot).toMatch(/^[a-z][a-z0-9-]{0,31}$/);
    const markup = markupOf(node);
    if (!markup) continue;
    expect(["script", "style", "x"]).not.toContain(markup.tag);
    for (const [name, value] of Object.entries(markup.attrs)) {
      expect(/^on|^class$|^data-emvb|^srcdoc$|^style$/.test(name)).toBe(false);
      if (["href", "src"].includes(name)) expect(sanitizeHref(value)).toBe(value);
    }
    const html = serialize({ tag: markup.tag, attrs: markup.attrs, children: [markup.text ?? ""] });
    expect(htmlProblems(html)).toEqual([]);
  }
}

describe("extension output (W-1162)", () => {
  test("only allowlisted built-ins, classes, vars, markup and slots come out, and they validate", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.oneof(rawArb, fc.array(rawArb, { maxLength: 4 })),
        fc.nat(),
        (raw, seed) => {
          const before = JSON.stringify(raw);
          const out = safeExtensionOutput(raw, repeatingRandom(seed), ALLOW, VAR_RULE);
          const page = {
            schemaVersion: 18,
            root: { id: "root0001", type: "container", props: {}, children: out },
          };
          const checked = validateLayout(page);
          expect(checked.ok ? [] : checked.issues).toEqual([]);
          checkKept(out);
          expect(JSON.stringify(raw)).toBe(before);
        },
      ),
      fcParams(),
    );
  });

  /** A box chain `depth` deep with `tree` at its end. */
  const chained = (tree: LayoutNode, depth: number): LayoutNode => {
    let node = tree;
    for (let d = depth; d >= 1; d--) {
      node = { id: `ch${d}xx`, type: "div-block", props: {}, children: [node] } as LayoutNode;
    }
    return node;
  };
  const bare = (node: LayoutNode): LayoutNode => {
    const { id, type, props } = node;
    const kids = (node as { children?: LayoutNode[] }).children;
    return { id, type, props, ...(kids ? { children: kids.map(bare) } : {}) } as LayoutNode;
  };

  const height = (node: LayoutNode): number =>
    1 + Math.max(0, ...((node as { children?: LayoutNode[] }).children ?? []).map(height));

  test("a valid tree within 200 elements and 13 levels comes out whole", async () => {
    await fc.assert(
      fc.asyncProperty(
        layoutArb({ maxDepth: 4, maxChildren: 6 }),
        fc.integer({ min: 0, max: 9 }),
        (layout, depth) => {
          const tree = bare(chained(layout.root, depth));
          if (idsOf(tree).length > 200 || height(tree) > 13) return;
          const page = {
            schemaVersion: 18,
            root: { id: "root0001", type: "container", props: {}, children: [tree] },
          };
          const checked = validateLayout(page);
          if (!checked.ok) return;
          const out = safeExtensionOutput([tree], repeatingRandom(1));
          expect(out.map(bare)).toEqual(checked.layout.root.children.map(bare));
        },
      ),
      fcParams(),
    );
  });
});

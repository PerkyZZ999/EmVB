import * as fc from "fast-check";
import { expect, type FrameLocator, type Page } from "@playwright/test";
import { layoutArb } from "../../packages/emvb/test/arbitraries/layout.ts";
import type { Layout, LayoutNode } from "../../packages/emvb/src/core/schema/layout.ts";
import { validateLayout } from "../../packages/emvb/src/core/validate.ts";
import {
  DATA_TYPES,
  IGNORED_ATTRIBUTES,
  STRIPPED_FIELDS,
  STYLE_PROPERTIES,
} from "./differential-allowlist.ts";

/**
 * W-1171: one generated layout rendered in several places, compared element by element: the
 * normalized DOM (tag, attributes, classes, own text), a fixed list of computed styles, and each
 * element's box relative to the page root. Differences the allowlist names are removed first.
 */

/**
 * Generated layouts for the run: deterministic for a seed, bounded in size, without what the
 * allowlist removes, and valid (a strip that leaves an invalid layout drops the sample).
 */
export async function generatedLayouts(seed: number, count: number): Promise<Layout[]> {
  const samples = await fc.sample(layoutArb({ maxDepth: 3, maxChildren: 3, keysPerObject: 2 }), {
    seed,
    numRuns: count * 4,
  });
  return samples
    .map(comparable)
    .filter((layout) => layout !== null)
    .slice(0, count);
}

/** W-1185: a layout without what the allowlist removes, or null when nothing valid is left. */
export function comparable(layout: Layout): Layout | null {
  const out = { schemaVersion: layout.schemaVersion, root: strip(layout.root) };
  return out.root !== null && validateLayout(out).ok ? (out as Layout) : null;
}

/**
 * The node without the allowlisted node types and fields (see differential-allowlist.ts), and
 * without parents left empty: the canvas gives an empty drop target a 48 px floor and a hint.
 */
function strip(node: LayoutNode): LayoutNode | null {
  const out = { ...node } as Record<string, unknown>;
  for (const field of Object.keys(STRIPPED_FIELDS)) delete out[field];
  const children = (node as { children?: LayoutNode[] }).children;
  if (!children) return out as LayoutNode;
  const kept = children
    // W-1185: extension elements too: the export target is built here, without the server
    // that renders them for the admin's export (W-1086), so it would show them as placeholders.
    .filter((c) => !(c.type in DATA_TYPES) && !c.type.startsWith("ext:"))
    .map(strip)
    .filter((c) => c !== null);
  if (kept.length === 0) return null;
  out["children"] = kept;
  return out as LayoutNode;
}

export type Entry = {
  path: string;
  tag: string;
  attrs: Record<string, string>;
  text: string;
  style: Record<string, string>;
  box: [number, number, number, number];
};

/**
 * The page root's elements, in document order. Runs in the page; everything it needs is passed
 * in. Boxes are relative to the root's own box, rounded to whole pixels.
 */
export async function snapshot(
  target: Pick<Page | FrameLocator, "locator">,
  rootSelector = ".emvb-root",
) {
  // W1171-5: an image still loading has no size yet (a broken one gets its alt box once it fails),
  // so boxes are read once every image has loaded or failed. Pages open with scripts off, where
  // Chromium loads every image eagerly.
  await expect
    .poll(() =>
      target
        .locator(`${rootSelector} img`)
        .evaluateAll((images) => images.every((img) => (img as HTMLImageElement).complete)),
    )
    .toBe(true);
  return target
    .locator(rootSelector)
    .first()
    .evaluate(
      (root, { props, ignored, boolean }) => {
        // W1171-5: Chromium can keep a stale used margin after incremental layout (a parsed page
        // with a background video: `margin-inline:auto` read as 0px while the box sits at 150 px).
        // A fresh layout of the whole document reads what the page renders.
        const html = root.ownerDocument.documentElement;
        const inline = html.getAttribute("style");
        html.style.display = "none";
        void html.offsetHeight;
        if (inline === null) html.removeAttribute("style");
        else html.setAttribute("style", inline);
        const origin = root.getBoundingClientRect();
        const out: Entry[] = [];
        // A page's UTF-8 can't hold a lone surrogate (U+FFFD instead); the canvas DOM can.
        // oxlint-disable-next-line unicorn/consistent-function-scoping -- runs in the page
        const wellFormed = (value: string) =>
          value.replace(
            /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g,
            "\uFFFD",
          );
        const walk = (el: Element, path: string) => {
          const attrs: Record<string, string> = {};
          for (const a of Array.from(el.attributes)) {
            if (a.name === "class" || ignored.includes(a.name)) continue;
            if (a.name === "style") continue; // compared through the computed styles
            // W-1185: a boolean attribute means the same whatever its value: the canvas DOM writes
            // `checked=""`, the server's HTML `checked="checked"`.
            attrs[a.name] = boolean.includes(a.name) ? "" : wellFormed(a.value);
          }
          attrs["class"] = Array.from(el.classList).toSorted().join(" ");
          const text = Array.from(el.childNodes)
            .filter((n) => n.nodeType === Node.TEXT_NODE)
            .map((n) => n.textContent ?? "")
            .join("")
            .replace(/\s+/g, " ")
            .trim();
          const computed = getComputedStyle(el);
          const style: Record<string, string> = {};
          for (const p of props) style[p] = computed.getPropertyValue(p);
          const r = el.getBoundingClientRect();
          out.push({
            path,
            tag: el.tagName.toLowerCase(),
            attrs,
            text: wellFormed(text),
            style,
            box: [
              Math.round(r.x - origin.x),
              Math.round(r.y - origin.y),
              Math.round(r.width),
              Math.round(r.height),
            ],
          });
          Array.from(el.children).forEach((child, i) => walk(child, `${path}>${i}`));
        };
        walk(root, "root");
        return out;
      },
      {
        props: [...STYLE_PROPERTIES] as string[],
        ignored: Object.keys(IGNORED_ATTRIBUTES),
        boolean: [
          "checked",
          "selected",
          "disabled",
          "open",
          "hidden",
          "required",
          "multiple",
          "readonly",
        ],
      },
    );
}

/**
 * The differences between two snapshots of the same layout, at most `limit`, each naming the
 * element (its path and classes) and what differs. Boxes may differ by `tolerance` pixels.
 */
export function differences(
  a: readonly Entry[],
  b: readonly Entry[],
  { limit = 12, tolerance = 1 }: { limit?: number; tolerance?: number } = {},
): string[] {
  const out: string[] = [];
  const add = (line: string) => {
    if (out.length < limit) out.push(line);
  };
  if (a.length !== b.length) add(`element count ${a.length} vs ${b.length}`);
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n && out.length < limit; i++) {
    const x = a[i] as Entry;
    const y = b[i] as Entry;
    const at = `${x.path} <${x.tag} class="${x.attrs["class"]}">`;
    if (x.path !== y.path || x.tag !== y.tag) {
      add(`${at}: structure ${x.path} ${x.tag} vs ${y.path} ${y.tag}`);
      break; // everything after is shifted
    }
    for (const key of new Set([...Object.keys(x.attrs), ...Object.keys(y.attrs)]))
      if (x.attrs[key] !== y.attrs[key])
        add(
          `${at}: attribute ${key} ${JSON.stringify(x.attrs[key])} vs ${JSON.stringify(y.attrs[key])}`,
        );
    if (x.text !== y.text)
      add(`${at}: text ${JSON.stringify(x.text)} vs ${JSON.stringify(y.text)}`);
    for (const key of Object.keys(x.style))
      if (x.style[key] !== y.style[key]) add(`${at}: ${key} ${x.style[key]} vs ${y.style[key]}`);
    // An element that isn't rendered has no position to compare, only its (zero) size.
    const unrendered = [x, y].every((e) => e.box[2] === 0 && e.box[3] === 0);
    if (!unrendered && x.box.some((v, k) => Math.abs(v - (y.box[k] as number)) > tolerance))
      add(`${at}: box ${x.box.join(",")} vs ${y.box.join(",")}`);
  }
  return out;
}

import * as fc from "fast-check";
import { REASONS } from "../../src/core/arrange.ts";
import {
  MAX_CAROUSEL_SLIDES,
  MAX_DEPTH,
  MAX_GALLERY_IMAGES,
  MAX_HOTSPOTS,
  MAX_NODES,
  MAX_PRICE_ITEMS,
  MAX_SHARE_LINKS,
  MAX_SOCIAL_LINKS,
  MAX_TABS,
} from "../../src/core/limits.ts";
import {
  isFormFieldType,
  isFormNode,
  isLayoutParentNode,
  type Layout,
  type LayoutNode,
} from "../../src/core/schema/layout.ts";
import { eachNode, ELEMENT_TYPES, layoutArb, nodeArb } from "./layout.ts";

/**
 * Tree-op arbitraries and a reference model of the editor's tree rules (W-1161). The rules below
 * are written from the user-facing rules (`REASONS`, docs/system/layout-format.md), not from
 * `arrange.ts`, so a property can compare the two: an edit is allowed exactly when it adds no
 * problem to the tree, and then gives exactly the naive edit.
 */

type N = LayoutNode & { children?: LayoutNode[] };

/** Children of any node that holds them (`children` array), unknown types too. */
export const kidsOf = (node: LayoutNode): LayoutNode[] => (node as N).children ?? [];
export const holdsKids = (node: LayoutNode): boolean => Array.isArray((node as N).children);

/** Child types that may only sit in the given parents. */
const ONLY_IN: Record<string, { parents: string[]; reason: string }> = {
  "tab-panel": { parents: ["tabs"], reason: REASONS.tabOutsideTabs },
  "accordion-item": { parents: ["accordion"], reason: REASONS.itemOutsideAccordion },
  "menu-item": { parents: ["menu", "menu-item"], reason: REASONS.itemOutsideMenu },
  "social-link": { parents: ["social-icons"], reason: REASONS.linkOutsideSocial },
  "gallery-image": { parents: ["gallery"], reason: REASONS.imageOutsideGallery },
  "carousel-slide": { parents: ["carousel"], reason: REASONS.slideOutsideCarousel },
  "price-list-item": { parents: ["price-list"], reason: REASONS.itemOutsidePriceList },
  "share-link": { parents: ["share-buttons"], reason: REASONS.shareOutsideButtons },
  hotspot: { parents: ["hotspots"], reason: REASONS.hotspotOutsidePicture },
  "loop-empty": { parents: ["loop"], reason: REASONS.emptyOutsideLoop },
  "form-step": { parents: ["form"], reason: REASONS.stepOutsideForm },
};

/** Parents that hold one child type only, and how many of it. */
const ONLY_HOLDS: Record<string, { child: string; reason: string; max: number; full: string }> = {
  tabs: {
    child: "tab-panel",
    reason: REASONS.onlyTabPanels,
    max: MAX_TABS,
    full: REASONS.tooManyTabs,
  },
  accordion: {
    child: "accordion-item",
    reason: REASONS.onlyAccordionItems,
    max: Infinity,
    full: "",
  },
  menu: { child: "menu-item", reason: REASONS.onlyMenuItems, max: Infinity, full: "" },
  "social-icons": {
    child: "social-link",
    reason: REASONS.onlySocialLinks,
    max: MAX_SOCIAL_LINKS,
    full: REASONS.tooManySocialLinks,
  },
  gallery: {
    child: "gallery-image",
    reason: REASONS.onlyGalleryImages,
    max: MAX_GALLERY_IMAGES,
    full: REASONS.tooManyGalleryImages,
  },
  carousel: {
    child: "carousel-slide",
    reason: REASONS.onlySlides,
    max: MAX_CAROUSEL_SLIDES,
    full: REASONS.tooManySlides,
  },
  "price-list": {
    child: "price-list-item",
    reason: REASONS.onlyPriceItems,
    max: MAX_PRICE_ITEMS,
    full: REASONS.tooManyPriceItems,
  },
  "share-buttons": {
    child: "share-link",
    reason: REASONS.onlyShareLinks,
    max: MAX_SHARE_LINKS,
    full: REASONS.tooManyShareLinks,
  },
  hotspots: {
    child: "hotspot",
    reason: REASONS.onlyHotspots,
    max: MAX_HOTSPOTS,
    full: REASONS.tooManyHotspots,
  },
};

/**
 * One broken rule. `key` names the node and, for a rule about where it sits, its parent or form,
 * so moving a node to another bad place is a new problem. `editOnly`: rules only the editor's
 * drops enforce (the save check doesn't), so a stored or generated tree may already break them.
 */
export type Problem = { key: string; reason: string; editOnly?: boolean };

/** Every rule `layout` breaks. A valid page built in the editor breaks none. */
export function treeProblems(layout: Layout): Problem[] {
  const out: Problem[] = [];
  const seen = new Set<string>();
  let count = 0;
  const walk = (node: LayoutNode, depth: number, form: string | null): void => {
    count++;
    if (seen.has(node.id)) out.push({ key: `id:${node.id}`, reason: "duplicate id" });
    seen.add(node.id);
    if (depth > MAX_DEPTH) out.push({ key: `deep:${node.id}`, reason: REASONS.tooDeep });
    const kids = kidsOf(node);
    const holds = ONLY_HOLDS[node.type];
    if (holds && kids.length > holds.max) out.push({ key: `full:${node.id}`, reason: holds.full });
    for (const child of kids) {
      const only = ONLY_IN[child.type];
      if (only && !only.parents.includes(node.type)) {
        out.push({ key: `in:${child.id}:${node.id}`, reason: only.reason });
      }
      if (holds && child.type !== holds.child) {
        out.push({ key: `holds:${child.id}:${node.id}`, reason: holds.reason });
      }
      if (isFormNode(child) && form) {
        out.push({ key: `form:${child.id}:${form}`, reason: REASONS.nestedForm });
      }
      if (child.type === "search-form" && form) {
        out.push({ key: `search:${child.id}:${form}`, reason: REASONS.searchInForm });
      }
      if (isFormFieldType(child.type) && !form) {
        out.push({ key: `field:${child.id}`, reason: REASONS.fieldOutsideForm });
      }
      if (isFormNode(child) && !isLayoutParentNode(node)) {
        const key = `formin:${child.id}:${node.id}`;
        out.push({ key, reason: REASONS.formIntoField, editOnly: true });
      }
      walk(child, depth + 1, form ?? (isFormNode(child) ? child.id : null));
    }
  };
  const root: LayoutNode = layout.root;
  walk(root, 1, isFormNode(root) ? root.id : null);
  if (count > MAX_NODES) out.push({ key: "count", reason: REASONS.tooMany });
  return out;
}

/** Problems `after` has that `before` hadn't. */
export function newProblems(before: Layout, after: Layout): Problem[] {
  const had = new Set(treeProblems(before).map((p) => p.key));
  return treeProblems(after).filter((p) => !had.has(p.key));
}

export type Loc = { node: LayoutNode; parent?: LayoutNode; index: number; depth: number };

/** Where `id` is, looking into every node that holds children. */
export function locateIn(layout: Layout, id: string): Loc | undefined {
  const walk = (
    node: LayoutNode,
    parent: LayoutNode | undefined,
    index: number,
    depth: number,
  ): Loc | undefined => {
    if (node.id === id) return { node, parent, index, depth };
    for (const [i, child] of kidsOf(node).entries()) {
      const found: Loc | undefined = walk(child, node, i, depth + 1);
      if (found) return found;
    }
    return undefined;
  };
  return walk(layout.root, undefined, 0, 1);
}

/** Every id, root first, in document order. */
export function idsOf(layout: Layout | LayoutNode): string[] {
  const ids: string[] = [];
  const walk = (node: LayoutNode) => {
    ids.push(node.id);
    kidsOf(node).forEach(walk);
  };
  walk("root" in layout ? layout.root : layout);
  return ids;
}

/** Every node, root first, in document order. */
export function nodesOf(layout: Layout): LayoutNode[] {
  const nodes: LayoutNode[] = [];
  const walk = (node: LayoutNode) => {
    nodes.push(node);
    kidsOf(node).forEach(walk);
  };
  walk(layout.root);
  return nodes;
}

/** A copy of `layout` with the node `id` changed by `edit` (which gets a copy). */
export function editAt(layout: Layout, id: string, edit: (node: N) => LayoutNode | null): Layout {
  const copy = structuredClone(layout);
  const walk = (node: N): boolean => {
    const kids = node.children ?? [];
    for (const [i, child] of kids.entries()) {
      if (child.id === id) {
        const next = edit(child as N);
        if (next) kids[i] = next;
        else kids.splice(i, 1);
        return true;
      }
      if (walk(child as N)) return true;
    }
    return false;
  };
  if (copy.root.id === id) {
    copy.root = edit(copy.root as N) as Layout["root"];
    return copy;
  }
  walk(copy.root as N);
  return copy;
}

export const without = (layout: Layout, id: string): Layout => editAt(layout, id, () => null);

/** `node` put into `parentId` at `index`, clamped as the editor clamps it. */
const inserted = (layout: Layout, parentId: string, index: number, node: LayoutNode) =>
  editAt(layout, parentId, (parent) => {
    const kids = parent.children ?? [];
    const at = Math.max(0, Math.min(index, kids.length));
    return {
      ...parent,
      children: [...kids.slice(0, at), structuredClone(node), ...kids.slice(at)],
    };
  });

/** What the model expects of an edit: the layout it gives, or the reasons it may be refused for. */
export type Expected =
  | { ok: true; layout: Layout; noop?: boolean }
  | { ok: false; reasons: readonly string[] };

const refused = (...reasons: string[]): Expected => ({ ok: false, reasons });

/**
 * The edit is allowed when it adds no problem; else any reason of a problem it adds is right.
 * Drops check edit-only rules on the element they place (`top`), not inside it.
 */
export function judged(before: Layout, after: Layout, top: string): Expected {
  // The drop rules check the placed element where it lands, even when it already sat there.
  const added = [
    ...newProblems(before, after).filter((p) => !p.editOnly),
    ...treeProblems(after).filter((p) => p.editOnly && p.key.startsWith(`formin:${top}:`)),
  ];
  return added.length === 0 ? { ok: true, layout: after } : refused(...added.map((p) => p.reason));
}

const contains = (node: LayoutNode, id: string): boolean =>
  node.id === id || kidsOf(node).some((child) => contains(child, id));

/** Moving existing `id` into `parentId` at `index` (counted before the move). */
export function expectMove(layout: Layout, id: string, parentId: string, index: number): Expected {
  const into = locateIn(layout, parentId);
  if (!into) return refused(REASONS.missing);
  const from = locateIn(layout, id);
  if (!from) return refused(REASONS.missing);
  if (!from.parent) return refused(REASONS.rootFixed);
  if (contains(from.node, parentId)) return refused(REASONS.intoItself);
  if (!holdsKids(into.node)) return refused(REASONS.notContainer);
  const same = from.parent.id === parentId;
  const at = same && from.index < index ? index - 1 : index;
  const result = judged(layout, inserted(without(layout, id), parentId, at, from.node), id);
  return result.ok && same && at === from.index ? { ...result, noop: true } : result;
}

/** Adding new `node` into `parentId` at `index`. */
export function expectAdd(layout: Layout, node: LayoutNode, parentId: string, index: number) {
  const into = locateIn(layout, parentId);
  if (!into) return refused(REASONS.missing);
  if (!holdsKids(into.node)) return refused(REASONS.notContainer);
  return judged(layout, inserted(layout, parentId, index, node), node.id);
}

/** `node` and everything in it with ids, CSS ids and A/B marks taken off. */
export function shapeOf(node: LayoutNode): unknown {
  const { id: _id, htmlId: _h, variant: _v, children, ...rest } = node as N;
  return children ? { ...rest, children: children.map(shapeOf) } : rest;
}

/** Ids of the subtree, all distinct, none of them in `taken`. */
export const freshIn = (node: LayoutNode, taken: Iterable<string>): boolean => {
  const ids = idsOf(node);
  const old = new Set(taken);
  return new Set(ids).size === ids.length && ids.every((id) => !old.has(id));
};

// ---- arbitraries ----

/** A random source for id makers that repeats each id it makes once, so a loop that skips used
 * ids must skip it (`newNodeId` draws 8 numbers per id). Deterministic from `seed`. */
export function repeatingRandom(seed: number): () => number {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  let block: number[] = [];
  let at = 0;
  let round = 0;
  return () => {
    if (at === block.length) {
      if (round % 2 === 0) block = Array.from({ length: 8 }, next);
      round++;
      at = 0;
    }
    return block[at++] as number;
  };
}

/** `node` with new ids `<prefix><n>`, no CSS ids, no A/B marks (it is appended to a page). */
export function relabel(node: LayoutNode, prefix: string): LayoutNode {
  let n = 0;
  const walk = (x: LayoutNode): LayoutNode => {
    const { htmlId: _h, variant: _v, ...rest } = x as N;
    const out = { ...rest, id: `${prefix}${n++}` } as N;
    if (out.children) out.children = out.children.map(walk);
    return out;
  };
  return walk(structuredClone(node));
}

const append = (layout: Layout, node: LayoutNode): Layout => {
  const copy = structuredClone(layout);
  copy.root.children.push(node);
  return copy;
};

const small = layoutArb({ maxDepth: 3, maxChildren: 3 });

/** Parent and child types with a cap; a parent that sits under the root. */
const CAPPED = Object.entries(ONLY_HOLDS).filter(([, v]) => Number.isFinite(v.max));

/** A page with a capped parent (Tabs, Gallery…) that is full, or one short of full. */
export const fullParentArb = fc
  .constantFrom(...CAPPED)
  .chain(([parent, rule]) =>
    fc.tuple(
      small,
      nodeArb(parent as never),
      nodeArb(rule.child as never),
      fc.constantFrom(rule.max - 1, rule.max, rule.max, rule.max),
    ),
  )
  .map(([layout, parent, child, n]) => {
    const kids = Array.from({ length: n }, (_, i) => relabel(child, `cap${i}x`));
    return append(layout, { ...relabel(parent, "capp"), children: kids } as LayoutNode);
  });

/** A page with a chain of boxes almost as deep as allowed, a small tree at its end. */
const deepArb = fc
  .tuple(small, fc.integer({ min: 16, max: 20 }), small)
  .map(([layout, length, end]) => {
    let node = relabel(end.root, "end");
    for (let d = length; d >= 1; d--) {
      node = { id: `deep${d}x`, type: "div-block", props: {}, children: [node] } as LayoutNode;
    }
    return append(layout, node);
  });

/** A page with exactly the most elements allowed, or one fewer. */
const fullPageArb = fc
  .tuple(small, fc.integer({ min: MAX_NODES - 1, max: MAX_NODES }))
  .map(([layout, total]) => {
    let count = 0;
    eachNode(layout, () => count++);
    const pad = Math.max(0, total - count - 1);
    const filler = Array.from(
      { length: pad },
      (_, i) => ({ id: `pad${i}x`, type: "divider", props: {} }) as unknown as LayoutNode,
    );
    return append(layout, {
      id: "padbox",
      type: "div-block",
      props: {},
      children: filler,
    } as never);
  });

const FIELDS = ["text-input", "textarea", "select", "checkbox", "radio", "submit"] as const;

/** A page with a form whose fields sit in boxes and steps too, so edits can take them out. */
const formPageArb = fc
  .tuple(
    small,
    nodeArb("form"),
    fc.array(
      fc.constantFrom(...FIELDS).chain((t) => nodeArb(t)),
      { minLength: 1, maxLength: 4 },
    ),
    fc.array(fc.constantFrom("div-block", "flexbox", "form-step", "field"), { maxLength: 4 }),
  )
  .map(([layout, form, fields, shells]) => {
    const kids = fields.map((f, i): LayoutNode => {
      const field = relabel(f, `fld${i}x`);
      const shell = shells[i] ?? "field";
      if (shell === "field") return field;
      return { id: `shl${i}x`, type: shell, props: {}, children: [field] } as never;
    });
    return append(layout, { ...relabel(form, "form"), children: kids } as LayoutNode);
  });

/** Layouts for tree edits: ordinary ones, and ones at the depth, count and per-parent caps. */
export const editLayoutArb: fc.Arbitrary<Layout> = fc.oneof(
  { arbitrary: layoutArb(), weight: 6 },
  { arbitrary: formPageArb, weight: 2 },
  { arbitrary: fullParentArb, weight: 5 },
  { arbitrary: deepArb, weight: 2 },
  { arbitrary: fullPageArb, weight: 1 },
);

/**
 * Elements to add or paste: a fresh element of any type, or a subtree of another generated
 * page (a box with fields in it, a whole form…). Ids are given when used.
 */
export const newNodeArb: fc.Arbitrary<LayoutNode> = fc.oneof(
  fc.constantFrom(...ELEMENT_TYPES).chain((type) => nodeArb(type)),
  fc.oneof(small, formPageArb).chain((layout) => {
    const nodes: LayoutNode[] = [];
    eachNode(layout, (n) => {
      if (n !== layout.root) nodes.push(n);
    });
    return nodes.length > 0 ? fc.constantFrom(...nodes) : fc.constant(layout.root as LayoutNode);
  }),
);

import * as fc from "fast-check";
import type { z } from "zod";
import { parentChildRefusal } from "../../src/core/arrange.ts";
import { ELEMENTS, type ElementType } from "../../src/core/elements/index.ts";
import { MAX_DEPTH, MAX_LAYOUT_BYTES, MAX_NODES } from "../../src/core/limits.ts";
import { byteLength } from "../../src/core/validate.ts";
import { bindableFields, POST_BIND_KEYS } from "../../src/core/data/bindings.ts";
import {
  Binding,
  isFormFieldType,
  KNOWN_NODE_SCHEMAS,
  LAYOUT_SCHEMA_VERSION,
  type Layout,
  type LayoutNode,
} from "../../src/core/schema/layout.ts";
import { forEachNode } from "../../src/core/tree-ops.ts";
import { zodArb, type ZodArbOptions } from "./zod.ts";

/**
 * Layout arbitraries (W-1160). Element types come from the element registry (`ELEMENTS`), each
 * node's fields from its schema in `KNOWN_NODE_SCHEMAS`, and which child may go where from the
 * editor's own nesting rule (`parentChildRefusal`), so a new element or rule is picked up here.
 * Every generated layout passes `validateLayout` and `nestingIssues` (checked by the self-test).
 */

/** Every registered element type. */
export const ELEMENT_TYPES = Object.keys(ELEMENTS) as ElementType[];

const schemaOf = new Map<string, z.ZodType>(
  KNOWN_NODE_SCHEMAS.map((schema) => {
    const shape = (schema as unknown as { shape: Record<string, unknown> }).shape;
    return [(shape["type"] as { value: string }).value, schema as unknown as z.ZodType];
  }),
);

const shapeOf = (type: string) =>
  (schemaOf.get(type) as unknown as { shape: Record<string, z.ZodType> }).shape;

/** Whether elements of `type` hold children (their schema has a `children` key). */
const holdsChildren = (type: string): boolean => "children" in shapeOf(type);

const stub = (type: string): LayoutNode => ({ id: "stub", type, props: {} }) as LayoutNode;

/** Child types the editor allows in a parent of `type` (inside a form or not). */
function allowedChildTypes(parentType: string, inForm: boolean): ElementType[] {
  return ELEMENT_TYPES.filter((t) => !parentChildRefusal(stub(parentType), stub(t), inForm));
}

export type LayoutArbOptions = {
  /** Deepest level, the root being 1 (default 5; at most MAX_DEPTH). */
  maxDepth?: number;
  /** Most children per element (default 4). */
  maxChildren?: number;
  /** Text for free-form strings; e.g. `hostileText` to fill every field with payloads. */
  text?: fc.Arbitrary<string>;
  /** Optional fields kept per object, on average (default 3); higher fills more styles. */
  keysPerObject?: number;
};

const zodOpts = new Map<fc.Arbitrary<string> | undefined, Map<number, ZodArbOptions>>();
/** One options object per setting, so zodArb's cache (keyed on it) is shared by every call. */
function optsFor(o: LayoutArbOptions): ZodArbOptions {
  const keys = o.keysPerObject ?? 3;
  let byKeys = zodOpts.get(o.text);
  if (!byKeys) zodOpts.set(o.text, (byKeys = new Map()));
  let opts = byKeys.get(keys);
  if (!opts) {
    opts = { keysPerObject: keys, key: placeholderKeys, ...(o.text ? { text: o.text } : {}) };
    byKeys.set(keys, opts);
  }
  return opts;
}

/** `id` and `children` are filled in by the tree builder. */
function placeholderKeys(key: string): fc.Arbitrary<unknown> | undefined {
  if (key === "id") return fc.constant("pending0");
  if (key === "children") return fc.constant([]);
  return undefined;
}

const nodeArbs = new WeakMap<ZodArbOptions, Map<string, fc.Arbitrary<LayoutNode>>>();

/**
 * One element of `type` without children (`children: []` for a parent), its id `pending0`: props
 * from the schema, or the registry's defaults; any of the shared fields (styles, states, devices,
 * classes, bindings, audience…).
 */
export function nodeArb(
  type: ElementType,
  options: LayoutArbOptions = {},
): fc.Arbitrary<LayoutNode> {
  const opts = optsFor(options);
  let byType = nodeArbs.get(opts);
  if (!byType) nodeArbs.set(opts, (byType = new Map()));
  const cached = byType.get(type);
  if (cached) return cached;
  const schema = schemaOf.get(type) as z.ZodType;
  const defaults = (ELEMENTS[type].defaults() as { props: unknown }).props;
  const props = shapeOf(type)["props"] as z.ZodType;
  const arb = fc
    .tuple(
      zodArb(schema, opts) as fc.Arbitrary<LayoutNode>,
      fc.oneof(fc.constant(structuredClone(defaults)), zodArb(props, opts)),
      fc.option(bindingsArb(type), { freq: 3 }),
    )
    // oxlint-disable-next-line no-map-spread -- a fast-check map: a generated value must not be mutated
    .map(([node, p, bind]) => {
      const out = { ...node, props: structuredClone(p) } as LayoutNode;
      if (bind && Object.keys(bind).length > 0) out.bind = bind;
      return out;
    })
    // Some props depend on shared fields (an Icon that is a link needs a title).
    .filter((node) => schema.safeParse(node).success);
  byType.set(type, arb);
  return arb;
}

/**
 * Form fields and steps are rare among ~70 types; inside a form they weigh this much more, so all
 * are reached. Parents weigh twice a leaf above the last level, so trees are not mostly one leaf.
 */
const FIELD_WEIGHT = 4;

const bindingArb = fc.oneof(
  fc.record({
    source: fc.constant("post" as const),
    key: fc.constantFrom(...POST_BIND_KEYS.map((k) => k.key)),
  }),
  zodArb(Binding) as fc.Arbitrary<Binding>,
);

/** Bindings on the props `type` may bind (`BINDABLE_FIELDS`); empty for other types. */
export function bindingsArb(type: string): fc.Arbitrary<Record<string, Binding>> {
  const keys = bindableFields(type).map((f) => f.key);
  return fc
    .subarray(keys)
    .chain((ks) => fc.tuple(...ks.map((k) => bindingArb.map((b) => [k, b] as const))))
    .map((pairs) => Object.fromEntries(pairs));
}
const weightOf = (type: ElementType, childDepth: number, maxDepth: number, inForm: boolean) =>
  (inForm && (isFormFieldType(type) || type === "form-step") ? FIELD_WEIGHT : 1) *
  (holdsChildren(type) && childDepth < maxDepth ? 2 : 1);

function treeArb(options: LayoutArbOptions): fc.Arbitrary<LayoutNode> {
  const maxDepth = Math.min(options.maxDepth ?? 5, MAX_DEPTH);
  const maxChildren = options.maxChildren ?? 4;
  const memo = new Map<string, fc.Arbitrary<LayoutNode>>();
  // A node of `type` at `depth` with its subtree; `inForm` is whether it sits in a form.
  const subtree = (type: ElementType, depth: number, inForm: boolean): fc.Arbitrary<LayoutNode> => {
    const key = `${type}|${depth}|${inForm}`;
    const hit = memo.get(key);
    if (hit) return hit;
    const node = nodeArb(type, options);
    let arb = node;
    if (holdsChildren(type) && depth < maxDepth) {
      const childInForm = inForm || type === "form";
      const types = allowedChildTypes(type, childInForm);
      const child = fc.oneof(
        ...types.map((t) => ({
          arbitrary: subtree(t, depth + 1, childInForm),
          weight: weightOf(t, depth + 1, maxDepth, childInForm),
        })),
      );
      arb = fc
        .tuple(node, fc.array(child, { maxLength: maxChildren }))
        // oxlint-disable-next-line no-map-spread -- a fast-check map: a generated value must not be mutated
        .map(([n, children]) => ({ ...n, children }) as LayoutNode);
    }
    memo.set(key, arb);
    return arb;
  };
  return subtree("container", 1, false);
}

/** Gives every node a unique id and drops repeated CSS ids (both must be unique on a page). */
function finishLayout(root: LayoutNode): Layout {
  let next = 0;
  const htmlIds = new Set<string>();
  const copy = structuredClone(root);
  forEachNode(copy, (node) => {
    node.id = `n${String(next++).padStart(7, "0")}`;
    if (node.htmlId !== undefined) {
      if (htmlIds.has(node.htmlId)) delete node.htmlId;
      else htmlIds.add(node.htmlId);
    }
  });
  return { schemaVersion: LAYOUT_SCHEMA_VERSION, root: copy as Layout["root"] };
}

/** A valid layout: any registered element, nested as the editor allows. */
export function layoutArb(options: LayoutArbOptions = {}): fc.Arbitrary<Layout> {
  // Big settings (deep, wide, full styles) can pass the page's byte and element limits.
  return treeArb(options)
    .map(finishLayout)
    .filter((layout) => {
      let nodes = 0;
      eachNode(layout, () => nodes++);
      return nodes <= MAX_NODES && byteLength(layout) <= MAX_LAYOUT_BYTES;
    });
}

/** Calls `visit` with every node of a layout, root first. */
export const eachNode = (layout: Layout, visit: (node: LayoutNode) => void): void =>
  forEachNode(layout.root, visit);

/** A parent and a child the editor refuses to put together, with its reason (W-225 rules). */
type RefusedPair = { parent: ElementType; child: ElementType; reason: string };

/**
 * Every refused pair whose parent may sit in the root, from `parentChildRefusal` itself. A form
 * parent puts its child in a form (a form in a form). The root itself is a parent too.
 */
export const REFUSED_PAIRS: readonly RefusedPair[] = [
  "container" as ElementType,
  ...allowedChildTypes("container", false),
]
  .filter(holdsChildren)
  .flatMap((parent) =>
    ELEMENT_TYPES.flatMap((child) => {
      const reason = parentChildRefusal(stub(parent), stub(child), parent === "form");
      return reason ? [{ parent, child, reason }] : [];
    }),
  );

/** Each distinct reason once, so every rule is reached as often as any other. */
const REFUSAL_REASONS = [...new Set(REFUSED_PAIRS.map((p) => p.reason))];

/** The ways `invalidLayoutArb` breaks a valid layout, and what must catch each. */
export const LAYOUT_MUTATIONS = {
  /** A refused parent/child pair: `validateLayout` keeps it, `nestingIssues` reports it. */
  nesting: "nesting",
  "duplicate-id": "duplicate_id",
  "duplicate-html-id": "duplicate_html_id",
  "bad-id": "invalid_format",
  "bad-prop": "invalid_type",
  "too-deep": "too_deep",
  "newer-version": "newer-version",
} as const;
export type LayoutMutation = keyof typeof LAYOUT_MUTATIONS;

export type InvalidLayout = {
  layout: Layout;
  mutation: LayoutMutation;
  /** The issue code that must be reported (by `nestingIssues` for `nesting`). */
  code: string;
  /** For `nesting`: the refusal reason the issue message must start with. */
  reason?: string;
};

const appendToRoot = (layout: Layout, node: LayoutNode): Layout => {
  layout.root.children = [...layout.root.children, node];
  return layout;
};

const heading = (id: string): LayoutNode => ({
  id,
  type: "heading",
  props: { text: "x", level: 2 },
});

/**
 * A valid layout broken in one controlled way (see LAYOUT_MUTATIONS). `only` limits it to some
 * mutations: cheaper than `.filter`, which builds and throws away every other case.
 */
export function invalidLayoutArb(
  options: LayoutArbOptions = {},
  only?: readonly LayoutMutation[],
): fc.Arbitrary<InvalidLayout> {
  // fast-check reuses generated values while shrinking: every mapper below changes a copy.
  const base = layoutArb(options).map((layout) =>
    appendToRoot(structuredClone(layout), heading("extra001")),
  );
  const done =
    (mutation: LayoutMutation, extra: Partial<InvalidLayout> = {}) =>
    (layout: Layout) =>
      ({ layout, mutation, code: LAYOUT_MUTATIONS[mutation], ...extra }) as InvalidLayout;
  const nesting = fc
    .tuple(base, fc.constantFrom(...REFUSAL_REASONS))
    .chain(([layout, reason]) =>
      fc.tuple(
        fc.constant(layout),
        fc.constantFrom(...REFUSED_PAIRS.filter((p) => p.reason === reason)),
      ),
    )
    .chain(([layout, pair]) =>
      fc.tuple(
        fc.constant(layout),
        fc.constant(pair),
        nodeArb(pair.parent, options),
        nodeArb(pair.child, options),
      ),
    )
    .map(([layout, pair, p, c]) => {
      // Unique CSS ids, so the refused pair is the layout's only problem.
      const { htmlId: _c, ...childFields } = c;
      const { htmlId: _p, ...parentFields } = p;
      const child = { ...structuredClone(childFields), id: "badchild" } as LayoutNode;
      const copy = structuredClone(layout);
      if (pair.parent === "container" && p.type === "container") {
        return done("nesting", { reason: pair.reason })(appendToRoot(copy, child));
      }
      const parent = {
        ...structuredClone(parentFields),
        id: "badparent",
        children: [child],
      } as LayoutNode;
      return done("nesting", { reason: pair.reason })(appendToRoot(copy, parent));
    });
  const cases: Record<
    LayoutMutation,
    fc.Arbitrary<InvalidLayout> | fc.WeightedArbitrary<InvalidLayout>
  > = {
    // 24 refusal reasons against one case for each other mutation.
    nesting: { arbitrary: nesting, weight: 6 },
    "duplicate-id": base.map((orig) => {
      const l = structuredClone(orig);
      (l.root.children.at(-1) as LayoutNode).id = l.root.id;
      return done("duplicate-id")(l);
    }),
    "duplicate-html-id": base.map((orig) => {
      const l = structuredClone(orig);
      l.root.htmlId = "dup";
      (l.root.children.at(-1) as LayoutNode).htmlId = "dup";
      return done("duplicate-html-id")(l);
    }),
    "bad-id": fc
      .tuple(base, fc.constantFrom("x", "a b c d", "<img>", "", "x".repeat(25)))
      .map(([orig, id]) => {
        const l = structuredClone(orig);
        (l.root.children.at(-1) as LayoutNode).id = id;
        return done("bad-id")(l);
      }),
    "bad-prop": fc
      .tuple(base, fc.constantFrom<unknown>("2", null, {}, [], true))
      .map(([orig, level]) => {
        const l = structuredClone(orig);
        (l.root.children.at(-1) as { props: Record<string, unknown> }).props["level"] = level;
        return done("bad-prop")(l);
      }),
    "too-deep": base.map((orig) => {
      const l = structuredClone(orig);
      let node: LayoutNode = heading("deepleaf");
      for (let d = MAX_DEPTH; d >= 2; d--)
        node = { id: `deep${d}xx`, type: "container", props: {}, children: [node] } as LayoutNode;
      return done("too-deep")(appendToRoot(l, node));
    }),
    "newer-version": base.map((l) =>
      done("newer-version")({
        ...l,
        schemaVersion: LAYOUT_SCHEMA_VERSION + 1,
      } as unknown as Layout),
    ),
  };
  return fc.oneof(...(only ?? (Object.keys(cases) as LayoutMutation[])).map((m) => cases[m]));
}

import { describe, expect, test } from "bun:test";
import * as fc from "fast-check";
import { fcParams } from "../../test/arbitraries/fc.ts";
import { layoutArb } from "../../test/arbitraries/layout.ts";
import {
  editAt,
  editLayoutArb,
  fullParentArb,
  expectAdd,
  expectMove,
  freshIn,
  holdsKids,
  idsOf,
  judged,
  kidsOf,
  locateIn,
  newNodeArb,
  newProblems,
  nodesOf,
  relabel,
  repeatingRandom,
  shapeOf,
  treeProblems,
  without,
  type Expected,
} from "../../test/arbitraries/tree.ts";
import {
  addNode,
  addNodeNear,
  addSectionNear,
  createVariantB,
  CSS_ID_KEPT,
  duplicateNode,
  endAbTest,
  firstChild,
  insertionPoint,
  layoutFromPageTemplate,
  moveDown,
  moveIn,
  moveNode,
  moveOut,
  moveUp,
  nextInOrder,
  parentOf,
  previousInOrder,
  REASONS,
  selectionAfterDelete,
  subtreeSize,
  WRAP_TYPES,
  wrapInThemeSection,
  wrapNode,
  type Added,
  type Arranged,
  type Refusal,
} from "./arrange.ts";
import { ELEMENTS } from "./elements/index.ts";
import type { Layout, LayoutNode } from "./schema/layout.ts";
import { findNode, indexLayout, insertNode, removeNode } from "./tree-ops.ts";
import { validateLayout } from "./validate.ts";

/**
 * W-1161: every tree edit of `arrange.ts` and `tree-ops.ts` against the reference model in
 * `test/arbitraries/tree.ts`: an edit is allowed exactly when it breaks no new rule, then gives
 * exactly the naive edit; a refusal names a rule the edit would break and changes nothing.
 */

const KINDS = [
  "move",
  "add",
  "duplicate",
  "wrap",
  "theme-section",
  "up",
  "down",
  "out",
  "in",
  "add-near",
  "add-section",
  "variant",
  "end-test",
  "remove",
  "reorder",
  "move-ruled",
  "add-sibling",
  "add-form",
] as const;

/** Types the nesting rules name, which plain random moves rarely pick. */
const RULED = new Set([
  "form",
  "search-form",
  "form-step",
  "text-input",
  "textarea",
  "select",
  "checkbox",
  "radio",
  "submit",
  "tab-panel",
  "accordion-item",
  "menu-item",
  "social-link",
  "gallery-image",
  "carousel-slide",
  "price-list-item",
  "share-link",
  "hotspot",
  "loop-empty",
]);

const opArb = fc.record({
  kind: fc.constantFrom(...KINDS),
  a: fc.nat(),
  b: fc.nat(),
  index: fc.integer({ min: -1, max: 8 }),
  /** 0: the edit names an element that isn't on the page. */
  gone: fc.integer({ min: 0, max: 24 }),
  /** Whether the target is any element (else one that holds children). */
  anyTarget: fc.integer({ min: 0, max: 4 }),
  wrap: fc.constantFrom(...WRAP_TYPES),
});
type Op = typeof opArb extends fc.Arbitrary<infer T> ? T : never;

const GONE = "gone0000";

/** The code's answer must be the model's: same layout, or a refusal for a reason the model gives. */
function agree(result: Arranged | Added | Refusal, want: Expected, before: Layout): void {
  if (!want.ok) {
    expect(result.ok ? "allowed" : result.reason).toBeOneOf([...want.reasons]);
    return;
  }
  expect(result.ok ? "allowed" : `refused: ${result.reason}`).toBe("allowed");
  if (!result.ok) return;
  expect(result.layout).toEqual(want.layout);
  if (want.noop) expect(result.layout === before).toBe(true);
}

const hasHtmlId = (node: LayoutNode): boolean =>
  Boolean(node.htmlId) || kidsOf(node).some(hasHtmlId);
const hasVariant = (node: LayoutNode): boolean =>
  Boolean(node.variant) || kidsOf(node).some(hasVariant);

/** The model of a copy put right after `id` (Duplicate, A/B arm B). */
function expectCopy(layout: Layout, id: string): Expected {
  const at = locateIn(layout, id);
  if (!at) return { ok: false, reasons: [REASONS.missing] };
  if (!at.parent) return { ok: false, reasons: [REASONS.rootCopy] };
  const copy = relabel(at.node, "copyx");
  const parentId = at.parent.id;
  return judged(
    layout,
    editAt(layout, parentId, (p) => {
      const kids = [...(p.children ?? [])];
      kids.splice(at.index + 1, 0, copy);
      return { ...p, children: kids };
    }),
    copy.id,
  );
}

/** The copy the code inserted after `id`, checked against the original; returns it. */
function checkCopy(before: Layout, after: Layout, id: string): LayoutNode {
  const at = locateIn(before, id);
  const parent = locateIn(after, at?.parent?.id ?? "")?.node;
  const copy = parent ? kidsOf(parent)[(at?.index ?? 0) + 1] : undefined;
  if (!at || !copy) throw new Error("copy not found after the original");
  expect(freshIn(copy, idsOf(before))).toBe(true);
  expect(shapeOf(copy)).toEqual(shapeOf(at.node));
  expect(hasHtmlId(copy)).toBe(false);
  expect(without(after, copy.id)).toEqual(before);
  return copy;
}

/** The model of `id` put in a new box `shell` at the same place. */
function expectWrap(layout: Layout, id: string, shell: LayoutNode): Expected {
  const at = locateIn(layout, id);
  if (!at) return { ok: false, reasons: [REASONS.missing] };
  if (!at.parent) return { ok: false, reasons: [REASONS.rootFixed] };
  return judged(
    layout,
    editAt(
      layout,
      id,
      (node) =>
        ({
          ...shell,
          children: [node],
        }) as LayoutNode,
    ),
    shell.id,
  );
}

function checkWrap(before: Layout, result: Arranged, id: string, shell: LayoutNode): Layout {
  const want = expectWrap(before, id, shell);
  if (!want.ok || !result.ok) {
    agree(result, want, before);
    return result.ok ? result.layout : before;
  }
  const wrapper = locateIn(result.layout, result.selected)?.node;
  if (!wrapper) throw new Error("the new box isn't selected");
  expect(freshIn({ ...wrapper, children: [] } as LayoutNode, idsOf(before))).toBe(true);
  // The box the code made, renamed to the model's id, must be the model's whole page.
  const renamed = editAt(result.layout, wrapper.id, (w) => ({ ...w, id: shell.id }));
  expect(renamed).toEqual(want.layout);
  return result.layout;
}

/** Where the model puts a click-to-add element (W-018). */
function expectInsertionPoint(layout: Layout, selected: string | null) {
  const at = selected ? locateIn(layout, selected) : undefined;
  if (at && holdsKids(at.node)) return { parentId: at.node.id, index: kidsOf(at.node).length };
  if (at?.parent) return { parentId: at.parent.id, index: at.index + 1 };
  return { parentId: layout.root.id, index: layout.root.children.length };
}

/** Add near the selection, else right after the nearest ancestor that takes it (W-175). */
function expectAddNear(layout: Layout, node: LayoutNode, selected: string | null) {
  const first = expectInsertionPoint(layout, selected);
  const tried = expectAdd(layout, node, first.parentId, first.index);
  if (tried.ok) return { want: tried, parentId: first.parentId };
  for (let at = locateIn(layout, first.parentId); at?.parent; at = locateIn(layout, at.parent.id)) {
    const next = expectAdd(layout, node, at.parent.id, at.index + 1);
    if (next.ok) {
      return { want: next, parentId: at.parent.id, after: at.node.id, refused: tried.reasons };
    }
  }
  return { want: tried };
}

function checkAddNear(
  result: Added | Refusal,
  model: ReturnType<typeof expectAddNear>,
  before: Layout,
  node: LayoutNode,
) {
  agree(result, model.want, before);
  if (!result.ok) return before;
  expect(result.selected).toBe(node.id);
  expect(result.parentId).toBe(model.parentId as string);
  expect(result.fallback?.after).toBe(model.after as string);
  if (model.refused) expect(model.refused).toContain(result.fallback?.refused ?? "none");
  return result.layout;
}

/** Moves by keyboard: the place each key means, then the move model. */
function expectKeyMove(layout: Layout, id: string, key: "up" | "down" | "out" | "in"): Expected {
  const at = locateIn(layout, id);
  if (!at) return { ok: false, reasons: [REASONS.missing] };
  if (!at.parent) return { ok: false, reasons: [REASONS.rootFixed] };
  const siblings = kidsOf(at.parent);
  if (key === "up") {
    if (at.index === 0) return { ok: false, reasons: [REASONS.first] };
    return expectMove(layout, id, at.parent.id, at.index - 1);
  }
  if (key === "down") {
    if (at.index === siblings.length - 1) return { ok: false, reasons: [REASONS.last] };
    return expectMove(layout, id, at.parent.id, at.index + 2);
  }
  if (key === "out") {
    const outer = locateIn(layout, at.parent.id);
    if (!outer?.parent) return { ok: false, reasons: [REASONS.top] };
    return expectMove(layout, id, outer.parent.id, outer.index + 1);
  }
  const above = siblings[at.index - 1];
  if (!above || !holdsKids(above)) return { ok: false, reasons: [REASONS.noContainerAbove] };
  return expectMove(layout, id, above.id, kidsOf(above).length);
}

const KEY_MOVES = { up: moveUp, down: moveDown, out: moveOut, in: moveIn } as const;

const testNames = (layout: Layout): Set<string> => {
  const names = new Set<string>();
  for (const node of nodesOf(layout)) if (node.variant?.test) names.add(node.variant.test);
  return names;
};

/** Read-only questions about `id`, against the model. */
function checkQueries(layout: Layout, id: string): void {
  const at = locateIn(layout, id);
  const order = idsOf(layout);
  const i = order.indexOf(id);
  expect(findNode(layout, id) === at?.node).toBe(true);
  const index = indexLayout(layout);
  expect(index.byId.get(id) === at?.node).toBe(true);
  expect(index.parentOf.get(id)).toBe(at?.parent?.id as string);
  expect(parentOf(layout, id)).toBe(at?.parent?.id as string);
  expect(nextInOrder(layout, id)).toBe(i === -1 ? layout.root.id : (order[i + 1] ?? id));
  expect(previousInOrder(layout, id)).toBe(i === -1 ? layout.root.id : (order[i - 1] ?? id));
  expect(firstChild(layout, id)).toBe(
    (at && holdsKids(at.node) ? kidsOf(at.node)[0]?.id : undefined) as string,
  );
  expect(subtreeSize(layout, id)).toBe(at ? idsOf(at.node).length : 0);
  expect(insertionPoint(layout, id)).toEqual(expectInsertionPoint(layout, id));
  const siblings = at?.parent ? kidsOf(at.parent) : [];
  expect(selectionAfterDelete(layout, id)).toBe(
    at?.parent
      ? (siblings[at.index + 1] ?? siblings[at.index - 1] ?? at.parent).id
      : (null as unknown as string),
  );
}

/** Applies `op` with the code and checks it against the model; returns the next layout. */
function step(layout: Layout, op: Op, nodes: LayoutNode[], n: number, seed: number): Layout {
  const ids = idsOf(layout);
  const all = nodesOf(layout);
  const holders = all.filter(holdsKids).map((x) => x.id);
  const id = op.gone === 0 ? GONE : (ids[op.a % ids.length] as string);
  const target =
    op.gone === 1
      ? GONE
      : ((op.anyTarget === 0 ? ids[op.b % ids.length] : holders[op.b % holders.length]) ?? GONE);
  // Boxes inside a form, where the form rules bite.
  const inForm = all
    .filter((x) => x.type === "form")
    .flatMap((f) =>
      nodesOf({ root: f } as Layout)
        .filter(holdsKids)
        .map((x) => x.id),
    );
  const fresh = () => relabel(nodes[op.a % nodes.length] as LayoutNode, `s${n}x`);
  const random = repeatingRandom(seed + n);
  const before = JSON.stringify(layout);
  let next = layout;
  switch (op.kind) {
    case "move":
    case "reorder":
    case "move-ruled": {
      let from = id;
      let into = target;
      if (op.kind === "reorder") into = locateIn(layout, id)?.parent?.id ?? target;
      if (op.kind === "move-ruled") {
        const forms = all.filter((x) => x.type === "form" || x.type === "search-form");
        const ruled =
          op.index % 2 === 0 && forms.length > 0
            ? forms
            : all.filter((x) => RULED.has(x.type) || kidsOf(x).some((k) => RULED.has(k.type)));
        from = ruled[op.a % Math.max(1, ruled.length)]?.id ?? id;
        if (op.b % 2 === 0 && inForm.length > 0) into = inForm[op.b % inForm.length] as string;
      }
      const result = moveNode(layout, from, into, op.index);
      agree(result, expectMove(layout, from, into, op.index), layout);
      if (result.ok) expect(result.selected).toBe(from);
      next = result.ok ? result.layout : layout;
      break;
    }
    case "add":
    case "add-sibling":
    case "add-form": {
      let node = fresh();
      let into = target;
      if (op.kind === "add-form") {
        // A new form or Search form, often into a box of another form (W-034, W-1073).
        const type = op.a % 2 === 0 ? "form" : "search-form";
        node = { ...ELEMENTS[type].defaults(), id: `s${n}xform`, type } as LayoutNode;
        if (inForm.length > 0 && op.b % 4 !== 0) into = inForm[op.b % inForm.length] as string;
      }
      if (op.kind === "add" && op.b % 3 === 0 && inForm.length > 0) {
        into = inForm[op.b % inForm.length] as string;
      }
      if (op.kind === "add-sibling") {
        // Another of the same element where it is, often in the fullest list: fills a capped
        // list to (and past) its cap.
        const fullest = all.reduce((a, b) => (kidsOf(b).length > kidsOf(a).length ? b : a));
        const kids = kidsOf(fullest);
        const pick = op.b % 2 === 0 ? (kids[op.a % kids.length]?.id ?? id) : id;
        const at = locateIn(layout, pick);
        node = relabel(at?.node ?? node, `s${n}x`);
        into = at?.parent?.id ?? target;
      }
      const result = addNode(layout, node, { parentId: into, index: op.index });
      agree(result, expectAdd(layout, node, into, op.index), layout);
      next = result.ok ? result.layout : layout;
      break;
    }
    case "duplicate":
    case "variant": {
      const result =
        op.kind === "duplicate"
          ? duplicateNode(layout, id, random)
          : createVariantB(layout, id, random);
      const node = locateIn(layout, id)?.node;
      let want = expectCopy(layout, id);
      if (op.kind === "variant" && node?.variant) {
        want = { ok: false, reasons: ["This element is already in an A/B test."] };
      } else if (op.kind === "variant" && node?.type === "loop-empty") {
        want = { ok: false, reasons: [REASONS.rootCopy] };
      }
      if (!want.ok || !result.ok) {
        agree(result, want, layout);
        break;
      }
      const marked =
        op.kind === "variant"
          ? editAt(layout, id, (x) => ({
              ...x,
              variant: (locateIn(result.layout, id)?.node ?? x).variant,
            }))
          : layout;
      const copy = checkCopy(marked, result.layout, id);
      expect(result.selected).toBe(copy.id);
      if (op.kind === "duplicate") {
        expect(hasVariant(copy)).toBe(false);
        expect(result.note).toBe(
          (hasHtmlId(node as LayoutNode) ? CSS_ID_KEPT : undefined) as string,
        );
      } else {
        const arm = locateIn(result.layout, id)?.node.variant;
        expect(arm?.arm).toBe("a");
        expect(testNames(layout).has(arm?.test ?? "")).toBe(false);
        expect(copy.variant).toEqual({ test: arm?.test as string, arm: "b" });
      }
      next = result.layout;
      break;
    }
    case "wrap": {
      const shell = {
        id: "wrapx0",
        type: op.wrap,
        props: op.wrap === "grid" ? { columns: 2 } : {},
      } as LayoutNode;
      next = checkWrap(layout, wrapNode(layout, id, op.wrap, random), id, shell);
      break;
    }
    case "theme-section": {
      const shell = { id: "wrapx0", type: "part-ref", props: { partId: "part1" } } as LayoutNode;
      next = checkWrap(layout, wrapInThemeSection(layout, id, "part1", random), id, shell);
      break;
    }
    case "up":
    case "down":
    case "out":
    case "in": {
      const result = KEY_MOVES[op.kind](layout, id);
      agree(result, expectKeyMove(layout, id, op.kind), layout);
      next = result.ok ? result.layout : layout;
      break;
    }
    case "add-near":
    case "add-section": {
      const node = fresh();
      const selected = op.b % 5 === 0 ? null : id;
      let model = expectAddNear(layout, node, selected);
      if (op.kind === "add-section") {
        let outer: ReturnType<typeof locateIn>;
        for (let at = selected ? locateIn(layout, selected) : undefined; at;) {
          if (at.node.type === "layout-section") outer = at;
          at = at.parent ? locateIn(layout, at.parent.id) : undefined;
        }
        if (outer?.parent) {
          const after = expectAdd(layout, node, outer.parent.id, outer.index + 1);
          if (after.ok) model = { want: after, parentId: outer.parent.id };
        }
      }
      const result = (op.kind === "add-near" ? addNodeNear : addSectionNear)(
        layout,
        node,
        selected,
      );
      next = checkAddNear(result, model, layout, node);
      break;
    }
    case "end-test": {
      const marked = all.filter((x) => x.variant).map((x) => x.id);
      const keep = marked.length > 0 ? (marked[op.a % marked.length] as string) : id;
      const kept = locateIn(layout, keep)?.node;
      const result = endAbTest(layout, keep);
      if (!kept?.variant) {
        agree(result, { ok: false, reasons: [REASONS.missing] }, layout);
        break;
      }
      const name = kept.variant.test;
      const others: string[] = [];
      const walk = (node: LayoutNode): void => {
        if (node.id !== keep && node.variant?.test === name) others.push(node.id);
        else kidsOf(node).forEach(walk);
      };
      walk(layout.root);
      let want = editAt(layout, keep, ({ variant: _v, ...rest }) => rest as LayoutNode);
      // The root is never removed (only a hand-made page has a root in an A/B test).
      for (const other of others) if (other !== layout.root.id) want = without(want, other);
      agree(result, { ok: true, layout: want }, layout);
      if (result.ok) expect(result.selected).toBe(keep);
      next = result.ok ? result.layout : layout;
      break;
    }
    case "remove": {
      const at = locateIn(layout, id);
      const result = removeNode(layout, id);
      if (!at?.parent) {
        expect(result.layout === layout).toBe(true);
        expect(result.removed).toBeUndefined();
        break;
      }
      expect(result.layout).toEqual(without(layout, id));
      expect(result.removed).toEqual({ node: at.node, parentId: at.parent.id, index: at.index });
      // The Restore toast puts it back exactly (D-025).
      expect(insertNode(result.layout, at.parent.id, at.index, at.node)).toEqual(layout);
      next = result.layout;
      break;
    }
  }
  // A refused or read-only edit never changes the layout it was given.
  expect(JSON.stringify(layout)).toBe(before);
  checkQueries(next, op.gone === 2 ? GONE : (idsOf(next)[op.b % idsOf(next).length] as string));
  return next;
}

const editsArb = fc.tuple(
  editLayoutArb,
  fc.array(opArb, { minLength: 1, maxLength: 6 }),
  fc.array(newNodeArb, { minLength: 1, maxLength: 3 }),
  fc.nat(),
);

describe("tree edits against the reference model (W-1161)", () => {
  test("generated pages break no tree rule the save checks", async () => {
    await fc.assert(
      fc.asyncProperty(layoutArb(), (layout) => {
        expect(treeProblems(layout).filter((p) => !p.editOnly)).toEqual([]);
      }),
      fcParams(),
    );
  });

  test("every edit is the model's edit or a refusal for a rule it would break", async () => {
    await fc.assert(
      fc.asyncProperty(editsArb, ([start, ops, nodes, seed]) => {
        let layout = start;
        for (const [n, op] of ops.entries()) layout = step(layout, op, nodes, n, seed);
        // The result is still a page the server takes.
        const checked = validateLayout(layout);
        expect(checked.ok ? [] : checked.issues).toEqual([]);
        // Edit-only rules hold for the element placed, not for what an added subtree brings.
        expect(newProblems(start, layout).filter((p) => !p.editOnly)).toEqual([]);
      }),
      fcParams(),
    );
  });

  test("a full list takes no new item by add, duplicate or paste, and still reorders", async () => {
    await fc.assert(
      fc.asyncProperty(
        fullParentArb,
        fc.nat(),
        fc.integer({ min: 0, max: 13 }),
        (layout, pick, index) => {
          const list = layout.root.children.at(-1) as LayoutNode;
          const item = kidsOf(list)[pick % kidsOf(list).length] as LayoutNode;
          const copy = relabel(item, "newitem");
          agree(
            addNode(layout, copy, { parentId: list.id, index }),
            expectAdd(layout, copy, list.id, index),
            layout,
          );
          const dup = duplicateNode(layout, item.id, repeatingRandom(pick));
          const want = expectCopy(layout, item.id);
          expect(dup.ok ? "allowed" : dup.reason).toBe(
            want.ok ? "allowed" : dup.ok ? "-" : dup.reason,
          );
          if (!want.ok && !dup.ok) expect(want.reasons).toContain(dup.reason);
          agree(
            moveNode(layout, item.id, list.id, index),
            expectMove(layout, item.id, list.id, index),
            layout,
          );
        },
      ),
      fcParams(),
    );
  });

  test("a page template copy has the template's shape and only fresh ids (W-098)", async () => {
    await fc.assert(
      fc.asyncProperty(layoutArb(), fc.nat(), (source, seed) => {
        const before = JSON.stringify(source);
        const page = layoutFromPageTemplate(source, repeatingRandom(seed));
        const strip = (node: LayoutNode): unknown => {
          const { id: _id, children, ...rest } = node as LayoutNode & { children?: LayoutNode[] };
          return children ? { ...rest, children: children.map(strip) } : rest;
        };
        expect(strip(page.root)).toEqual(strip(source.root));
        expect(freshIn(page.root, idsOf(source))).toBe(true);
        expect(JSON.stringify(source)).toBe(before);
      }),
      fcParams(),
    );
  });
});

describe("defects the model found (W-1161)", () => {
  const page = (...children: unknown[]) =>
    ({
      schemaVersion: 18,
      root: { id: "pagexx", type: "container", props: {}, children },
    }) as unknown as Layout;
  const field = { id: "fieldx", type: "text-input", props: { label: "Name", name: "name" } };

  test("a box holding form fields can't be dragged out of its form", () => {
    const box = { id: "boxxxx", type: "div-block", props: {}, children: [field] };
    const layout = page({ id: "formxx", type: "form", props: { formId: "" }, children: [box] });
    const result = moveNode(layout, "boxxxx", "pagexx", 1);
    expect(result.ok ? "allowed" : result.reason).toBe(REASONS.fieldOutsideForm);
    // Nor added (pasted) outside one; a form with its fields still is.
    expect(addNode(layout, relabel(box, "copy"), { parentId: "pagexx", index: 0 }).ok).toBe(false);
    const form = {
      id: "form2x",
      type: "form",
      props: { formId: "" },
      children: [relabel(box, "b")],
    };
    expect(addNode(layout, form as LayoutNode, { parentId: "pagexx", index: 0 }).ok).toBe(true);
  });

  test("Duplicate and a new A/B arm respect the caps of a full Price list or Gallery", () => {
    const items = Array.from({ length: 50 }, (_, i) => ({
      id: `item${i}x`,
      type: "price-list-item",
      props: { title: "Item", price: "$10" },
    }));
    const layout = page({ id: "listxx", type: "price-list", props: {}, children: items });
    const copied = duplicateNode(layout, "item0x");
    expect(copied.ok ? "allowed" : copied.reason).toBe(REASONS.tooManyPriceItems);
    const arm = createVariantB(layout, "item0x");
    expect(arm.ok ? "allowed" : arm.reason).toBe(REASONS.tooManyPriceItems);
  });
});

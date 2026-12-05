import {
  MAX_CAROUSEL_SLIDES,
  MAX_DEPTH,
  MAX_GALLERY_IMAGES,
  MAX_NODES,
  MAX_HOTSPOTS,
  MAX_PRICE_ITEMS,
  MAX_SHARE_LINKS,
  MAX_SOCIAL_LINKS,
  MAX_TABS,
} from "./limits.ts";
import {
  isContainerNode,
  isFormFieldType,
  isFormNode,
  isLayoutParentNode,
  LAYOUT_SCHEMA_VERSION,
  type ContainerNode,
  type FormNode,
  type LoopNode,
  type Layout,
  type LayoutNode,
} from "./schema/layout.ts";
import { canHoldChild } from "./extensions/slot-rules.ts";
import {
  canParent,
  findNode,
  insertNode,
  newNodeId,
  nodeChildren,
  removeNode,
  someNode,
  starterLayout,
  updateNode,
} from "./tree-ops.ts";

/** A refused operation, with the reason shown or announced to the user (R-003). */
export type Refusal = { ok: false; reason: string };
/** `note`, when set, is announced after the change (W-133: a CSS id left on the original). */
export type Arranged = { ok: true; layout: Layout; selected: string; note?: string } | Refusal;
export type Allowed = { ok: true } | Refusal;

/** What is being dropped: an element already on the page, or a new one from the Add panel. */
export type DragSource = { kind: "existing"; id: string } | { kind: "new"; node: LayoutNode };

export type Place = { parentId: string; index: number };

type ArrangeParent = Extract<LayoutNode, { children: LayoutNode[] }>;

type Located = {
  node: LayoutNode;
  parent?: ArrangeParent;
  index: number;
  depth: number;
};

export const REASONS = {
  intoItself: "A container can't go inside itself.",
  notContainer: "Only layout containers, forms, and loops can hold other elements.",
  slotRefused: "That element can't go here.",
  rootFixed: "The page's outer container can't be moved.",
  rootCopy: "The page's outer container can't be duplicated.",
  missing: "That element is no longer on the page.",
  tooDeep: `Elements can be nested at most ${MAX_DEPTH} levels deep.`,
  tooMany: `A page can have at most ${MAX_NODES} elements.`,
  tooManyTabs: `Tabs can show up to ${MAX_TABS} tabs.`,
  first: "It's already first in its container.",
  last: "It's already last in its container.",
  top: "It's already at the top level.",
  noContainerAbove: "There's no container just above it to move into.",
  nestedForm: "A form can't go inside another form.",
  searchInForm: "A Search form can't go inside a form.",
  fieldOutsideForm: "Form fields must be placed inside a form.",
  stepOutsideForm: "Form steps can only go directly inside a form.",
  formIntoField: "A form can only go inside a layout container.",
  tabOutsideTabs: "Tab panels can only go inside Tabs.",
  onlyTabPanels: "Tabs can only hold tab panels.",
  itemOutsideAccordion: "Accordion items can only go inside an Accordion.",
  onlyAccordionItems: "An accordion can only hold accordion items.",
  itemOutsideMenu: "Menu items can only go inside a Menu.",
  onlyMenuItems: "A menu can only hold menu items.",
  linkOutsideSocial: "Social links can only go inside Social icons.",
  onlySocialLinks: "Social icons can only hold social links.",
  tooManySocialLinks: `Social icons can hold up to ${MAX_SOCIAL_LINKS} links.`,
  imageOutsideGallery: "Gallery images can only go inside a Gallery.",
  onlyGalleryImages: "A gallery can only hold gallery images.",
  tooManyGalleryImages: `A gallery can hold up to ${MAX_GALLERY_IMAGES} pictures.`,
  slideOutsideCarousel: "Slides can only go inside a Carousel.",
  onlySlides: "A carousel can only hold slides.",
  tooManySlides: `A carousel can hold up to ${MAX_CAROUSEL_SLIDES} slides.`,
  itemOutsidePriceList: "Price list items can only go inside a Price list.",
  onlyPriceItems: "A price list can only hold price list items.",
  tooManyPriceItems: `A price list can hold up to ${MAX_PRICE_ITEMS} items.`,
  shareOutsideButtons: "Share links can only go inside Share buttons.",
  onlyShareLinks: "Share buttons can only hold share links.",
  tooManyShareLinks: `Share buttons can hold up to ${MAX_SHARE_LINKS} links.`,
  hotspotOutsidePicture: "Hotspots can only go inside a Hotspots picture.",
  onlyHotspots: "A Hotspots picture can only hold hotspots.",
  tooManyHotspots: `A Hotspots picture can hold up to ${MAX_HOTSPOTS} markers.`,
  emptyOutsideLoop: "An Empty state can only go inside a Loop.",
} as const;

const refuse = (reason: string): Refusal => ({ ok: false, reason });

function locate(layout: Layout, id: string): Located | undefined {
  const walk = (
    node: LayoutNode,
    parent: ArrangeParent | undefined,
    index: number,
    depth: number,
  ): Located | undefined => {
    if (node.id === id) return { node, parent, index, depth };
    // Containers and forms are drop/arrange parents. Still descend into unknown
    // children so nested ids can be found (they are not rearrangeable).
    if (canParent(node)) {
      for (const [i, child] of nodeChildren(node).entries()) {
        const found = walk(child, node as ArrangeParent, i, depth + 1);
        if (found) return found;
      }
      return undefined;
    }
    for (const child of nodeChildren(node)) {
      const found = walk(child, undefined, -1, depth + 1);
      if (found) return found;
    }
    return undefined;
  };
  return walk(layout.root, undefined, 0, 1);
}

const size = (node: LayoutNode): number =>
  1 + nodeChildren(node).reduce((n, child) => n + size(child), 0);

const height = (node: LayoutNode): number => {
  const kids = nodeChildren(node);
  return 1 + (kids.length > 0 ? Math.max(...kids.map(height)) : 0);
};

const contains = (node: LayoutNode, id: string): boolean =>
  node.id === id || nodeChildren(node).some((child) => contains(child, id));

/** Whether `parentId` is a form or sits inside one. */
function underForm(layout: Layout, parentId: string): boolean {
  let current: string | undefined = parentId;
  while (current) {
    const found = locate(layout, current);
    if (!found) return false;
    if (isFormNode(found.node)) return true;
    current = found.parent?.id;
  }
  return false;
}

type Drop = { layout: Layout; node: LayoutNode; into: Located; isNew: boolean };

/**
 * Parent/child rules shared by drag-and-drop and the save-time nesting check (W-354).
 * `inForm` is true when `parent` is a form or sits inside one. Depth, count and tab caps stay
 * in `canDrop`.
 */
export function parentChildRefusal(
  parent: LayoutNode,
  child: LayoutNode,
  inForm: boolean,
): string | undefined {
  if (child.type === "loop-empty" && parent.type !== "loop") return REASONS.emptyOutsideLoop;
  if (child.type === "tab-panel" && parent.type !== "tabs") return REASONS.tabOutsideTabs;
  if (parent.type === "tabs" && child.type !== "tab-panel") return REASONS.onlyTabPanels;
  if (child.type === "accordion-item" && parent.type !== "accordion") {
    return REASONS.itemOutsideAccordion;
  }
  if (parent.type === "accordion" && child.type !== "accordion-item") {
    return REASONS.onlyAccordionItems;
  }
  if (child.type === "menu-item" && parent.type !== "menu" && parent.type !== "menu-item") {
    return REASONS.itemOutsideMenu;
  }
  if (parent.type === "menu" && child.type !== "menu-item") return REASONS.onlyMenuItems;
  if (child.type === "social-link" && parent.type !== "social-icons") {
    return REASONS.linkOutsideSocial;
  }
  if (parent.type === "social-icons" && child.type !== "social-link") {
    return REASONS.onlySocialLinks;
  }
  if (child.type === "gallery-image" && parent.type !== "gallery") {
    return REASONS.imageOutsideGallery;
  }
  if (parent.type === "gallery" && child.type !== "gallery-image") {
    return REASONS.onlyGalleryImages;
  }
  if (child.type === "carousel-slide" && parent.type !== "carousel") {
    return REASONS.slideOutsideCarousel;
  }
  if (parent.type === "carousel" && child.type !== "carousel-slide") return REASONS.onlySlides;
  if (child.type === "price-list-item" && parent.type !== "price-list") {
    return REASONS.itemOutsidePriceList;
  }
  if (parent.type === "price-list" && child.type !== "price-list-item") {
    return REASONS.onlyPriceItems;
  }
  if (child.type === "share-link" && parent.type !== "share-buttons") {
    return REASONS.shareOutsideButtons;
  }
  if (parent.type === "share-buttons" && child.type !== "share-link") {
    return REASONS.onlyShareLinks;
  }
  if (child.type === "hotspot" && parent.type !== "hotspots") {
    return REASONS.hotspotOutsidePicture;
  }
  if (parent.type === "hotspots" && child.type !== "hotspot") return REASONS.onlyHotspots;
  if (isFormNode(child) && inForm) return REASONS.nestedForm;
  // W-1073: a Search form is a <form> too; inside a form its button sent that form.
  if (child.type === "search-form" && inForm) return REASONS.searchInForm;
  if (isFormFieldType(child.type) && !inForm) return REASONS.fieldOutsideForm;
  // W-1065: the forms script pages through the form's own steps; a nested one would never show.
  if (child.type === "form-step" && !isFormNode(parent)) return REASONS.stepOutsideForm;
  return undefined;
}

/** Caps and the form-into-a-leaf rule. Parent/child pairs are `parentChildRefusal`. */
const DROP_RULES: [breaks: (drop: Drop) => boolean, reason: string][] = [
  [({ node, into }) => isFormNode(node) && !isLayoutParentNode(into.node), REASONS.formIntoField],
  // A 13th panel would be stored but never shown (W-188); moving within the same Tabs is fine.
  [
    ({ node, into }) =>
      into.node.type === "tabs" &&
      !nodeChildren(into.node).some((child) => child.id === node.id) &&
      nodeChildren(into.node).length >= MAX_TABS,
    REASONS.tooManyTabs,
  ],
  // W-1024: as Tabs, a full Social icons takes no new link; moving within it is fine.
  [
    ({ node, into }) =>
      into.node.type === "social-icons" &&
      !nodeChildren(into.node).some((child) => child.id === node.id) &&
      nodeChildren(into.node).length >= MAX_SOCIAL_LINKS,
    REASONS.tooManySocialLinks,
  ],
  // W-1019: a full Gallery takes no new picture; moving within it is fine.
  [
    ({ node, into }) =>
      into.node.type === "gallery" &&
      !nodeChildren(into.node).some((child) => child.id === node.id) &&
      nodeChildren(into.node).length >= MAX_GALLERY_IMAGES,
    REASONS.tooManyGalleryImages,
  ],
  // W-1018: a full Carousel takes no new slide; moving within it is fine.
  [
    ({ node, into }) =>
      into.node.type === "carousel" &&
      !nodeChildren(into.node).some((child) => child.id === node.id) &&
      nodeChildren(into.node).length >= MAX_CAROUSEL_SLIDES,
    REASONS.tooManySlides,
  ],
  // W-1043: a full Price list takes no new item; moving within it is fine.
  [
    ({ node, into }) =>
      into.node.type === "price-list" &&
      !nodeChildren(into.node).some((child) => child.id === node.id) &&
      nodeChildren(into.node).length >= MAX_PRICE_ITEMS,
    REASONS.tooManyPriceItems,
  ],
  // W-1047: a full Share buttons takes no new link; moving within it is fine.
  [
    ({ node, into }) =>
      into.node.type === "share-buttons" &&
      !nodeChildren(into.node).some((child) => child.id === node.id) &&
      nodeChildren(into.node).length >= MAX_SHARE_LINKS,
    REASONS.tooManyShareLinks,
  ],
  // W-1048: a full Hotspots picture takes no new marker; moving within it is fine.
  [
    ({ node, into }) =>
      into.node.type === "hotspots" &&
      !nodeChildren(into.node).some((child) => child.id === node.id) &&
      nodeChildren(into.node).length >= MAX_HOTSPOTS,
    REASONS.tooManyHotspots,
  ],
  [({ node, into }) => into.depth + height(node) > MAX_DEPTH, REASONS.tooDeep],
  [
    ({ node, layout, isNew }) => isNew && size(layout.root) + size(node) > MAX_NODES,
    REASONS.tooMany,
  ],
];

/** The node being dragged, or why an existing one can't move into `parentId`. */
function dragged(
  layout: Layout,
  source: DragSource,
  parentId: string,
): { ok: true; node: LayoutNode } | Refusal {
  if (source.kind === "new") return { ok: true, node: source.node };
  const moving = locate(layout, source.id);
  if (!moving) return refuse(REASONS.missing);
  if (!moving.parent) return refuse(REASONS.rootFixed);
  if (contains(moving.node, parentId)) return refuse(REASONS.intoItself);
  return { ok: true, node: moving.node };
}

/** Children whose form fields belong to the node's form: none for a form, which has its own. */
const ownFields = (node: LayoutNode) => (isFormNode(node) ? [] : nodeChildren(node));

/** Whether `source` may go into parent `parentId` (R-003 invalid drops). */
export function canDrop(layout: Layout, source: DragSource, parentId: string): Allowed {
  const into = locate(layout, parentId);
  if (!into) return refuse(REASONS.missing);
  const moving = dragged(layout, source, parentId);
  if (!moving.ok) return moving;
  // extensionApi 1.5: an extension element that declares a slot holds children, by its rules.
  if (!canParent(into.node)) return refuse(REASONS.notContainer);
  if (!canHoldChild(into.node.type, moving.node.type)) return refuse(REASONS.slotRefused);
  const inForm = underForm(layout, into.node.id);
  const placed = parentChildRefusal(into.node, moving.node, inForm);
  if (placed) return refuse(placed);
  // A box holding a form or Search form can't go into a form either: the save would refuse it.
  if (inForm) {
    const inner = nodeChildren(moving.node).find((child) =>
      someNode(child, (n) => isFormNode(n) || n.type === "search-form"),
    );
    if (inner) {
      const nested = someNode(inner, isFormNode);
      return refuse(nested ? REASONS.nestedForm : REASONS.searchInForm);
    }
  }
  // W-1161: nor can a box holding form fields go outside a form (a form brings its own).
  if (
    !inForm &&
    ownFields(moving.node).some((child) =>
      someNode(child, (n) => isFormFieldType(n.type), ownFields),
    )
  ) {
    return refuse(REASONS.fieldOutsideForm);
  }
  const drop: Drop = { layout, node: moving.node, into, isNew: source.kind === "new" };
  const broken = DROP_RULES.find(([breaks]) => breaks(drop));
  return broken ? refuse(broken[1]) : { ok: true };
}

/**
 * Moves an element into `parentId` at `index`, where `index` counts the target's children as they
 * are before the move (what a drop indicator points at).
 */
export function moveNode(layout: Layout, id: string, parentId: string, index: number): Arranged {
  const allowed = canDrop(layout, { kind: "existing", id }, parentId);
  if (!allowed.ok) return allowed;
  const from = locate(layout, id) as Located & { parent: ContainerNode | FormNode | LoopNode };
  const sameParent = from.parent.id === parentId;
  const at = sameParent && from.index < index ? index - 1 : index;
  // W-521: a drop on its own spot is no edit; the same layout tells callers nothing changed.
  if (sameParent && at === from.index) return { ok: true, layout, selected: id };
  const { layout: without, removed } = removeNode(layout, id);
  if (!removed) return refuse(REASONS.missing);
  return { ok: true, layout: insertNode(without, parentId, at, removed.node), selected: id };
}

/** Adds a new element (from the Add panel) into `parentId` at `index`. */
export function addNode(layout: Layout, node: LayoutNode, place: Place): Arranged {
  const allowed = canDrop(layout, { kind: "new", node }, place.parentId);
  if (!allowed.ok) return allowed;
  return {
    ok: true,
    layout: insertNode(layout, place.parentId, place.index, node),
    selected: node.id,
  };
}

function withNewIds(node: LayoutNode, taken: Set<string>, random: () => number): LayoutNode {
  let id = newNodeId(random);
  while (taken.has(id)) id = newNodeId(random);
  taken.add(id);
  const kids = nodeChildren(node);
  const copy = { ...structuredClone(node), id } as LayoutNode;
  if (kids.length === 0) return copy;
  return { ...copy, children: kids.map((child) => withNewIds(child, taken, random)) } as LayoutNode;
}

function allIds(node: LayoutNode, into = new Set<string>()): Set<string> {
  into.add(node.id);
  for (const child of nodeChildren(node)) allIds(child, into);
  return into;
}

/** A deep copy of `node` whose ids (its own and every descendant's) are new and unused on `layout`. */
export const withFreshIds = (
  layout: Layout,
  node: LayoutNode,
  random: () => number = Math.random,
): LayoutNode => withNewIds(node, allIds(layout.root), random);

/**
 * A new page from a Page template theme part.
 * Ids are fresh, so editing the page does not rewrite the template or other pages.
 */
export function layoutFromPageTemplate(source: Layout, random: () => number = Math.random): Layout {
  if (!isContainerNode(source.root)) return starterLayout("Page", random);
  const blank: Layout = {
    schemaVersion: LAYOUT_SCHEMA_VERSION,
    root: { id: "tplblank", type: "container", props: {}, children: [] },
  };
  const root = withFreshIds(blank, source.root, random);
  if (!isContainerNode(root)) return starterLayout("Page", random);
  return { schemaVersion: LAYOUT_SCHEMA_VERSION, root };
}

/** Announced when a duplicate leaves its CSS ids on the original (W-133). */
export const CSS_ID_KEPT = "The CSS id stays on the original: CSS ids must be unique on the page.";

/** `node` without the CSS id on it or any descendant; returns how many it dropped. */
function withoutHtmlIds(node: LayoutNode): { node: LayoutNode; dropped: number } {
  let dropped = node.htmlId ? 1 : 0;
  // A copy is never part of an A/B test: it would join the original's test as an extra arm (W-629).
  const { htmlId: _htmlId, variant: _variant, ...rest } = node;
  const kids = nodeChildren(node);
  if (kids.length === 0) return { node: rest as LayoutNode, dropped };
  const children = kids.map((child) => {
    const cleaned = withoutHtmlIds(child);
    dropped += cleaned.dropped;
    return cleaned.node;
  });
  return { node: { ...rest, children } as LayoutNode, dropped };
}

/**
 * A deep copy with new unique ids, inserted right after the original and selected. CSS ids stay
 * on the original: a copied one made the page fail to save, so edits to the copy never reached
 * the site (W-133).
 */
export function duplicateNode(
  layout: Layout,
  id: string,
  random: () => number = Math.random,
): Arranged {
  const found = locate(layout, id);
  if (!found) return refuse(REASONS.missing);
  if (!found.parent) return refuse(REASONS.rootCopy);
  const { node: copy, dropped } = withoutHtmlIds(
    withNewIds(found.node, allIds(layout.root), random),
  );
  // W-1161: the copy obeys the drop rules, so a full Tabs, Gallery or Price list takes no copy.
  const allowed = canDrop(layout, { kind: "new", node: copy }, found.parent.id);
  if (!allowed.ok) return allowed;
  return {
    ok: true,
    layout: insertNode(layout, found.parent.id, found.index + 1, copy),
    selected: copy.id,
    ...(dropped > 0 ? { note: CSS_ID_KEPT } : {}),
  };
}

export const WRAP_TYPES = ["container", "div-block", "flexbox", "grid"] as const;
export type WrapType = (typeof WRAP_TYPES)[number];

/**
 * Puts `id` inside a new box at the same place, in one step. The root cannot be wrapped.
 * The new box is selected so it is obvious on the canvas.
 */
export function wrapNode(
  layout: Layout,
  id: string,
  type: WrapType,
  random: () => number = Math.random,
): Arranged {
  return wrapWith(layout, id, {
    id: newNodeId(random),
    type,
    props: type === "grid" ? { columns: 2 } : {},
  } as LayoutNode);
}

/**
 * W-876: puts `id` inside a Theme section that embeds the Section theme part `partId`. The element
 * stays as the Theme section's own content, so the page looks the same until the part is published.
 */
export const wrapInThemeSection = (
  layout: Layout,
  id: string,
  partId: string,
  random: () => number = Math.random,
): Arranged =>
  wrapWith(layout, id, {
    id: newNodeId(random),
    type: "part-ref",
    props: { partId },
  } as LayoutNode);

function wrapWith(layout: Layout, id: string, shell: LayoutNode): Arranged {
  const found = locate(layout, id);
  if (!found) return refuse(REASONS.missing);
  if (!found.parent) return refuse(REASONS.rootFixed);
  if (size(layout.root) + 1 > MAX_NODES) return refuse(REASONS.tooMany);
  const wrapper = { ...shell, children: [found.node] } as LayoutNode;
  // W-389: the same parent/child rules as a drop, so an accordion item, tab panel or menu item
  // isn't wrapped into a page that can't save, and the extra level stays within the depth cap.
  const inForm = underForm(layout, found.parent.id);
  const nesting =
    parentChildRefusal(found.parent, wrapper, inForm) ??
    parentChildRefusal(wrapper, found.node, inForm);
  if (nesting) return refuse(nesting);
  if (found.depth + height(found.node) > MAX_DEPTH) return refuse(REASONS.tooDeep);
  const { layout: without, removed } = removeNode(layout, id);
  if (!removed) return refuse(REASONS.missing);
  return {
    ok: true,
    layout: insertNode(without, found.parent.id, found.index, wrapper),
    selected: wrapper.id,
  };
}

/** Where click-to-add puts a new element: into a selected container, after a selected element, or at the end. */
export function insertionPoint(layout: Layout, selectedId: string | null): Place {
  const found = selectedId ? locate(layout, selectedId) : undefined;
  if (found && canParent(found.node)) {
    return { parentId: found.node.id, index: nodeChildren(found.node).length };
  }
  if (found?.parent) return { parentId: found.parent.id, index: found.index + 1 };
  return { parentId: layout.root.id, index: layout.root.children.length };
}

/** Where an Add-panel element went. `after` and `refused` are set when it fell back (W-175). */
export type Added = {
  ok: true;
  layout: Layout;
  selected: string;
  parentId: string;
  fallback?: { after: string; refused: string };
};

/**
 * Adds a new element where `insertionPoint` says. When that place refuses it, the element goes
 * right after the nearest ancestor of that place whose own parent takes it, and `fallback` keeps
 * the first reason so the editor can say where it went and why (W-175). Refused only when no
 * ancestor can take it (a form field with no form on the way up, say).
 */
export function addNodeNear(
  layout: Layout,
  node: LayoutNode,
  selectedId: string | null,
): Added | Refusal {
  const first = insertionPoint(layout, selectedId);
  const tried = addNode(layout, node, first);
  if (tried.ok) return { ...tried, parentId: first.parentId };
  let refusing = locate(layout, first.parentId);
  while (refusing?.parent) {
    const place = { parentId: refusing.parent.id, index: refusing.index + 1 };
    const next = addNode(layout, node, place);
    if (next.ok) {
      const fallback = { after: refusing.node.id, refused: tried.reason };
      return { ...next, parentId: place.parentId, fallback };
    }
    refusing = locate(layout, refusing.parent.id);
  }
  return tried;
}

/**
 * Adds a whole section (a W-320 recipe): right after the outermost Section the selection is in,
 * so it never lands inside another Section; with no Section around the selection, like `addNodeNear`.
 */
export function addSectionNear(
  layout: Layout,
  node: LayoutNode,
  selectedId: string | null,
): Added | Refusal {
  let outer: Located | undefined;
  for (let at = selectedId ? locate(layout, selectedId) : undefined; at;) {
    if (at.node.type === "layout-section") outer = at;
    at = at.parent ? locate(layout, at.parent.id) : undefined;
  }
  const at = outer;
  if (at?.parent) {
    const place = { parentId: at.parent.id, index: at.index + 1 };
    const added = addNode(layout, node, place);
    if (added.ok) return { ...added, parentId: place.parentId };
  }
  return addNodeNear(layout, node, selectedId);
}

type Child = Located & { parent: NonNullable<Located["parent"]> };

/** Moves a non-root element to where `place` says, or returns the first refusal. */
function moveChild(layout: Layout, id: string, place: (found: Child) => Place | Refusal): Arranged {
  const found = locate(layout, id);
  if (!found) return refuse(REASONS.missing);
  if (!found.parent) return refuse(REASONS.rootFixed);
  const to = place(found as Child);
  return "ok" in to ? to : moveNode(layout, id, to.parentId, to.index);
}

/** Alt+↑: one place earlier among its siblings. */
export const moveUp = (layout: Layout, id: string): Arranged =>
  moveChild(layout, id, ({ parent, index }) =>
    index === 0 ? refuse(REASONS.first) : { parentId: parent.id, index: index - 1 },
  );

/** Alt+↓: one place later among its siblings. */
export const moveDown = (layout: Layout, id: string): Arranged =>
  moveChild(layout, id, ({ parent, index }) =>
    index === parent.children.length - 1
      ? refuse(REASONS.last)
      : { parentId: parent.id, index: index + 2 },
  );

/** Alt+←: out of its container, right after it. */
export const moveOut = (layout: Layout, id: string): Arranged =>
  moveChild(layout, id, ({ parent }) => {
    const outer = locate(layout, parent.id);
    return outer?.parent
      ? { parentId: outer.parent.id, index: outer.index + 1 }
      : refuse(REASONS.top);
  });

/** Alt+→: into the container just above it, as its last child. */
export const moveIn = (layout: Layout, id: string): Arranged =>
  moveChild(layout, id, ({ parent, index }) => {
    const above = parent.children[index - 1];
    // W-211: any element that holds children (Flexbox, Grid, Form, Accordion item…), not only a
    // Container; moveNode refuses what can't go there, with the reason.
    const kids =
      above && "children" in above && Array.isArray(above.children) ? above.children : null;
    return above && kids
      ? { parentId: above.id, index: kids.length }
      : refuse(REASONS.noContainerAbove);
  });

function documentOrder(layout: Layout): string[] {
  const ids: string[] = [];
  const walk = (node: LayoutNode) => {
    ids.push(node.id);
    nodeChildren(node).forEach(walk);
  };
  walk(layout.root);
  return ids;
}

/** ↓ on the canvas: the next element in document order, or the same one at the end. */
export function nextInOrder(layout: Layout, id: string): string {
  const ids = documentOrder(layout);
  const at = ids.indexOf(id);
  return at === -1 ? layout.root.id : (ids[at + 1] ?? id);
}

/** ↑ on the canvas: the previous element in document order, or the same one at the start. */
export function previousInOrder(layout: Layout, id: string): string {
  const ids = documentOrder(layout);
  const at = ids.indexOf(id);
  return at === -1 ? layout.root.id : (ids[at - 1] ?? id);
}

/** Enter: the first child of any element that holds children, if it has one (W-211). */
export function firstChild(layout: Layout, id: string): string | undefined {
  const node = findNode(layout, id);
  return node && "children" in node && Array.isArray(node.children)
    ? node.children[0]?.id
    : undefined;
}

/** Shift+Enter: the parent container, if any. */
export function parentOf(layout: Layout, id: string): string | undefined {
  return locate(layout, id)?.parent?.id;
}

/** Who gets the selection after `id` is deleted: the next sibling, else the previous one, else the parent. */
export function selectionAfterDelete(layout: Layout, id: string): string | null {
  const found = locate(layout, id);
  if (!found?.parent) return null;
  const siblings = found.parent.children;
  return (siblings[found.index + 1] ?? siblings[found.index - 1] ?? found.parent).id;
}

/** How many elements a deletion removes (the element plus everything inside it). */
export function subtreeSize(layout: Layout, id: string): number {
  const node = findNode(layout, id);
  return node ? size(node) : 0;
}

/**
 * The default A/B test name for an element (W-312): `test-` and its id, lowercased.
 * W-701: `taken` names are skipped (`-2`, `-3`…). Ids that only differ in case, punctuation or
 * after their 12th character ("featurecard01", "featurecard02") made the same name, which merged
 * two tests: ending one deleted the other's elements.
 */
export const defaultTestName = (id: string, taken: ReadonlySet<string> = new Set()): string => {
  const base = `test-${
    id
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "")
      .slice(0, 20) || "1"
  }`;
  let name = base;
  for (let n = 2; taken.has(name); n++) name = `${base}-${n}`;
  return name;
};

/** The A/B test names already used in a layout. */
function testNames(layout: Layout): Set<string> {
  const names = new Set<string>();
  const walk = (node: LayoutNode): void => {
    if (node.variant?.test) names.add(node.variant.test);
    for (const child of nodeChildren(node)) walk(child);
  };
  walk(layout.root);
  return names;
}

/**
 * Edge A/B testing (W-312): the element becomes arm A of a new test and a copy right after it
 * becomes arm B (selected, ready to edit). Visitors see one or the other, picked on the server.
 */
export function createVariantB(
  layout: Layout,
  id: string,
  random: () => number = Math.random,
): Arranged {
  const found = locate(layout, id);
  if (!found) return refuse(REASONS.missing);
  if (found.node.variant) return refuse("This element is already in an A/B test.");
  if (found.node.type === "loop-empty" || !found.parent) return refuse(REASONS.rootCopy);
  const variant = { test: defaultTestName(found.node.id, testNames(layout)), arm: "a" as const };
  const marked = updateNode(layout, id, (node) => ({ ...node, variant }) as LayoutNode);
  const copied = duplicateNode(marked, id, random);
  if (!copied.ok) return copied;
  return {
    ...copied,
    layout: updateNode(
      copied.layout,
      copied.selected,
      (node) =>
        ({
          ...node,
          variant: { ...variant, arm: "b" },
        }) as LayoutNode,
    ),
  };
}

/**
 * Ends an A/B test (W-312): `keepId` stays, without its variant mark, and every other element of
 * that test is removed.
 */
export function endAbTest(layout: Layout, keepId: string): Arranged {
  const kept = locate(layout, keepId);
  const test = kept?.node.variant?.test;
  if (!kept || !test) return refuse(REASONS.missing);
  const others: string[] = [];
  const walk = (node: LayoutNode): void => {
    if (node.id !== keepId && node.variant?.test === test) others.push(node.id);
    else for (const child of nodeChildren(node)) walk(child);
  };
  walk(layout.root);
  let next = updateNode(layout, keepId, (node) => {
    const { variant: _variant, ...rest } = node;
    return rest as LayoutNode;
  });
  for (const id of others) next = removeNode(next, id).layout;
  return { ok: true, layout: next, selected: keepId };
}

import { editorMessage, editorText } from "./editor-language.ts";
import * as React from "react";
import type { createKumoToastManager } from "@cloudflare/kumo";
import {
  addNode,
  addNodeNear,
  addSectionNear,
  canDrop,
  duplicateNode,
  wrapNode,
  type WrapType,
  ELEMENT_DESCRIPTORS,
  findNode,
  LAYOUT_SCHEMA_VERSION,
  moveDown,
  moveIn,
  moveNode,
  moveOut,
  newNodeId,
  moveUp,
  parentOf,
  recipeNode,
  templateSectionNode,
  withFreshIds,
  subtreeSize,
  type Arranged,
  type ElementType,
  type Layout,
  type LayoutNode,
} from "../../core/index.ts";
import { adminExtensionDefaults } from "./extension-manifests.ts";
import { newElement, withLoopPostTitleLevel, withPageHeadingLevel } from "./dnd/new-element.ts";
import { ELEMENT_NAMES } from "./element-chrome.ts";
import type { ItemActions } from "./panels/settings/ItemList.tsx";
import { isSharedPart } from "./panels/settings/heading-warning.ts";
import type { EditorAction, EditorState } from "./store.ts";

const MOVES = new Set<unknown>([moveUp, moveDown, moveIn, moveOut]);

/** "Moved. Heading is 2 of 3 in Container." for the screen reader after an Alt+arrow move. */
function movedTo(layout: Layout, id: string): string {
  const node = findNode(layout, id);
  const parentId = parentOf(layout, id);
  const parent = parentId ? findNode(layout, parentId) : undefined;
  const siblings: LayoutNode[] =
    parent && "children" in parent && Array.isArray(parent.children) ? parent.children : [];
  const index = siblings.findIndex((child) => child.id === id);
  const name = editorText(ELEMENT_NAMES[node?.type ?? "container"] ?? "Element");
  const where = editorText(ELEMENT_NAMES[parent?.type ?? "container"] ?? "its container");
  return editorText("Moved. {name} is {place} of {count} in {where}.", {
    name,
    place: index + 1,
    count: siblings.length,
    where,
  });
}

const RESTORE_TIMEOUT_MS = 6000;
const NOTICE_TIMEOUT_MS = 4000;

/**
 * UX-070: when an action removes the focused control (a deleted row, a closing toast), move focus
 * to the selected layer, the Layers tree, or the canvas, instead of leaving it on the page body.
 */
function keepFocusInLayers(force = false) {
  requestAnimationFrame(() => {
    const active = document.activeElement;
    if (!force && active && active !== document.body && active.isConnected) return;
    (
      document.querySelector<HTMLElement>('.emvb-layer-select[aria-current="true"]') ??
      document.querySelector<HTMLElement>('[data-emvb-editor] [role="tree"]') ??
      document.querySelector<HTMLElement>("iframe[data-emvb-canvas]")
    )?.focus({ preventScroll: true });
  });
}

/** Node actions on the layout tree: delete (with restore toast), duplicate, and add from the panel. */
export function useNodeActions({
  state,
  latest,
  dispatch,
  announce,
  toasts,
}: {
  state: EditorState;
  latest: React.RefObject<EditorState>;
  dispatch: React.Dispatch<EditorAction>;
  announce: (message: string) => void;
  toasts: ReturnType<typeof createKumoToastManager>;
}) {
  const [deleteAsk, setDeleteAsk] = React.useState<{
    id: string;
    label: string;
    count: number;
  } | null>(null);
  const lastToast = React.useRef<string | null>(null);
  // W-1053: once Undo brings the deleted element back, its toast has nothing left to restore.
  const restoreToast = React.useRef<{ toast: string; node: string } | null>(null);
  const pageLayout = state.page.layout;
  React.useEffect(() => {
    const open = restoreToast.current;
    if (!open || !pageLayout || !findNode(pageLayout, open.node)) return;
    toasts.close(open.toast);
    restoreToast.current = null;
  }, [pageLayout, toasts]);

  const canDelete = (id: string) => !!state.page.layout && state.page.layout.root.id !== id;
  const canMove = canDelete;

  const finishDelete = (id: string) => {
    // UX-062: the toast names what went, as the confirm button does ("Delete 3 elements").
    const layout = latest.current.page.layout;
    const count = layout ? subtreeSize(layout, id) : 1;
    const name = editorText(
      ELEMENT_NAMES[(layout && findNode(layout, id)?.type) || "container"] ?? "Element",
    );
    const title =
      count > 1
        ? editorText("{count} elements deleted", { count })
        : editorText("{name} deleted", { name });
    dispatch({ type: "delete-node", id });
    // UX-070: the deleted row or canvas element took focus with it; keep the keyboard in Layers.
    keepFocusInLayers();
    setDeleteAsk(null);
    if (lastToast.current) toasts.close(lastToast.current);
    const toastId: string = toasts.add({
      title,
      timeout: RESTORE_TIMEOUT_MS,
      actions: [
        {
          children: editorText("Restore"),
          variant: "secondary",
          onClick: () => {
            dispatch({ type: "restore", id });
            toasts.close(toastId);
            // The toast is closing with focus in it; the restored element's row takes it.
            keepFocusInLayers(true);
          },
        },
      ],
    });
    lastToast.current = toastId;
    restoreToast.current = { toast: toastId, node: id };
  };

  const remove = (id: string) => {
    if (!canDelete(id)) return;
    const layout = latest.current.page.layout;
    if (!layout) return;
    const count = subtreeSize(layout, id);
    if (count > 1) {
      const node = findNode(layout, id);
      setDeleteAsk({
        id,
        label: editorText(ELEMENT_NAMES[node?.type ?? "container"] ?? "Element"),
        count,
      });
      return;
    }
    finishDelete(id);
  };

  /** Runs an arrange operation on the latest layout, announcing the reason when it is refused (R-003). */
  const arrange = (id: string, run: (layout: Layout, id: string) => Arranged) => {
    const layout = latest.current.page.layout;
    if (!layout) return;
    const result = run(layout, id);
    if (!result.ok) {
      announce(editorMessage(result.reason));
      return;
    }
    dispatch({ type: "apply-arranged", layout: result.layout, selected: result.selected });
    // W-770: a keyboard move only announced refusals; say where the element landed.
    if (MOVES.has(run)) announce(movedTo(result.layout, id));
    if (result.note) {
      const note = editorMessage(result.note);
      announce(editorText("Duplicated. {note}", { note }));
      if (lastToast.current) toasts.close(lastToast.current);
      lastToast.current = toasts.add({
        title: editorText("Duplicated"),
        description: note,
        timeout: NOTICE_TIMEOUT_MS,
      });
    }
  };

  const duplicate = (id: string) => arrange(id, duplicateNode);
  const wrap = (id: string, type: WrapType) =>
    arrange(id, (layout, nodeId) => wrapNode(layout, nodeId, type));

  /** Accordion and Tabs item list (W-130): the parent stays selected so the list stays open. */
  const items: ItemActions = {
    add: (parentId, node) => {
      const layout = latest.current.page.layout;
      const parent = layout ? findNode(layout, parentId) : undefined;
      if (!layout || !parent) return;
      const index =
        "children" in parent && Array.isArray(parent.children) ? parent.children.length : 0;
      const result = addNode(layout, node, { parentId, index });
      if (!result.ok) {
        announce(result.reason);
        return;
      }
      dispatch({ type: "apply-arranged", layout: result.layout, selected: parentId });
      announce(
        editorText("{name} added", { name: editorText(ELEMENT_NAMES[node.type] ?? "Item") }),
      );
    },
    remove: (id) => remove(id),
    move: (id, direction) => {
      const layout = latest.current.page.layout;
      if (!layout) return;
      const result = (direction === "up" ? moveUp : moveDown)(layout, id);
      if (!result.ok) {
        announce(result.reason);
        return;
      }
      dispatch({
        type: "apply-arranged",
        layout: result.layout,
        selected: latest.current.selectedId ?? result.selected,
      });
    },
  };

  const notice = (message: string) => {
    announce(message);
    if (lastToast.current) toasts.close(lastToast.current);
    lastToast.current = toasts.add({ title: message, timeout: NOTICE_TIMEOUT_MS });
  };

  /** Puts a new element (or a recipe's section) where the selection says (W-175). */
  const place = (layout: Layout, node: LayoutNode, label: string, section = false) => {
    const result = (section ? addSectionNear : addNodeNear)(
      layout,
      node,
      latest.current.selectedId,
    );
    if (!result.ok) {
      notice(editorMessage(result.reason));
      return;
    }
    // W-968: a Post title placed inside a Loop starts as an H2.
    const placed = withLoopPostTitleLevel(result.layout, node.id, latest.current.page.partType);
    dispatch({ type: "apply-arranged", layout: placed, selected: result.selected });
    const nameOf = (id: string) => {
      const name = ELEMENT_NAMES[findNode(layout, id)?.type ?? "container"];
      return name === undefined ? undefined : editorText(name);
    };
    if (result.fallback) {
      // Added next to the nearest ancestor that takes it, rather than refused (W-175).
      const after = nameOf(result.fallback.after) ?? editorText("the selection");
      notice(
        editorText("{name} added after {after} instead. {reason}", {
          name: label,
          after,
          reason: editorMessage(result.fallback.refused),
        }),
      );
      return;
    }
    announce(
      editorText("{name} added inside {where}", {
        name: label,
        where: nameOf(result.parentId) ?? editorText("Container"),
      }),
    );
  };

  const addFromPanel = (type: ElementType | string) => {
    const current = latest.current.page.layout;
    if (!current && type === "container") {
      dispatch({ type: "add-root-container" });
      return;
    }
    // UX-094: an empty page (one made outside EmVB has no layout) gets its container first, so
    // a click or palette insert lands instead of doing nothing.
    const layout = current ?? startingLayout();
    const added = newElement(type, undefined, adminExtensionDefaults(type));
    if (!added) return;
    // W-946: a click or palette insert picks the heading level the way a drop does.
    const node = withPageHeadingLevel(added, layout, latest.current.page.partType);
    const builtInName = ELEMENT_DESCRIPTORS.find((d) => d.type === type)?.name;
    const label = builtInName
      ? editorText(builtInName)
      : type.startsWith("ext:")
        ? type.slice(type.lastIndexOf("/") + 1)
        : type;
    place(layout, node, label);
  };

  /** A section recipe built from the site's styles (W-320). */
  const addRecipe = (id: string) => {
    const layout = latest.current.page.layout ?? startingLayout();
    const node = recipeNode(id, latest.current.design, layout);
    if (!node) return;
    place(
      layout,
      withFreshIds(layout, node),
      editorText("{name} section", { name: editorText(node.editorLabel ?? "Section") }),
      true,
    );
  };

  /**
   * W-1080: a drop on Layers runs the canvas's own add and move (one undo step), selects what
   * landed and says where, as a keyboard move does. A refusal is announced.
   */
  const layersDrop = {
    move: (id: string, parentId: string, index: number) => {
      const layout = latest.current.page.layout;
      if (!layout) return;
      const result = moveNode(layout, id, parentId, index);
      if (!result.ok) {
        announce(result.reason);
        return;
      }
      if (result.layout === layout) return;
      dispatch({ type: "move-node", id, parentId, index });
      announce(movedTo(result.layout, id));
    },
    add: (type: string, parentId: string, index: number) => {
      const layout = latest.current.page.layout;
      const node = newElement(type, undefined, adminExtensionDefaults(type));
      if (!layout || !node) return;
      const allowed = canDrop(layout, { kind: "new", node }, parentId);
      if (!allowed.ok) {
        announce(allowed.reason);
        return;
      }
      dispatch({ type: "add-node", node, parentId, index });
      const parent = findNode(layout, parentId);
      const where = parentId === layout.root.id ? "Page" : ELEMENT_NAMES[parent?.type ?? ""];
      announce(
        editorText("{name} added inside {where}", {
          name: editorText(ELEMENT_NAMES[node.type] ?? "Element"),
          where: editorText(where ?? "Container"),
        }),
      );
    },
  };

  /**
   * W-1068: a starter template's section, in the site's styles, placed like a recipe (click) or
   * where it was dropped. Either is one ordinary layout edit, so one Undo takes it back.
   */
  const buildTemplate = (id: string, layout: Layout) =>
    templateSectionNode(id, latest.current.design, layout, {
      noH1: isSharedPart(latest.current.page.partType),
    });
  const addTemplate = (id: string) => {
    const layout = latest.current.page.layout ?? startingLayout();
    const node = buildTemplate(id, layout);
    if (!node) return;
    place(
      layout,
      node,
      editorText("{name} section", { name: editorText(node.editorLabel ?? "Template") }),
      true,
    );
  };
  const dropTemplate = (id: string, parentId: string, index: number) => {
    const layout = latest.current.page.layout;
    if (!layout) return;
    const node = buildTemplate(id, layout);
    if (!node) return;
    dispatch({ type: "add-node", node, parentId, index });
    announce(
      editorText("{name} section added", { name: editorText(node.editorLabel ?? "Template") }),
    );
  };

  return {
    layersDrop,
    deleteAsk,
    setDeleteAsk,
    canDelete,
    canMove,
    finishDelete,
    remove,
    arrange,
    duplicate,
    wrap,
    addFromPanel,
    addRecipe,
    addTemplate,
    dropTemplate,
    items,
  };
}

/** One empty container, the start of a page that has no layout yet (UX-094). */
const startingLayout = (): Layout => ({
  schemaVersion: LAYOUT_SCHEMA_VERSION,
  root: { id: newNodeId(), type: "container", props: {}, children: [] },
});

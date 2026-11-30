import { CaretDownIcon, CaretRightIcon, DotsThreeIcon, ProhibitIcon } from "@phosphor-icons/react";
import * as React from "react";
import {
  firstChild,
  hasStateStyles,
  isExtensionType,
  nextInOrder,
  parentOf,
  previousInOrder,
  type Layout,
  type LayoutNode,
  nodeScript,
  audienceSummary,
  SCRIPT_LABELS,
  type PageScript,
} from "../../../core/index.ts";
import { clipText } from "../../../core/limits.ts";
import { canParent, indexLayout, nodeChildren } from "../../../core/tree-ops.ts";
import { EXISTING_ELEMENT_MIME } from "../dnd/drop-target.ts";
import { elementName, elementIcon } from "../element-chrome.ts";
import { editorMessage, editorText } from "../editor-language.ts";
import { editorCommands } from "../editor-commands.ts";
import { dragStash } from "../dnd/drag-stash.ts";
import { StateDot } from "./settings/StateSwitcher.tsx";
import { useLayersDrop, type LayersDropCallbacks } from "./use-layers-drop.ts";
import { useLayersWindow } from "./use-layers-window.ts";
import type { ClipboardActions } from "../useClipboardActions.ts";

/**
 * UX-052: 12 px per level for the first four levels, then 6 px, so a row ten levels deep still
 * shows its name in the 256 px panel instead of "H…".
 */
export const layerIndent = (depth: number): number =>
  8 + 12 * Math.min(depth, 4) + 6 * Math.max(0, depth - 4);

type LayerEntry = { node: LayoutNode; depth: number; position: number; siblings: number };

function rows(root: LayoutNode, depth: number, collapsed: Set<string>): LayerEntry[] {
  const result: LayerEntry[] = [];
  const walk = (node: LayoutNode, level: number, position: number, siblings: number) => {
    result.push({ node, depth: level, position, siblings });
    const children = nodeChildren(node);
    if (!canParent(node) || collapsed.has(node.id)) return;
    children.forEach((child, index) => walk(child, level + 1, index + 1, children.length));
  };
  walk(root, depth, 1, 1);
  return result;
}

type LayerActions = {
  onSelect: (id: string) => void;
  onDuplicate: (id: string) => void;
  onMoveUp: (id: string) => void;
  onMoveDown: (id: string) => void;
  onDelete: (id: string) => void;
  /** Copy and paste (W-093); without it the menu has no clipboard items. */
  clipboard?: ClipboardActions;
  /** Sets or clears a node's editor-only name (W-157); without it rows can't be renamed. */
  onRename?: (id: string, label: string | undefined) => void;
  /** Opens Save as section (W-876); without it the menu has no such item. */
  onSaveSection?: (id: string) => void;
};

type MenuItem = {
  label: string;
  run: (id: string) => void;
  className?: string;
  disabled?: boolean;
};

/** Why a paste item is disabled: nothing copied, or only a style. */
const pasteHint = (clip: ClipboardActions | undefined) =>
  clip ? (clip.pasteStyleBlocked ?? clip.pasteBlocked) : null;

/** The ··· menu: clipboard items, then Duplicate and the moves; the root row gets what applies to it. */
/** W-311: an element that makes the page load a script says so; everything else is zero-JS. */
function JsBadge({ script }: { script: PageScript | undefined }) {
  if (!script) return null;
  return (
    <span
      className="emvb-js-badge"
      title={editorText("Adds a script: {script}", { script: editorText(SCRIPT_LABELS[script]) })}
      aria-hidden="true"
    >
      JS
    </span>
  );
}

function menuItems(
  node: LayoutNode,
  isRoot: boolean,
  actions: LayerActions,
  clip: ClipboardActions | undefined,
  rename: () => void,
): MenuItem[] {
  return editorCommands({
    surface: "layers",
    targetId: node.id,
    isRoot,
    isParent: canParent(node),
    device: "desktop",
    canDuplicate: !isRoot,
    canDelete: !isRoot,
    runners: {
      rename: actions.onRename ? rename : undefined,
      duplicate: actions.onDuplicate,
      saveSection: actions.onSaveSection,
      remove: actions.onDelete,
      moveUp: actions.onMoveUp,
      moveDown: actions.onMoveDown,
      copy: clip?.copy,
      paste: clip?.paste,
      copyStyle: clip?.copyStyle,
      pasteStyle: clip?.pasteStyle,
      pasteBlocked: clip?.pasteBlocked,
      pasteStyleBlocked: clip?.pasteStyleBlocked,
    },
  }).map((command) => ({
    label: command.label,
    run: () => command.run(),
    disabled: command.disabled,
    className: command.danger ? "emvb-danger-text" : undefined,
  }));
}

/** The row above or below `id` among the rows Layers shows, or `id` at either end. */
function visibleStep(layout: Layout, id: string, collapsed: Set<string>, by: 1 | -1): string {
  const ids = rows(layout.root, 0, collapsed).map((row) => row.node.id);
  const at = ids.indexOf(id);
  if (at === -1) return by === 1 ? nextInOrder(layout, id) : previousInOrder(layout, id);
  return ids[at + by] ?? id;
}

/** What a key does in the tree: select another row, toggle the selected one, or nothing. */
export function treeKey(
  event: { key: string; shiftKey: boolean; altKey?: boolean; ctrlKey?: boolean; metaKey?: boolean },
  layout: Layout,
  id: string,
  collapsed: Set<string>,
  node: LayoutNode | undefined,
): { select?: string; toggle?: true } | null {
  // W-233: Alt+arrows move the element and Ctrl/⌘ keys are shortcuts; the editor-wide handler owns
  // them. Selecting here first made the move act on the newly selected row instead.
  if (event.altKey || event.ctrlKey || event.metaKey) return null;
  switch (event.key) {
    // W-520: rows inside a collapsed element are skipped; selecting one re-opened the branch.
    case "ArrowDown":
      return { select: visibleStep(layout, id, collapsed, 1) };
    case "ArrowUp":
      return { select: visibleStep(layout, id, collapsed, -1) };
    case "Home":
      return { select: layout.root.id };
    case "End":
      return { select: rows(layout.root, 0, collapsed).at(-1)?.node.id };
    case "ArrowRight":
      return collapsed.has(id) ? { toggle: true } : { select: firstChild(layout, id) };
    case "ArrowLeft": {
      const open = !!node && canParent(node) && !collapsed.has(id) && nodeChildren(node).length > 0;
      return open ? { toggle: true } : { select: parentOf(layout, id) };
    }
    case "Enter":
      return { select: event.shiftKey ? parentOf(layout, id) : firstChild(layout, id) };
    default:
      return null;
  }
}

/** Whether a key or click target sits in a row's ··· button or its menu (W-258). */
const inRowMenu = (target: EventTarget | null): boolean =>
  target instanceof Element && target.closest(".emvb-layer-menu") !== null;

/**
 * After a row menu action the menu is gone and focus with it (W-258): put focus on the selected
 * row, unless the action moved focus somewhere on purpose (Rename's name field).
 */
function focusSelectedRow(tree: Element | null): void {
  const active = document.activeElement;
  if (active && active !== document.body && active.isConnected) return;
  tree?.querySelector<HTMLElement>('.emvb-layer-select[aria-current="true"]')?.focus();
}

/** Layers list (IA / W-018): tree with collapse, keyboard navigation, auto-expand to selection. */

/** Props whose text tells same-type elements apart in Layers (DESIGN.md, layer-row preview; W-143). */
const PREVIEW_PROP: Partial<Record<string, string>> = {
  heading: "text",
  text: "text",
  label: "text",
  link: "text",
  button: "text",
  "accordion-item": "summary",
  "tab-panel": "label",
  "menu-item": "text",
  // W-246: an icon's title names it ("Bell"); the default "Icon" says nothing the row doesn't.
  icon: "title",
};

/** The first line of the element's own text, or undefined when it has none. */
export function layerPreview(node: LayoutNode): string | undefined {
  const key = PREVIEW_PROP[node.type];
  if (!key) return undefined;
  const value = (node.props as Record<string, unknown>)[key];
  if (typeof value !== "string") return undefined;
  const first = value.trim().split("\n")[0]?.trim();
  if (node.type === "icon" && first?.toLowerCase() === "icon") return undefined;
  return first || undefined;
}

export function LayersPanel({
  layout,
  selectedId,
  onDropNew,
  onMoveTo,
  ...actions
}: {
  layout: Layout | null;
  selectedId: string | null;
} & LayerActions &
  LayersDropCallbacks) {
  const [collapsed, setCollapsed] = React.useState<Set<string>>(() => new Set());
  const [menuId, setMenuId] = React.useState<string | null>(null);
  const listRef = React.useRef<HTMLUListElement>(null);
  const [focusedId, setFocusedId] = React.useState<string | null>(null);
  const [draggedId, setDraggedId] = React.useState<string | null>(null);
  // W-268: rows are memoized, so they get callbacks that never change and call the latest
  // actions. Selecting a row then re-renders two rows, not all of them (300+ on a long page).
  const live = React.useRef(actions);
  live.current = actions;
  const canRename = !!actions.onRename;
  const canSaveSection = !!actions.onSaveSection;
  const rowActions = React.useMemo<LayerActions>(
    () => ({
      onSelect: (id) => live.current.onSelect(id),
      onDuplicate: (id) => live.current.onDuplicate(id),
      onMoveUp: (id) => live.current.onMoveUp(id),
      onMoveDown: (id) => live.current.onMoveDown(id),
      onDelete: (id) => live.current.onDelete(id),
      onRename: canRename ? (id, label) => live.current.onRename?.(id, label) : undefined,
      onSaveSection: canSaveSection ? (id) => live.current.onSaveSection?.(id) : undefined,
    }),
    [canRename, canSaveSection],
  );
  const onRowMenu = React.useCallback(
    (id: string, open: boolean) => setMenuId(open ? id : null),
    [],
  );
  const toggle = React.useMemo(() => toggleIn(setCollapsed), []);
  const expand = React.useCallback(
    (id: string) =>
      setCollapsed((current) => {
        if (!current.has(id)) return current;
        const next = new Set(current);
        next.delete(id);
        return next;
      }),
    [],
  );
  const items = React.useMemo(
    () => (layout ? rows(layout.root, 0, collapsed) : []),
    [layout, collapsed],
  );
  const depths = React.useMemo(
    () => new Map(items.map((row) => [row.node.id, row.depth])),
    [items],
  );
  const range = useLayersWindow(listRef, items.length);
  const windowed = range.pitch !== 0;
  const pins = new Set([layout?.root.id, selectedId, menuId, focusedId, draggedId]);
  const drag = useLayersDrop(
    {
      layout,
      depths,
      collapsed,
      expand,
      onDropNew,
      onMoveTo,
    },
    layerIndent,
    listRef,
  );

  // W-612: an open row menu closes when a press lands outside it, focus leaves the panel's
  // window (a click in the canvas frame), or focus moves out of it (Tab).
  React.useEffect(() => {
    if (!menuId) return;
    const close = () => setMenuId(null);
    const onPress = (event: Event) => {
      if (!inRowMenu(event.target)) close();
    };
    const onFocusOut = (event: FocusEvent) => {
      const to = event.relatedTarget;
      if (inRowMenu(event.target) && to instanceof Element && !inRowMenu(to)) close();
    };
    document.addEventListener("pointerdown", onPress, true);
    document.addEventListener("focusout", onFocusOut);
    window.addEventListener("blur", close);
    return () => {
      document.removeEventListener("pointerdown", onPress, true);
      document.removeEventListener("focusout", onFocusOut);
      window.removeEventListener("blur", close);
    };
  }, [menuId]);

  React.useEffect(() => {
    if (!layout || !selectedId) return;
    setCollapsed((current) => {
      if (current.size === 0) return current;
      const next = new Set(current);
      const parents = indexLayout(layout).parentOf;
      let id: string | undefined = selectedId;
      while (id) {
        next.delete(id);
        id = parents.get(id);
      }
      return next.size === current.size ? current : next;
    });
  }, [layout, selectedId]);

  const selectedVisible = selectedId !== null && depths.has(selectedId);
  React.useEffect(() => {
    if (!selectedVisible || !selectedId || !listRef.current) return;
    const row = listRef.current.querySelector(`[data-emvb-layer="${CSS.escape(selectedId)}"]`);
    row?.scrollIntoView({ block: "nearest" });
    // W-257: while a Layers row has focus, focus follows the selection (↑/↓, Enter).
    const active = document.activeElement;
    if (active?.classList.contains("emvb-layer-select") && listRef.current.contains(active)) {
      row?.querySelector<HTMLElement>(".emvb-layer-select")?.focus({ preventScroll: true });
    }
  }, [selectedVisible, selectedId]);

  if (!layout) return <p className="emvb-helper">{editorText("This page is empty.")}</p>;
  const shown = drag.shown;

  const tabStop = selectedVisible && selectedId ? selectedId : layout.root.id;
  const renderedRows: React.ReactNode[] = [];
  const spacer = (from: number, to: number) => {
    if (from >= to) return;
    renderedRows.push(
      <li
        key={`space-${from}`}
        role="presentation"
        aria-hidden="true"
        style={{ flex: "none", height: (to - from) * range.pitch - range.gap }}
      />,
    );
  };
  let next = 0;
  items.forEach(({ node, depth, position, siblings }, index) => {
    if (windowed && (index < range.first || index >= range.end) && !pins.has(node.id)) return;
    if (windowed) spacer(next, index);
    next = index + 1;
    renderedRows.push(
      <LayerRow
        key={node.id}
        node={node}
        depth={depth}
        position={position}
        siblings={siblings}
        tabStop={windowed ? node.id === tabStop : undefined}
        isRoot={node.id === layout.root.id}
        selected={node.id === selectedId}
        collapsed={collapsed.has(node.id)}
        menuOpen={menuId === node.id}
        onToggle={toggle}
        onMenu={onRowMenu}
        actions={rowActions}
        hasClipboard={!!actions.clipboard}
        clip={menuId === node.id ? actions.clipboard : undefined}
        dropMark={shown?.mark?.id === node.id ? shown.mark.kind : undefined}
      />,
    );
  });
  if (windowed) spacer(next, items.length);

  return (
    <div className="emvb-panel-body emvb-layers-body" data-emvb-panel="layers" {...drag.handlers}>
      <ul
        ref={listRef}
        className="emvb-layers"
        role="tree"
        aria-label={editorText("Layers")}
        style={windowed ? { overflowAnchor: "none" } : undefined}
        onFocusCapture={windowed ? (event) => setFocusedId(layerIdOf(event.target)) : undefined}
        onBlurCapture={(event) => {
          if (windowed && !event.currentTarget.contains(event.relatedTarget)) setFocusedId(null);
        }}
        onDragStartCapture={windowed ? (event) => setDraggedId(layerIdOf(event.target)) : undefined}
        onDragEnd={windowed ? () => setDraggedId(null) : undefined}
        onKeyDown={(event) => {
          const current = windowed ? (layerIdOf(event.target) ?? tabStop) : selectedId;
          if (!current) return;
          // W-258: keys on a row's ··· button or its menu belong to them (Enter opens the menu).
          if (inRowMenu(event.target)) return;
          const node = items.find((row) => row.node.id === current)?.node;
          const action = treeKey(event, layout, current, collapsed, node);
          if (!action) return;
          event.preventDefault();
          if (action.toggle) toggle(current);
          else if (action.select) actions.onSelect(action.select);
        }}
      >
        {renderedRows}
      </ul>
      {shown?.line && (
        <div
          className="emvb-layer-drop-line"
          data-emvb-layer-drop-line=""
          aria-hidden="true"
          style={{ top: shown.line.top, insetInlineStart: shown.line.start }}
        />
      )}
      {shown?.refusal && (
        <div
          className="emvb-invalid-label emvb-layer-drop-refusal"
          data-emvb-layer-drop-refusal=""
          aria-hidden="true"
          style={{ top: shown.refusal.top, insetInlineStart: shown.refusal.start }}
        >
          <ProhibitIcon size={14} aria-hidden="true" />
          <span>{shown.refusal.reason}</span>
        </div>
      )}
    </div>
  );
}

/** Collapses or expands a row; the same function every render (setState is stable). */
const toggleIn =
  (setCollapsed: React.Dispatch<React.SetStateAction<Set<string>>>) => (id: string) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

const layerIdOf = (target: EventTarget | null): string | null =>
  target instanceof Element
    ? (target.closest("[data-emvb-layer]")?.getAttribute("data-emvb-layer") ?? null)
    : null;

const LayerRow = React.memo(function LayerRow({
  node,
  depth,
  position,
  siblings,
  tabStop,
  isRoot,
  selected,
  collapsed,
  menuOpen,
  onToggle: toggleRow,
  onMenu: menuRow,
  actions,
  hasClipboard,
  clip,
  dropMark,
}: {
  node: LayoutNode;
  depth: number;
  position: number;
  siblings: number;
  tabStop?: boolean;
  isRoot: boolean;
  selected: boolean;
  collapsed: boolean;
  menuOpen: boolean;
  onToggle: (id: string) => void;
  onMenu: (id: string, open: boolean) => void;
  actions: LayerActions;
  /** Whether copy and paste exist (the root row's menu has only those). */
  hasClipboard: boolean;
  /** The clipboard, passed only to the row whose menu is open so the other rows stay memoized. */
  clip: ClipboardActions | undefined;
  /** W-1080: outlined as the drop's container, or as a refused drop. */
  dropMark?: "inside" | "invalid";
}) {
  const onToggle = () => toggleRow(node.id);
  const onMenu = (open: boolean) => menuRow(node.id, open);
  const Icon = elementIcon(node.type);
  const preview = layerPreview(node);
  const typeName = editorText(elementName(node.type) ?? node.type);
  // A label names the row in place of the type (W-157); the type stays in the tooltip.
  const name = node.editorLabel ?? typeName;
  // An extension element is named by its manifest label; its stored type (`ext:pkg/name`) stays in
  // the tooltip, so two extensions with the same label can still be told apart.
  const tooltipType =
    isExtensionType(node.type) && typeName !== node.type ? `${typeName} (${node.type})` : typeName;
  // Names and previews truncate, so the tooltip carries them in full (DESIGN.md, W-168).
  const tooltip = node.editorLabel
    ? `${node.editorLabel} (${tooltipType})`
    : preview
      ? `${tooltipType}: ${preview}`
      : tooltipType;
  const hasChildren = canParent(node) && nodeChildren(node).length > 0;
  const [renaming, setRenaming] = React.useState(false);
  const startRename = () => {
    if (actions.onRename) setRenaming(true);
  };
  // W-259: Escape in an open row menu closes it and returns to its ··· button; it doesn't also
  // reach the editor, which would clear the selection. W-260: ↑/↓/Home/End move between items.
  const menuList = React.useRef<HTMLDivElement | null>(null);
  const menuItemsEls = () =>
    [...(menuList.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])].filter(
      (item) => !(item as HTMLButtonElement).disabled,
    );
  React.useEffect(() => {
    if (menuOpen) menuItemsEls()[0]?.focus();
  }, [menuOpen]);
  const menuKeys = (event: React.KeyboardEvent<HTMLElement>) => {
    if (!menuOpen) {
      if (
        event.key === "ArrowDown" &&
        event.currentTarget.classList.contains("emvb-layer-menu-btn")
      ) {
        event.preventDefault();
        onMenu(true);
      }
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onMenu(false);
      const button = event.currentTarget
        .closest(".emvb-layer-menu")
        ?.querySelector<HTMLElement>(".emvb-layer-menu-btn");
      button?.focus();
      return;
    }
    const items = menuItemsEls();
    if (items.length === 0) return;
    const at = items.indexOf(document.activeElement as HTMLElement);
    const next =
      event.key === "ArrowDown"
        ? (at + 1) % items.length
        : event.key === "ArrowUp"
          ? (at <= 0 ? items.length : at) - 1
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? items.length - 1
              : -1;
    if (next < 0) return;
    event.preventDefault();
    event.stopPropagation();
    items[next]?.focus();
  };
  // W-256: Enter or Escape hands focus back to the row; leaving by click keeps the new focus.
  const selectButton = React.useRef<HTMLButtonElement | null>(null);
  const refocus = React.useRef(false);
  React.useEffect(() => {
    if (renaming || !refocus.current) return;
    refocus.current = false;
    selectButton.current?.focus();
  }, [renaming]);
  const finishRename = (text: string | null, byKey = false) => {
    refocus.current = byKey;
    setRenaming(false);
    if (text === null || !actions.onRename) return;
    const next = clipText(text.trim(), 80).trim() || undefined;
    if (next !== node.editorLabel) actions.onRename(node.id, next);
  };
  return (
    <li
      role="treeitem"
      aria-expanded={hasChildren ? !collapsed : undefined}
      aria-level={depth + 1}
      aria-posinset={position}
      aria-setsize={siblings}
    >
      <div
        className="emvb-layer-row"
        data-emvb-layer={node.id}
        data-emvb-drop={dropMark}
        style={{ paddingInlineStart: layerIndent(depth) }}
        onClick={() => actions.onSelect(node.id)}
      >
        {hasChildren ? (
          <span
            className="emvb-layer-caret"
            onClick={(event) => {
              event.stopPropagation();
              onToggle();
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                event.stopPropagation();
                onToggle();
              }
            }}
            role="button"
            tabIndex={-1}
            aria-label={editorText(collapsed ? "Expand" : "Collapse")}
          >
            {collapsed ? (
              <CaretRightIcon size={12} aria-hidden="true" />
            ) : (
              <CaretDownIcon size={12} aria-hidden="true" />
            )}
          </span>
        ) : (
          <span className="emvb-layer-caret" />
        )}
        {renaming ? (
          <RenameInput
            initial={node.editorLabel ?? ""}
            placeholder={typeName}
            onDone={finishRename}
          />
        ) : (
          <button
            ref={selectButton}
            type="button"
            tabIndex={tabStop === undefined ? undefined : tabStop ? 0 : -1}
            className="emvb-layer-select"
            aria-current={selected ? "true" : undefined}
            title={tooltip}
            data-emvb-layer-label={node.editorLabel ? "" : undefined}
            onDoubleClick={startRename}
            onKeyDown={(event) => {
              if (event.key === "F2") {
                event.preventDefault();
                event.stopPropagation();
                startRename();
              }
            }}
            draggable={!isRoot}
            onDragStart={(event) => {
              if (isRoot) {
                event.preventDefault();
                return;
              }
              event.dataTransfer.setData(EXISTING_ELEMENT_MIME, node.id);
              event.dataTransfer.effectAllowed = "move";
              dragStash.existing(node.id);
            }}
            onClick={() => actions.onSelect(node.id)}
          >
            <Icon size={16} aria-hidden="true" />
            <span className="emvb-layer-name">{name}</span>
            {preview ? <span className="emvb-layer-preview">{preview}</span> : null}
            {hasStateStyles(node) && <StateDot />}
            <JsBadge script={nodeScript(node)} />
            {node.audience && (
              <span
                className="emvb-js-badge emvb-ab-badge"
                title={editorMessage(audienceSummary(node.audience))}
                aria-hidden="true"
              >
                ◎
              </span>
            )}
            {node.variant && (
              <span
                className="emvb-js-badge emvb-ab-badge"
                title={editorText("A/B test {test}, variant {arm}", {
                  test: node.variant.test,
                  arm: node.variant.arm.toUpperCase(),
                })}
                aria-hidden="true"
              >
                {node.variant.arm.toUpperCase()}
              </span>
            )}
          </button>
        )}
        {(!isRoot || hasClipboard) && (
          <span className="emvb-layer-menu">
            <button
              type="button"
              className="emvb-layer-menu-btn"
              tabIndex={tabStop === undefined ? undefined : tabStop ? 0 : -1}
              aria-label={`${editorText("Actions for")} ${name}`}
              aria-expanded={menuOpen}
              onClick={(event) => {
                event.stopPropagation();
                onMenu(!menuOpen);
              }}
              onKeyDown={menuKeys}
            >
              <DotsThreeIcon size={16} weight="bold" aria-hidden="true" />
            </button>
            {menuOpen && (
              <div ref={menuList} className="emvb-layer-menu-list" role="menu" onKeyDown={menuKeys}>
                {menuItems(node, isRoot, actions, clip, startRename).map(
                  ({ label, run, className, disabled }) => (
                    <React.Fragment key={label}>
                      {/* UX-026: Delete sits apart from the other actions, as in Site styles. */}
                      {label === "Delete" && (
                        <hr className="emvb-layer-menu-sep" aria-hidden="true" />
                      )}
                      <button
                        type="button"
                        role="menuitem"
                        className={className}
                        disabled={disabled}
                        onClick={(event) => {
                          event.stopPropagation();
                          const tree = event.currentTarget.closest('[role="tree"]');
                          onMenu(false);
                          run(node.id);
                          window.setTimeout(() => focusSelectedRow(tree), 0);
                        }}
                      >
                        {editorText(label)}
                      </button>
                    </React.Fragment>
                  ),
                )}
                {pasteHint(clip) && (
                  <p className="emvb-layer-menu-hint" data-emvb-paste-hint="">
                    {editorMessage(pasteHint(clip) ?? "")}
                  </p>
                )}
              </div>
            )}
          </span>
        )}
      </div>
    </li>
  );
});

/** The inline name field (W-157): Enter or leaving saves, Escape cancels, empty clears the name. */
function RenameInput({
  initial,
  placeholder,
  onDone,
}: {
  initial: string;
  placeholder: string;
  onDone: (text: string | null, byKey?: boolean) => void;
}) {
  const [text, setText] = React.useState(initial);
  const done = React.useRef(false);
  const finish = (value: string | null, byKey = false) => {
    if (done.current) return;
    done.current = true;
    onDone(value, byKey);
  };
  return (
    <input
      className="emvb-layer-rename"
      aria-label={editorText("Layer name")}
      data-emvb-layer-rename=""
      value={text}
      placeholder={placeholder}
      maxLength={80}
      ref={(el) => {
        if (el && !done.current && document.activeElement !== el) {
          el.focus();
          el.select();
        }
      }}
      onClick={(event) => event.stopPropagation()}
      onChange={(event) => setText(event.target.value)}
      onBlur={() => finish(text)}
      onKeyDown={(event) => {
        event.stopPropagation();
        // Enter or Escape that ends an IME composition only finishes the word (W-606).
        if (event.nativeEvent.isComposing || event.keyCode === 229) return;
        if (event.key === "Enter") finish(text, true);
        if (event.key === "Escape") finish(null, true);
      }}
    />
  );
}

import { Button } from "@cloudflare/kumo";
import * as React from "react";
import { editorText } from "../../editor-language.ts";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  PencilSimpleIcon,
  PlusIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import {
  MAX_CAROUSEL_SLIDES,
  MAX_GALLERY_IMAGES,
  MAX_HOTSPOTS,
  MAX_PRICE_ITEMS,
  MAX_SHARE_LINKS,
  MAX_SOCIAL_LINKS,
  MAX_TABS,
  type FieldDescriptor,
  type LayoutNode,
} from "../../../../core/index.ts";
import { BUTTON } from "../../../ui.ts";
import {
  newAccordionItem,
  newCarouselSlide,
  newGalleryImage,
  newHotspot,
  newPriceListItem,
  newShareLink,
  newSocialLink,
  newTabPanel,
} from "../../dnd/new-element.ts";
import { DraftTextField } from "./DraftTextField.tsx";

/** Layout operations the list runs through the editor, so limits, history and Restore apply. */
export type ItemActions = {
  add: (parentId: string, node: LayoutNode) => void;
  /** Deletes with the editor's usual confirm and Restore toast. */
  remove: (id: string) => void;
  move: (id: string, direction: "up" | "down") => void;
};

type Kind = {
  noun: string;
  field: (n: number) => FieldDescriptor;
  make: (n: number) => LayoutNode;
  max?: number;
};

const KINDS: Record<string, Kind> = {
  accordion: {
    noun: "item",
    field: (n) => ({ key: "summary", kind: "text", label: editorText("Item {n} title", { n }) }),
    make: (n) => newAccordionItem(n),
  },
  tabs: {
    noun: "tab",
    field: (n) => ({ key: "label", kind: "text", label: editorText("Tab {n} label", { n }) }),
    make: (n) => newTabPanel(n),
    max: MAX_TABS,
  },
  // W-1024: each row edits the link's address; its network and name are in its own panel.
  "social-icons": {
    noun: "link",
    field: (n) => ({ key: "href", kind: "href", label: editorText("Link {n} address", { n }) }),
    make: (n) => newSocialLink(n),
    max: MAX_SOCIAL_LINKS,
  },
  // W-1019: each row edits the picture's alt text; the picture itself is chosen in its panel.
  gallery: {
    noun: "picture",
    field: (n) => ({ key: "alt", kind: "text", label: editorText("Picture {n} alt text", { n }) }),
    make: () => newGalleryImage(),
    max: MAX_GALLERY_IMAGES,
  },
  // W-1018: each row names a slide; its content is edited on the canvas.
  carousel: {
    noun: "slide",
    field: (n) => ({
      key: "label",
      kind: "text",
      label: editorText("Slide {n} name", { n }),
      optional: true,
    }),
    make: (n) => newCarouselSlide(n),
    max: MAX_CAROUSEL_SLIDES,
  },
  // W-1043: each row edits the item's title; its price and the rest are in its own panel.
  "price-list": {
    noun: "item",
    field: (n) => ({ key: "title", kind: "text", label: editorText("Item {n} title", { n }) }),
    make: (n) => newPriceListItem(n),
    max: MAX_PRICE_ITEMS,
  },
  // W-1047: each row names its link for screen readers; Edit picks the service in its panel.
  "share-buttons": {
    noun: "link",
    field: (n) => ({
      key: "label",
      kind: "text",
      label: editorText("Link {n} name", { n }),
      optional: true,
      message: "Leave it empty for Share on and the service's name.",
    }),
    make: (n) => newShareLink(n),
    max: MAX_SHARE_LINKS,
  },
  // W-1048: each row edits the marker's title; its place and note are in its own panel.
  hotspots: {
    noun: "marker",
    field: (n) => ({ key: "title", kind: "text", label: editorText("Marker {n} title", { n }) }),
    make: (n) => newHotspot(n),
    max: MAX_HOTSPOTS,
  },
};

/** True for the elements whose Content tab is a list of their items (W-130). */
export const hasItemList = (type: string) => type in KINDS;

const childrenOf = (node: LayoutNode): LayoutNode[] =>
  "children" in node && Array.isArray(node.children) ? (node.children as LayoutNode[]) : [];

/** One reorder of `kids`, moving `fromId` to `toIndex`. Same place or an unknown id changes nothing. */
/** Drag type for an item row, so text dragged from a title field never reorders. */
const ITEM_DRAG = "application/x-emvb-item";

export function reorderItems(
  kids: LayoutNode[],
  fromId: string,
  toIndex: number,
): LayoutNode[] | undefined {
  const from = kids.findIndex((item) => item.id === fromId);
  if (from < 0 || from === toIndex) return undefined;
  const next = kids.slice();
  const [moved] = next.splice(from, 1);
  if (!moved) return undefined;
  next.splice(toIndex, 0, moved);
  return next;
}

/** Fallback when no editor actions are wired (isolated panels): plain edits of the parent. */
function localActions(node: LayoutNode, onChange: (node: LayoutNode) => void): ItemActions {
  const kids = childrenOf(node);
  const set = (children: LayoutNode[]) => onChange({ ...node, children } as LayoutNode);
  return {
    add: (_parentId, child) => set([...kids, child]),
    remove: (id) => set(kids.filter((child) => child.id !== id)),
    move: (id, direction) => {
      const from = kids.findIndex((child) => child.id === id);
      const to = direction === "up" ? from - 1 : from + 1;
      if (from < 0 || to < 0 || to >= kids.length) return;
      const next = [...kids];
      const [moved] = next.splice(from, 1);
      if (moved) next.splice(to, 0, moved);
      set(next);
    },
  };
}

/**
 * Accordion items or Tabs panels as a list: title, edit (select it), move, delete, and Add
 * (W-130). Each item's content is its child elements, edited on the canvas.
 */
export function ItemList({
  node,
  onChange,
  onSelect,
  actions,
}: {
  node: LayoutNode;
  onChange: (node: LayoutNode) => void;
  onSelect: (id: string) => void;
  actions?: ItemActions;
}) {
  const kind = KINDS[node.type];
  const kids = childrenOf(node);
  // An added item's title field takes focus with its text selected, so typing names it (W-154).
  const listRef = React.useRef<HTMLDivElement>(null);
  const focusNew = React.useRef<string | null>(null);
  const ids = kids.map((child) => child.id).join(" ");
  React.useEffect(() => {
    const id = focusNew.current;
    if (!id || !ids.split(" ").includes(id)) return;
    focusNew.current = null;
    const field = listRef.current?.querySelector<HTMLInputElement>(
      `[data-emvb-item="${id}"] input`,
    );
    field?.focus();
    field?.select();
  }, [ids]);
  if (!kind) return null;
  const run = actions ?? localActions(node, onChange);
  const Noun = kind.noun === "tab" ? "Tab" : "Item";
  const full = kind.max !== undefined && kids.length >= kind.max;
  return (
    <div className="emvb-item-list" data-emvb-item-list={node.type} ref={listRef}>
      <h3 className="emvb-section-label">{editorText(kind.noun === "tab" ? "Tabs" : "Items")}</h3>
      {kids.length === 0 ? (
        <p className="emvb-helper" data-emvb-item-empty="">
          {editorText(
            kind.noun === "tab"
              ? "No tabs yet. Add a tab, then put elements in its panel on the canvas."
              : "No items yet. Add an item, then put elements in its body on the canvas.",
          )}
        </p>
      ) : (
        <ol className="emvb-trigger-list">
          {kids.map((child, index) => {
            const n = index + 1;
            return (
              <li
                key={child.id}
                className="emvb-item-row"
                data-emvb-item={child.id}
                draggable
                // W-611: in Chrome a draggable row drags itself when the mouse goes down in its
                // title field, so text can't be selected. The row only drags from outside a field.
                onPointerDown={(event) => {
                  const target = event.target instanceof Element ? event.target : null;
                  event.currentTarget.draggable = !target?.closest("input, textarea, select");
                }}
                onDragStart={(event) => {
                  // A text drag from the title field keeps the browser's own data (W-605).
                  if (event.target !== event.currentTarget) return;
                  event.dataTransfer.setData(ITEM_DRAG, child.id);
                  event.dataTransfer.effectAllowed = "move";
                }}
                onDragOver={(event) => {
                  if (!event.dataTransfer.types.includes(ITEM_DRAG)) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                }}
                onDrop={(event) => {
                  if (!event.dataTransfer.types.includes(ITEM_DRAG)) return;
                  event.preventDefault();
                  const next = reorderItems(kids, event.dataTransfer.getData(ITEM_DRAG), index);
                  if (next) onChange({ ...node, children: next } as LayoutNode);
                }}
              >
                <DraftTextField
                  field={kind.field(n)}
                  node={child}
                  onChange={(next) =>
                    onChange({
                      ...node,
                      children: kids.map((k) => (k.id === next.id ? next : k)),
                    } as LayoutNode)
                  }
                />
                <div className="emvb-item-actions">
                  <Button
                    type="button"
                    variant="ghost"
                    shape="square"
                    className={BUTTON}
                    aria-label={editorText(`Edit ${kind.noun} {n}`, { n })}
                    title={editorText(`Select ${kind.noun} {n} to edit its settings and content`, {
                      n,
                    })}
                    icon={<PencilSimpleIcon aria-hidden="true" />}
                    onClick={() => onSelect(child.id)}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    shape="square"
                    className={BUTTON}
                    aria-label={editorText(`Move ${kind.noun} {n} up`, { n })}
                    title={editorText(`Move ${kind.noun} {n} up`, { n })}
                    disabled={index === 0}
                    icon={<ArrowUpIcon aria-hidden="true" />}
                    onClick={() => run.move(child.id, "up")}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    shape="square"
                    className={BUTTON}
                    aria-label={editorText(`Move ${kind.noun} {n} down`, { n })}
                    title={editorText(`Move ${kind.noun} {n} down`, { n })}
                    disabled={index === kids.length - 1}
                    icon={<ArrowDownIcon aria-hidden="true" />}
                    onClick={() => run.move(child.id, "down")}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    shape="square"
                    className={BUTTON}
                    aria-label={editorText(`Delete ${kind.noun} {n}`, { n })}
                    title={editorText(`Delete ${kind.noun} {n}`, { n })}
                    icon={<TrashIcon aria-hidden="true" />}
                    onClick={() => run.remove(child.id)}
                  />
                </div>
              </li>
            );
          })}
        </ol>
      )}
      <Button
        type="button"
        variant="secondary"
        className={BUTTON}
        icon={<PlusIcon aria-hidden="true" />}
        disabled={full}
        onClick={() => {
          const fresh = kind.make(kids.length + 1);
          focusNew.current = fresh.id;
          run.add(node.id, fresh);
        }}
      >
        {editorText(`Add ${kind.noun}`)}
      </Button>
      {full && (
        <p className="emvb-helper">
          {editorText(`${Noun}s can show up to {max} ${kind.noun}s.`, { max: kind.max ?? 0 })}
        </p>
      )}
    </div>
  );
}

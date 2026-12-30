import * as React from "react";
import { canDrop, findNode, type DragSource, type Layout } from "../../../core/index.ts";
import {
  EXISTING_ELEMENT_MIME,
  idAt,
  NEW_ELEMENT_MIME,
  transferKinds,
  type Rect,
} from "../dnd/drop-target.ts";
import { newElement } from "../dnd/new-element.ts";
import type { Box } from "./SelectionOverlay.tsx";
import { scrollCanvasBy } from "./canvas-scroll.ts";
import { tabPanelIdForLabel } from "./tab-reveal.ts";
import { dragStash } from "../dnd/drag-stash.ts";

export type ResolvedDrop = {
  parentId: string;
  index: number;
  line: Box | null;
  outline: Rect | null;
};

type TransferKinds = ReturnType<typeof transferKinds>;

/**
 * The nearest `data-emvb-id` that belongs to this layout.
 * Synced section contents keep the part's ids, so a click walks up to the section on the page.
 */
function ownedId(target: EventTarget | null, layout: Layout | null): string | null {
  let el: Element | null = target && (target as Node).nodeType === 1 ? (target as Element) : null;
  while (el) {
    const id = el.getAttribute("data-emvb-id");
    if (id && (!layout || findNode(layout, id))) return id;
    el = el.parentElement;
  }
  return null;
}

/** Drag-scroll: within EDGE page pixels of the canvas top or bottom, each dragover scrolls STEP. */
const EDGE = 40;
const STEP = 20;

/** The canvas events, wired per load of its document (W-015 / W-019). */
export function useCanvasEvents({
  doc,
  frame,
  input,
  handlers,
  layoutRef,
  moveRef,
  dropRef,
  cancelled,
  clearDrag,
  resolveDrop,
  paintDrag,
  setHoverId,
  scale,
}: {
  doc: Document | null;
  frame: React.RefObject<HTMLIFrameElement | null>;
  /** The transparent layer over the frame that takes its pointer and drag events (W1172-1). */
  input: React.RefObject<HTMLDivElement | null>;
  /** The canvas zoom (W-158): the frame's on-screen size over its layout size. */
  scale?: React.RefObject<number>;
  handlers: React.RefObject<{
    onSelect: (id: string | null) => void;
    onEditText?: (id: string) => void;
  }>;
  layoutRef: React.RefObject<Layout | null>;
  moveRef: React.RefObject<(id: string, parentId: string, index: number) => void>;
  dropRef: React.RefObject<(type: string, parentId: string, index: number) => void>;
  cancelled: React.RefObject<boolean>;
  clearDrag: () => void;
  resolveDrop: (
    clientX: number,
    clientY: number,
    target: EventTarget | null,
    source?: DragSource | null,
  ) => ResolvedDrop | null;
  paintDrag: (
    transfer: DataTransfer | null,
    clientX: number,
    clientY: number,
    target: EventTarget | null,
  ) => boolean;
  setHoverId: (id: string | null) => void;
}) {
  const runDrop = React.useCallback(
    (
      x: number,
      y: number,
      target: EventTarget | null,
      transfer: DataTransfer | null,
      kinds: TransferKinds,
    ) => {
      const wasCancelled = cancelled.current;
      cancelled.current = false;
      const id = transfer?.getData(EXISTING_ELEMENT_MIME) || dragStash.id() || "";
      const type = transfer?.getData(NEW_ELEMENT_MIME) || dragStash.type() || "";
      const fresh = !kinds.existing && type ? newElement(type) : null;
      const source: DragSource | null =
        kinds.existing && id
          ? { kind: "existing", id }
          : fresh
            ? { kind: "new", node: fresh }
            : null;
      const next = resolveDrop(x, y, target, source);
      clearDrag();
      dragStash.clear();
      if (wasCancelled || !next) return;
      const current = layoutRef.current;
      if (!current) return;
      if (kinds.existing && id) {
        const allowed = canDrop(current, { kind: "existing", id }, next.parentId);
        if (!allowed.ok) return;
        moveRef.current(id, next.parentId, next.index);
        return;
      }
      if (kinds.neu && type) {
        const node = fresh;
        if (!node) return;
        const allowed = canDrop(current, { kind: "new", node }, next.parentId);
        if (!allowed.ok) return;
        dropRef.current(type, next.parentId, next.index);
      }
    },
    [cancelled, clearDrag, resolveDrop, layoutRef, moveRef, dropRef],
  );

  // W1172-1: WebKit invokes no listener inside a frame that may not run scripts, so every pointer
  // and drag event over the canvas lands on the input layer above it (in this document) and is
  // hit-tested into the page with elementFromPoint. One path for every engine.
  React.useEffect(() => {
    const iframe = frame.current;
    const layer = input.current;
    if (!iframe || !layer || !doc) return;
    const map = (event: MouseEvent) => {
      // The iframe may be scaled (W-158): screen pixels over it map back to page pixels.
      const rect = iframe.getBoundingClientRect();
      const zoom = scale?.current || 1;
      const x = (event.clientX - rect.left) / zoom;
      const y = (event.clientY - rect.top) / zoom;
      return { x, y, target: doc.elementFromPoint(x, y) ?? doc.body };
    };
    const scroller = () => doc.scrollingElement ?? doc.documentElement;
    const click = (event: MouseEvent) => {
      const { target } = map(event);
      const hit = tabPanelIdForLabel(target) ?? idAt(target);
      const id =
        hit && layoutRef.current && !findNode(layoutRef.current, hit)
          ? ownedId(target, layoutRef.current)
          : hit;
      handlers.current.onSelect(id);
      // The second click of a double-click reports detail 2 (W-097).
      if (event.detail === 2 && id) handlers.current.onEditText?.(id);
    };
    // Text on the canvas can still be selected by dragging, and copied (W-093).
    let anchor: { node: Node; offset: number } | null = null;
    const caret = (x: number, y: number) => {
      const position = doc.caretPositionFromPoint?.(x, y);
      if (position) return { node: position.offsetNode, offset: position.offset };
      const range = doc.caretRangeFromPoint?.(x, y);
      return range ? { node: range.startContainer, offset: range.startOffset } : null;
    };
    const down = (event: MouseEvent) => {
      if (event.button !== 0) return;
      const { x, y } = map(event);
      anchor = caret(x, y);
      doc.getSelection()?.removeAllRanges();
    };
    const up = () => {
      anchor = null;
    };
    const move = (event: MouseEvent) => {
      const { x, y, target } = map(event);
      const end = anchor && event.buttons & 1 ? caret(x, y) : null;
      if (anchor && end)
        doc.getSelection()?.setBaseAndExtent(anchor.node, anchor.offset, end.node, end.offset);
      setHoverId(ownedId(target, layoutRef.current));
    };
    const leave = () => setHoverId(null);
    const copy = (event: ClipboardEvent) => {
      const text = doc.getSelection()?.toString() ?? "";
      if (!text || !event.clipboardData) return;
      event.clipboardData.setData("text/plain", text);
      event.preventDefault();
    };
    const wheel = (event: WheelEvent) => {
      // Firefox reports pixels when deltaY is read before deltaMode.
      const { deltaX, deltaY } = event;
      const unit = [1, 16, doc.documentElement.clientHeight][event.deltaMode] ?? 1;
      scrollCanvasBy(scroller(), deltaX * unit, deltaY * unit);
    };
    // A finger drags the page, as it did in the frame (the layer sets touch-action: none).
    let finger: { x: number; y: number } | null = null;
    const touchDown = (event: PointerEvent) => {
      if (event.pointerType === "touch") finger = { x: event.clientX, y: event.clientY };
    };
    const touchMove = (event: PointerEvent) => {
      if (event.pointerType !== "touch" || !finger) return;
      const zoom = scale?.current || 1;
      scrollCanvasBy(
        scroller(),
        (finger.x - event.clientX) / zoom,
        (finger.y - event.clientY) / zoom,
      );
      finger = { x: event.clientX, y: event.clientY };
    };
    const touchUp = () => {
      finger = null;
    };
    const dragover = (event: DragEvent) => {
      const { x, y, target } = map(event);
      // Near the top or bottom edge the page scrolls, as the browser did over the frame.
      const edge = doc.documentElement.clientHeight;
      if (y < EDGE) scrollCanvasBy(scroller(), 0, -STEP);
      else if (y > edge - EDGE) scrollCanvasBy(scroller(), 0, STEP);
      if (!paintDrag(event.dataTransfer, x, y, target)) return;
      event.preventDefault();
    };
    const drop = (event: DragEvent) => {
      const kinds = transferKinds(event.dataTransfer);
      if (!kinds.neu && !kinds.existing) return;
      event.preventDefault();
      const { x, y, target } = map(event);
      runDrop(x, y, target, event.dataTransfer, kinds);
    };
    const dragleave = () => clearDrag();
    const listeners = [
      ["click", click],
      ["mousedown", down],
      ["mouseup", up],
      ["mousemove", move],
      ["mouseleave", leave],
      ["copy", copy],
      ["pointerdown", touchDown],
      ["pointermove", touchMove],
      ["pointerup", touchUp],
      ["pointercancel", touchUp],
      ["dragover", dragover],
      ["drop", drop],
      ["dragleave", dragleave],
    ] as const;
    for (const [type, listener] of listeners)
      layer.addEventListener(type, listener as EventListener);
    layer.addEventListener("wheel", wheel, { passive: true });
    return () => {
      for (const [type, listener] of listeners)
        layer.removeEventListener(type, listener as EventListener);
      layer.removeEventListener("wheel", wheel);
    };
  }, [doc, frame, input, runDrop, paintDrag, clearDrag, handlers, layoutRef, setHoverId, scale]);

  // Parent-document Esc / dragend while dragging from the Move handle / Layers / Add tile.
  // dragend fires on the source in the parent document (not the iframe), so clear here too.
  React.useEffect(() => {
    const finish = () => {
      cancelled.current = false;
      dragStash.clear();
      clearDrag();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (!dragStash.active()) return;
      cancelled.current = true;
      finish();
    };
    const onEnd = () => finish();
    window.addEventListener("keydown", onKey);
    window.addEventListener("dragend", onEnd);
    document.addEventListener("dragend", onEnd);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("dragend", onEnd);
      document.removeEventListener("dragend", onEnd);
    };
  }, [clearDrag, cancelled]);
}

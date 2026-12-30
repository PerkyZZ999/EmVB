/**
 * Canvas scrolling in the editor.
 *
 * Host site stylesheets are loaded into the canvas (W-327), and a stylesheet that sets
 * `html { scroll-behavior: smooth }` makes every programmatic wheel, touch or drag scroll start a
 * new smooth animation, which leaves scroll lagging far behind the pointer. The editor scrolls
 * the canvas itself, so it says "instant" explicitly instead of inheriting the host's CSS.
 */

/** Scrolls a canvas scroller by x/y page pixels with no smooth animation. */
export function scrollCanvasBy(scroller: Element, x: number, y: number): void {
  scroller.scrollBy({ left: x, top: y, behavior: "instant" });
}

/** Space left between a revealed element and the canvas edge, so its toolbar stays visible. */
const REVEAL_MARGIN = 24;

/** Scrolling needed to bring one axis of a box into view, or 0 when that axis already overlaps. */
function axisDelta(start: number, end: number, size: number, viewport: number): number {
  const fits = size + REVEAL_MARGIN * 2 <= viewport;
  if (end <= 0) return fits ? start - REVEAL_MARGIN : end - viewport + REVEAL_MARGIN;
  if (start >= viewport) return fits ? end - viewport + REVEAL_MARGIN : start - REVEAL_MARGIN;
  return 0;
}

/**
 * Scrolls an element that is completely out of the canvas viewport into view, as when selecting
 * it in Layers or jumping to it from the command palette. An element already (even partly)
 * visible is left alone, so clicking the canvas never scrolls under the pointer.
 */
export function revealInViewport(doc: Document, id: string | null): void {
  if (!id) return;
  const view = doc.defaultView;
  const element = doc.querySelector(`[data-emvb-id="${CSS.escape(id)}"]`);
  if (!view || !element) return;
  const rect = element.getBoundingClientRect();
  // A hidden element (display: none) has an empty box at 0,0.
  if (rect.width <= 0 || rect.height <= 0) return;
  const inView =
    rect.bottom > 0 && rect.top < view.innerHeight && rect.right > 0 && rect.left < view.innerWidth;
  if (inView) return;
  const left = axisDelta(rect.left, rect.right, rect.width, view.innerWidth);
  const top = axisDelta(rect.top, rect.bottom, rect.height, view.innerHeight);
  if (left !== 0 || top !== 0)
    scrollCanvasBy(doc.scrollingElement ?? doc.documentElement, left, top);
}

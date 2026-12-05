/**
 * W-1184 (W1172-1): the canvas frame runs no scripts and takes no input; a layer over it in the
 * editor document does, hit-testing into the page. Bombadil's steps click and press keys there,
 * as a person's mouse and keyboard do, never on elements inside the frame.
 */

const LAYER = "[data-emvb-canvas-input]";

function layer(document: Document): HTMLElement {
  const found = document.querySelector<HTMLElement>(LAYER);
  if (!found) throw new Error("The canvas input layer is missing");
  return found;
}

/** Clicks the layer over the middle of `element` (an element in the canvas frame). */
export function clickInCanvas(document: Document, element: Element) {
  const frame = document.querySelector<HTMLIFrameElement>("iframe[data-emvb-canvas]");
  if (!frame) throw new Error("The canvas frame is missing");
  const box = element.getBoundingClientRect();
  const outer = frame.getBoundingClientRect();
  // The frame may be zoomed (W-158): its on-screen width over its layout width.
  const zoom = frame.offsetWidth ? outer.width / frame.offsetWidth : 1;
  const init = {
    bubbles: true,
    cancelable: true,
    button: 0,
    detail: 1,
    clientX: outer.left + (box.left + box.width / 2) * zoom,
    clientY: outer.top + (box.top + box.height / 2) * zoom,
  };
  const target = layer(document);
  target.focus();
  for (const type of ["mousedown", "mouseup", "click"])
    target.dispatchEvent(new MouseEvent(type, init));
}

/** A key pressed with the canvas focused: it reaches the editor's window shortcuts. */
export function keyOnCanvas(
  document: Document,
  key: string,
  modifiers: { ctrlKey?: boolean; altKey?: boolean } = {},
) {
  const target = layer(document);
  target.focus();
  target.dispatchEvent(
    new KeyboardEvent("keydown", { key, ...modifiers, bubbles: true, cancelable: true }),
  );
}

import { describe, expect, test } from "bun:test";
import { revealInViewport, scrollCanvasBy } from "./canvas-scroll.ts";

const rect = (top: number, left: number, width: number, height: number): DOMRect =>
  ({
    top,
    left,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON: () => ({}),
  }) as DOMRect;

function canvas(
  box: DOMRect | null,
  viewport: { width: number; height: number } = { width: 800, height: 600 },
) {
  const calls: ScrollToOptions[] = [];
  const scroller = {
    scrollBy: (options: ScrollToOptions) => calls.push(options),
  } as unknown as Element;
  const element = box ? ({ getBoundingClientRect: () => box } as unknown as Element) : null;
  const doc = {
    defaultView: { innerWidth: viewport.width, innerHeight: viewport.height },
    querySelector: () => element,
    scrollingElement: scroller,
  } as unknown as Document;
  return { doc, calls };
}

describe("the editor canvas scrolls instantly, whatever host CSS asks for", () => {
  test("scrollCanvasBy says instant so a host's scroll-behavior: smooth cannot lag the wheel", () => {
    const calls: ScrollToOptions[] = [];
    const scroller = {
      scrollBy: (options: ScrollToOptions) => calls.push(options),
    } as unknown as Element;
    scrollCanvasBy(scroller, 12, -34);
    expect(calls).toEqual([{ left: 12, top: -34, behavior: "instant" }]);
  });
});

describe("selecting an off-screen element brings it into view", () => {
  test("an element already in view is left alone", () => {
    const { doc, calls } = canvas(rect(100, 100, 200, 40));
    revealInViewport(doc, "box0001");
    expect(calls).toEqual([]);
  });

  test("a partly visible element is left alone, so a canvas click does not scroll under the pointer", () => {
    const { doc, calls } = canvas(rect(580, 100, 200, 100));
    revealInViewport(doc, "box0001");
    expect(calls).toEqual([]);
  });

  test("a hidden element with an empty box is left alone", () => {
    const { doc, calls } = canvas(rect(0, 0, 0, 0));
    revealInViewport(doc, "box0001");
    expect(calls).toEqual([]);
  });

  test("a missing element is left alone", () => {
    const { doc, calls } = canvas(null);
    revealInViewport(doc, "box0001");
    expect(calls).toEqual([]);
  });

  test("an element below the viewport scrolls up just enough to show it with a margin", () => {
    const { doc, calls } = canvas(rect(900, 100, 200, 50));
    revealInViewport(doc, "box0001");
    expect(calls).toEqual([{ left: 0, top: 374, behavior: "instant" }]);
  });

  test("an element above the viewport scrolls down just enough to show it with a margin", () => {
    const { doc, calls } = canvas(rect(-200, 100, 200, 50));
    revealInViewport(doc, "box0001");
    expect(calls).toEqual([{ left: 0, top: -224, behavior: "instant" }]);
  });

  test("a tall element below the viewport shows its top, not its bottom", () => {
    const { doc, calls } = canvas(rect(900, 100, 200, 1000));
    revealInViewport(doc, "box0001");
    expect(calls).toEqual([{ left: 0, top: 876, behavior: "instant" }]);
  });

  test("a tall element above the viewport shows its bottom", () => {
    const { doc, calls } = canvas(rect(-1010, 100, 200, 1000));
    revealInViewport(doc, "box0001");
    expect(calls).toEqual([{ left: 0, top: -586, behavior: "instant" }]);
  });

  test("an element off the side scrolls horizontally as well", () => {
    const { doc, calls } = canvas(rect(100, 900, 100, 40));
    revealInViewport(doc, "box0001");
    expect(calls).toEqual([{ left: 224, top: 0, behavior: "instant" }]);
  });
});

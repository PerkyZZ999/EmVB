import * as React from "react";

const WINDOW_THRESHOLD = 200;
const OVERSCAN = 8;

type LayersWindow = { first: number; end: number; pitch: number; gap: number };
const WHOLE_LIST: LayersWindow = { first: 0, end: Infinity, pitch: 0, gap: 0 };
// Mount only enough rows to measure the real viewport before the first paint.
const UNMEASURED: LayersWindow = { first: 0, end: 40, pitch: 1, gap: 0 };

/** Compute the visible band in the outer panel's scroll coordinates, including its header. */
export function useLayersWindow(listRef: React.RefObject<HTMLUListElement | null>, count: number) {
  const [range, setRange] = React.useState<LayersWindow | null>(null);
  React.useLayoutEffect(() => {
    const list = listRef.current;
    const scroller = list?.closest<HTMLElement>(".emvb-panel");
    if (count < WINDOW_THRESHOLD) return;
    const measure = () => {
      if (!list || !scroller) {
        setRange(WHOLE_LIST);
        return;
      }
      const row = list.querySelector<HTMLElement>("[data-emvb-layer]");
      const gap = Number.parseFloat(getComputedStyle(list).rowGap) || 0;
      const height = row?.getBoundingClientRect().height ?? 0;
      if (height <= 0 || scroller.clientHeight <= 0) {
        setRange(WHOLE_LIST);
        return;
      }
      const pitch = height + gap;
      const viewport = scroller.getBoundingClientRect();
      const top = list.getBoundingClientRect().top;
      const first = Math.max(0, Math.floor((viewport.top - top) / pitch) - OVERSCAN);
      const end = Math.min(count, Math.ceil((viewport.bottom - top) / pitch) + OVERSCAN);
      setRange((previous) =>
        previous?.first === first &&
        previous.end === end &&
        previous.pitch === pitch &&
        previous.gap === gap
          ? previous
          : { first, end, pitch, gap },
      );
    };
    measure();
    if (!scroller) return;
    scroller.addEventListener("scroll", measure, { passive: true });
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(scroller);
    return () => {
      scroller.removeEventListener("scroll", measure);
      observer?.disconnect();
    };
  }, [count, listRef]);
  if (count < WINDOW_THRESHOLD) return WHOLE_LIST;
  return range ?? UNMEASURED;
}

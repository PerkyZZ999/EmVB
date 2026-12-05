import type { Campaign } from "./campaigns.ts";
import { rootId } from "./fixture.ts";

type Node = {
  id: string;
  type: string;
  props: Record<string, unknown>;
  children?: Node[];
  dir?: "rtl";
  htmlId?: string;
  style?: Record<string, unknown>;
};

const image = "/favicon.svg";
const heading = (id: string, text: string): Node => ({
  id,
  type: "heading",
  props: { text, level: 2 },
});
const panel = (id: string, label: string, children: Node[]): Node => ({
  id,
  type: "tab-panel",
  props: { label },
  children,
});

function carousel(
  label: string,
  perView: number,
  options: { rtl?: boolean; autoplay?: boolean; compact?: boolean } = {},
): Node {
  const prefix = label.toLowerCase();
  return {
    id: `car-${prefix}`,
    type: "carousel",
    props: {
      label,
      arrows: true,
      dots: true,
      perView,
      ...(options.autoplay ? { autoplay: true, interval: 3 } : {}),
    },
    ...(options.rtl ? { dir: "rtl" } : {}),
    ...(options.compact ? { style: { width: { value: 300, unit: "px" } } } : {}),
    children: Array.from({ length: options.compact ? 14 : 5 }, (_, index) => ({
      id: `${prefix}-slide-${index}`,
      type: "carousel-slide",
      props: { label: `Slide ${index + 1}` },
      children: [heading(`${prefix}-head-${index}`, `Slide ${index + 1}`)],
    })),
  };
}

function gallery(group: number, count: number): Node {
  return {
    id: `gallery-${group}`,
    type: "gallery",
    props: { lightbox: true, label: `Gallery ${group}` },
    children: Array.from({ length: count }, (_, index) => ({
      id: `picture-${group}-${index}`,
      type: "gallery-image",
      props: {
        src: image,
        alt: `Group ${group}, image ${index + 1}`,
        caption: `Caption ${group}/${index + 1}`,
      },
    })),
  };
}

function hotspot(group: number): Node {
  return {
    id: `hotspots-${group}`,
    type: "hotspots",
    props: { src: image, alt: `Map ${group}` },
    children: [20, 80].map((x, index) => ({
      id: `spot-${group}-${index}`,
      type: "hotspot",
      props: { title: `Point ${group}/${index + 1}`, text: "Details", x, y: 50, xMobile: 100 - x },
    })),
  };
}

export function publicLayout(schemaVersion: number, campaign: Campaign) {
  const anchor = "inside-nested-tabs";
  const shortHeadline = campaign === "headline-focus";
  const deadline =
    new Date(Math.ceil((Date.now() + 15_000) / 60_000) * 60_000).toISOString().slice(0, 16) +
    "+00:00";
  const children: Node[] = [
    {
      id: "anchor-button",
      type: "button",
      htmlId: "probe-anchor",
      props: { text: "Jump to nested tab", href: `#${anchor}` },
    },
    {
      id: "focus-alert",
      type: "alert",
      props: { variant: "info", text: "Dismiss this alert", dismissible: true },
    },
    {
      id: "outer-tabs",
      type: "tabs",
      props: {},
      children: [
        panel("outer-first", "Outer first", [heading("outer-heading", "Outer first panel")]),
        panel("outer-next", "Outer second", [
          ...(campaign === "carousel-hidden" ? [carousel("Tabbed", 3)] : []),
          {
            id: "inner-tabs",
            type: "tabs",
            props: {},
            children: [
              panel("inner-first", "Inner first", [heading("inner-heading", "Inner first panel")]),
              panel("inner-next", "Inner second", [
                { ...heading("anchor-heading", "Nested target"), htmlId: anchor },
              ]),
            ],
          },
        ]),
      ],
    },
    {
      id: "rot-title",
      type: "headline",
      props: {
        before: "Try",
        highlight: "Alpha",
        rotate: shortHeadline ? ["Beta"] : ["Beta", "Gamma"],
        rotating: true,
        interval: 1.5,
        turns: shortHeadline ? 1 : 5,
      },
    },
    {
      id: "running-count",
      type: "countdown",
      props: {
        target: campaign === "countdown-deadline" ? deadline : "2099-12-01T09:00+00:00",
        ticking: true,
      },
    },
    campaign === "carousel-gap"
      ? carousel("Responsive", 1, { compact: true })
      : carousel("Responsive", 3),
    carousel("RTL", 1, { rtl: true }),
    carousel("Autoplay", 1, { autoplay: true }),
    gallery(1, 3),
    gallery(2, 1),
    hotspot(1),
    hotspot(2),
  ];
  return {
    schemaVersion,
    root: {
      id: rootId,
      type: "container",
      props: {},
      style: { flexDirection: "column" },
      children,
    },
  };
}

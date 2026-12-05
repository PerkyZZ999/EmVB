/**
 * W-1171: every intentional difference between the places one layout renders (editor canvas,
 * preview, published page, static HTML export; node and Cloudflare). The differential spec
 * (`e2e/parity.e2e.ts`) ignores exactly these and reports anything else as a defect. Each entry
 * says why it differs; add one only with a reason a reviewer can check.
 */

/**
 * Element types removed from generated layouts: their output depends on the site's content, the
 * entry or the moment of rendering, not on the layout, so two targets legitimately differ.
 */
export const DATA_TYPES: Record<string, string> = {
  loop: "lists the site's entries, which differ per run and per runtime",
  "loop-empty": "only inside a Loop",
  pagination: "pages through a Loop",
  "data-table": "lists a collection's entries",
  "post-title": "the entry's own fields (theme parts and Loops)",
  "post-excerpt": "the entry's own fields",
  "post-content": "the entry's own fields",
  "post-image": "the entry's own fields",
  "post-link": "the entry's own fields",
  "post-date": "the entry's own fields",
  "post-author": "the entry's own fields",
  breadcrumbs: "the site's page tree and the entry's place in it",
  "language-switcher": "the entry's translations; the editor shows a note without them",
  toc: "the editor shows a placeholder for a page without headings",
  "part-ref": "another theme part's published content",
  form: "a forms-plugin form, which the editor shows as unbound",
  video: "the editor shows a still in place of the player (render/index.ts)",
  countdown: "the time left at the moment of rendering",
  "share-link":
    "points at the page's own address; the HTML export has none and leaves it out (W-1047), the canvas shows example.com",
  "theme-toggle":
    "its script reveals it on the page; the canvas, which runs no scripts, shows it ready (W-1067)",
};

/** Node fields stripped from generated layouts, and why. */
export const STRIPPED_FIELDS: Record<string, string> = {
  bind: "dynamic bindings read the entry and the site; the editor shows sample values",
  audience: "visitors get only their audience's elements; the editor shows them all (W-313)",
  variant: "visitors get one A/B arm; the editor shows every arm (W-312)",
  devices: "Hide on device: the editor canvas follows the device bar, not the frame width (W-116)",
  states: "hover/focus states: the editor previews them on the selected element only",
  entrance: "entrance animations run on the public page, never on the canvas",
};

/**
 * Canvas-only hints (CanvasFrame.tsx EDITOR_CANVAS_CSS) undone in the canvas before it is read:
 * they mark things for the editor and are never in the saved page CSS.
 */
export const CANVAS_ONLY_CSS: Record<string, string> = {
  ".emvb-image-missing{display:revert;min-width:revert;min-height:revert;background:revert}":
    "an image without a usable source shows a grey 48 px placeholder on the canvas only",
};

/**
 * Text and attribute values are compared well-formed: a lone surrogate (half an emoji) stays
 * as it is in the canvas DOM, but HTML sent as UTF-8 can't hold it and has U+FFFD in its place.
 * Both show the same replacement glyph.
 */

/** Attributes that only one target writes. */
export const IGNORED_ATTRIBUTES: Record<string, string> = {
  "data-emvb-id": "the canvas tags each element with its node id (render/index.ts mode editor)",
  "data-emvb-ready": "the canvas shows script-revealed widgets as ready",
  "data-emvb-bound": "the canvas marks bound elements",
  "data-emvb-audience": "the canvas marks audience-limited elements",
  contenteditable: "the canvas's inline text editing",
  spellcheck: "the canvas's inline text editing",
  "data-astro-cid": "Astro's scoping attribute (published and preview only)",
  loading: "the export and the canvas load images eagerly; the page lazily",
  decoding: "only the server's image service writes it",
  srcset: "only the server's image service writes it",
  sizes: "only the server's image service writes it",
  src: "image URLs: the export rewrites them to ../media/, the server to its image service",
  href: "links: the export rewrites site paths to its own folders",
  action: "forms and search: the export rewrites site paths",
};

/** Computed style properties compared on every element. */
export const STYLE_PROPERTIES = [
  "display",
  "position",
  "box-sizing",
  "flex-direction",
  "flex-wrap",
  "justify-content",
  "align-items",
  "row-gap",
  "column-gap",
  "grid-template-columns",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "border-top-width",
  "border-top-style",
  "border-top-left-radius",
  "font-size",
  "font-weight",
  "font-style",
  "line-height",
  "text-align",
  "text-transform",
  "color",
  "background-color",
  "opacity",
  "visibility",
  "overflow-x",
  "overflow-y",
  "z-index",
  "transform",
] as const;

/**
 * Per target, the computed properties it may legitimately change, with why. The canvas's own
 * chrome (outlines, hover rings) is drawn by the overlay above the frame, not inside it.
 */
export const TARGET_STYLE_EXCEPTIONS: Record<string, Record<string, string>> = {
  canvas: {
    cursor: "not compared",
  },
};

/**
 * Differences the differential found that are reported as defects and still open. Each is
 * neutralized only while it is listed here: delete the entry with the fix, and the spec holds
 * the targets to the canvas again.
 */
export const KNOWN_DEFECTS: Record<string, string> = {
  "laptop-width":
    "W-1171 ticket: the Desktop canvas lays a page out 1280 px wide (DEVICE_PREVIEW_PX.desktop), inside the Laptop range (1025–1366.98 px), but shows Desktop rules; at that width the site applies the Laptop ones (Hide on Laptop shows nothing, Hide on Desktop still shows, laptop styles apply), so the canvas shows a page no visitor gets. Generated layouts drop `laptop` and `desktop` from hiddenOn while this is open.",
  "body-margin":
    "W-1171 ticket: blank-canvas pages and the HTML export keep the browser's 8 px body margin, the canvas resets it to 0 (CanvasFrame SRCDOC), so the page is 16 px narrower and inset 8 px against what the editor shows. Which side is right is a design call.",
};

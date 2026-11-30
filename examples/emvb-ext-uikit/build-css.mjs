import { fileURLToPath } from "node:url";
import less from "less";

const uikit = import.meta.resolve("uikit/package.json");
const components = new URL("./src/less/components/", uikit);

// W-1156: UIkit has no dark theme. Under EmVB's dark condition (the system prefers dark and no Theme
// toggle chose light, or a Theme toggle or host root chose dark), text that sits on the page itself
// turns light. Elements with their own background (sections, cards, overlays, alerts, the modal
// dialog) keep UIkit's colours, and so does anything inside them.
const ownBackground =
  ":not(:is(.uk-section, .uk-card, .uk-overlay, .uk-alert, .uk-modal-dialog) *)";
const DARK_TEXT = "#f2f2f2";
const DARK_MUTED = "#c7c7c7";
const darkRules = [
  [".uk-button-text", `color:${DARK_TEXT}`],
  [".uk-button-text:hover", `color:${DARK_MUTED}`],
  [".uk-accordion-title", `color:${DARK_TEXT}`],
  [".uk-accordion-title:hover", `color:${DARK_MUTED}`],
  [".uk-subnav:not(.uk-subnav-pill) > * > :first-child", `color:${DARK_MUTED}`],
  [".uk-subnav:not(.uk-subnav-pill) > .uk-active > :first-child", `color:${DARK_TEXT}`],
  [".uk-subnav-pill > :not(.uk-active) > :first-child", `color:${DARK_MUTED}`],
  [".uk-subnav-pill > :not(.uk-active) > :first-child:hover", `color:#222`],
  [".uk-tab > * > :first-child", `color:${DARK_MUTED}`],
  [".uk-tab > .uk-active > :first-child", `color:${DARK_TEXT}`],
  [".uk-tab::before", `border-color:rgba(255,255,255,.2)`],
  [".uk-breadcrumb > * > *", `color:${DARK_MUTED}`],
  [".uk-breadcrumb > :last-child > *", `color:${DARK_TEXT}`],
  [".uk-article-meta", `color:${DARK_MUTED}`],
  [".uk-slidenav", `color:${DARK_MUTED}`],
  [".uk-slidenav:hover", `color:#fff`],
  ...[
    ".uk-button",
    ".uk-accordion-title",
    ".uk-subnav button",
    ".uk-tab button",
    ".uk-slidenav",
  ].map((selector) => [`${selector}:focus-visible`, `outline-color:${DARK_TEXT}`]),
];
// A rule ending in a class is left as written by EmVB's scoping, so each one names EmVB's dark
// condition itself. The condition goes before a pseudo-element, which must end the selector.
const darkRule = (...roots) =>
  darkRules
    .map(([selector, declarations]) => {
      const [element, pseudo] = selector.split("::");
      const target = `${element}${ownBackground}${pseudo ? `::${pseudo}` : ""}`;
      return `${roots.map((root) => `${root} ${target}`).join(",")}{${declarations}}`;
    })
    .join("\n");
const dark = `@media (prefers-color-scheme: dark){${darkRule(":root:not([data-theme]):not([data-emvb-theme])")}}
${darkRule('[data-theme="dark"]', '[data-emvb-theme="dark"]')}`;

const { css } = await less.render(
  `/*! UIkit 3.25.31, copyright YOOtheme, MIT. See LICENSE-UIkit.md. */
@import "variables.less";
@import "mixin.less";
@import "badge.less";
@import "button.less";
@import "card.less";
@import "alert.less";
@import "accordion.less";
@import "close.less";
@import "label.less";
@import "grid.less";
@import "width.less";
@import "overlay.less";
@import "position.less";
@import "container.less";
@import "section.less";
@import "subnav.less";
@import "breadcrumb.less";
@import "article.less";
@import "switcher.less";
@import "tab.less";
@import "slider.less";
@import "slidenav.less";
@import "modal.less";
@import "placeholder.less";
@import (reference) "inverse.less";

// Darker shades of UIkit's palette so white or tinted text meets WCAG AA contrast.
@badge-background: #0069c8;
@button-primary-background: #0069c8;
@card-primary-background: #0069c8;
@button-danger-background: #c8102e;
@alert-primary-color: #0058a8;
@alert-success-color: #146c43;
@alert-warning-color: #8a4b0f;
@alert-danger-color: #b0102a;
@label-background: #0069c8;
@label-success-background: #146c43;
@label-warning-background: #8a4b0f;
@label-danger-background: #c8102e;
@subnav-pill-item-active-background: #0069c8;
@tab-item-active-border: #0069c8;
@section-primary-background: #0069c8;
@global-muted-color: #666;
@slidenav-color: #666;
@slidenav-hover-color: #333;
@slidenav-active-color: #666;
@inverse-global-color: #fff;
@inverse-global-muted-color: fade(#fff, 92%);

.uk-badge {
  height: auto;
  min-height: @badge-size;
  max-inline-size: 100%;
  line-height: 1.35;
  overflow-wrap: anywhere;
}

// UIkit's base (left out) gives headings this margin and every element this focus ring.
.uk-card-title { margin: 0 0 @global-margin; }
.uk-button:focus-visible,
.uk-accordion-title:focus-visible,
.uk-subnav button:focus-visible,
.uk-tab button:focus-visible,
.uk-slidenav:focus-visible,
.uk-close:focus-visible {
  outline: 2px dotted @global-emphasis-color;
  outline-offset: 1px;
}

// The accordion title, switcher tabs, slider arrows and close icons are <button>s; UIkit's base
// (left out) would reset their look.
button.uk-accordion-title,
.uk-subnav button,
.uk-tab button,
button.uk-slidenav,
button.uk-close {
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  text-align: start;
  cursor: pointer;
}
button.uk-accordion-title { width: 100%; }
.uk-tab button { width: 100%; }

// UIkit's base hides [hidden]; without it the accordion's display: flow-root shows closed panels.
.uk-accordion-content[hidden] { display: none; }

// UIkit's utility component (left out) holds the overlay's frame.
.uk-inline {
  display: inline-block;
  position: relative;
  max-width: 100%;
  vertical-align: middle;
}

// UIkit's base (left out) sets the text colour that sections, overlays and the dialog inherit.
.uk-section-default,
.uk-section-muted,
.uk-overlay-default,
.uk-modal-dialog { color: @global-color; }
.uk-section-primary,
.uk-section-secondary,
.uk-overlay-primary { color: @inverse-global-color; }
.uk-overlay > :last-child,
.uk-modal-title { margin: 0; }
.uk-slidenav-container { margin-top: @global-margin; }

// UIkit's JS ignores reduced motion: drop the transitions it sets inline and the modal's fade.
@media (prefers-reduced-motion: reduce) {
  .uk-transition,
  .uk-modal,
  .uk-modal-dialog { transition: none !important; }
}
`,
  { paths: [fileURLToPath(components)] },
);

// UIkit styles tab and subnav items as links; EmVB writes the Switcher's tabs as buttons and the
// current page of a Subnav as a span.
const items = css.replace(
  /(\.uk-(?:tab|subnav)[\w-]*\s*>\s*(?:\*|\.uk-[\w-]+)\s*>\s*)a\b/g,
  "$1:is(a, button, span)",
);

await Bun.write(new URL("./src/uikit.css", import.meta.url), `${items}\n${dark}\n`);
// The runtime is UIkit's own core bundle (Accordion, Switcher, Tab, Modal, Alert, Grid; no icon set)
// followed by its Slider component, both copied unchanged.
const dist = new URL("./dist/js/", uikit);
await Bun.write(
  new URL("./src/uikit-runtime.min.js", import.meta.url),
  `${await Bun.file(new URL("uikit-core.min.js", dist)).text()}\n${await Bun.file(new URL("components/slider.min.js", dist)).text()}`,
);

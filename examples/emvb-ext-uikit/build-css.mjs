import { fileURLToPath } from "node:url";
import less from "less";

const uikit = import.meta.resolve("uikit/package.json");
const components = new URL("./src/less/components/", uikit);
const { css } = await less.render(
  `/*! UIkit 3.25.31, copyright YOOtheme, MIT. See LICENSE-UIkit.md. */
@import "variables.less";
@import "mixin.less";
@import "badge.less";
@import "button.less";
@import "card.less";
@import "alert.less";
@import "accordion.less";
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
.uk-accordion-title:focus-visible {
  outline: 2px dotted @global-emphasis-color;
  outline-offset: 1px;
}

// The accordion title is a <button>; UIkit's base (left out) would reset its look.
button.uk-accordion-title {
  width: 100%;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  text-align: start;
  cursor: pointer;
}

// UIkit's base hides [hidden]; without it the accordion's display: flow-root shows closed panels.
.uk-accordion-content[hidden] { display: none; }

// UIkit's JS ignores reduced motion: drop the height transition it sets inline.
@media (prefers-reduced-motion: reduce) {
  .uk-accordion .uk-transition { transition: none !important; }
}
`,
  { paths: [fileURLToPath(components)] },
);

await Bun.write(new URL("./src/uikit.css", import.meta.url), css);
// The runtime is UIkit's own core bundle (Accordion included, no icon set), copied unchanged.
await Bun.write(
  new URL("./src/uikit-core.min.js", import.meta.url),
  Bun.file(new URL("./dist/js/uikit-core.min.js", uikit)),
);

import { fileURLToPath } from "node:url";
import less from "less";

const components = new URL("./src/less/components/", import.meta.resolve("uikit/package.json"));
const { css } = await less.render(
  `/*! UIkit 3.25.31, copyright YOOtheme, MIT. See LICENSE-UIkit.md. */
@import "variables.less";
@import "mixin.less";
@import "badge.less";
@import (reference) "inverse.less";

@badge-background: #0069c8;

.uk-badge {
  height: auto;
  min-height: @badge-size;
  max-inline-size: 100%;
  line-height: 1.35;
  overflow-wrap: anywhere;
}
`,
  { paths: [fileURLToPath(components)] },
);

await Bun.write(new URL("./src/badge.css", import.meta.url), css);

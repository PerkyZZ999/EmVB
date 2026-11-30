# @perkyzz/emvb-kit-pure

Pure.css 3.1.0 elements for EmVB, with Pure's own class names:

- **Pure Link Button** (`pure-button`, `pure-button-primary`): a link with Default and Primary
  variants. It keeps native link semantics and uses EmVB's URL sanitizer.
- **Pure Table** (`pure-table`, `pure-table-bordered`, `pure-table-horizontal`,
  `pure-table-striped`): a caption, a header row of `<th scope="col">` and body rows, typed in a
  textarea one row per line with cells separated by `|`.
- **Pure Horizontal Menu** (`pure-menu`, `pure-menu-horizontal`, `pure-menu-list`,
  `pure-menu-item`, `pure-menu-link`, `pure-menu-selected`): a named `<nav>` of `Label | URL`
  lines. The current link gets `aria-current="page"`.
- **Pure Grid** (`pure-g`) and **Pure Grid Unit** (`pure-u-1`, `pure-u-1-2`, `pure-u-1-3`,
  `pure-u-2-3`, `pure-u-1-4`, `pure-u-3-4`): a row that takes only Grid Units, each with a width
  and a slot for your own content.

Install it next to [EmVB](https://emvb.dev) (`@perkyzz/emvb`):

```bash
npm i @perkyzz/emvb-kit-pure
```

Then register it in `astro.config`:

```js
import { emvb } from "@perkyzz/emvb";
import pure from "@perkyzz/emvb-kit-pure";

emvb({ extensions: [pure] });
```

In the [EmVB repository](https://github.com/PerkyZZ999/EmVB/tree/main/examples/emvb-ext-pure), run `bun run build:css` in this package to rebuild the bundled stylesheet from the pinned
`purecss` package. It takes the Buttons, Tables, Grids (core and units) and Menus (core,
horizontal and skin) modules, leaves out Base (Pure's global reset) and the legacy `opera-only`
selector, and appends `src/overrides.css` (focus rings, contrast fixes and grid unit widths).
Pure.css reads no CSS variables, so the elements do not follow EmVB's Site styles. The upstream
[Pure.css license](LICENSE-Pure.css.txt) applies to the bundled modules.

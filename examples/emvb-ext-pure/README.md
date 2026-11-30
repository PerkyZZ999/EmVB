# @perkyzz/emvb-kit-pure

Pure.css 3.1.0 elements for EmVB, with Pure's own class names:

| Element                              | Pure classes                                                                                                                                                                    | What it is                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Pure Link Button**                 | `pure-button`, `pure-button-primary`, `pure-button-active`, `pure-button-disabled`, `pure-button-xsmall` … `pure-button-xlarge`                                                 | A link with the Default, Primary, Active and Disabled look variants and five sizes. It keeps native link semantics and uses EmVB's URL sanitizer. **Disabled look** renders a link without a URL (`aria-disabled="true"`), so it can't be followed or focused. Pure's docs size buttons with their own `button-small` classes; the kit names them `pure-button-small` and so on, with the same sizes. |
| **Pure Table**                       | `pure-table`, `pure-table-bordered`, `pure-table-horizontal`, `pure-table-striped`                                                                                              | A caption, a header row of `<th scope="col">` and body rows, typed in a textarea one row per line with cells separated by `\|`.                                                                                                                                                                                                                                                                       |
| **Pure Horizontal Menu**             | `pure-menu`, `pure-menu-horizontal`, `pure-menu-list`, `pure-menu-item`, `pure-menu-link`, `pure-menu-selected`                                                                 | A named `<nav>` of `Label \| URL` lines. The current link gets `aria-current="page"`.                                                                                                                                                                                                                                                                                                                 |
| **Pure Vertical Menu**               | the same, without `pure-menu-horizontal`                                                                                                                                        | The same links, one under the other.                                                                                                                                                                                                                                                                                                                                                                  |
| **Pure Dropdown Menu**               | the horizontal menu's, plus `pure-menu-has-children`, `pure-menu-children`                                                                                                      | A horizontal menu whose line with only a label starts a dropdown; the `- Label \| URL` lines under it are its links. Each dropdown is a native `<details>`, so it opens with a click, Enter or Space and needs no script (Pure's example script is not used). It stays open until it is toggled again.                                                                                                |
| **Pure Grid** and **Pure Grid Unit** | `pure-g`, `pure-u-1`, `pure-u-1-2`, `pure-u-1-3`, `pure-u-2-3`, `pure-u-1-4`, `pure-u-3-4`, and `pure-u-sm-*`, `pure-u-md-*`, `pure-u-lg-*`, `pure-u-xl-*` with the same widths | A row that takes only Grid Units, each with a width, a width from each of Pure's breakpoints (568, 768, 1024 and 1280 px; "Same as smaller screens" adds no class), and a slot for your own content.                                                                                                                                                                                                  |
| **Pure Image Grid**                  | `pure-g`, the unit classes above, `pure-img`                                                                                                                                    | Images typed as `URL \| Alt text` lines, each a responsive `pure-img` in its own unit, with the same width settings as a Grid Unit. An empty alt text marks a decorative image. For images from the media library, put Image elements in a Pure Grid's units instead.                                                                                                                                 |

Pages built with the 1.5 kit render unchanged: the size and breakpoint settings are new optional
settings, and a button or unit without them has the classes it had.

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
horizontal, dropdown and skin) modules, leaves out Base (Pure's global reset, except its `pure-img`
rule, copied into the overrides) and the legacy `opera-only` selector, and appends
`src/overrides.css` (focus rings, contrast fixes, button sizes, the dropdown's `<details>` and grid
unit widths). It then writes the breakpoint widths itself instead of taking Pure's Responsive Grids
module: EmVB wraps each Grid Unit in its own element, so that wrapper takes the width, and only the
six widths the elements offer are needed. The stylesheet is 13.0 KB (8.8 KB in 1.5). The upstream
[Pure.css license](LICENSE-Pure.css.txt) applies to the bundled modules.

## Colours and fonts

Pure.css reads no CSS custom properties, so there is nothing to map Site styles onto: the elements
keep Pure's own colours and inherit the page's font. Where Pure's shades are under 4.5:1 for text
(the menu link grey, the primary button blue), the kit uses a darker one.

Pure has no dark theme, and its menu and table text is a fixed dark grey on a transparent
background. In dark mode the kit switches those to light shades with at least 4.5:1 contrast on a
background of `#1d1d1d` or darker: menu links and headings, the selected link, the hover and
dropdown backgrounds, the table caption, text, header and stripes. Dark mode follows EmVB's own Site
styles colours: the visitor's system prefers dark and no Theme toggle chose light, a Theme toggle
chose dark, or the host page's root has `data-theme="dark"`. The kit doesn't paint the page, so give
the page (or a Site styles colour named Background, with a dark value) a dark background. Buttons
keep Pure's colours, which carry their own background.

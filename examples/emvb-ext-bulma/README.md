# @perkyzz/emvb-kit-bulma

Bulma 1.0.4 components for EmVB, with Bulma's native (prefixed) class names:

| Element                   | Markup and classes                                                                                          | Settings                                                                                                       |
| ------------------------- | ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| **Bulma Card**            | `div.bulma-card` > `div.bulma-card-header` > `hN.bulma-card-header-title`, then `div.bulma-card-content`    | Title, heading level (H2–H6), optional intro text. Drop your own content into the card's **Body** slot.        |
| **Bulma Button** (a link) | `a.bulma-button`                                                                                            | Text, URL, colour, size (`bulma-is-small`, `-medium`, `-large`)                                                |
| **Bulma Tag**             | `span.bulma-tag`                                                                                            | Short text, colour                                                                                             |
| **Bulma Notification**    | `div.bulma-notification`                                                                                    | Text, colour                                                                                                   |
| **Bulma Box**             | `div.bulma-box`                                                                                             | Drop your own content into its **Content** slot.                                                               |
| **Bulma Hero**            | `section.bulma-hero` > `div.bulma-hero-body` > `hN.bulma-title`, `p.bulma-subtitle`                         | Title, heading level (H1–H6), optional subtitle, colour, height. Its **Content** slot sits under them.         |
| **Bulma Message**         | `article.bulma-message` > `div.bulma-message-header`, `div.bulma-message-body`                              | Optional title, text, colour. Its **Body** slot follows the text.                                              |
| **Bulma Columns**         | `div.bulma-columns`                                                                                         | Side by side on phones too (`bulma-is-mobile`), wrap (`-multiline`), centre vertically (`-vcentered`).         |
| **Bulma Column**          | `div.bulma-column`, only inside Columns                                                                     | Width: auto, narrow, full, three quarters, two thirds, half, one third, one quarter. **Content** slot.         |
| **Bulma Media Object**    | `article.bulma-media` > `figure.bulma-media-left` > `p.bulma-image` > `img`, then `div.bulma-media-content` | Image URL, alt text, image size (48–128 px). Without an image URL it shows the content alone.                  |
| **Bulma Level**           | `div.bulma-level` > `div.bulma-level-item`                                                                  | Items, one `Label \| Value` per line (up to 6)                                                                 |
| **Bulma Breadcrumb**      | `nav.bulma-breadcrumb[aria-label]` > `ul` > `li` > `a`                                                      | Name, links (`Label \| URL` per line; the last line is the current page, `aria-current="page"`), separator     |
| **Bulma Pagination**      | `nav.bulma-pagination[aria-label]` > previous, next, `ul.bulma-pagination-list`                             | Name, number of pages, current page, page URL with `{n}`, previous and next text, alignment                    |
| **Bulma Progress**        | `div.bulma-progress[role=progressbar]`                                                                      | Label, value (0–100 %), colour                                                                                 |
| **Bulma Table**           | `div.bulma-table-container` > `table.bulma-table`                                                           | Caption, rows (`\|` between cells; the first line is the header), borders, stripes, compact, hover, full width |

Colours are Bulma's `bulma-is-primary`, `-link`, `-info`, `-success`, `-warning` and `-danger`, or
Default for none.

Notes on a few elements:

- **Card:** cards saved before the body slot keep their body text: it shows above any slot content
  and can be cleared in the inspector.
- **Columns** take only **Bulma Column** elements, and a Column only lives inside Columns. Bulma
  stacks the columns on phones unless "Side by side on phones too" is on. EmVB wraps each Column in
  its own `div`, so the kit's stylesheet gives that wrapper the column's width.
- **Pagination** shows the first and last page, the pages beside the current one, and `…` for the
  gaps. Previous on the first page and Next on the last are disabled (no link,
  `aria-disabled="true"`). The current page has `aria-current="page"`.
- **Progress:** EmVB's output has no `<progress>` tag, so the bar is a `div` with
  `role="progressbar"`, the label as its name and the value as `aria-valuetext`. It uses Bulma's
  progress colours; the label and value also show as text above the bar.
- **Tabs are not in the kit.** EmVB's own Tabs element is the accessible way to make tabs (keyboard
  and screen-reader support, no-script fallback). An extension can only give an element one slot,
  so a Bulma Tabs element couldn't hold your own content per tab, and Bulma's tab styles target
  its own `ul > li > a` markup, not EmVB's tab buttons. Use EmVB's Tabs.

The stylesheet holds only these components and Bulma's light and dark theme variables. Bulma's
reset and generic base styles are left out, and EmVB scopes the theme variables to the
extension's wrapper, so the rest of the page keeps its own look. Buttons, breadcrumb links and
pagination links add a 2 px outline for keyboard focus.

## Colours and fonts

Bulma's colours come from its own `--bulma-*` variables and are **not** linked to Site styles.
Bulma reads each colour as separate hue, saturation and lightness variables and derives its shades
from them, while EmVB's design variables are whole colour values, so a Site styles colour can't be
fed in without breaking Bulma's light, dark and hover shades. Fonts are not set by the kit either:
Bulma's font family lives in its base styles, which are left out, so the elements use your site's
fonts.

The elements follow dark mode the way EmVB's own Site styles colours do: Bulma's dark theme applies
when the visitor's system prefers dark and no Theme toggle chose light, when a Theme toggle chose
dark, and when the host page's root has `data-theme="dark"`. Boxes, cards, tables and messages paint
their own dark backgrounds; breadcrumbs, levels and pagination don't, so on a dark page give the page
(or a Site styles colour named Background, with a dark value) a dark background. A host theme that
stays light while the system is dark gets Bulma's light theme only if it sets `data-theme="light"`
on its root.

## Install

Install it next to [EmVB](https://emvb.dev) (`@perkyzz/emvb`):

```bash
npm i @perkyzz/emvb-kit-bulma
```

Then register it in `astro.config`:

```js
import { emvb } from "@perkyzz/emvb";
import bulma from "@perkyzz/emvb-kit-bulma";

emvb({ extensions: [bulma] });
```

In the [EmVB repository](https://github.com/PerkyZZ999/EmVB/tree/main/examples/emvb-ext-bulma), run `bun run build:css` in this package to rebuild `src/bulma.css` from the pinned `bulma`
package (`src/bulma.scss`, `build-css.ts`). The [upstream license](LICENSE-Bulma.txt) applies to
the compiled component styles.

# @perkyzz/emvb-kit-carbon

IBM Carbon elements for EmVB, with Carbon's own `cds--` class names and its White theme scoped to
each element:

| Element                        | Add panel | Markup and classes                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------ | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Carbon Link Button**         | Content   | A real link, `cds--btn` with `cds--btn--primary`, `--secondary`, `--tertiary`, `--ghost` or `--danger`, and a visible keyboard focus ring.                                                                                                                                                                                                               |
| **Carbon Tag**                 | Content   | `cds--tag` in one of Carbon's colours (`cds--tag--gray`, `--blue`, `--red`, `--outline` and the rest) around a `cds--tag__label`.                                                                                                                                                                                                                        |
| **Carbon Tile**                | Layout    | A `cds--tile` box with an optional heading (H2 to H6). Drop your own elements inside it.                                                                                                                                                                                                                                                                 |
| **Carbon Inline Notification** | Content   | `cds--inline-notification` with the Info, Success, Warning or Error kind, a title and an optional subtitle. Errors are `role="alert"`, the others `role="status"`; the kind is also named for screen readers. There is no close button or icon.                                                                                                          |
| **Carbon Accordion**           | Layout    | A `cds--accordion` (chevron at the end or start) that holds **Carbon Accordion Panels** only.                                                                                                                                                                                                                                                            |
| **Carbon Accordion Panel**     | Layout    | A native `<details class="cds--accordion__item">` with a `cds--accordion__heading` summary, a title and Carbon's chevron. Drop your own elements inside it; set **Open at first** to show it open. The browser opens and closes it with the mouse or the keyboard (Enter, Space) and tells screen readers whether it is expanded, with no script.        |
| **Carbon Breadcrumb**          | Content   | `<nav aria-label>` around an `ol.cds--breadcrumb` of `cds--breadcrumb-item`s with `cds--link` links. One item per line, `Label \| URL`; the last line is the current page (`aria-current="page"`, no link). A URL EmVB refuses (such as `javascript:`) leaves its item as plain text.                                                                    |
| **Carbon Link**                | Content   | A real link with `cds--link`, Small, Medium or Large, and optionally `cds--link--inline` (underlined, for links inside text).                                                                                                                                                                                                                            |
| **Carbon Progress Bar**        | Content   | `cds--progress-bar` (Big or Small) with a label, the percentage written out, an optional helper text, and a `role="progressbar"` track with `aria-valuenow`. The fill reads the value from `--cds-emvb-value`.                                                                                                                                           |
| **Carbon Structured List**     | Content   | A `<table class="cds--structured-list">` with `scope="col"` header cells, optionally condensed. The first line is the header, cells are split by `\|`.                                                                                                                                                                                                   |
| **Carbon Data Table**          | Content   | A `cds--data-table-container` with an optional title (H2 to H6) and description, and a static `cds--data-table` (five row heights, optional zebra stripes) with `scope="col"` header cells. Rows as in the Structured List. A wide table scrolls sideways in a focusable, labelled region. No sorting, selection or toolbar: those need Carbon's script. |
| **Carbon Code Snippet**        | Content   | A static `cds--snippet` (single or multi-line, `cds--snippet--no-copy`) in a focusable, labelled region that scrolls with the keyboard. No copy or "show more" button: Carbon's need its script. A single-line snippet joins its lines.                                                                                                                  |

Carbon's Tabs are not in the kit yet. EmVB's own Tabs element is the way to get tabs without a
script, but a kit element can't hand its slot to it, and a tabs element can't list the labels of
the panels inside it until extensions can see their children. Use EmVB's Tabs element meanwhile.

Install it next to [EmVB](https://emvb.dev) (`@perkyzz/emvb`):

```bash
npm i @perkyzz/emvb-kit-carbon
```

Then register it in `astro.config`:

```js
import { emvb } from "@perkyzz/emvb";
import carbon from "@perkyzz/emvb-kit-carbon";

emvb({ extensions: [carbon] });
```

Pages get the stylesheet only when they show one of these elements.

## Colours and fonts

The elements use Carbon's White theme, scoped to each element, and IBM Plex Sans and Mono when your
site loads them (the kit loads no fonts; otherwise your system's sans-serif and monospace). They are
not mapped to your Site styles:

- Carbon reads its colours from `--cds-*` custom properties, but Site styles colours have names you
  choose, and an element's render can't see them, so there is no fixed name to map from.
- Carbon pairs each colour with its text colour for contrast (white text on `--cds-interactive`); a
  Site styles colour put in its place could fail the 4.5:1 text contrast without any warning.
- Carbon's font stacks are written in its CSS, not read from a custom property.

In dark mode the elements switch to Carbon's Gray 100 theme, the way EmVB's own Site styles colours
follow it: when the visitor's system prefers dark and no Theme toggle chose light, when a Theme
toggle chose dark, and when the host page's root has `data-theme="dark"`. Tiles, notifications,
buttons and tables paint their own backgrounds; links, breadcrumbs, accordions and lists don't, so
on a dark page give the page (or a Site styles colour named Background, with a dark value) a dark
background such as Gray 100's `#161616`. A host theme that stays light while the system is dark
gets the White theme only if it sets `data-theme="light"` on its root.

In the [EmVB repository](https://github.com/PerkyZZ999/EmVB/tree/main/examples/emvb-ext-carbon), run `bun run build:css` in this package to rebuild `src/carbon.css` from the pinned
`@carbon/styles` (Button, Tag, Tile, Inline Notification, Accordion, Breadcrumb, Link, Progress Bar,
Structured List, Data Table, Code Snippet and the theme, without Carbon's global reset). The
stylesheet is about 347 KB. The [upstream license](LICENSE-Carbon.txt) applies to the compiled component styles.

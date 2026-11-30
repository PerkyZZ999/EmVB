# @perkyzz/emvb-kit-uikit

UIkit 3.25.31 elements for EmVB, with UIkit's own class names and markup:

| Element                                                                                                                                | Add panel | UIkit classes                                                                                           |
| -------------------------------------------------------------------------------------------------------------------------------------- | --------- | ------------------------------------------------------------------------------------------------------- |
| **UIkit Badge**: a short count or status, such as “3 updates”                                                                          | Content   | `uk-badge`                                                                                              |
| **UIkit Label**: a short Default, Success, Warning or Danger tag                                                                       | Content   | `uk-label`, `uk-label-<style>`                                                                          |
| **UIkit Button**: a link styled Default, Primary, Secondary, Danger or Text                                                            | Content   | `uk-button`, `uk-button-<style>`                                                                        |
| **UIkit Card**: Default, Primary or Secondary, an optional title with its heading level (H2–H6), and a body slot for your own elements | Layout    | `uk-card`, `uk-card-<style>`, `uk-card-body`, `uk-card-title`                                           |
| **UIkit Alert**: a Primary, Success, Warning or Danger message, with an optional close button                                          | Content   | `uk-alert`, `uk-alert-<style>`, `uk-alert-close`, `uk-close`                                            |
| **UIkit Accordion**: holds **UIkit Accordion Item**s (title and text); one opens at a time                                             | Layout    | `uk-accordion`, `uk-accordion-default`, `uk-accordion-title`, `uk-accordion-content`                    |
| **UIkit Grid**: your own elements in 1 to 6 columns from 960 px (one column below), with UIkit's gaps                                  | Layout    | `uk-grid`, `uk-grid-<gap>`, `uk-child-width-1-1`, `uk-child-width-1-<n>@m`                              |
| **UIkit Section**: a full-width band (Default, Muted, Primary, Secondary; five paddings) with a container for your own elements        | Layout    | `uk-section`, `uk-section-<style>`, `uk-section-<size>`, `uk-container`                                 |
| **UIkit Article**: a title with its heading level (H1–H6), a meta line and a body slot                                                 | Layout    | `uk-article`, `uk-article-title`, `uk-article-meta`                                                     |
| **UIkit Overlay**: text over an Image you add, light or dark, at the top, bottom or centre                                             | Content   | `uk-inline`, `uk-overlay`, `uk-overlay-<style>`, `uk-position-<place>`                                  |
| **UIkit Subnav**: a named navigation of links, plain, with dividers or as pills; a line without a URL is the current page              | Content   | `uk-subnav`, `uk-subnav-divider`, `uk-subnav-pill`, `uk-active`                                         |
| **UIkit Breadcrumb**: a named navigation trail; the last line is the current page                                                      | Content   | `uk-breadcrumb`                                                                                         |
| **UIkit Switcher**: tabs (UIkit's Tab or pill look) that show one **UIkit Switcher Pane** at a time; each pane holds your own elements | Layout    | `uk-tab`, `uk-subnav-pill`, `uk-switcher`, `uk-active`                                                  |
| **UIkit Slider**: your own elements as slides, 1 to 6 in view, with previous and next buttons                                          | Layout    | `uk-slider-items`, `uk-grid`, `uk-child-width-*`, `uk-slidenav`, `uk-slidenav-container`                |
| **UIkit Modal**: a button that opens a dialog with a title and your own elements                                                       | Layout    | `uk-button`, `uk-modal`, `uk-modal-dialog`, `uk-modal-body`, `uk-modal-title`, `uk-modal-close-default` |

The Accordion, closable Alert, Grid, Switcher, Slider and Modal run on UIkit's own JavaScript
(`uikit-runtime.min.js`: UIkit's core bundle and its Slider component, both unchanged, no icon set;
UIkit draws the close and arrow icons itself). It is loaded only on pages that show a UIkit element.
What it gives each one:

- **Accordion:** each item title is a button; Enter and Space open it, and UIkit sets
  `aria-expanded` and `aria-controls`.
- **Switcher:** the titles become a tablist with one tab stop. The arrow keys move between tabs,
  Enter or Space shows a tab's pane, and UIkit sets `aria-selected` and links each tab to its pane.
  Write one title per line, in the order of the panes.
- **Slider:** a named region; the previous and next buttons are labelled “Previous slide” and
  “Next slide”, and slides out of view are hidden from screen readers and the keyboard.
- **Modal:** the dialog is named by its title, takes focus when it opens, keeps focus inside, closes
  with Escape or its Close button, and gives focus back to the button.
- **Alert:** the close button is named “Close” and removes the alert.

In the editor, where no script runs, the Modal is drawn open under its button, the Switcher shows
every pane one under the other, and the Slider wraps its slides, so you can edit what's inside. A
container with nothing in it shows a dashed hint in the editor only. With reduced motion, panels,
slides, alerts and the dialog change without animating. The colours of Primary, Danger, the labels,
the alerts, the Primary section and the muted text are darker shades of UIkit's so their text meets
WCAG AA contrast.

## Colours and fonts

UIkit's styles are compiled from Less with fixed values, so they don't follow the Site styles
colours or fonts: UIkit reads no CSS variables for them, and mapping one Site styles colour onto
UIkit's palette would need its hover and contrast shades too.

UIkit has no dark theme. When the page is dark (the system's dark unless a Theme toggle chose light,
a Theme toggle's dark, or a host root's `data-theme="dark"`), text that sits on the page itself turns
light: the Text button, Accordion titles, Subnav, Switcher tabs, Breadcrumb, the Article meta line,
the Slider arrows and the focus ring. Elements with their own background (Default button, Card,
Alert, Label, Section, Overlay and the Modal dialog) keep UIkit's colours, and so does anything
inside them. The kit doesn't paint the page's background; give a dark page a dark background.

Install it next to [EmVB](https://emvb.dev) (`@perkyzz/emvb`):

```bash
npm i @perkyzz/emvb-kit-uikit
```

Then register it in `astro.config`:

```js
import { emvb } from "@perkyzz/emvb";
import uikit from "@perkyzz/emvb-kit-uikit";

emvb({ extensions: [uikit] });
```

In the [EmVB repository](https://github.com/PerkyZZ999/EmVB/tree/main/examples/emvb-ext-uikit), run `bun run build:css` in this package to rebuild the stylesheet and copy UIkit's JavaScript.
The [upstream license](LICENSE-UIkit.md) applies to the compiled component styles and the script.

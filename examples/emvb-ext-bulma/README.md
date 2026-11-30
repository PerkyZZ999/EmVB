# @perkyzz/emvb-kit-bulma

Bulma 1.0.4 components for EmVB, with Bulma's native (prefixed) class names:

| Element                   | Markup and classes                                                                                       | Settings                                                                                                |
| ------------------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| **Bulma Card**            | `div.bulma-card` > `div.bulma-card-header` > `hN.bulma-card-header-title`, then `div.bulma-card-content` | Title, heading level (H2–H6), optional intro text. Drop your own content into the card's **Body** slot. |
| **Bulma Button** (a link) | `a.bulma-button`                                                                                         | Text, URL, colour, size (`bulma-is-small`, `-medium`, `-large`)                                         |
| **Bulma Tag**             | `span.bulma-tag`                                                                                         | Short text, colour                                                                                      |
| **Bulma Notification**    | `div.bulma-notification`                                                                                 | Text, colour                                                                                            |

Colours are Bulma's `bulma-is-primary`, `-link`, `-info`, `-success`, `-warning` and `-danger`, or
Default for none. Cards saved before the body slot keep their body text: it shows above any slot
content and can be cleared in the inspector.

The stylesheet holds only these components and Bulma's light and dark theme variables. Bulma's
reset and generic base styles are left out, and EmVB scopes the theme variables to the
extension's wrapper, so the rest of the page keeps its own look. The button adds a 2 px outline
for keyboard focus. Bulma's colours come from its own `--bulma-*` variables; they are not linked to
the site's styles (Bulma reads colours as separate hue, saturation and lightness variables).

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

# @perkyzz/emvb-kit-uikit

UIkit 3.25.31 elements for EmVB, with UIkit's own class names and markup:

| Element                                                                                                                                | Add panel | UIkit classes                                                                        |
| -------------------------------------------------------------------------------------------------------------------------------------- | --------- | ------------------------------------------------------------------------------------ |
| **UIkit Badge**: a short count or status, such as “3 updates”                                                                          | Content   | `uk-badge`                                                                           |
| **UIkit Button**: a link styled Default, Primary, Secondary, Danger or Text                                                            | Content   | `uk-button`, `uk-button-<style>`                                                     |
| **UIkit Card**: Default, Primary or Secondary, an optional title with its heading level (H2–H6), and a body slot for your own elements | Layout    | `uk-card`, `uk-card-<style>`, `uk-card-body`, `uk-card-title`                        |
| **UIkit Alert**: a Primary, Success, Warning or Danger message                                                                         | Content   | `uk-alert`, `uk-alert-<style>`                                                       |
| **UIkit Accordion**: holds **UIkit Accordion Item**s (title and text); one opens at a time                                             | Layout    | `uk-accordion`, `uk-accordion-default`, `uk-accordion-title`, `uk-accordion-content` |

The Accordion runs on UIkit's own JavaScript (`uikit-core.min.js`, unchanged, no icon set). It is
loaded only on pages that show a UIkit element. Each item title is a button: Enter and Space open
it, and UIkit sets `aria-expanded` and `aria-controls`. With reduced motion, panels open without
the height animation. The colours of Primary, Danger and the alerts are darker shades of UIkit's
so their text meets WCAG AA contrast.

UIkit's styles are compiled from Less with fixed values, so they don't follow the Site styles
colours or fonts.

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

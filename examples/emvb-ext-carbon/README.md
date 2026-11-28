# emvb-ext-carbon

IBM Carbon elements for EmVB, with Carbon's own `cds--` class names and its White theme scoped to
each element:

| Element                        | Add panel | Markup and classes                                                                                                                                                                                                                              |
| ------------------------------ | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Carbon Link Button**         | Content   | A real link, `cds--btn` with `cds--btn--primary`, `--secondary`, `--tertiary`, `--ghost` or `--danger`, and a visible keyboard focus ring.                                                                                                      |
| **Carbon Tag**                 | Content   | `cds--tag` in one of Carbon's colours (`cds--tag--gray`, `--blue`, `--red`, `--outline` and the rest) around a `cds--tag__label`.                                                                                                               |
| **Carbon Tile**                | Layout    | A `cds--tile` box with an optional heading (H2 to H6). Drop your own elements inside it.                                                                                                                                                        |
| **Carbon Inline Notification** | Content   | `cds--inline-notification` with the Info, Success, Warning or Error kind, a title and an optional subtitle. Errors are `role="alert"`, the others `role="status"`; the kind is also named for screen readers. There is no close button or icon. |

Register it in `astro.config`:

```js
import { emvb } from "@perkyzz/emvb";
import carbon from "emvb-ext-carbon";

emvb({ extensions: [carbon] });
```

Pages get the stylesheet only when they show one of these elements. Carbon's colours stay
Carbon's: they are not mapped to your Site styles.

Run `bun run build:css` in this package to rebuild `src/carbon.css` from the pinned
`@carbon/styles` (Button, Tag, Tile, Inline Notification and the theme, without Carbon's global
reset). The [upstream license](LICENSE-Carbon.txt) applies to the compiled component styles.

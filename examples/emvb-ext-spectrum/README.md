# @perkyzz/emvb-kit-spectrum

Adobe Spectrum CSS elements for the EmVB page builder, each with Spectrum's own class names and
markup:

| Element                    | Add panel | Markup and classes                                                                                                                                                                                        |
| -------------------------- | --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Spectrum Button**        | Content   | A link (`<a>`) styled as `spectrum-Button`, with the Accent, Primary, Secondary and Negative variants and the Fill or Outline style. It uses EmVB's URL sanitizer and Spectrum's own focus ring.          |
| **Spectrum Action Button** | Content   | A link styled as `spectrum-ActionButton` in size S, M, L or XL, optionally Quiet. It is a link rather than a `<button>`, since a static page has no script to give a button an action.                    |
| **Spectrum Link**          | Content   | An `<a class="spectrum-Link">`, Primary, Secondary or Quiet.                                                                                                                                              |
| **Spectrum Badge**         | Content   | A `spectrum-Badge` label with the Neutral, Accent, Informative, Positive, Notice and Negative variants.                                                                                                   |
| **Spectrum Tag**           | Content   | A static `spectrum-Tag` label in size S, M or L. It is not removable or selectable, since those need Spectrum's script.                                                                                   |
| **Spectrum Status Light**  | Content   | A `spectrum-StatusLight` dot with its text label (Neutral, Accent, Informative, Positive, Notice, Negative), in size S to XL. The label always names the status, so colour is never the only cue.         |
| **Spectrum Avatar**        | Content   | A round `spectrum-Avatar` image from an image URL, with alt text (leave it empty when the picture is decorative), in Spectrum's sizes 50 to 700.                                                          |
| **Spectrum Heading**       | Content   | An H1 to H6 with `spectrum-Heading` in size XS to XXL. The level (for the page outline) and the size (for the look) are set apart.                                                                        |
| **Spectrum Body**          | Content   | A paragraph with `spectrum-Body` in size S to XL.                                                                                                                                                         |
| **Spectrum Detail**        | Content   | A short `spectrum-Detail` paragraph (Spectrum's small capitals label) in size S to XL.                                                                                                                    |
| **Spectrum Divider**       | Content   | An `<hr class="spectrum-Divider">` in the Small, Medium or Large size.                                                                                                                                    |
| **Spectrum Well**          | Layout    | A `spectrum-Well` box. Drop your own elements inside it.                                                                                                                                                  |
| **Spectrum Card**          | Layout    | A `spectrum-Card` with a title (H2 to H6) in its header. Drop your own elements into its body. The card is not focusable, since it isn't one control.                                                     |
| **Spectrum Breadcrumbs**   | Content   | A `<nav>` with an accessible name around a `spectrum-Breadcrumbs` list. Type one item per line as `Label \| /url`; the last line is the current page (`aria-current="page"`, not linked). Up to 10 items. |
| **Spectrum Progress Bar**  | Content   | A `spectrum-ProgressBar` with its label and percentage, `role="progressbar"`, `aria-valuenow` (0 to 100) and `aria-valuetext`, in size S to XL. It shows a fixed value set in the editor.                 |

Install it next to [EmVB](https://emvb.dev) (`@perkyzz/emvb`):

```bash
npm i @perkyzz/emvb-kit-spectrum
```

Then register it in `astro.config`:

```js
import { emvb } from "@perkyzz/emvb";
import spectrum from "@perkyzz/emvb-kit-spectrum";

emvb({ extensions: [spectrum] });
```

The bundled stylesheet holds the Spectrum tokens (global, light and dark themes, medium scale) and
only the components above. The tokens are declared on the extension's wrapper, so no `.spectrum`
root class is needed and the page around the elements keeps its own styles. Selectors for Spectrum's `is-*`
state classes are dropped, since those classes are set by Spectrum's scripts and EmVB never emits
them. Spectrum sizes a progress fill with an inline style, which EmVB never writes, so the
stylesheet adds one rule that reads the fill width from `--spectrum-progressbar-value`.

## Colours and fonts

The elements keep Spectrum's own colours and fonts; they are not mapped to Site styles. Site
styles colours and fonts are named by each site, so there is no fixed name to map from, and
Spectrum's tokens are tuned ramps (each colour has its hover, pressed and focus shades and a text
colour checked against it) that one Site styles colour can't fill in.

The elements follow dark mode the way EmVB's own Site styles colours do: Spectrum's dark theme
applies when the visitor's system prefers dark and no Theme toggle chose light, when a Theme toggle
chose dark, and when the host page's root has `data-theme="dark"`. The kit doesn't paint a
background, so on a dark page give the page (or a Site styles colour named Background, with a dark
value) a dark background; Spectrum's dark text is light. A host theme that stays light while the
system is dark gets Spectrum's light text only if it sets `data-theme="light"` on its root.

To change a token for your site, set it on the kit's wrapper in your own stylesheet. The kit's
token rule adds no specificity, so a class selector wins:

```css
.emvb-ext--emvb-ext-spectrum {
  --spectrum-sans-font-family-stack: "Inter", system-ui, sans-serif;
}
```

The dark rule for a Theme toggle's or host root's dark choice carries one attribute, so to change a
colour token in dark mode too, add `[data-emvb-theme="dark"] .emvb-ext--emvb-ext-spectrum` (and
`[data-theme="dark"] …` for a host theme) to your selector.

In the [EmVB repository](https://github.com/PerkyZZ999/EmVB/tree/main/examples/emvb-ext-spectrum), run `bun run build:css` in this package to rebuild the stylesheet from the pinned
`@spectrum-css/*` packages. The upstream [Spectrum CSS license](LICENSE-Spectrum.txt) (Apache-2.0)
applies to the bundled CSS.

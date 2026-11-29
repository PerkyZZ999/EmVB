# emvb-ext-spectrum

The Spectrum CSS extension provides three elements in the Add panel's Content group, each with
Adobe Spectrum's own class names:

- **Spectrum Button**: a link (`<a>`) styled as `spectrum-Button`, with the Accent, Primary,
  Secondary and Negative variants and the Fill or Outline style. It uses EmVB's URL sanitizer and
  Spectrum's own focus ring.
- **Spectrum Badge**: a `spectrum-Badge` label with the Neutral, Accent, Informative, Positive,
  Notice and Negative variants.
- **Spectrum Divider**: an `<hr class="spectrum-Divider">` in the Small, Medium or Large size.

Register it in `astro.config`:

```js
import { emvb } from "@perkyzz/emvb";
import spectrum from "emvb-ext-spectrum";

emvb({ extensions: [spectrum] });
```

The bundled stylesheet holds the Spectrum tokens (global, light theme, medium scale) and the
Button, Badge and Divider components. The tokens are declared on the extension's wrapper, so no
`.spectrum` root class is needed and the page around the elements keeps its own styles. Selectors
for Spectrum's `is-*` state classes are dropped, since those classes are set by Spectrum's scripts
and EmVB never emits them.

Run `bun run build:css` in this package to rebuild the stylesheet from the pinned
`@spectrum-css/*` packages. The upstream [Spectrum CSS license](LICENSE-Spectrum.txt) (Apache-2.0)
applies to the bundled CSS.

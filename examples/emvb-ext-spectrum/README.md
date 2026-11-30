# @perkyzz/emvb-kit-spectrum

The Spectrum CSS extension provides three elements in the Add panel's Content group, each with
Adobe Spectrum's own class names:

- **Spectrum Button**: a link (`<a>`) styled as `spectrum-Button`, with the Accent, Primary,
  Secondary and Negative variants and the Fill or Outline style. It uses EmVB's URL sanitizer and
  Spectrum's own focus ring.
- **Spectrum Badge**: a `spectrum-Badge` label with the Neutral, Accent, Informative, Positive,
  Notice and Negative variants.
- **Spectrum Divider**: an `<hr class="spectrum-Divider">` in the Small, Medium or Large size.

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

The bundled stylesheet holds the Spectrum tokens (global, light theme, medium scale) and the
Button, Badge and Divider components. The tokens are declared on the extension's wrapper, so no
`.spectrum` root class is needed and the page around the elements keeps its own styles. Selectors
for Spectrum's `is-*` state classes are dropped, since those classes are set by Spectrum's scripts
and EmVB never emits them.

In the [EmVB repository](https://github.com/PerkyZZ999/EmVB/tree/main/examples/emvb-ext-spectrum), run `bun run build:css` in this package to rebuild the stylesheet from the pinned
`@spectrum-css/*` packages. The upstream [Spectrum CSS license](LICENSE-Spectrum.txt) (Apache-2.0)
applies to the bundled CSS.

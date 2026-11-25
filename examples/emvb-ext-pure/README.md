# emvb-ext-pure

The Pure.css extension currently provides **Pure Link Button**, a link with Default and Primary
variants. Add the element and set its text and destination in the inspector. It keeps native link
semantics and uses EmVB's URL sanitizer. The extension ships Pure.css 3.1.0's Buttons module with
an accessible focus ring and a darker primary background for white text.

Register it in `astro.config`:

```js
import { emvb } from "@perkyzz/emvb";
import pure from "emvb-ext-pure";

emvb({ extensions: [pure] });
```

Run `bun run build:css` in this package to rebuild the bundled stylesheet. The upstream
[Pure.css license](LICENSE-Pure.css.txt) applies to the bundled Buttons module.

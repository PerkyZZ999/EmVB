# emvb-ext-bulma

**Bulma Card** adds a title and text body. Set the title’s heading level to fit the surrounding page. The card uses Bulma’s native component styles, with its light and dark theme variables scoped to the card.

Register it in `astro.config`:

```js
import { emvb } from "@perkyzz/emvb";
import bulma from "emvb-ext-bulma";

emvb({ extensions: [bulma] });
```

Run `bun run build:css` in this package to rebuild the bundled stylesheet.
The [upstream license](LICENSE-Bulma.txt) applies to the compiled component styles.

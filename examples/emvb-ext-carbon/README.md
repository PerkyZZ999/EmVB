# emvb-ext-carbon

**Carbon Link Button** adds a navigation link with Primary and Secondary variants. Set its text and destination in the inspector. Carbon’s theme variables are attached to the link, which retains native link semantics and EmVB’s URL handling.

Register it in `astro.config`:

```js
import { emvb } from "@perkyzz/emvb";
import carbon from "emvb-ext-carbon";

emvb({ extensions: [carbon] });
```

Run `bun run build:css` in this package to rebuild the bundled stylesheet.
The [upstream license](LICENSE-Carbon.txt) applies to the compiled component styles.

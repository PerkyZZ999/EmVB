# emvb-ext-uikit

**UIkit Badge** adds a short count or status. Use the text to give the number context, such as “3 updates.” It renders as text and uses UIkit’s Badge stylesheet.

Register it in `astro.config`:

```js
import { emvb } from "@perkyzz/emvb";
import uikit from "emvb-ext-uikit";

emvb({ extensions: [uikit] });
```

Run `bun run build:css` in this package to rebuild the bundled stylesheet.
The [upstream license](LICENSE-UIkit.md) applies to the compiled component styles.

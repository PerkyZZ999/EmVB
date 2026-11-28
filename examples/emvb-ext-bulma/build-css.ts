import { fileURLToPath } from "node:url";
import { compile } from "sass";

const input = fileURLToPath(new URL("./src/bulma.scss", import.meta.url));
const output = new URL("./src/bulma.css", import.meta.url);
const { css } = compile(input, {
  loadPaths: [fileURLToPath(new URL("./node_modules", import.meta.url))],
  silenceDeprecations: ["if-function"],
});
// Bulma 1.0.4's tag.scss writes `.is-hoverable` without the class prefix. EmVB can only emit
// prefixed classes, so these rules never match; dropping them keeps every class in the file ours.
const kept = css.replaceAll(/^\.bulma-tag\.is-hoverable[^{]*\{[^}]*\}\n/gm, "");
if (/\.is-/.test(kept)) throw new Error("bulma.css still has an unprefixed is- class");
await Bun.write(output, `${kept}\n`);

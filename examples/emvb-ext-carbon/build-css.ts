import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { compile } from "sass";

const input = fileURLToPath(new URL("./src/button.scss", import.meta.url));
const output = new URL("./src/button.css", import.meta.url);
const { css } = compile(input, {
  importers: [
    {
      findFileUrl(url, { containingUrl }) {
        const match = /^(@carbon\/[\w-]+)(?:\/(.+))?$/.exec(url);
        if (!match) return null;
        const [, packageName, resource = ""] = match;
        const require = createRequire(containingUrl ?? import.meta.url);
        const manifest = require.resolve(`${packageName}/package.json`);
        return pathToFileURL(join(dirname(manifest), resource));
      },
    },
  ],
});
await Bun.write(output, `${css}\n`);

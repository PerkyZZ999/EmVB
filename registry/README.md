# EmVB Extension Registry

One JSON file per extension. [emvb.dev/extensions](https://emvb.dev/extensions/) is built from
these files: a listing and a page for each extension. The registry lists packages; installing one
is still `npm i <package>` plus `emvb({ extensions })` in `astro.config.mjs`.

- **Official** extensions are built in this repository and checked against every EmVB release.
- **Community** extensions are reviewed once by EmVB's maintainers before they are listed. The page
  says which version was reviewed; later versions are listed without another review. An extension
  is delisted if a later version breaks these rules.

## Submit an extension

1. Publish your extension on npm. Its `id` must be its package name without a scope, or the package
   must claim it in `package.json` with `"emvb": { "extension": "<id>" }` (see
   [Extensions](../docs/guides/extensions.md)).
2. Add `registry/<package name without scope>.json`, using [`schema.json`](schema.json):

   ```json
   {
     "$schema": "./schema.json",
     "name": "My kit",
     "package": "@you/emvb-my-kit",
     "extensionId": "emvb-my-kit",
     "kind": "community",
     "reviewedAt": null,
     "author": { "name": "Your Name", "github": "you" },
     "repository": "https://github.com/you/emvb-my-kit",
     "license": "MIT",
     "description": "What it adds, in a sentence or two.",
     "emvb": "^1.6",
     "elements": 12
   }
   ```

   Leave `reviewedAt` at `null`; a maintainer sets it to the version they reviewed.

3. Open a pull request. A maintainer runs `bun scripts/registry-check.ts`, which checks the entry against the schema, packs your package from npm and
   loads it through `emvb({ extensions })` with the checks a site build runs. It fails on any build
   warning, a refused element, or a name, id, license or element count that differs from the
   entry. Run the same check locally with `bun scripts/registry-check.ts registry/<file>.json`.
   The check imports the package, so its code runs: on someone else's package, run it only in a
   throwaway container or VM with no tokens, never in your own shell.
4. A maintainer reads your runtime script, stylesheet, license and source repository before
   merging.

## What every extension must do

- Use `defineExtension` with `module: import.meta.url`, and pass EmVB's build checks with no
  warning.
- Keep its id: pages store it in every element (`ext:<id>/<element>`).
- Do nothing in its runtime script beyond its own elements: no tracking, no network calls the
  user didn't ask for, no code loaded from elsewhere.
- Have an open-source license and a public source repository that matches the npm package.

Extension code runs in the site with full access, which is why community extensions are reviewed.

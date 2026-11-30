<p align="center">
  <a href="https://emvb.dev">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/PerkyZZ999/EmVB/main/docs/brand/logo-dark.svg">
      <img src="https://raw.githubusercontent.com/PerkyZZ999/EmVB/main/docs/brand/logo-light.svg" alt="EmVB" width="320">
    </picture>
  </a>
</p>

# EmVB

[![Website](https://img.shields.io/badge/website-emvb.dev-1f6feb)](https://emvb.dev) [![npm](https://img.shields.io/npm/v/@perkyzz/emvb)](https://www.npmjs.com/package/@perkyzz/emvb)

EmVB is a visual page builder plugin for [EmDash CMS](https://github.com/emdash-cms/emdash). You build pages in a full-screen editor inside the EmDash admin, and EmVB publishes them as plain HTML and CSS. It runs wherever EmDash runs: Node with SQLite, or Cloudflare Workers with D1.

Try it without installing anything in the [playground](https://emvb.dev/playground): the real editor and a starter page, in your browser. Your edits stay on your device.

![The EmVB editor: the element tree, the canvas and the Style panel](site/public/screenshots/editor-1600.webp)

**Current release:** 1.6.0 grows the five official UI kits (Bulma, Carbon, UIkit, Pure.css, Spectrum CSS) into catalogs, publishes them on npm as `@perkyzz/emvb-kit-*`, and opens the [Extension Registry](https://emvb.dev/extensions/). The admin is fully in French when EmDash is, Site styles keep a history you can restore, and extensions know whether they draw in the editor. Existing layouts and designs keep the same format ([schema reference](docs/SCHEMA.md), layout schema 18 and design schema 17). See the [changelog](CHANGELOG.md) for every release.

## Requirements

- **EmDash 1.4, 1.5 and 1.6.** CI runs the full browser suite on 1.4.0 and 1.6.0 for release tags. Releases also get stock-install smoke tests on 1.4.0, 1.5.0 and 1.6.0, on Node and Cloudflare. The EmDash peer range is `>=1.4.0 <2`.
- **Astro 7**, using the version shipped with your EmDash site.
- **React 19** and `@phosphor-icons/react` ^2.1.10. EmDash pins `@cloudflare/kumo` to 2.6.0 on 1.4, 2.15.0 on 1.5 and 2.19.0 on 1.6.
- **Optional forms plugin** `@emdash-cms/plugin-forms` 0.2.9–0.2.12 on EmDash 1.4, 0.2.13 on 1.5 and 0.2.14 on 1.6.
- **AI agents need EmDash 1.2 or later** with `mcp: true`. The local bridge needs Node 20 or later on the agent's computer.

## Install

1. Add the package:

   ```bash
   npm i @perkyzz/emvb
   ```

   This also installs [`@perkyzz/emvb-icons`](packages/emvb-icons/), the icon sets for the editor's Icon library. It's a regular dependency pinned to an exact version, so you don't install or import it yourself. Only the editor loads it; a placed icon is saved into the page as SVG.

2. Register the plugin next to your other EmDash plugins in `astro.config.mjs`:

   ```js
   import { emvb } from "@perkyzz/emvb";

   export default defineConfig({
     integrations: [
       emdash({
         plugins: [emvb()],
         // …database, storage…
       }),
     ],
   });
   ```

3. Add the public route that serves EmVB pages (`src/pages/[slug].astro`). The [package README](packages/emvb/README.md#serve-emvb-pages) has the full route, and the demos in `demos/node` and `demos/cloudflare` are complete host sites.

4. Sign in as an admin, open **Pages VisualBuilder** and click **Set up EmVB** once.

The [install guide](docs/guides/install-in-a-host-site.md) covers each step in detail, plus runtimes, visitor data and loading your site's stylesheets into the editor canvas.

## AI agents (MCP)

Agents can build and edit draft EmVB pages, either through EmDash's own MCP endpoint (`/_emdash/api/mcp`) or through the local bridge:

```bash
EMVB_TOKEN=<token> npx -y @perkyzz/emvb-mcp --site https://your.site
```

- **Turn it on:** an admin enables agents in **Pages VisualBuilder → AI agents** (off by default) and approves the EmVB tools on EmDash's Plugins screen.
- **Token:** an EmDash API token with the `mcp:tools:emvb` scope, for an editor. Never give an agent an admin token.
- **Limits:** agents change drafts only, unless an admin allows publishing. Each token may make 300 reads and 60 changes a minute and 10 publishes an hour. Every agent change shows in the version timeline with an **Agent** badge.
- **Agent Skill:** the bridge ships the `emvb-page-builder` skill with its references (in [`packages/emvb-mcp/skill/`](packages/emvb-mcp/skill/)), along with the layout and style schemas and prompts such as `build_landing_page`, `fix_accessibility` and `draft_whole_page`.

See the [bridge README](packages/emvb-mcp/README.md) and the [MCP guide](docs/guides/mcp.md).

## Features

**Editor**

- Drag, drop and nest elements; edit text on the canvas; copy, paste, undo and redo.
- Preview wide screen, desktop, laptop, tablet and mobile.
- A command palette, a version timeline that compares any two versions, names them and restores a whole version or one section, undo that survives reopening the editor, and shareable playground links. See [Version history and undo](docs/guides/version-history.md).
- Full keyboard editing from Layers and the Style panel, and a Layers panel that stays fast on 2,000-element pages. The editor and EmVB's admin pages follow the EmDash admin's language, and are fully in French when it is French. See [Work in the editor](docs/guides/editor.md).

**Elements**

- Layout: sections, containers (flexbox or CSS Grid), dividers and spacers.
- Content: headings, text, lists, links, buttons (with an optional icon), images, video, icons, code blocks with syntax colours and data tables.
- Widgets: star rating, alert, icon and image boxes, testimonial, social icons, gallery, carousel, counters, progress bars, countdowns, maps, price tables and lists, calls to action, flip boxes, animated headlines, share buttons and hotspots. See the [widgets guide](docs/guides/widgets.md).
- Interactive: tabs, accordions, a table of contents, breadcrumbs, menus with mega menu panels, a search form, a light and dark Theme toggle, popups and off-canvas panels, floating bars and forms.
- Data: loops that visitors can filter and sort, related posts, pagination, and post fields for theme templates, including an author box. See [Loops, post fields and live data](docs/guides/loops-and-live-data.md).

**Styles and classes**

- Site styles: variables (including fluid type and spacing, dark mode colours, and custom fonts served from your own site), classes in a clear priority order, and tag defaults. Changes are staged until **Publish styles**, you can compare the draft with the published styles on a real page first, and you can import and export them as JSON.
- Per element: Hover, Focus and Active states with transitions, per-device styles and hide on device, container queries, text direction, backgrounds (image, video, gradient, overlay), entrance animations and scroll motion, sticky header effects, custom attributes and print styles.

**Starter templates**

Ready-made sections (hero, features, pricing, FAQ, team, contact, footer and more) in **Add → Templates**, and Landing, About and Contact page templates for **New page**, all in your Site styles. See the [starter templates guide](docs/guides/starter-templates.md).

**Your own pages**

Give entries in your own collections an EmVB layout: **Edit with EmVB** from the entry form, Preview, Apply, then the entry's own Save. **Convert to EmVB** starts from the existing body, and **Host collections** adds the field. See the [native page editing guide](docs/guides/native-page-editing.md).

**Import from Elementor**

Bring pages and templates over from Elementor: choose the exported `.json`, see what will be kept, changed or left out, and get a draft page or theme part. Containers, sections and the core widgets map faithfully; Pro, theme-builder and third-party widgets keep what EmVB can show. See the [Elementor import guide](docs/guides/elementor-import.md). WordPress block content (Gutenberg) and any HTML page import the same way with **Import HTML**; see the [WordPress and HTML import guide](docs/guides/html-import.md).

**Export and leaving EmVB**

Your pages are yours. **Export pages** downloads published pages as plain HTML and CSS you can host anywhere, or copies them into one of your collections as rich text. **Convert to rich text** does the same for an entry's layout. See [Leaving EmVB](docs/guides/leaving-emvb.md).

**Saved sections**

Save any element as a section and reuse it from **My sections**, as an independent copy or synced everywhere you use it. See the [saved sections guide](docs/guides/saved-sections.md).

**Image editor**

Edit a library picture without leaving the admin: crop, adjust, filters, curves, blur and metadata, then save it as a copy. Download your edits as a recipe and load one back. Images also take a link, a caption, a focal point and extra sizes for `srcset`. See the [image editor guide](docs/guides/image-editor.md).

**Icons**

An Icon library of 15,070 icons from Lucide, Font Awesome Free, Tabler and Remix Icon, plus your own uploads. Icons can be styled and animated with CSS; Loop forever keeps a spinner turning. See the [icon library guide](docs/guides/icon-library.md).

**Theme Builder**

Headers, footers, Error 404, Search Results, Single Page, Single Post, Archive, Loop Item, synced sections, page templates, popups and floating bars, each with display conditions. Popups can slide in from the edge as off-canvas panels and be limited to page addresses and dates; see the [popups guide](docs/guides/popups.md).

**Live data and personalization**

Bind text, links and images to a post or the page's own entry, a site setting or a URL parameter. Show content by visitor rules (country, device, new or returning, hours, and segments your site passes), and run A/B tests decided on the server.

**Checks while you build**

- **Accessibility check:** a score and a list of issues (alt text, headings, link and field names, contrast, new-tab links, landmarks), most with a one-click fix.
- **Page weight:** the perf meter shows a page's HTML, CSS, JavaScript and image bytes against their budgets.

**Light public pages**

Published pages are plain HTML and CSS. The only EmVB scripts on the public site are small runtimes, each loaded only on pages that use it: popups and off-canvas panels, floating bars, tabs, menus, and widgets with an opt-in script (a carousel with buttons, a live countdown, a Theme toggle and so on). Forms use the forms plugin's own script.

## Development

You need [Bun](https://bun.sh) 1.4.5 or later and Node 24. End-to-end tests use Chromium at `/usr/bin/chromium`, or the binary in `EMVB_CHROMIUM`.

```bash
bun install
bun run check        # lint, format, types, dead code, runtime and seed checks, unit and Astro tests
bun run demo:node    # Node demo on http://127.0.0.1:4411
```

To try the editor locally, sign in to the demo admin with the dev-only link <http://127.0.0.1:4411/_emdash/api/setup/dev-bypass?redirect=/_emdash/admin>, open **Pages VisualBuilder** and click **Set up EmVB**. The Cloudflare demo runs with `bun run demo:cf` on port 4412.

| Task                                                | Command                                                      |
| --------------------------------------------------- | ------------------------------------------------------------ |
| All offline checks                                  | `bun run check`                                              |
| Unit tests only                                     | `bun run test`                                               |
| End to end, both demos (Playwright)                 | `bun run e2e`                                                |
| Whole e2e suite, both demos, split in parallel runs | `bun run e2e:full`                                           |
| Public pages on production builds                   | `bun run e2e:prod`                                           |
| Seeded bugs (prove the tests catch real defects)    | `bun run seeded-bugs`                                        |
| Every gate side by side (day to day, release)       | `bun run verify`, `bun run verify:release`                   |
| Project site (source in `site/`)                    | `bun run site` (http://127.0.0.1:4455), `bun run site:build` |

[CONTRIBUTING.md](CONTRIBUTING.md) covers pull requests and common problems.

## Docs

- [Install in a host site](docs/guides/install-in-a-host-site.md)
- [Upgrade from 0.9 to 1.0](docs/guides/upgrade-1.0.md)
- [Edit your own pages](docs/guides/native-page-editing.md)
- [AI agents (MCP)](docs/guides/mcp.md)
- [Co-design with an AI agent](docs/guides/co-design.md)
- [Work in the editor](docs/guides/editor.md)
- [Version history and undo](docs/guides/version-history.md)
- [Widgets](docs/guides/widgets.md)
- [Loops, post fields and live data](docs/guides/loops-and-live-data.md)
- [Starter templates](docs/guides/starter-templates.md)
- [Forms in steps, number and date boxes](docs/guides/forms.md)
- [Popups and off-canvas panels](docs/guides/popups.md)
- [Schedule publishing](docs/guides/scheduled-publishing.md)
- [Import from Elementor](docs/guides/elementor-import.md)
- [Import from WordPress or HTML](docs/guides/html-import.md)
- [Languages](docs/guides/languages.md)
- [Motion](docs/guides/motion.md)
- [Extensions](docs/guides/extensions.md)
- [UI kits](docs/guides/ui-kits.md)
- [Saved sections](docs/guides/saved-sections.md)
- [Image editor](docs/guides/image-editor.md)
- [Icon library](docs/guides/icon-library.md)
- [Custom fonts](docs/guides/custom-fonts.md)
- [Leaving EmVB](docs/guides/leaving-emvb.md)
- [Performance on large pages](docs/guides/performance.md)
- [Layout format](docs/system/layout-format.md): how pages and the design system are stored.
- [Schema contract](docs/SCHEMA.md), [Extensions API](docs/EXTENSIONS.md): the stored formats kept stable through 1.x, with JSON Schema exports in docs/schema/.
- [Theme parts](docs/system/theme-parts.md): theme parts, conditions, triggers and dynamic data.

## Links

- Website and playground: <https://emvb.dev>
- [Changelog](CHANGELOG.md)
- [Security policy](SECURITY.md): how to report a vulnerability privately.
- [Contributing](CONTRIBUTING.md)

## License

[MIT](LICENSE) © 2026 Charles Wilkin.

The Icon library uses icons from [Lucide](https://lucide.dev) (ISC), [Font Awesome Free](https://fontawesome.com) (icons [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), by Fonticons, Inc.), [Tabler Icons](https://tabler.io/icons) (MIT) and [Remix Icon](https://remixicon.com) 4.8.0 (Apache-2.0). See [packages/emvb/THIRD_PARTY_NOTICES.md](packages/emvb/THIRD_PARTY_NOTICES.md).

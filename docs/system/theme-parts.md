# Theme parts (Headers, Footers, site templates & Popups)

Post-MVP slices **S7a** (Headers/Footers), **S7c** (Error 404, Search Results, Single Page), **S7d** (Single Post, Archive, Loop Item), and **S7b** (Popups). Stored in hidden collection `emvb_theme_parts`.

## Fields

| Field | Type | Notes |
|---|---|---|
| `title` | string | Required |
| `layout` | json + `emvb:layout` | Same layout schema as Visual pages |
| `part_type` | select | `header` \| `footer` \| `error_404` \| `search_results` \| `single_page` \| `single_post` \| `archive` \| `loop_item` \| `section` \| `page_template` \| `popup` \| `float` |
| `conditions` | json | Conditions doc v1 (see below) |
| `triggers` | json | Triggers doc v1 — meaningful for `popup` (see below) |
| `float` | json | Float settings v1 — meaningful for `float` (edge and close button) |

No SEO. No public `urlPattern` (parts are not catch-all pages).

## Part types

| Type | Role | Location gate (public) |
|---|---|---|
| `header` | Replaces host header | Always competes; conditions decide |
| `footer` | Inserts after `<main>` | Always competes; conditions decide |
| `error_404` | Replaces `<main>` on 404 | Only when `is404` |
| `search_results` | Replaces `<main>` on search | Only when `isSearch` (demo `/search`) |
| `single_page` | Replaces `<main>` on EmDash `pages` singular | `kind=singular`, `collection=pages`, not front; **not** posts or `emvb_pages` |
| `single_post` | Replaces `<main>` on EmDash `posts` singular | `kind=singular`, `collection=posts` (e.g. `/posts/welcome`) |
| `archive` | Replaces `<main>` on posts archive / category / tag | `kind=archive` and not search |
| `loop_item` | Reusable item template for Loop elements | **Never** a page location; referenced by `loop.partId` (`itemPartId` before layout schema 18) |
| `section` | Reusable synced block | **Never** a page location; referenced by `section.partId`, or by a menu item's `panelPartId` as its mega menu panel (W-1069). Pages render the part's children live |
| `page_template` | Starting layout for a new page | **Never** a page location. New page copies the layout with fresh ids |
| `popup` | Overlay dialog at body end | Always competes; conditions decide; **not** a content replace |
| `float` | Bar or corner pinned to the viewport | Always competes; every match shows; **not** a dialog |

Default Include on create: Entire Site (header/footer/loop_item/section/page_template/popup); 404 page (`error_404`); Search results (`search_results`); Pages all (`single_page`); Posts all (`single_post`); All archives (`archive` — posts index + category/tag; search excluded by location gate).

## Conditions (schemaVersion 1)

```json
{
  "schemaVersion": 1,
  "rules": [
    { "id": "r1", "op": "include", "group": "general", "name": "entire_site", "args": {} }
  ]
}
```

A part matches when **any include** matches and **no exclude** matches. Among matching published parts of one type, **highest specificity** wins; ties use `updatedAt` descending. Content types are also gated by location (above). **Popups** use the same Include/Exclude rules but `listMatchingThemeParts` returns **every** matching popup (not a single winner).

MVP vocabulary: `general/entire_site`, `singular/{all,front,not_found,collection,entry}`, `archive/{all,collection,taxonomy,search}`.

`general/entire_site` matches every request that calls `resolveThemeParts`, not every URL on the host: a route whose page or layout doesn't call it (a starter blog home or `/posts` built from the site's own templates, say) shows no header, footer, popup or float from EmVB. The editor says so under an Entire site include and links to [Theme parts on your site's other routes](../guides/install-in-a-host-site.md#theme-parts-on-your-sites-other-routes) (W-1090, #40).

## Triggers (schemaVersion 1, S7b)

```json
{
  "schemaVersion": 1,
  "open": [
    { "type": "page_load" },
    { "type": "delay", "ms": 3000 },
    { "type": "scroll", "percent": 50 },
    { "type": "click", "selector": ".open-promo" }
  ],
  "advanced": {
    "showTimes": 1,
    "devices": ["desktop", "tablet"]
  }
}
```

| Open trigger | Behaviour |
|---|---|
| `page_load` | Opens immediately after the optional runtime inits |
| `delay` | Opens after `ms` (0–120000) |
| `scroll` | Opens when scroll depth ≥ `percent` (0–100) |
| `click` | Opens when an element matching `selector` is clicked (safe CSS selectors only) |

**Advanced:** `showTimes` caps opens per browser via `localStorage`; a click trigger ignores it and isn't counted (D-055); `devices` filters by viewport (`mobile` &lt;768, `tablet` &lt;1025, else `desktop`). Null/omitted = unlimited / all devices.

**Address and dates (W-1081, 1.4):** `urlParams` (up to 5 rules, all must hold) tests the page address's query: `{ "name": "utm_source", "value": "newsletter" }` (that value), `{ "name": "coupon" }` (there at all), `{ "name": "preview", "absent": true }` (not there). `from` and `until` are a date, time and UTC offset (as a Countdown's target, `until` after `from`): the popup shows from `from` and stops at `until`. Both are checked in the visitor's browser, so a cached page stays right, and they hold for a click trigger too (unlike `showTimes`: they decide where and when the popup exists at all). The editor writes rules one per line (`utm_source=newsletter`, `coupon`, `!preview`).

**Off-canvas panel (W-1071, 1.4):** optional top-level `panel: { edge: "left" | "right", size?: "narrow" | "medium" | "wide" }` shows the popup as a full-height panel at that edge (20, 24 or 32rem, never wider than the screen less 3rem) that slides in, not for reduced motion. The markup only gains classes (`emvb-popup--panel emvb-popup--right emvb-popup--wide`); the dialog, focus trap, Escape, backdrop and triggers are the popup's. Open it from a button with a click trigger (`#its-html-id`). The runtime marks every control a click trigger's selector matches (or the controls inside a match) with `aria-haspopup="dialog"` and an `aria-expanded` kept in step with the dialog, for centred popups too.

**Gaps vs Elementor (deferred):** A/B, per-session vs per-user distinctions beyond localStorage. Exit-intent and inactivity shipped in W-081.

Default on create: `{ open: [{ type: "page_load" }], advanced: {} }`.

## Dynamic bindings (S7d)

The **Dynamic data** controls can read values from the current published entry, a site setting or a URL parameter. Image and Image box can bind their image address and alt text. Image box and Icon box can bind their title, body text and link. Alert and Testimonial can bind their text, and Testimonial can bind its photo. A published EmVB canvas reads the entry that owns it. Inside a Loop item, bindings read that item's entry. The editor uses sample entry values when the canvas has no live entry.

Public HTML stays JS-free (R-031) except in two cases: a matching popup loads `emvb/astro/popups` (`EmVBPopupsRuntime`), and a matching float loads `emvb/astro/floats` (`EmVBFloatsRuntime`). Same optional pattern as Forms. When resolving a winning `single_post` or `archive` part, `resolveThemeParts` loads EmDash posts and passes `ThemeDynamicData` into `renderPage`:

| Element | Public output |
|---|---|
| `post-title` | Escaped title as `h1`–`h6`. Enable `linkToPost` to link the title to the post |
| `post-excerpt` | Escaped excerpt paragraph (omitted if empty), cut to `maxWords` words with "…" when set |
| `post-content` | Portable Text and strings render as safe blocks. Set `maxBlocks` to limit the number of paragraphs, headings, quotes and lists. A list counts as one block |
| `post-author` | The primary author name. With `linkToAuthor`, link to the public byline website or the entry's author URL. Enable `showBio` or `showAvatar` to show the matching byline's bio or photo when available |
| `post-image` | `<img>` when the post has a usable image URL. The default is `featured_image`, then the first image field. A Loop's `imageField` can name another. Set `width` for a display width in pixels that shrinks on narrow screens |
| `post-link` | Permalink `<a>`; blank text uses the title |
| `loop` | Repeats item template for each archive post; `perPage` (1–50, empty = 20) sets the archive page size (W-221). With `collection` set (W-308) it lists that collection's newest entries instead, the same on every archive page and whatever the category or tag; the Loop and Pagination panels say so in an Archive template (W-1090, #31). Leave `collection` empty for a Loop that follows the archive |
| `pagination` | `nav aria-label="Pagination"` with plain Previous / page numbers / Next links (`rel` prev/next, `aria-current="page"`). Nothing when there is one page or no archive data; nothing inside a Loop item (W-222, W-228) |

**Loop Item:** set `loop.partId` (`itemPartId` before layout schema 18) to a published `loop_item` theme-part id, or nest post-* elements under Loop as an inline template. Editor canvas shows sample placeholders when no live post is bound.

**Filterable collection Loops (W-1111):** Set a **Collection**, then enable a category or tag filter, sort controls, or both. A visitor chooses from up to 48 terms and can sort by publication date or title. The choices go into the page URL and can narrow the Loop's saved filters. Each Loop keeps its own choices. Enable **Update filters without a page reload** to refresh compatible item templates in place. Templates that need their own scripts, other parts, or nested Loops use the ordinary GET form. Static HTML exports show the exported items without filter controls.

**Related posts (W-1112):** In a Single Post template, choose **Related posts by**, then **Shared category** or **Shared tag**. Design the items with the same elements as any Loop. EmVB lists other published Posts that share at least one of the current post's selected taxonomy terms. Saved filters still apply. Use an Empty state element when there are no related posts.

**Data table (W-1113):** Add one heading per column. For manual entries, enter one row per line and separate cells with `|`, or paste tab-separated rows. For a live table, set **Collection** and enter one field key per column in the same order as the headings. The table lists only published entries, newest first, and shows up to 20 rows by default. A caption names the table for readers. On narrow screens, keyboard and touch users can scroll the table horizontally.

**Archive pages (W-221–W-224):** `/posts/page/N`, `/category/<slug>/page/N` and `/tag/<slug>/page/N` are page N of that archive. `themeContextFrom` sets `ctx.page` and keeps `ctx.path` as the archive's own path, so conditions match every page. Posts load by offset with the first Loop's `perPage`. EmDash gives `hasMore` but no total, so the links run to one page past the current one. Page 1 is always the bare URL.

**Section:** set `section.partId` to a published `section` theme-part id. The part's children render in place of the section's own children, on pages and in theme parts. A missing part renders empty (it does not fall back to local children). Leave `partId` blank to use the nested elements as an inline section.

**Page template:** a `page_template` part is a starting layout. The new-page dialog copies it onto the page with fresh ids, so later edits stay on that page.

## Public render

Hosts call `resolveThemeParts(Astro, ctx, options)` from `emvb/astro`. `options.visitor` is the same object `resolveEmVBPage` takes (segments, and country, device or returning when the site knows better, W-329). `options.lang` (default `Astro.currentLocale`) writes Post Dates in the page's language (W-688), and `options.labels` (`{ popup, close }`) names popup and float chrome for screen readers in the site's language (W-690). Return value:

Each winner's HTML is wrapped in `<header|footer|div class="emvb-theme-<type>" data-emvb-theme-part="<part id>">` (the id escaped). `data-emvb-theme-part` is one of the public hooks listed in [layout-format.md](layout-format.md#rendered-output); editor attributes such as `data-emvb-id` never appear (W-962 follow-up).

**Sticky header and footer parts (W-1097, #42).** A sticky box can't leave its containing block, and a part's wrapper and root are only as tall as the part, so a sticky box inside them had no room to stick. When a header or footer part's root, or a box right inside the root, has Position Sticky (on any device), the wrapper gets the class `emvb-theme-sticky` and a rule `.emvb-theme-<type>.emvb-theme-sticky{position:sticky;top|bottom;z-index;--emvb-sticky-hide}` with that box's values, device by device (a device where the box isn't sticky gets `position:static`). The wrapper sticks along the host's `<body>`, so put `header.html` and `footer.html` straight in `<body>` (or in a box as tall as the page). With **Hide while scrolling down** (W-1070) the wrapper also carries `data-emvb-sticky-hide` and the sticky script moves the wrapper, not the box inside it. The box keeps its own rules (scroll-driven background, shadow and padding). The `<header>`/`<footer>` landmark stays a normal box (no `display: contents`, which some screen readers drop). Only the first sticky top-level box counts; a sticky box deeper in the part, or one set through a class only, doesn't change the wrapper. Every other part renders exactly as before (D-065). `renderPage` returns the box's placement as `stickyFrame` for theme parts (`partIds`), and `wrapThemePart` writes the wrapper for the live site and the HTML export alike.

- `header` / `footer` — chrome (S7a)
- `content` — body template when Error 404 / Search / Single Page / Single Post / Archive wins
- `popups` — array of matching popup HTML (dialog chrome + body) + trigger config (S7b)
- `floats` — array of matching float HTML (pinned bar or corner). Not a dialog
- `css` — concatenated CSS for all winners (includes popup chrome CSS when popups match, and float chrome when floats match)
- `needsPopupsRuntime` — when true, host renders `<EmVBPopupsRuntime />` from `emvb/astro/popups`
- `needsFloatsRuntime` — when true, host renders `<EmVBFloatsRuntime />` from `emvb/astro/floats`
- `needsFormsRuntime` — when true, host renders `<EmVBFormsRuntime />` from `emvb/astro/forms/client`. A form in a header, footer, popup, float, synced section, or loop item counts. Field options come from that form's own definition.
- `needsTabsRuntime` — when true, host renders `<EmVBTabsRuntime />` from `emvb/astro/tabs`
- `needsMenuRuntime` — when true, host renders `<EmVBMenuRuntime />` from `emvb/astro/menu`
- `notFound` — an archive page past the last one (`/posts/page/9` with no posts there); answer 404. Page 1 with no posts is not a 404 (W-221)
- `canonicalPath` — the archive page's canonical path: the bare archive path for page 1 (redirect `/page/1` there, 301), else `<archive>/page/N`
- `archiveTitle` / `archivePage` — the winning Archive part's title (e.g. "Posts", or the Pagination element's **Posts archive title** when set, W-532; a category or tag archive uses the term's name) and the page number; build the paged `<title>` with `archivePageTitle(title, page, archiveTitleText)` from `@perkyzz/emvb/astro` ("Posts – page 2", W-229; `archiveTitleText` is the Pagination element's **Page title text**, W-529)
- `dir` — the site text direction from Site styles (`ltr`, `rtl` or `auto`; unset means ltr); put it on the host's `<html dir>`. EmVB roots carry it already. `renderStored` and `resolveEmVBPage` return it too (W-230)

Numbered archive routes (demos: `pages/**/page/[n].astro` + `utils/archive-page.ts`, W-224) resolve the theme in the route, 301 when the path isn't `canonicalPath`, 404 on `notFound` or when no Archive part wins, and pass `theme` to `Base.astro`, which uses `canonicalPath` as the canonical URL. The header and footer parts render as `<header>`/`<footer>` landmarks (W-216); don't wrap them again.

Demos' `Base.astro` **replace** the starter `<header>` when a header wins, insert footer HTML after `<main>` when a footer wins, replace `<main>` slot content when `content` wins, append popup markup before `EmDashBodyEnd` when popups match, and append float markup the same way when floats match. Pages without popups load **no** popup JS. Pages without floats load **no** float JS. Headers/footers/content templates are unchanged. Helpers: `themeContext404`, `themeContextSearch`, `themeContextFront`, `themeContextFrom`.

### Floats (D-048)

A `float` part is a bar or a corner pinned to the viewport. It is not a dialog: no backdrop, no focus trap, `role="region"`. Settings (`float` JSON, schema 1): `edge` (`top`, `bottom`, `start-top`, `end-top`, `start-bottom`, `end-bottom`) and `dismiss` (close button). Start and end follow writing direction. Every matching float shows. Bars on one edge stack and reserve their height (`--emvb-float-top`, `--emvb-float-bottom`). Corners sit 1rem in and do not reserve space. Closing writes `sessionStorage` (`emvb-float-closed:<id>`) for this visit only. Invalid settings skip that part. An existing site needs **Upgrade EmVB** before the field and the type exist.

### Popup a11y (runtime)

Dialog: `role="dialog"`, `aria-modal="true"`, focus moves into the dialog on open, Tab cycles focusables, Escape and backdrop/close button dismiss and restore focus.

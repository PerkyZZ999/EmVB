import { beforeEach, describe, expect, test } from "bun:test";
import {
  LAYOUT_SCHEMA_VERSION,
  clearExtensions,
  emptyDesign,
  rememberExtensions,
  renderPage,
  type LayoutNode,
} from "@perkyzz/emvb/core";
// The scoper is EmVB-internal; the stylesheet must pass through it unchanged.
import {
  foreignClassSelectors,
  scopeExtensionCss,
} from "../../../packages/emvb/src/core/css/scope.ts";
import pure from "./index.ts";

const T = (name: string) => `ext:emvb-ext-pure/${name}`;

const html = (...children: LayoutNode[]): string =>
  renderPage(
    {
      schemaVersion: LAYOUT_SCHEMA_VERSION,
      root: { id: "root0001", type: "container", props: {}, children },
    },
    emptyDesign(),
    { mode: "public" },
  ).html;

beforeEach(() => {
  clearExtensions();
  rememberExtensions([pure]);
});

describe("Pure Table", () => {
  test("renders a caption, a header row of th scope=col and the body rows, with its variant", () => {
    const out = html({
      id: "tabl0001",
      type: T("table"),
      props: {
        caption: "Prices",
        rows: "Plan | Price\nStarter | Free\nTeam | $8",
        variant: "striped",
      },
    });
    expect(out).toMatch(/<table class="[^"]*pure-table pure-table-striped"/);
    expect(out).toContain(">Prices</caption>");
    expect(out).toMatch(
      /<thead[^>]*><tr[^>]*><th scope="col"[^>]*>Plan<\/th><th scope="col"[^>]*>Price<\/th><\/tr><\/thead>/,
    );
    expect(out).toMatch(/<tbody[^>]*><tr[^>]*><td[^>]*>Starter<\/td><td[^>]*>Free<\/td><\/tr>/);
    expect(out).toContain(">$8</td></tr></tbody></table>");
  });

  test("pads short rows to the header's columns and escapes cell text", () => {
    const out = html({
      id: "tabl0001",
      type: T("table"),
      props: { caption: "", rows: "A | B\n<b>x</b>", variant: "default" },
    });
    expect(out).not.toContain("<caption");
    expect(out).toMatch(/<table class="[^"]*pure-table"/);
    expect(out).toContain("&lt;b&gt;x&lt;/b&gt;</td><td");
  });
});

describe("Pure Horizontal Menu", () => {
  test("renders a labelled nav list with the current link marked", () => {
    const out = html({
      id: "menu0001",
      type: T("horizontal-menu"),
      props: {
        label: "Main",
        items: "Home | /\nGuide | /guide\nBad | javascript:alert(1)",
        current: 2,
      },
    });
    expect(out).toContain('<nav aria-label="Main" class="pure-menu pure-menu-horizontal">');
    expect(out).toMatch(/<ul class="[^"]*pure-menu-list"/);
    expect(out).toMatch(
      /<li class="pure-menu-item pure-menu-selected"><a href="\/guide" aria-current="page" class="pure-menu-link">Guide<\/a>/,
    );
    expect(out.match(/aria-current/g)?.length).toBe(1);
    // A refused URL drops only its own link.
    expect(out).not.toContain(">Bad<");
    expect(out.match(/<li /g)?.length).toBe(2);
  });
});

describe("Pure Grid", () => {
  test("its units render in the row with their width class and the author's content", () => {
    const out = html({
      id: "grid0001",
      type: T("grid-row"),
      props: {},
      children: [
        {
          id: "unit0001",
          type: T("grid-unit"),
          props: { width: "1-3" },
          children: [{ id: "text0001", type: "text", props: { text: "Left copy" } }],
        },
        {
          id: "unit0002",
          type: T("grid-unit"),
          props: { width: "2-3" },
          children: [{ id: "text0002", type: "text", props: { text: "Right copy" } }],
        },
        // The row only takes grid units.
        { id: "text0003", type: "text", props: { text: "Stray copy" } },
      ],
    });
    expect(out).toMatch(/<div class="[^"]*pure-g">\s*<div class="emvb-ext emvb-ext--/);
    expect(out).toMatch(/class="[^"]*pure-u-1-3">[\s\S]*Left copy/);
    expect(out).toMatch(/class="[^"]*pure-u-2-3">[\s\S]*Right copy/);
    expect(out).not.toContain("Stray copy");
  });
});

describe("Pure Link Button (W-1145)", () => {
  const button = (props: Record<string, unknown>) =>
    html({ id: "butn0001", type: T("link-button"), props: { text: "Go", href: "/go", ...props } });

  test("a 1.5 button (no size) renders as before; variants and sizes add Pure's classes", () => {
    expect(button({ variant: "primary" })).toContain(
      '<a class="emvb-link pure-button pure-button-primary" href="/go">Go</a>',
    );
    expect(button({ variant: "active", size: "large" })).toMatch(
      /class="[^"]*pure-button pure-button-active pure-button-large"/,
    );
    expect(button({ variant: "default", size: "xsmall" })).toMatch(
      /class="[^"]*emvb-link pure-button pure-button-xsmall"/,
    );
  });

  test("the disabled look is a link without href, marked aria-disabled", () => {
    const out = button({ variant: "disabled", size: "small" });
    expect(out).toContain(
      '<a role="link" aria-disabled="true" class="pure-button pure-button-disabled pure-button-small">Go</a>',
    );
    expect(out).not.toContain('href="/go"');
  });
});

describe("Pure Vertical and Dropdown Menus (W-1145)", () => {
  test("the vertical menu is a pure-menu without the horizontal class", () => {
    const out = html({
      id: "menu0001",
      type: T("vertical-menu"),
      props: { label: "Docs", items: "Start | /start\nGuide | /guide", current: 1 },
    });
    expect(out).toContain('<nav aria-label="Docs" class="pure-menu">');
    expect(out).toContain('<a href="/start" aria-current="page" class="pure-menu-link">Start</a>');
  });

  test("a label-only line opens a <details> dropdown of the - lines under it", () => {
    const out = html({
      id: "menu0001",
      type: T("dropdown-menu"),
      props: {
        label: "Main",
        items:
          "Home | /\nProducts\n- Widgets | /widgets\n- Gadgets | /gadgets\nEmpty\nContact | /contact",
        current: 4,
      },
    });
    expect(out).toContain('<nav aria-label="Main" class="pure-menu pure-menu-horizontal">');
    expect(out).toMatch(
      /<li class="pure-menu-item"><details class="pure-menu-has-children"><summary class="pure-menu-link">Products<\/summary><ul class="pure-menu-children"><li class="pure-menu-item"><a href="\/widgets" class="pure-menu-link">Widgets<\/a><\/li><li class="pure-menu-item pure-menu-selected"><a href="\/gadgets" aria-current="page" class="pure-menu-link">Gadgets<\/a><\/li><\/ul><\/details><\/li>/,
    );
    // A dropdown with no links is left out; the link after it is back at the top level.
    expect(out).not.toContain(">Empty<");
    expect(out).toMatch(/<\/details><\/li><li class="pure-menu-item"><a href="\/contact"/);
  });
});

describe("responsive widths and Image Grid (W-1145)", () => {
  test("a grid unit adds a pure-u-<bp>-<width> class per breakpoint set; a 1.5 unit adds none", () => {
    const unit = (props: Record<string, unknown>) =>
      html({
        id: "grid0001",
        type: T("grid-row"),
        props: {},
        children: [{ id: "unit0001", type: T("grid-unit"), props, children: [] }],
      });
    expect(unit({ width: "1", md: "1-2", lg: "same", xl: "1-4" })).toMatch(
      /class="[^"]*pure-u-1 pure-u-md-1-2 pure-u-xl-1-4">/,
    );
    expect(unit({ width: "1-3" })).toMatch(/class="pure-u-1-3">/);
  });

  test("each image is a pure-img in its own responsive unit; bad URLs are skipped", () => {
    const out = html({
      id: "imgs0001",
      type: T("image-grid"),
      props: {
        images: "/a.jpg | First\njavascript:alert(1) | Bad\n/b.jpg",
        width: "1-2",
        md: "1-3",
      },
    });
    expect(out).toMatch(/<div class="[^"]*pure-g">/);
    expect(out).toContain(
      '<div class="pure-u-1-2 pure-u-md-1-3"><img src="/a.jpg" alt="First" loading="lazy" decoding="async" class="pure-img"></div>',
    );
    expect(out).toContain('<img src="/b.jpg" alt=""');
    expect(out.match(/pure-img/g)?.length).toBe(2);
  });
});

describe("stylesheet", () => {
  test("names only pure- classes; the scoper only prefixes the wrapper to descendant rules", async () => {
    const css = await Bun.file(new URL("./pure.css", import.meta.url)).text();
    expect(foreignClassSelectors(css, "pure-")).toEqual([]);
    const scoped = scopeExtensionCss(css, "emvb-ext-pure");
    // Rules like `.pure-table td` gain `:where(wrapper) `, which adds no specificity; nothing else changes.
    expect(scoped.replaceAll(":where(.emvb-ext--emvb-ext-pure) ", "") === css).toBe(true);
    expect(scoped).toContain(":where(.emvb-ext--emvb-ext-pure) .pure-table td");
    expect(css).not.toContain("opera-only");
  });
});

describe("dark mode (W-1156)", () => {
  test("menu and table shades switch to light under EmVB's dark condition", async () => {
    const css = await Bun.file(new URL("./pure.css", import.meta.url)).text();
    const scoped = scopeExtensionCss(css, "emvb-ext-pure");
    // The system's dark, unless a host or Theme toggle theme is set; then a host or toggle dark.
    expect(scoped).toContain(
      "@media (prefers-color-scheme: dark) {\n  :root:not([data-theme]):not([data-emvb-theme]) .pure-menu,",
    );
    expect(scoped).toContain(
      '[data-emvb-theme="dark"] .pure-menu,\n[data-emvb-theme="dark"] .pure-table {',
    );
    const dark = css.slice(css.indexOf('[data-theme="dark"] .pure-menu'));
    expect(dark).toContain("--pure-menu-link-color: #c8c8c8;");
    expect(dark).toContain("--pure-table-color: #e6e6e6;");
    // Light keeps Pure's shades (the link darkened for contrast) as the fallback.
    expect(css).toContain("color: var(--pure-menu-link-color, #595959);");
    expect(css).toContain("color: var(--pure-menu-heading-color, #565d64);");
  });
});

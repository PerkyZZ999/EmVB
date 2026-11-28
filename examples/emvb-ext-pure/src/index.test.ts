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

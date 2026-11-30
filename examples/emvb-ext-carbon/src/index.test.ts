import { afterEach, describe, expect, test } from "bun:test";
import {
  clearExtensions,
  emptyDesign,
  LAYOUT_SCHEMA_VERSION,
  rememberExtensions,
  renderPage,
} from "@perkyzz/emvb/core";
// The scoper is internal to EmVB; this test pins that Carbon's theme rules pass through as written.
import { scopeExtensionCss } from "../../../packages/emvb/src/core/css/scope.ts";
import carbon from "./index.ts";

type Child = { id: string; type: string; props: Record<string, unknown>; children?: Child[] };

const render = (...children: Child[]) => {
  rememberExtensions([carbon]);
  const layout = {
    schemaVersion: LAYOUT_SCHEMA_VERSION,
    root: { id: "root0001", type: "container", props: {}, children },
  };
  return renderPage(layout as never, emptyDesign(), { mode: "public" }).html;
};
const el = (name: string, props: Record<string, unknown>, children?: Child[]): Child => ({
  id: `carb${name.length}${Object.keys(props).length}00`,
  type: `ext:emvb-ext-carbon/${name}`,
  props,
  ...(children ? { children } : {}),
});

afterEach(() => clearExtensions());

describe("W-1102: Carbon starter elements", () => {
  test("the link button keeps a real link with its variant class", () => {
    const html = render(el("link-button", { text: "Delete", href: "/x", variant: "danger" }));
    expect(html).toMatch(
      /<a [^>]*class="[^"]*cds--emvb-theme cds--btn cds--emvb-link cds--btn--danger"[^>]*href="\/x"|<a [^>]*href="\/x"[^>]*class="[^"]*cds--emvb-theme cds--btn cds--emvb-link cds--btn--danger"/,
    );
    expect(html).toContain(">Delete</a>");
  });

  test("an unknown button variant falls back to primary", () => {
    const html = render(el("link-button", { text: "Go", href: "/", variant: "bogus" }));
    expect(html).toContain("cds--btn--primary");
  });

  test("the tag renders a label span with its colour class", () => {
    const html = render(el("tag", { label: "Beta", type: "cool-gray" }));
    expect(html).toContain(
      '<span class="cds--emvb-theme cds--tag cds--tag--cool-gray"><span class="cds--tag__label">Beta</span></span>',
    );
  });

  test("the tile renders its heading at the chosen level and the slot content inside", () => {
    const html = render(
      el("tile", { heading: "Plan", level: "4" }, [
        { id: "text0001", type: "text", props: { text: "Slot copy" } },
      ]),
    );
    const tile = html.slice(html.indexOf('<div class="cds--emvb-theme cds--tile"'));
    expect(tile.length < html.length).toBe(true);
    expect(tile).toMatch(/^<div class="cds--emvb-theme cds--tile"><h4 [^>]*>Plan<\/h4>/);
    expect(tile).toContain("Slot copy");
  });

  test("a tile without a heading renders no heading", () => {
    const html = render(el("tile", { heading: " ", level: "2" }));
    expect(html).toContain('<div class="cds--emvb-theme cds--tile"></div>');
  });

  test("an error notification is an alert with its kind named for screen readers", () => {
    const html = render(
      el("inline-notification", { kind: "error", title: "Save failed", subtitle: "Try again." }),
    );
    expect(html).toContain(
      '<div role="alert" class="cds--emvb-theme cds--inline-notification cds--inline-notification--hide-close-button cds--inline-notification--error">' +
        '<div class="cds--inline-notification__details"><div class="cds--inline-notification__text-wrapper">' +
        '<div class="cds--inline-notification__title"><span class="cds--visually-hidden">Error:</span><span>Save failed</span></div>' +
        '<div class="cds--inline-notification__subtitle"><span>Try again.</span></div>',
    );
  });

  test("other notification kinds are a status, and an empty subtitle is left out", () => {
    const html = render(
      el("inline-notification", { kind: "success", title: "Saved", subtitle: "" }),
    );
    expect(html).toContain('<div role="status" class="cds--emvb-theme cds--inline-notification');
    expect(html).not.toContain("cds--inline-notification__subtitle");
  });
});

describe("W-1143: Carbon catalog elements", () => {
  const between = (html: string, start: string, end: string) =>
    html.slice(html.indexOf(start), html.indexOf(end, html.indexOf(start)) + end.length);

  test("the accordion is native details panels holding the author's content", () => {
    const html = render(
      el("accordion-group", { align: "start" }, [
        {
          id: "panl0001",
          type: "ext:emvb-ext-carbon/accordion-panel",
          props: { title: "Shipping", open: true },
          children: [{ id: "text0001", type: "text", props: { text: "Ships in two days" } }],
        },
        {
          id: "panl0002",
          type: "ext:emvb-ext-carbon/accordion-panel",
          props: { title: "Returns", open: false },
        },
      ]),
    );
    expect(html).toContain('<div class="cds--emvb-theme cds--accordion cds--accordion--start">');
    expect(html).toContain(
      '<details open="" class="cds--accordion__item"><summary class="cds--accordion__heading"><svg',
    );
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('<div class="cds--accordion__title">Shipping</div></summary>');
    expect(between(html, '<div class="cds--accordion__content">', "</details>")).toContain(
      "Ships in two days",
    );
    expect(html).toContain('<details class="cds--accordion__item"><summary');
  });

  test("the breadcrumb is a labelled nav list whose last item is the current page", () => {
    const html = render(
      el("breadcrumb-trail", {
        items: "Home | /\nDocs | javascript:alert(1)\n\nGuides | /guides\nThis page | /here",
        label: "You are here",
      }),
    );
    expect(html).toContain(
      '<nav aria-label="You are here" class="cds--emvb-theme"><ol class="cds--breadcrumb cds--breadcrumb--no-trailing-slash">' +
        '<li class="cds--breadcrumb-item"><a href="/" class="cds--link">Home</a></li>' +
        '<li class="cds--breadcrumb-item"><span>Docs</span></li>' +
        '<li class="cds--breadcrumb-item"><a href="/guides" class="cds--link">Guides</a></li>' +
        '<li class="cds--breadcrumb-item cds--breadcrumb-item--current"><span aria-current="page">This page</span></li></ol></nav>',
    );
  });

  test("the link keeps a real link with its size and inline classes", () => {
    const html = render(el("text-link", { text: "Docs", href: "/docs", size: "sm", inline: true }));
    expect(html).toMatch(/<a [^>]*class="[^"]*cds--link cds--link--sm cds--link--inline"/);
    expect(html).toContain(">Docs</a>");
    expect(render(el("text-link", { text: "Docs", href: "/", size: "huge" }))).toContain(
      "cds--link--md",
    );
  });

  test("the progress bar is a progressbar with its value, written out and as the fill", () => {
    const page = (() => {
      rememberExtensions([carbon]);
      const layout = {
        schemaVersion: LAYOUT_SCHEMA_VERSION,
        root: {
          id: "root0001",
          type: "container",
          props: {},
          children: [
            el("progress-bar", { label: "Upload", value: 99.6, helper: "", size: "small" }),
          ],
        },
      };
      return renderPage(layout as never, emptyDesign(), { mode: "public" });
    })();
    expect(page.html).toContain(
      '<div class="cds--progress-bar__label"><span class="cds--progress-bar__label-text">Upload</span><span>100%</span></div>' +
        '<div role="progressbar" aria-label="Upload" aria-valuemin="0" aria-valuemax="100" aria-valuenow="100" class="cds--progress-bar__track">' +
        '<div class="cds--progress-bar__bar cds--emvb-progress"></div></div></div>',
    );
    expect(page.html).toContain("cds--progress-bar--small");
    expect(page.css).toMatch(/\.emvb-e-[a-z0-9]+\{--cds-emvb-value:1\}/);
  });

  test("the structured list is a table with column header cells", () => {
    const html = render(el("structured-list", { rows: "Plan | Price\nLite | Free | extra\nPlus" }));
    expect(html).toContain(
      '<table class="cds--emvb-theme cds--structured-list"><thead class="cds--structured-list-thead">' +
        '<tr class="cds--structured-list-row cds--structured-list-row--header-row">' +
        '<th scope="col" class="cds--structured-list-th">Plan</th><th scope="col" class="cds--structured-list-th">Price</th></tr></thead>' +
        '<tbody class="cds--structured-list-tbody">' +
        '<tr class="cds--structured-list-row"><td class="cds--structured-list-td">Lite</td><td class="cds--structured-list-td">Free</td></tr>' +
        '<tr class="cds--structured-list-row"><td class="cds--structured-list-td">Plus</td><td class="cds--structured-list-td"></td></tr></tbody></table>',
    );
  });

  test("the data table has a titled header at the chosen level and a scrollable table", () => {
    const html = render(
      el("kit-data-table", {
        title: "Servers",
        level: "2",
        description: "",
        rows: "Name | Status\nalpha | Up",
        size: "xs",
        zebra: true,
      }),
    );
    expect(html).toContain(
      '<div class="cds--data-table-header"><h2 class="cds--data-table-header__title">Servers</h2></div>' +
        '<div role="region" tabindex="0" aria-label="Servers" class="cds--data-table-content">' +
        '<table class="cds--data-table cds--data-table--xs cds--data-table--zebra">' +
        '<thead><tr><th scope="col"><div class="cds--table-header-label">Name</div></th><th scope="col"><div class="cds--table-header-label">Status</div></th></tr></thead>' +
        "<tbody><tr><td>alpha</td><td>Up</td></tr></tbody></table>",
    );
    const bare = render(el("kit-data-table", { title: "", level: "3", rows: "A\n1", size: "lg" }));
    expect(bare).not.toContain("cds--data-table-header");
    expect(bare).toContain('aria-label="Data table"');
  });

  test("the code snippet is static, focusable code; a single line joins its lines", () => {
    const multi = render(
      el("code-snippet", { code: "a {\n  b: <c>;\n}\n", kind: "multi", label: "" }),
    );
    expect(multi).toContain(
      '<div class="cds--emvb-theme cds--snippet cds--snippet--multi cds--snippet--no-copy cds--emvb-snippet">' +
        '<div role="region" tabindex="0" aria-label="Code snippet" class="cds--snippet-container">' +
        "<pre><code>a {\n  b: &lt;c&gt;;\n}</code></pre></div></div>",
    );
    const single = render(
      el("code-snippet", { code: "npm i\n  x", kind: "single", label: "Install" }),
    );
    expect(single).toContain("cds--snippet--single");
    expect(single).toContain('aria-label="Install"');
    expect(single).toContain("<pre><code>npm i x</code></pre>");
  });
});

describe("W-1156: Carbon dark mode", () => {
  test("Carbon's Gray 100 tokens apply on each element's root under EmVB's dark condition", async () => {
    const css = await Bun.file(new URL("./carbon.css", import.meta.url)).text();
    const scoped = scopeExtensionCss(css, "emvb-ext-carbon");
    // The system's dark, unless a host or Theme toggle theme is set; then a host or toggle dark.
    const system =
      "@media (prefers-color-scheme: dark) {\n  :root:not([data-theme]):not([data-emvb-theme]) .cds--emvb-theme {";
    const chosen =
      '[data-theme="dark"] .cds--emvb-theme,\n[data-emvb-theme="dark"] .cds--emvb-theme {';
    for (const head of [system, chosen]) {
      expect(scoped).toContain(head);
      const block = css.slice(css.indexOf(head), css.indexOf("}", css.indexOf(head)));
      expect(block).toContain("--cds-background: #161616;");
      expect(block).toContain("--cds-text-primary: #f4f4f4;");
    }
    // The White theme stays the default.
    expect(css).toMatch(
      /^\.cds--emvb-theme \{\n  --cds-ai-aura-end[\s\S]*?--cds-background: #ffffff;/m,
    );
    expect(css.length).toBeLessThan(512 * 1024);
  });
});

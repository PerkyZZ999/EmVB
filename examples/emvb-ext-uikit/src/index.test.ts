import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  clearExtensions,
  emptyDesign,
  LAYOUT_SCHEMA_VERSION,
  rememberExtensions,
  renderPage,
} from "@perkyzz/emvb/core";
import { scopeExtensionCss } from "../../../packages/emvb/src/core/css/scope.ts";
import { extensionAssets } from "../../../packages/emvb/src/core/extensions/index.ts";
import {
  builtinNameWarnings,
  prepareExtensionBuild,
} from "../../../packages/emvb/src/extension-build.ts";
import uikit from "./index.ts";

// W-1103: the UIkit starter elements keep UIkit's own class names and markup, and the package's
// stylesheet and runtime (UIkit's unchanged core JS) pass EmVB's build-time checks.

const UK = "ext:emvb-ext-uikit";

function render(children: unknown[], mode: "public" | "editor" = "public"): string {
  const layout = {
    schemaVersion: LAYOUT_SCHEMA_VERSION,
    root: { id: "root0001", type: "container", props: {}, children },
  };
  return renderPage(layout as never, emptyDesign(), { mode, extensionPlaceholders: true }).html;
}

const text = (id: string, value: string) => ({ id, type: "text", props: { text: value } });

beforeEach(() => {
  clearExtensions();
  rememberExtensions([uikit]);
});

describe("UIkit elements (W-1103)", () => {
  test("every element registers", () => {
    clearExtensions();
    const [manifest] = rememberExtensions([uikit]);
    expect(manifest?.elements.map((e) => e.name)).toEqual([
      "badge",
      "link-button",
      "card",
      "alert-box",
      "accordion-group",
      "accordion-panel",
      "kit-label",
      "kit-grid",
      "overlay",
      "kit-section",
      "subnav",
      "breadcrumb",
      "article",
      "switcher",
      "switcher-pane",
      "slider",
      "modal",
    ]);
    // No element is named like a built-in one, so none is left out.
    expect(builtinNameWarnings([uikit])).toEqual([]);
  });

  test("the link button is a real link with UIkit's button classes", () => {
    const html = render([
      {
        id: "btn00001",
        type: `${UK}/link-button`,
        props: { text: "Go", href: "/x", variant: "danger" },
      },
      {
        id: "btn00002",
        type: `${UK}/link-button`,
        props: { text: "Plain", href: "/y", variant: "nope" },
      },
    ]);
    expect(html).toContain('<a href="/x" class="uk-button uk-button-danger">Go</a>');
    // A stored variant that is not on the list is refused and the schema default renders.
    expect(html).toContain('class="uk-button uk-button-default">Read more</a>');
  });

  test("the card takes its title level and renders the slot's children in its body", () => {
    const html = render([
      {
        id: "card0001",
        type: `${UK}/card`,
        props: { title: "Plans", level: "4", variant: "secondary" },
        children: [{ id: "text0001", type: "text", props: { text: "Slot copy" } }],
      },
      {
        id: "card0002",
        type: `${UK}/card`,
        props: { title: "  ", level: "2", variant: "default" },
      },
    ]);
    expect(html).toContain(
      '<div class="uk-card uk-card-secondary uk-card-body"><h4 class="uk-card-title">Plans</h4><p class="emvb-text">Slot copy</p></div>',
    );
    // A blank title renders no heading.
    expect(html).toContain('<div class="uk-card uk-card-default uk-card-body"></div>');
  });

  test("the alert renders UIkit's alert classes and escaped text", () => {
    const html = render([
      {
        id: "alrt0001",
        type: `${UK}/alert-box`,
        props: { text: "<b>Saved</b>", variant: "warning" },
      },
    ]);
    expect(html).toContain('<div class="uk-alert uk-alert-warning">&lt;b&gt;Saved&lt;/b&gt;</div>');
  });

  test("the accordion is UIkit's markup with a button title per panel", () => {
    const html = render([
      {
        id: "acc00001",
        type: `${UK}/accordion-group`,
        props: {},
        children: [
          { id: "item0001", type: `${UK}/accordion-panel`, props: { title: "One", text: "First" } },
          { id: "text0001", type: "text", props: { text: "Not a panel" } },
        ],
      },
    ]);
    expect(html).toContain('<div data-uk-accordion="" class="uk-accordion uk-accordion-default">');
    expect(html).toContain(
      '<button type="button" class="uk-accordion-title">One</button><div class="uk-accordion-content"><p>First</p></div>',
    );
    // The slot takes panels only.
    expect(html).not.toContain("Not a panel");
  });
});

describe("UIkit stylesheet and runtime (W-1103)", () => {
  const site = mkdtempSync(join(tmpdir(), "emvb-ext-uikit-"));
  afterAll(() => rmSync(site, { recursive: true, force: true }));

  test("pass the build checks; the runtime is UIkit's core JS unchanged and under 256 KB", () => {
    clearExtensions();
    const build = prepareExtensionBuild(rememberExtensions([uikit]), { root: site });
    expect(build.warnings).toEqual([]);
    const assets = extensionAssets("emvb-ext-uikit");
    // W-1144: UIkit's core bundle, then its Slider component, both unchanged.
    const dist = (file: string) =>
      readFileSync(new URL(`./dist/js/${file}`, import.meta.resolve("uikit/package.json")), "utf8");
    const upstream = `${dist("uikit-core.min.js")}\n${dist("components/slider.min.js")}`;
    expect(assets?.runtime === upstream).toBe(true);
    expect(Buffer.byteLength(upstream)).toBeLessThan(256 * 1024);
    expect(assets?.css).toContain(".uk-accordion-content[hidden]");
    expect(Buffer.byteLength(assets?.css ?? "")).toBeLessThan(512 * 1024);
  });

  test("W-1144: text on the page turns light under EmVB's dark condition, outside own backgrounds", async () => {
    const css = await Bun.file(new URL("./uikit.css", import.meta.url)).text();
    // Compared without whitespace, which the formatter moves around.
    const scoped = scopeExtensionCss(css, "emvb-ext-uikit").replace(/\s+/g, "");
    const title =
      ".uk-accordion-title:not(:is(.uk-section,.uk-card,.uk-overlay,.uk-alert,.uk-modal-dialog)*)";
    // The system's dark, unless a host theme or a Theme toggle chose one.
    expect(scoped.slice(scoped.indexOf("@media(prefers-color-scheme:dark)"))).toContain(
      `:root:not([data-theme]):not([data-emvb-theme])${title}{color:#f2f2f2;}`,
    );
    // A host theme's or a Theme toggle's dark.
    expect(scoped).toContain(
      `[data-theme="dark"]${title},[data-emvb-theme="dark"]${title}{color:#f2f2f2;}`,
    );
  });
});

describe("UIkit catalog (W-1144)", () => {
  test("a closable alert gets UIkit's close button; without it the 1.5 output is unchanged", () => {
    const html = render([
      {
        id: "alrt0001",
        type: `${UK}/alert-box`,
        props: { text: "Saved", variant: "success", closable: true },
      },
      { id: "alrt0002", type: `${UK}/alert-box`, props: { text: "Plain", variant: "danger" } },
    ]);
    expect(html).toContain(
      '<div data-uk-alert="" class="uk-alert uk-alert-success"><button type="button" aria-label="Close" data-uk-close="" class="uk-alert-close uk-close"></button><p>Saved</p></div>',
    );
    expect(html).toContain('<div class="uk-alert uk-alert-danger">Plain</div>');
  });

  test("label, grid, section and overlay keep UIkit's classes and take the author's elements", () => {
    const html = render([
      { id: "labl0001", type: `${UK}/kit-label`, props: { text: "New", variant: "warning" } },
      { id: "labl0002", type: `${UK}/kit-label`, props: { text: "Plain", variant: "default" } },
      {
        id: "grid0001",
        type: `${UK}/kit-grid`,
        props: { columns: "4", gap: "large" },
        children: [text("text0001", "Cell one"), text("text0002", "Cell two")],
      },
      {
        id: "sect0001",
        type: `${UK}/kit-section`,
        props: { variant: "muted", size: "large" },
        children: [text("text0003", "Section copy")],
      },
      {
        id: "ovrl0001",
        type: `${UK}/overlay`,
        props: { text: "Caption", variant: "primary", position: "center" },
        children: [
          { id: "imag0001", type: "image", props: { src: "/a.png", alt: "Hills" } },
          text("text0004", "Not an image"),
        ],
      },
    ]);
    expect(html).toContain('<span class="uk-label uk-label-warning">New</span>');
    expect(html).toContain('<span class="uk-label">Plain</span>');
    expect(html).toContain(
      '<div data-uk-grid="" class="uk-grid uk-grid-large uk-child-width-1-1 uk-child-width-1-4@m"><p class="emvb-text">Cell one</p><p class="emvb-text">Cell two</p></div>',
    );
    expect(html).toContain(
      '<section class="uk-section uk-section-muted uk-section-large"><div class="uk-container"><p class="emvb-text">Section copy</p></div></section>',
    );
    expect(html).toMatch(
      /<div class="uk-inline"><img class="emvb-image" src="\/a.png" alt="Hills"[^>]*><div class="uk-overlay uk-overlay-primary uk-position-center"><p>Caption<\/p><\/div><\/div>/,
    );
    // The overlay's slot takes an image only.
    expect(html).not.toContain("Not an image");
  });

  test("subnav and breadcrumb are named navigation that marks the current page", () => {
    const html = render([
      {
        id: "subn0001",
        type: `${UK}/subnav`,
        props: {
          label: "Topics",
          items: "News | /news\nGuides\nBad | javascript:alert(1)",
          variant: "pill",
        },
      },
      {
        id: "brdc0001",
        type: `${UK}/breadcrumb`,
        props: { label: "You are here", items: "Home | /\nDocs | /docs\nInstall" },
      },
    ]);
    expect(html).toContain(
      '<nav aria-label="Topics"><ul class="uk-subnav uk-subnav-pill"><li><a href="/news">News</a></li><li class="uk-active"><span aria-current="page">Guides</span></li></ul></nav>',
    );
    expect(html).toContain(
      '<nav aria-label="You are here"><ul class="uk-breadcrumb"><li><a href="/">Home</a></li><li><a href="/docs">Docs</a></li><li class="uk-active"><span aria-current="page">Install</span></li></ul></nav>',
    );
  });

  test("the article has its title level, meta line and body slot", () => {
    const html = render([
      {
        id: "artc0001",
        type: `${UK}/article`,
        props: { title: "Release notes", level: "1", meta: "By Sam" },
        children: [text("text0001", "Body copy")],
      },
    ]);
    expect(html).toContain(
      '<article class="uk-article"><h1 class="uk-article-title">Release notes</h1><p class="uk-article-meta">By Sam</p><p class="emvb-text">Body copy</p></article>',
    );
  });

  const switcher = {
    id: "swch0001",
    type: `${UK}/switcher`,
    props: { label: "Plans", tabs: "Monthly\nYearly", variant: "pill" },
    children: [
      {
        id: "pane0001",
        type: `${UK}/switcher-pane`,
        props: {},
        children: [text("text0001", "Monthly price")],
      },
      { id: "pane0002", type: `${UK}/switcher-pane`, props: {} },
      text("text0002", "Not a pane"),
    ],
  };

  test("the switcher is UIkit's tab list and switcher; the editor shows every pane", () => {
    const html = render([switcher]);
    expect(html).toContain(
      '<ul data-uk-switcher="" aria-label="Plans" class="uk-subnav uk-subnav-pill"><li class="uk-active"><button type="button">Monthly</button></li><li><button type="button">Yearly</button></li></ul><div class="uk-switcher">',
    );
    expect(html).toContain("Monthly price");
    expect(html).not.toContain("Not a pane");
    // On the page an empty pane shows no hint; in the editor it does, and no pane is hidden.
    expect(html).not.toContain("uk-placeholder");
    const editor = render([switcher], "editor");
    expect(editor).not.toContain('class="uk-switcher"');
    expect(editor).toContain('<div class="uk-placeholder">Add this tab\'s content</div>');
  });

  test("the slider has labelled arrows; the editor wraps its slides instead of sliding them", () => {
    const slider = {
      id: "sldr0001",
      type: `${UK}/slider`,
      props: { label: "Customers", columns: "2" },
      children: [text("text0001", "Slide one")],
    };
    const html = render([slider]);
    expect(html).toContain(
      '<div data-uk-slider="" role="region" aria-label="Customers"><div class="uk-slider-items uk-grid uk-child-width-1-1 uk-child-width-1-2@m"><p class="emvb-text">Slide one</p></div>',
    );
    expect(html).toContain(
      '<button type="button" aria-label="Previous slide" data-uk-slidenav-previous="" data-uk-slider-item="previous" class="uk-slidenav"></button>',
    );
    expect(html).toContain('aria-label="Next slide"');
    expect(render([slider], "editor")).toContain(
      '<div class="uk-grid uk-child-width-1-1 uk-child-width-1-2@m">',
    );
  });

  test("the modal opens from a button on the page and is drawn open in the editor", () => {
    const modal = {
      id: "modl0001",
      type: `${UK}/modal`,
      props: { button: "Contact us", variant: "default", title: "Write to us", level: "3" },
      children: [text("text0001", "Dialog body")],
    };
    const html = render([modal]);
    expect(html).toContain(
      '<button type="button" aria-haspopup="dialog" aria-expanded="false" data-uk-toggle="target: + .uk-modal" class="uk-button uk-button-default">Contact us</button><div data-uk-modal="container: false" class="uk-modal"><div aria-labelledby="ext-modal-title" class="uk-modal-dialog uk-modal-body"><button type="button" aria-label="Close" data-uk-close="" class="uk-modal-close-default uk-close"></button><h3 id="ext-modal-title" class="uk-modal-title">Write to us</h3><p class="emvb-text">Dialog body</p></div></div>',
    );
    const editor = render([modal], "editor");
    expect(editor).toContain('<div class="uk-open"><div aria-labelledby="ext-modal-title"');
    expect(editor).not.toContain('class="uk-modal"');
    // Without a title, the dialog is named by its button.
    expect(render([{ ...modal, props: { button: "Help", title: "" } }])).toContain(
      '<div aria-label="Help" class="uk-modal-dialog uk-modal-body">',
    );
  });

  test("an empty container shows a hint in the editor only", () => {
    const empty = [
      { id: "grid0001", type: `${UK}/kit-grid`, props: {} },
      { id: "card0001", type: `${UK}/card`, props: { title: "", level: "3", variant: "default" } },
    ];
    expect(render(empty)).not.toContain("uk-placeholder");
    const editor = render(empty, "editor");
    expect(editor).toContain('<div class="uk-placeholder">Add elements to the grid</div>');
    expect(editor).toContain('<div class="uk-placeholder">Add elements to the card</div>');
    expect(
      render([{ ...empty[0], children: [text("text0001", "Filled")] }], "editor"),
    ).not.toContain("uk-placeholder");
  });
});

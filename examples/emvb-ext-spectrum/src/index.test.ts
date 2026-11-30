import { beforeEach, describe, expect, test } from "bun:test";
import {
  clearExtensions,
  emptyDesign,
  LAYOUT_SCHEMA_VERSION,
  type LayoutNode,
  rememberExtensions,
  renderPage,
} from "@perkyzz/emvb/core";
// The scoper is internal to EmVB; this test pins how it treats Spectrum's token roots.
import {
  foreignClassSelectors,
  scopeExtensionCss,
} from "../../../packages/emvb/src/core/css/scope.ts";
import { builtinNameWarnings } from "../../../packages/emvb/src/extension-build.ts";
import spectrum from "./index.ts";

const page = (type: string, props: Record<string, unknown>, children?: LayoutNode[]) =>
  renderPage(
    {
      schemaVersion: LAYOUT_SCHEMA_VERSION,
      root: {
        id: "root0001",
        type: "container",
        props: {},
        children: [
          {
            id: "spec0001",
            type: `ext:emvb-ext-spectrum/${type}`,
            props,
            ...(children ? { children } : {}),
          },
        ],
      },
    },
    emptyDesign(),
    { mode: "public" },
  );
const render = (type: string, props: Record<string, unknown>, children?: LayoutNode[]) =>
  page(type, props, children).html;
const inside: LayoutNode[] = [{ id: "text0001", type: "text", props: { text: "Author content" } }];

beforeEach(() => {
  clearExtensions();
  rememberExtensions([spectrum]);
});

describe("emvb-ext-spectrum", () => {
  test("the Button is a link with Spectrum's mixed-case classes and a label span", () => {
    const html = render("link-button", {
      text: "Read the guide",
      href: "/guide",
      variant: "negative",
      treatment: "outline",
    });
    expect(html).toContain(
      '<a href="/guide" class="spectrum-Button spectrum-Button--negative spectrum-Button--outline">' +
        '<span class="spectrum-Button-label">Read the guide</span></a>',
    );
  });

  test("the Button refuses an unsafe URL and falls back to the accent fill", () => {
    const html = render("link-button", { text: "Go", href: "javascript:alert(1)", variant: "x" });
    expect(html).not.toContain("javascript:");
    expect(html).not.toContain("spectrum-Button--x");
    expect(html).toContain('class="spectrum-Button spectrum-Button--accent spectrum-Button--fill"');
  });

  test("the Badge keeps its semantic variant and escapes its label", () => {
    const html = render("badge", { text: "<b>Live</b>", variant: "positive" });
    expect(html).toContain(
      '<span class="spectrum-Badge spectrum-Badge--positive">' +
        '<span class="spectrum-Badge-label">&lt;b&gt;Live&lt;/b&gt;</span></span>',
    );
  });

  test.each([
    ["s", '<hr class="spectrum-Divider spectrum-Divider--sizeS">'],
    ["m", '<hr class="spectrum-Divider">'],
    ["l", '<hr class="spectrum-Divider spectrum-Divider--sizeL">'],
  ])("the Divider of size %s is an hr", (size, markup) => {
    expect(render("separator", { size })).toContain(markup);
  });

  test("the stylesheet puts the tokens on :root and names only spectrum- classes", async () => {
    const css = await Bun.file(new URL("./spectrum.css", import.meta.url)).text();
    expect(css.match(/^:root \{/gm)?.length).toBe(3);
    expect(css).not.toMatch(/\.spectrum(--light|--medium)?\s*\{/);
    // No `.is-*` state class or `.spectrum` theme root is left for the scoper to leak.
    expect(foreignClassSelectors(css, "spectrum-")).toEqual([]);
    const scoped = scopeExtensionCss(css, "emvb-ext-spectrum");
    expect(
      scoped.match(/^:where\(:root\) :where\(\.emvb-ext--emvb-ext-spectrum\) \{/gm)?.length,
    ).toBe(3);
    expect(scoped).not.toMatch(/^:root \{/m);
  });

  test("the dark tokens apply under EmVB's dark condition, on the wrapper only", async () => {
    const css = await Bun.file(new URL("./spectrum.css", import.meta.url)).text();
    const scoped = scopeExtensionCss(css, "emvb-ext-spectrum");
    const wrapper = ":where(.emvb-ext--emvb-ext-spectrum)";
    // The system's dark, unless a host or Theme toggle theme is set.
    expect(scoped).toContain(
      `@media (prefers-color-scheme: dark) {\n  :where(:root:not([data-theme]):not([data-emvb-theme])) ${wrapper} {`,
    );
    // A host theme or Theme toggle choice of dark.
    expect(scoped).toContain(`[data-theme="dark"] ${wrapper},[data-emvb-theme="dark"] ${wrapper},`);
    // Text in the dark set is light: Spectrum's gray 800 is light there.
    const dark = css.slice(css.indexOf("@media (prefers-color-scheme: dark)"));
    expect(dark).toMatch(/--spectrum-gray-800-rgb: 219, 219, 219;/);
    expect(css.length).toBeLessThan(512 * 1024);
  });
});

describe("emvb-ext-spectrum catalog (W-1146)", () => {
  test("no element name collides with a built-in element type", () => {
    expect(builtinNameWarnings([spectrum])).toEqual([]);
  });

  test("the Action Button is a link with Spectrum's size and quiet classes", () => {
    expect(
      render("action-button", { text: "Edit", href: "/edit", size: "L", quiet: true }),
    ).toContain(
      '<a href="/edit" class="spectrum-ActionButton spectrum-ActionButton--sizeL spectrum-ActionButton--quiet">' +
        '<span class="spectrum-ActionButton-label">Edit</span></a>',
    );
    expect(
      render("action-button", { text: "Edit", href: "/", size: "huge", quiet: false }),
    ).toContain('class="spectrum-ActionButton spectrum-ActionButton--sizeM">');
  });

  test.each([
    ["primary", 'class="spectrum-Link">'],
    ["secondary", 'class="spectrum-Link spectrum-Link--secondary">'],
    ["quiet", 'class="spectrum-Link spectrum-Link--quiet">'],
  ])("the %s Link is an a with Spectrum's link classes", (variant, markup) => {
    const html = render("text-link", { text: "Docs", href: "/docs", variant });
    expect(html).toContain(`<a href="/docs" ${markup}Docs</a>`);
  });

  test("the Link refuses an unsafe URL", () => {
    expect(render("text-link", { text: "x", href: "javascript:alert(1)" })).not.toContain(
      "javascript:",
    );
  });

  test("the Tag is a static label in the chosen size", () => {
    expect(render("tag", { text: "Design", size: "S" })).toContain(
      '<span class="spectrum-Tag spectrum-Tag--sizeS"><span class="spectrum-Tag-itemLabel">Design</span></span>',
    );
  });

  test.each([
    ["informative", "spectrum-StatusLight--info"],
    ["negative", "spectrum-StatusLight--negative"],
  ])("the %s Status Light keeps its text label", (variant, cls) => {
    expect(render("status-light", { text: "Paused", variant, size: "S" })).toContain(
      `<div class="spectrum-StatusLight spectrum-StatusLight--sizeS ${cls}">Paused</div>`,
    );
  });

  test("the Avatar is an img with its alt text in Spectrum's size", () => {
    expect(render("avatar", { src: "/me.png", alt: "Ada", size: "500" })).toContain(
      '<div class="spectrum-Avatar spectrum-Avatar--size500"><img src="/me.png" alt="Ada" class="spectrum-Avatar-image"></div>',
    );
    expect(render("avatar", { src: "javascript:alert(1)", alt: "", size: "100" })).not.toContain(
      "javascript:",
    );
  });

  test("the Heading takes its level and size apart", () => {
    expect(render("kit-heading", { text: "Plans", level: "4", size: "XL" })).toContain(
      '<h4 class="spectrum-Heading spectrum-Heading--sizeXL">Plans</h4>',
    );
    // Props that fail the schema fall back to the defaults: an H2 in size L.
    expect(render("kit-heading", { text: "Plans", level: "9", size: "L" })).toContain(
      '<h2 class="spectrum-Heading spectrum-Heading--sizeL">Heading</h2>',
    );
  });

  test("Body and Detail are paragraphs in Spectrum's type scale", () => {
    expect(render("body-text", { text: "Hello", size: "L" })).toContain(
      '<p class="spectrum-Body spectrum-Body--sizeL">Hello</p>',
    );
    expect(render("detail", { text: "Updated", size: "S" })).toContain(
      '<p class="spectrum-Detail spectrum-Detail--sizeS">Updated</p>',
    );
  });

  test("the Well holds the author's elements", () => {
    expect(render("well", {}, inside)).toMatch(
      /<div class="spectrum-Well"><p class="emvb-text[^"]*"[^>]*>Author content<\/p><\/div>/,
    );
  });

  test("the Card has a titled header and the author's elements in its content", () => {
    const html = render("card", { title: "Pro plan", level: "2" }, inside);
    expect(html).toContain(
      '<div class="spectrum-Card"><div class="spectrum-Card-body"><div class="spectrum-Card-header">' +
        '<h2 class="spectrum-Card-title">Pro plan</h2></div><div class="spectrum-Card-content">' +
        '<div class="spectrum-Card-description"><p class="emvb-text',
    );
    expect(html).toContain("Author content");
    expect(html).not.toContain("tabindex");
  });

  test("the Breadcrumbs are a named nav list with the last item current", () => {
    const html = render("kit-breadcrumbs", {
      items: "Home | /\n\nGuides|/guides\nThis page | /ignored",
      label: "You are here",
    });
    expect(html).toContain('<nav aria-label="You are here"><ul class="spectrum-Breadcrumbs">');
    expect(html).toContain('<a href="/" class="spectrum-Breadcrumbs-itemLink">Home</a>');
    expect(html).toContain('<a href="/guides" class="spectrum-Breadcrumbs-itemLink">Guides</a>');
    expect(html).toContain(
      '<li class="spectrum-Breadcrumbs-item"><span aria-current="page" class="spectrum-Breadcrumbs-itemLink">This page</span></li>',
    );
    expect(html).not.toContain("/ignored");
    // A separator after each item but the last, hidden from screen readers.
    expect(
      html.match(/<svg[^>]*aria-hidden="true"[^>]*class="spectrum-Breadcrumbs-itemSeparator"/g)
        ?.length,
    ).toBe(2);
  });

  test("the Breadcrumbs keep at most ten items and drop unsafe links", () => {
    const items = Array.from({ length: 12 }, (_, i) => `Item ${i} | /p${i}`).join("\n");
    const html = render("kit-breadcrumbs", {
      items: `Bad | javascript:alert(1)\n${items}`,
      label: "Trail",
    });
    expect(html.match(/<li /g)?.length).toBe(10);
    expect(html).not.toContain("javascript:");
  });

  test("the Progress Bar has the progressbar role, its values and the fill width as a variable", () => {
    const { html, css } = page("progress-bar", { label: "Upload", value: 70, size: "L" });
    expect(html).toContain(
      '<div role="progressbar" aria-label="Upload" aria-valuemin="0" aria-valuemax="100" aria-valuenow="70" aria-valuetext="70%" class="spectrum-ProgressBar spectrum-ProgressBar--sizeL">' +
        '<span class="spectrum-ProgressBar-label">Upload</span><span class="spectrum-ProgressBar-percentage">70%</span>',
    );
    const fill = html.match(/class="spectrum-ProgressBar-fill (emvb-e-[\w-]+)"/)?.[1];
    expect(fill).toBeDefined();
    expect(css).toContain(`.${fill}{--spectrum-progressbar-value:70%}`);
  });

  test("the stylesheet holds the catalog's components and the progress fill rule", async () => {
    const css = await Bun.file(new URL("./spectrum.css", import.meta.url)).text();
    for (const cls of [
      "ActionButton",
      "Link",
      "Tag",
      "StatusLight",
      "Avatar",
      "Heading",
      "Body",
      "Detail",
      "Well",
      "Card",
      "Breadcrumbs",
      "ProgressBar",
    ]) {
      expect(css).toContain(`.spectrum-${cls} {`);
    }
    expect(css).toMatch(
      /\.spectrum-ProgressBar-fill \{\s*inline-size: var\(--spectrum-progressbar-value, 0%\);\s*\}/,
    );
    // Asset limit: 512 KB.
    expect(css.length).toBeLessThan(512 * 1024);
  });
});

import { beforeEach, describe, expect, test } from "bun:test";
import {
  clearExtensions,
  emptyDesign,
  LAYOUT_SCHEMA_VERSION,
  rememberExtensions,
  renderPage,
} from "@perkyzz/emvb/core";
// The scoper is internal to EmVB; this test pins how it treats Spectrum's token roots.
import {
  foreignClassSelectors,
  scopeExtensionCss,
} from "../../../packages/emvb/src/core/css/scope.ts";
import spectrum from "./index.ts";

const render = (type: string, props: Record<string, unknown>) =>
  renderPage(
    {
      schemaVersion: LAYOUT_SCHEMA_VERSION,
      root: {
        id: "root0001",
        type: "container",
        props: {},
        children: [{ id: "spec0001", type: `ext:emvb-ext-spectrum/${type}`, props }],
      },
    },
    emptyDesign(),
    { mode: "public" },
  ).html;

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
});

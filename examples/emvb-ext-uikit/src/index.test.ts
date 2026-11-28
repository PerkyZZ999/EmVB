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
import { extensionAssets } from "../../../packages/emvb/src/core/extensions/index.ts";
import { prepareExtensionBuild } from "../../../packages/emvb/src/extension-build.ts";
import uikit from "./index.ts";

// W-1103: the UIkit starter elements keep UIkit's own class names and markup, and the package's
// stylesheet and runtime (UIkit's unchanged core JS) pass EmVB's build-time checks.

const UK = "ext:emvb-ext-uikit";

function render(children: unknown[]): string {
  const layout = {
    schemaVersion: LAYOUT_SCHEMA_VERSION,
    root: { id: "root0001", type: "container", props: {}, children },
  };
  return renderPage(layout as never, emptyDesign(), { mode: "public", extensionPlaceholders: true })
    .html;
}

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
    ]);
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
    const upstream = readFileSync(
      new URL("./dist/js/uikit-core.min.js", import.meta.resolve("uikit/package.json")),
      "utf8",
    );
    expect(assets?.runtime === upstream).toBe(true);
    expect(Buffer.byteLength(upstream)).toBeLessThan(256 * 1024);
    expect(assets?.css).toContain(".uk-accordion-content[hidden]");
  });
});

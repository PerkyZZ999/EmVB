import { beforeEach, describe, expect, test } from "bun:test";
import { buildSiteExport } from "../export/site.ts";
import { defineExtension } from "../extensions/define.ts";
import { clearExtensions, rememberExtensions } from "../extensions/registry.ts";
import { emptyDesign } from "../schema/design.ts";
import { LAYOUT_SCHEMA_VERSION, type Layout } from "../schema/layout.ts";
import { isReservedAttribute } from "./extras.ts";
import { renderPage } from "./index.ts";

// W-1175 (S17-01): a kit's runtime reads `data-<prefix>*` attributes anywhere on the page (UIkit
// runs `data-uk-svg="…; attributes: onfocus:…"`, which sets an event handler). A custom attribute
// an editor adds in Advanced must not reach it.
const kit = () =>
  defineExtension({
    id: "emvb-ext-kitattr",
    classes: { prefix: "uk-", allow: ["uk-badge"] },
    elements: [
      {
        name: "badge",
        label: "Badge",
        schema: { type: "object", properties: {} },
        fields: [],
        render: () => ({
          id: "badge001",
          type: "heading",
          props: { text: "New", level: 3 },
          extClasses: ["uk-badge"],
        }),
      },
    ],
  });
const PAYLOAD = "src: data:image/svg+xml,<svg></svg>; attributes: onfocus:alert(1),tabindex:0";
const page = (): Layout => ({
  schemaVersion: LAYOUT_SCHEMA_VERSION,
  root: {
    id: "root0001",
    type: "container",
    props: {},
    children: [
      { id: "kit00001", type: "ext:emvb-ext-kitattr/badge", props: {} },
      {
        id: "head0001",
        type: "heading",
        props: { text: "Hi", level: 2 },
        attributes: [
          { name: "data-uk-svg", value: PAYLOAD },
          { name: "data-track", value: "hero" },
        ],
      },
    ],
  },
});
beforeEach(() => clearExtensions());

describe("custom attributes under an installed extension's prefix (S17-01)", () => {
  test("are reserved while the extension is installed", () => {
    expect(isReservedAttribute("data-uk-svg")).toBe(false);
    rememberExtensions([kit()]);
    expect(isReservedAttribute("data-uk-svg")).toBe(true);
    expect(isReservedAttribute("data-uk")).toBe(false);
    expect(isReservedAttribute("data-track")).toBe(false);
  });

  test("never reach the published page or the HTML export", () => {
    rememberExtensions([kit()]);
    const html = renderPage(page(), emptyDesign()).html;
    expect(html).toContain('data-track="hero"');
    expect(html).not.toContain("data-uk-svg");
    const site = buildSiteExport({
      pages: [{ id: "p1", title: "Home", slug: "home", layout: page() }],
      parts: [],
      design: emptyDesign(),
    });
    const files = site.files.map((f) => (typeof f.data === "string" ? f.data : "")).join("\n");
    expect(files).toContain('data-track="hero"');
    expect(files).not.toContain("data-uk-svg");
  });
});

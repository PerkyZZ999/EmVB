import { describe, expect, test } from "bun:test";
import type { LayoutNode } from "../../packages/emvb/src/core/schema/layout.ts";
import { hostCss, layoutOf, loadSite, siteLayouts, siteNames, type Refs } from "./sites.ts";

const walk = (node: LayoutNode, out: LayoutNode[] = []): LayoutNode[] => {
  out.push(node);
  for (const child of (node as { children?: LayoutNode[] }).children ?? []) walk(child, out);
  return out;
};

describe("W-1185: ecosystem fixtures", () => {
  test("the fixtures are the sites the plan names", () => {
    expect(siteNames()).toEqual([
      "blog",
      "corporate",
      "extensions",
      "host-css",
      "imported",
      "marketing",
      "multilingual",
      "portfolio",
    ]);
  });

  for (const name of siteNames()) {
    test(`${name}: every page is a valid layout, expanded the same way every time`, () => {
      const site = loadSite(name);
      const first = siteLayouts(site);
      expect(JSON.stringify(siteLayouts(site))).toBe(JSON.stringify(first));
      const slugs = first.map((p) => p.slug);
      expect(new Set(slugs).size).toBe(slugs.length);
      // The smoke test edits this heading: it must be on that page, once.
      const page = first.find((p) => p.slug === site.edit.page);
      const headings = walk(page?.layout.root as LayoutNode).filter(
        (n) => n.type === "heading" && (n.props as { text?: string }).text === site.edit.heading,
      );
      expect(headings).toHaveLength(1);
      // Ids are unique within each page.
      for (const p of first) {
        const ids = walk(p.layout.root).map((n) => n.id);
        expect(new Set(ids).size, p.slug).toBe(ids.length);
      }
    });
  }

  test("references are filled in from what the seeder made", () => {
    const refs: Refs = {
      media: ["/m/0.png", "/m/1.png"],
      form: "form-1",
      pages: { contact: "/x-contact" },
      category: "x-news",
    };
    const layout = layoutOf(
      "refs",
      [
        { t: "image", p: { src: "{media:3}", alt: "a", decorative: false } },
        { t: "button", p: { text: "Go", href: "{page:contact}" } },
        { t: "form", p: { formId: "{form}" }, c: [] },
        { t: "loop", p: { collection: "posts", filter: "category={category}" }, c: [] },
      ],
      refs,
    );
    const props = (layout.root.children ?? []).map((n) => n.props as Record<string, unknown>);
    expect(props[0]?.["src"]).toBe("/m/1.png");
    expect(props[1]?.["href"]).toBe("/x-contact");
    expect(props[2]?.["formId"]).toBe("form-1");
    expect(props[3]?.["filter"]).toBe("category=x-news");
  });

  test("the RTL page keeps its direction, the kits and imports become pages", () => {
    const rtl = siteLayouts(loadSite("multilingual")).find((p) => p.slug === "arabic");
    expect((rtl?.layout.root as { dir?: string } | undefined)?.dir).toBe("rtl");
    const kits = siteLayouts(loadSite("extensions")).filter((p) => p.slug.startsWith("kit-"));
    expect(kits.map((p) => p.slug)).toEqual([
      "kit-bulma",
      "kit-carbon",
      "kit-pure",
      "kit-spectrum",
      "kit-uikit",
    ]);
    for (const kit of kits) {
      const types = walk(kit.layout.root).map((n) => n.type);
      expect(types.filter((t) => t.startsWith("ext:")).length, kit.slug).toBeGreaterThan(3);
    }
    const imported = siteLayouts(loadSite("imported")).map((p) => p.slug);
    expect(imported).toContain("elementor-section-page");
    expect(imported).toContain("html-gutenberg-post");
    // The Elementor header template is a theme part, not a page.
    expect(imported).not.toContain("elementor-header-template");
  });

  test("the host-CSS fixture brings an aggressive stylesheet", () => {
    const css = hostCss(loadSite("host-css"));
    expect(css).toContain("!important");
    expect(css).toMatch(/^\*,/m);
    expect(hostCss(loadSite("blog"))).toBe("");
  });
});

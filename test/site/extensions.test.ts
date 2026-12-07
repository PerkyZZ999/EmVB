import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { footerNav } from "../../site/src/data/nav";
import { entrySlug, importName, readRegistry, reviewNote } from "../../scripts/registry.ts";

// W-1106 (D-075): the Extension Registry on emvb.dev, built from registry/*.json.

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const daisy = readRegistry().find((entry) => entry.slug === "emvb-daisyui");

describe("W-1106: emvb.dev extension pages", () => {
  test("a community page says the code runs with full access and which version was reviewed", () => {
    const page = read("site/src/pages/extensions/[slug].astro");
    expect(page).toContain('entry.kind === "community" && (');
    expect(page).toContain("runs in your site with full access");
    expect(page).toContain("{review}");
    if (!daisy) throw new Error("no daisyUI entry");
    if (daisy.kind !== "community") throw new Error("daisyUI is a community entry");
    expect(reviewNote({ ...daisy, reviewedAt: null })).toContain("Review pending");
    expect(reviewNote(daisy)).toContain("at version 0.2.2.");
    expect(reviewNote({ ...daisy, reviewedAt: "1.2.0" })).toBe(
      "Reviewed by EmVB's maintainers at version 1.2.0. Later versions are listed without another review.",
    );
    const official = readRegistry().find((entry) => entry.kind === "official");
    expect(official && reviewNote(official)).toBeUndefined();
  });

  test("the pages are built from registry/*.json, in the footer and the sitemap", () => {
    expect(read("site/src/data/extensions.ts")).toContain(
      'import.meta.glob<unknown>("../../../registry/*.json"',
    );
    expect(footerNav.map((item) => item.href)).toContain("/extensions/");
    const sitemap = read("site/src/pages/sitemap.xml.ts");
    expect(sitemap).toContain('"/extensions/"');
    expect(sitemap).toContain("/extensions/${entry.slug}/");
  });

  test("each page's address is the unscoped package name, or the id of an example", () => {
    const pages = readRegistry().map((entry) => [entrySlug(entry), `/extensions/${entry.slug}/`]);
    expect(pages).toContainEqual(["emvb-daisyui", "/extensions/emvb-daisyui/"]);
    expect(pages).toContainEqual(["emvb-ext-hello", "/extensions/emvb-ext-hello/"]);
  });

  test("the register snippet imports each extension under a plain name", () => {
    expect(
      ["emvb-kit-bulma", "emvb-daisyui", "emvb-ext-hello", "emvb-kit-ui-2"].map(importName),
    ).toEqual(["bulma", "daisyui", "hello", "ui2"]);
  });
});

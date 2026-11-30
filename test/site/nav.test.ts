import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { footerNav, isGroup, nav, navLinks } from "../../site/src/data/nav";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

describe("emvb.dev top bar and footer (W-965)", () => {
  test("the top bar: two menus and three links, with full titles (W-1157)", () => {
    expect(nav.map((entry) => entry.label)).toEqual([
      "Product",
      "Documentation",
      "Extensions Registry",
      "Playground",
      "Changelog",
    ]);
    for (const entry of nav) if (isGroup(entry)) expect(entry.items.length).toBeGreaterThan(1);
  });

  test("every top-bar link stays in the footer, the home sections too", () => {
    const footer: string[] = footerNav.map((item) => item.href);
    for (const item of navLinks)
      if (!item.href.startsWith("/docs/") || item.href === "/docs/") {
        expect(footer).toContain(item.href);
      }
    expect(footer).toContain("/#styles");
    expect(footer).toContain("/#under-the-hood");
  });

  test("the menus are <details>, so they open without script, and Escape closes them", () => {
    const header = read("site/src/components/SiteHeader.astro");
    expect(header).toContain('<details class="group" data-nav-group>');
    expect(header).toContain('event.key !== "Escape"');
    expect(header).toContain('group.querySelector("summary")?.focus()');
  });

  test("GitHub is an icon button with a name, not a text link in the bar", () => {
    const header = read("site/src/components/SiteHeader.astro");
    expect(header).toContain('class="github"');
    expect(header).toContain('aria-label="EmVB on GitHub"');
    const links = header.slice(header.indexOf('<nav class="links"'), header.indexOf("</nav>"));
    expect(links.includes("github")).toBe(false);
  });

  test("the footer has no giant wordmark", () => {
    expect(read("site/src/components/SiteFooter.astro").includes("wordmark")).toBe(false);
  });

  test("the docs sidebar's All docs is a back-link button", () => {
    const page = read("site/src/pages/docs/[slug].astro");
    expect(page).toMatch(/<a class="all" href="\/docs\/">\s*<svg/);
    expect(page).toMatch(/\.all \{[^}]*border-radius: 999px/);
  });
});

test("the GitHub button comes before the Outline toggle (Charles, W-965)", () => {
  const header = read("site/src/components/SiteHeader.astro");
  expect(header.indexOf('class="github"')).toBeLessThan(header.indexOf('class="outline-toggle"'));
});

test("the docs menu scrolls with the page: no inner scrollbar on either column", () => {
  const page = read("site/src/pages/docs/[slug].astro");
  const style = page.slice(page.indexOf("<style>"));
  expect(style.includes("overflow-y: auto")).toBe(false);
  expect(style.includes("max-height: calc(")).toBe(false);
  expect(style).toMatch(/\.sidebar \{\s*align-self: start;\s*\}/);
});

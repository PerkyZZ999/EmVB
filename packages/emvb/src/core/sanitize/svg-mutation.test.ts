// W-1167: SVG sanitizer rules Stryker showed no test guards (survivors on svg.ts).
import { describe, expect, test } from "bun:test";
import { isAllowedSvgImageHref, sanitizeSvgMarkup } from "./svg.ts";

const svg = (inner: string) => `<svg viewBox="0 0 10 10">${inner}</svg>`;
const text = (inner: string) => {
  const out = sanitizeSvgMarkup(svg(`<text>${inner}</text>`));
  const node = out?.children[0];
  return typeof node === "object" ? node.children.join("") : undefined;
};

describe("SVG image sources stay on the site (W-1167)", () => {
  test.each([
    "https://evil.example/_emdash/api/media/file/a.png",
    "/_emdash/api/media/file/a.png?track=1",
    "https://x.example/data:image/png;base64,AA==",
    "data:image/png;base64,AA==x",
    "/_emdash/api/media/file/a/..",
    "/_emdash/api/media/file/./a.png",
  ])("%p is not an allowed image source", (href) => {
    expect(isAllowedSvgImageHref(href)).toBe(false);
  });

  test("the media library and embedded rasters are, with spaces around them", () => {
    expect(isAllowedSvgImageHref(" /_emdash/api/media/file/a.png ")).toBe(true);
    expect(isAllowedSvgImageHref(" data:image/png;base64,AA== ")).toBe(true);
  });
});

describe("SVG clip paths and masks (W-1167)", () => {
  test("clip-path and mask take only none or a reference inside the SVG", () => {
    for (const value of ["inset(0)", "circle(50%)", "url(https://x.example/m.svg#a)"]) {
      expect(sanitizeSvgMarkup(svg(`<path clip-path="${value}" d="M0 0"/>`))).toBeUndefined();
      expect(sanitizeSvgMarkup(svg(`<path mask="${value}" d="M0 0"/>`))).toBeUndefined();
    }
    for (const value of ["none", "url(#c)"])
      expect(sanitizeSvgMarkup(svg(`<path mask="${value}" d="M0 0"/>`))).toBeDefined();
  });
});

describe("SVG character references (W-1167)", () => {
  test("valid ones decode once; out-of-range, NUL and surrogate ones stay as written", () => {
    expect(text("&#X41;&#65;&#x1F600;")).toBe("AA😀");
    expect(text("&#x110000;&#0;&#xD800;&#xDFFF;")).toBe("&#x110000;&#0;&#xD800;&#xDFFF;");
    expect(text("&#x10FFFF;&#xD7FF;&#xE000;")).toBe("\u{10FFFF}퟿");
  });
});

import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
  clearExtensions,
  emptyDesign,
  LAYOUT_SCHEMA_VERSION,
  rememberExtensions,
  renderPage,
} from "@perkyzz/emvb/core";
// The scoper is internal to EmVB; this test pins how it treats Bulma's theme roots.
import { scopeExtensionCss } from "../../../packages/emvb/src/core/css/scope.ts";
import bulma from "./index.ts";

const node = (id: string, name: string, props: Record<string, unknown>, children?: unknown[]) => ({
  id,
  type: `ext:emvb-ext-bulma/${name}`,
  props,
  ...(children ? { children } : {}),
});

const render = (...children: unknown[]) =>
  renderPage(
    {
      schemaVersion: LAYOUT_SCHEMA_VERSION,
      root: { id: "root0001", type: "container", props: {}, children },
    } as Parameters<typeof renderPage>[0],
    emptyDesign(),
    { mode: "public" },
  ).html;

beforeEach(() => {
  rememberExtensions([bulma]);
});
afterEach(() => {
  clearExtensions();
});

describe("W-1101 Bulma card", () => {
  test("renders the author's content in its body slot under the chosen heading level", () => {
    const html = render(
      node("card0001", "card", { title: "Plans", body: "", level: "4" }, [
        { id: "text0001", type: "text", props: { text: "Slot copy" } },
        node("tagg0001", "tag", { text: "Inside", color: "success" }),
      ]),
    );
    expect(html).not.toContain("emvb-ext-missing");
    expect(html).toMatch(/class="emvb-div-block( \S+)* bulma-card"/);
    expect(html).toMatch(
      /<h4 [^>]*class="emvb-heading( \S+)* bulma-card-header-title"[^>]*>Plans<\/h4>/,
    );
    expect(html).toMatch(/bulma-card-content"[^>]*><p [^>]*>Slot copy<\/p>/);
    expect(html).toContain("bulma-tag bulma-is-success");
  });

  test("a card saved before 1.5 still shows its body text, above any slot content", () => {
    const html = render(
      node("card0001", "card", { title: "Old", body: "Saved body", level: "3" }, [
        { id: "text0001", type: "text", props: { text: "Later copy" } },
      ]),
    );
    expect(html.indexOf("Saved body")).toBeGreaterThan(-1);
    expect(html.indexOf("Saved body")).toBeLessThan(html.indexOf("Later copy"));
    expect(html).toMatch(/<h3 [^>]*bulma-card-header-title[^>]*>Old<\/h3>/);
  });
});

describe("W-1101 Bulma button, tag and notification", () => {
  test("the button is a real link with its colour and size modifiers", () => {
    const html = render(
      node("butn0001", "link-button", {
        text: "Buy",
        href: "/buy",
        color: "danger",
        size: "large",
      }),
    );
    expect(html).toMatch(
      /<a [^>]*class="emvb-link( \S+)* bulma-button bulma-is-danger bulma-is-large"[^>]*>Buy<\/a>/,
    );
    expect(html).toMatch(/<a [^>]*href="\/buy"/);
  });

  test("default colour and normal size add no modifier", () => {
    const html = render(
      node("butn0001", "link-button", {
        text: "Plain",
        href: "/",
        color: "default",
        size: "normal",
      }),
    );
    expect(html).toMatch(/class="emvb-link( \S+)* bulma-button"/);
  });

  test("tag and notification keep their native classes and text", () => {
    const html = render(
      node("tagg0001", "tag", { text: "Beta", color: "warning" }),
      node("note0001", "notification", { text: "Saved <b>ok</b>", color: "info" }),
    );
    expect(html).toMatch(/<span [^>]*class="bulma-tag bulma-is-warning"[^>]*>Beta<\/span>/);
    expect(html).toMatch(
      /<div [^>]*class="bulma-notification bulma-is-info"[^>]*>Saved &lt;b&gt;ok/,
    );
  });
});

describe("W-1142 Bulma containers", () => {
  const text = (id: string, copy: string) => ({ id, type: "text", props: { text: copy } });

  test("box, hero and message hold the author's content in their slots", () => {
    const html = render(
      node("boxx0001", "box", {}, [text("text0001", "Boxed copy")]),
      node(
        "hero0001",
        "hero-banner",
        { title: "Welcome", subtitle: "Sub", level: "2", color: "info", size: "large" },
        [node("butn0001", "link-button", { text: "Go", href: "/", color: "link", size: "normal" })],
      ),
      node("mess0001", "message", { title: "Note", text: "Body text", color: "warning" }, [
        text("text0002", "Message slot"),
      ]),
    );
    expect(html).not.toContain("emvb-ext-missing");
    expect(html).toMatch(/<div [^>]*class="bulma-box"[^>]*><p [^>]*>Boxed copy<\/p>/);
    expect(html).toMatch(/<section [^>]*class="bulma-hero bulma-is-info bulma-is-large"/);
    expect(html).toMatch(
      /class="bulma-hero-body"[^>]*><h2 [^>]*class="bulma-title"[^>]*>Welcome<\/h2><p [^>]*class="bulma-subtitle"[^>]*>Sub<\/p><div [^>]*data-emvb-ext="ext:emvb-ext-bulma\/link-button"/,
    );
    expect(html).toMatch(/<article [^>]*class="bulma-message bulma-is-warning"/);
    expect(html).toMatch(/class="bulma-message-header"[^>]*><p[^>]*>Note<\/p>/);
    expect(html).toMatch(
      /class="bulma-message-body"[^>]*><p[^>]*>Body text<\/p><p [^>]*>Message slot/,
    );
  });

  test("a hero and a message leave out an empty subtitle, title and text", () => {
    const html = render(
      node("hero0001", "hero-banner", {
        title: "Only",
        subtitle: " ",
        level: "1",
        color: "default",
        size: "normal",
      }),
      node("mess0001", "message", { title: "", text: "", color: "default" }),
    );
    expect(html).toMatch(/<section [^>]*class="bulma-hero"/);
    expect(html).not.toContain("bulma-subtitle");
    expect(html).not.toContain("bulma-message-header");
    expect(html).toMatch(/<div [^>]*class="bulma-message-body"[^>]*><\/div>/);
  });

  test("columns take Column parts, each with its own width and content", () => {
    const html = render(
      node("cols0001", "columns", { mobile: true, multiline: false, vcentered: true }, [
        node("colm0001", "column", { size: "one-third" }, [text("text0001", "Left")]),
        node("colm0002", "column", { size: "auto" }, [text("text0002", "Right")]),
      ]),
    );
    expect(html).toMatch(/class="bulma-columns bulma-is-mobile bulma-is-vcentered"/);
    expect(html).toMatch(/class="bulma-column bulma-is-one-third"[^>]*><p [^>]*>Left/);
    expect(html).toMatch(/class="bulma-column"[^>]*><p [^>]*>Right/);
  });

  test("a media object shows its image beside the content, or the content alone", () => {
    const html = render(
      node("medi0001", "media-object", { image: "/avatar.png", alt: "Ada", imageSize: "48" }, [
        text("text0001", "Comment"),
      ]),
      node("medi0002", "media-object", { image: "javascript:alert(1)", alt: "", imageSize: "64" }, [
        text("text0002", "No image"),
      ]),
    );
    expect(html).toMatch(
      /<figure [^>]*class="bulma-media-left"[^>]*><p [^>]*class="bulma-image bulma-is-48x48"[^>]*><img [^>]*src="\/avatar.png"/,
    );
    expect(html).toMatch(/alt="Ada"/);
    expect(html).toMatch(/class="bulma-media-content"[^>]*><p [^>]*>Comment/);
    expect(html).not.toContain("javascript:");
    expect(html.split("bulma-media-left").length - 1).toBe(1);
    expect(html).toContain("No image");
  });
});

describe("W-1142 Bulma navigation and data", () => {
  test("breadcrumb is a named nav whose last item is the current page", () => {
    const html = render(
      node("brea0001", "breadcrumb", {
        label: "You are here",
        items: "Home | /\nBad | javascript:alert(1)\nDocs | /docs\nInstall",
        separator: "arrow",
      }),
    );
    expect(html).toMatch(
      /<nav [^>]*class="bulma-breadcrumb bulma-has-arrow-separator"[^>]*aria-label="You are here"|<nav [^>]*aria-label="You are here"[^>]*class="bulma-breadcrumb bulma-has-arrow-separator"/,
    );
    expect(html).toMatch(/<a [^>]*href="\/docs"[^>]*>Docs<\/a>/);
    expect(html).not.toContain("Bad");
    expect(html).toMatch(
      /<li [^>]*class="bulma-is-active"[^>]*><a [^>]*aria-current="page"[^>]*>Install<\/a>/,
    );
  });

  test("pagination links each page through the URL pattern and marks the current one", () => {
    const html = render(
      node("page0001", "kit-pagination", {
        label: "Blog pages",
        pages: 20,
        current: 10,
        url: "/blog/page/{n}",
        previous: "Newer",
        next: "Older",
        align: "centered",
      }),
    );
    expect(html).toMatch(/<nav [^>]*aria-label="Blog pages"/);
    expect(html).toContain("bulma-pagination bulma-is-centered");
    expect(html).toMatch(
      /<a [^>]*href="\/blog\/page\/9"[^>]*class="bulma-pagination-previous"[^>]*>Newer/,
    );
    expect(html).toMatch(
      /<a [^>]*href="\/blog\/page\/11"[^>]*class="bulma-pagination-next"[^>]*>Older/,
    );
    const pages = [...html.matchAll(/bulma-pagination-link[^>]*>(\d+)</g)].map((m) => m[1]);
    expect(pages).toEqual(["1", "9", "10", "11", "20"]);
    expect(html.split("bulma-pagination-ellipsis").length - 1).toBe(2);
    expect(html).toMatch(
      /<a [^>]*aria-current="page"[^>]*class="bulma-pagination-link bulma-is-current"[^>]*>10</,
    );
  });

  test("pagination disables Previous on the first page and fills a one-page gap", () => {
    const html = render(
      node("page0001", "kit-pagination", {
        label: "Pages",
        pages: 4,
        current: 1,
        url: "/p/{n}",
        previous: "Previous",
        next: "Next",
        align: "left",
      }),
    );
    expect(html).toMatch(
      /<a [^>]*aria-disabled="true"[^>]*class="bulma-pagination-previous bulma-is-disabled"[^>]*>Previous/,
    );
    expect(html).not.toMatch(/bulma-pagination-previous[^>]*href/);
    const pages = [...html.matchAll(/bulma-pagination-link[^>]*>(\d+)</g)].map((m) => m[1]);
    expect(pages).toEqual(["1", "2", "3", "4"]);
    expect(html).not.toContain("bulma-pagination-ellipsis");
  });

  test("progress is a labelled progressbar whose fill width comes from its value", () => {
    const html = render(
      node("prog0001", "kit-progress", { label: "Upload", value: 40, color: "success" }),
    );
    expect(html).toMatch(/<div [^>]*class="bulma-progress bulma-is-success[ "]/);
    expect(html).toMatch(/role="progressbar"/);
    expect(html).toMatch(/aria-label="Upload"/);
    expect(html).toMatch(/aria-valuenow="40"/);
    expect(html).toMatch(/aria-valuetext="40%"/);
    expect(html).toMatch(/aria-hidden="true"[^>]*>Upload: 40%</);
    const css = renderPage(
      {
        schemaVersion: LAYOUT_SCHEMA_VERSION,
        root: {
          id: "root0001",
          type: "container",
          props: {},
          children: [
            node("prog0001", "kit-progress", { label: "Upload", value: 40, color: "success" }),
          ],
        },
      } as Parameters<typeof renderPage>[0],
      emptyDesign(),
      { mode: "public" },
    ).css;
    expect(css).toContain("--bulma-progress-fill:40%");
  });

  test("level and table keep their native markup, header cells and options", () => {
    const html = render(
      node("levl0001", "level", { items: "Posts | 12\nFans | 3K" }),
      node("tabl0001", "table", {
        caption: "Plans",
        rows: "Plan | Price\nFree | 0",
        bordered: true,
        striped: false,
        narrow: false,
        hoverable: true,
        fullwidth: true,
      }),
    );
    expect(html.split('class="bulma-level-item"').length - 1).toBe(2);
    expect(html).toMatch(
      /class="bulma-subtitle bulma-is-6"[^>]*>Posts<\/p><p [^>]*class="bulma-title"[^>]*>12</,
    );
    expect(html).toMatch(
      /<div [^>]*class="bulma-table-container"[^>]*><table [^>]*class="bulma-table bulma-is-bordered bulma-is-hoverable bulma-is-fullwidth"/,
    );
    expect(html).toMatch(/<caption[^>]*>Plans<\/caption>/);
    expect(html).toMatch(/<th [^>]*scope="col"[^>]*>Price<\/th>/);
    expect(html).toMatch(/<td[^>]*>Free<\/td>/);
  });
});

describe("W-1156 Bulma dark mode", () => {
  test("the dark theme applies under EmVB's dark condition, on the wrapper only", async () => {
    const css = await Bun.file(new URL("./bulma.css", import.meta.url)).text();
    const scoped = scopeExtensionCss(css, "emvb-ext-bulma");
    const wrapper = ":where(.emvb-ext--emvb-ext-bulma)";
    // The system's dark, unless a host or Theme toggle theme is set.
    expect(scoped).toContain(
      `@media (prefers-color-scheme: dark) {\n  :where(:root:not([data-theme]):not([data-emvb-theme])) ${wrapper} {`,
    );
    // A host theme or Theme toggle choice of dark.
    expect(scoped).toContain(`[data-theme="dark"] ${wrapper},[data-emvb-theme="dark"] ${wrapper},`);
    // Bulma's dark scheme: a dark background and light strong text.
    const dark = css.slice(css.indexOf('[data-theme="dark"]'));
    expect(dark).toMatch(/--bulma-scheme-main-l: 9%;[\s\S]*--bulma-text-strong-l: 93%;/);
    expect(css.length).toBeLessThan(512 * 1024);
  });
});

import { beforeEach, describe, expect, spyOn, test } from "bun:test";
import { decodeSlug } from "emdash";
import { defaultElement, type Layout, type LayoutNode } from "../core/index.ts";
import { setCanvasCollections } from "../core/canvas-collections.ts";
import type { ContentPort } from "./content-port.ts";
import { resolveEmVBPageWith } from "./resolve.ts";

type Found = {
  entry: { id: string; data: Record<string, unknown> } | null;
  isPreview?: boolean;
  fallbackLocale?: string;
};
let lookup: (
  collection: string,
  slug: string,
  options?: { locale?: string },
) => Promise<Found> = async () => ({ entry: null });
const lookups: string[] = [];
type Call = { plugin: string; method: string; path: string; body: string };
const handlerCalls: Call[] = [];

const content = {
  decodeSlug,
  getEntry: async (collection: string, key: string, options?: { locale?: string }) => {
    lookups.push(`${collection}/${key}${options?.locale ? `@${options.locale}` : ""}`);
    return lookup(collection, key, options);
  },
  getCollection: async () => ({ entries: [] }),
  getTerm: async () => null,
  getSiteSettings: async () => ({}),
  pluginHandler: () => async (plugin: string, method: string, path: string, request: Request) => {
    handlerCalls.push({ plugin, method, path, body: await request.text() });
    if (path === "/design") {
      return {
        data: {
          design: {
            schemaVersion: 15,
            variables: { colors: [{ id: "brand", name: "Brand", value: "#112233" }] },
          },
        },
      };
    }
    return {
      success: true,
      data: { name: "Contact", slug: "contact", settings: {}, pages: [] },
    };
  },
} as unknown as ContentPort;

const resolveEmVBPage = (
  astro: Parameters<typeof resolveEmVBPageWith>[1],
  options?: Parameters<typeof resolveEmVBPageWith>[2],
) => resolveEmVBPageWith(content, astro, options);

const heading: LayoutNode = { id: "head0001", type: "heading", props: { text: "Hello", level: 1 } };
const layout = (...children: LayoutNode[]): Layout => ({
  schemaVersion: 18,
  root: { id: "root0001", type: "container", props: {}, children },
});
const astro = (params: Record<string, string | undefined>) => ({
  params,
  url: new URL("http://site.test/about"),
  locals: {},
});
const page = (data: Record<string, unknown>, isPreview?: boolean): Found => ({
  entry: { id: "p1", data: { id: "p1", ...data } },
  ...(isPreview === undefined ? {} : { isPreview }),
});

test("W-1115: an EmVB canvas binds the resolved entry and its real route", async () => {
  lookup = async () =>
    page({
      title: "A published entry",
      slug: "entry",
      hero: { src: "/media/entry.webp", alt: "Cover" },
      layout: layout({
        id: "box00001",
        type: "image-box",
        props: { title: "Typed title", text: "Body", alt: "Cover", src: "/media/typed.webp" },
        bind: {
          title: { source: "post", key: "title" },
          href: { source: "post", key: "permalink" },
          src: { source: "post", key: "hero" },
        },
      }),
    });
  const result = await resolveEmVBPage(astro({ slug: "entry" }));
  expect(result?.html).toContain('href="/about"');
  expect(result?.html).toContain('src="/media/entry.webp"');
  expect(result?.html).toContain("A published entry");
  expect(result?.html).not.toContain("Typed title");
});

beforeEach(() => {
  lookups.length = 0;
  handlerCalls.length = 0;
  lookup = async () => ({ entry: null });
});

describe("resolveEmVBPage (W-091, R-030, R-052)", () => {
  test("no slug is not an EmVB page and reads nothing", async () => {
    expect(await resolveEmVBPage(astro({}))).toBeNull();
    expect(await resolveEmVBPage(astro({ slug: "" }))).toBeNull();
    expect(lookups).toEqual([]);
  });

  test("the slug comes from the named route parameter", async () => {
    await resolveEmVBPage(astro({ slug: "wrong", path: "about" }), { param: "path" });
    await resolveEmVBPage(astro({ slug: "about" }));
    expect(lookups).toEqual(["emvb_pages/about", "emvb_pages/about"]);
  });

  test("an explicit slug is looked up as-is instead of the route parameter", async () => {
    await resolveEmVBPage(astro({}), { slug: "home" });
    await resolveEmVBPage(astro({ slug: "about" }), { slug: "home" });
    await resolveEmVBPage(astro({}), { slug: "a%20b" });
    expect(await resolveEmVBPage(astro({ slug: "about" }), { slug: "" })).toBeNull();
    expect(lookups).toEqual(["emvb_pages/home", "emvb_pages/home", "emvb_pages/a%20b"]);
  });

  test("a missing collection or entry is not an EmVB page", async () => {
    lookup = async () => {
      throw new Error("no such collection");
    };
    expect(await resolveEmVBPage(astro({ slug: "about" }))).toBeNull();
    lookup = async () => ({ entry: null });
    expect(await resolveEmVBPage(astro({ slug: "about" }))).toBeNull();
    expect(handlerCalls).toEqual([]);
  });

  test("a page renders with the stored design, title, canvas mode and the entry", async () => {
    const found = page({ title: "About", canvas_mode: "blank", layout: layout(heading) });
    lookup = async () => found;
    const resolved = await resolveEmVBPage(astro({ slug: "about" }));
    expect(resolved?.entry === found.entry).toBe(true);
    expect([resolved?.title, resolved?.canvasMode, resolved?.isPreview]).toEqual([
      "About",
      "blank",
      false,
    ]);
    expect(resolved?.html).toContain(">Hello</h1>");
    expect(resolved?.css).toContain("--emvb-c-brand:#112233");
    expect(handlerCalls.map((c) => `${c.plugin} ${c.method} ${c.path}`)).toEqual([
      "emvb GET /design",
    ]);
  });

  test("any other canvas mode is the site layout, a non-text title is empty, a preview is flagged", async () => {
    lookup = async () => page({ title: 7, canvas_mode: "full", layout: layout(heading) }, true);
    const resolved = await resolveEmVBPage(astro({ slug: "about" }));
    expect([resolved?.title, resolved?.canvasMode, resolved?.isPreview]).toEqual([
      "",
      "site-layout",
      true,
    ]);
  });

  test("W-1088 (#37): a missing extension shows nothing to visitors, a note in a draft preview", async () => {
    const missing = { id: "ext00001", type: "ext:emvb-ext-gone/notice", props: {} } as LayoutNode;
    lookup = async () => page({ layout: layout(heading, missing) });
    const visitor = await resolveEmVBPage(astro({ slug: "about" }));
    expect(visitor?.html).toContain("Hello");
    expect(visitor?.html).not.toContain("emvb-ext-missing");
    lookup = async () => page({ layout: layout(heading, missing) }, true);
    const preview = await resolveEmVBPage(astro({ slug: "about" }));
    expect(preview?.html).toContain("emvb-ext-missing");
    expect(preview?.html).toContain("This block needs an extension that is not installed.");
  });

  test("forms on the page get their definitions; a page without forms asks for none", async () => {
    const form = {
      ...defaultElement("form", "form0001"),
      props: { formId: "contact" },
    } as LayoutNode;
    lookup = async () => page({ layout: JSON.stringify(layout(form)) });
    const resolved = await resolveEmVBPage(astro({ slug: "contact" }));
    expect(handlerCalls.map((c) => `${c.method} ${c.path} ${c.body}`)).toEqual([
      "GET /design ",
      'POST /definition {"id":"contact"}',
    ]);
    expect(resolved?.needsFormsRuntime).toBe(true);
  });

  test("an unreadable layout renders empty, asks for no forms and logs the page id", async () => {
    const error = spyOn(console, "error").mockImplementation(() => {});
    try {
      lookup = async () => ({ entry: { id: "x", data: { layout: "{broken" } } });
      const resolved = await resolveEmVBPage(astro({ slug: "about" }));
      expect([resolved?.html, resolved?.css]).toEqual(["", ""]);
      expect(handlerCalls.map((c) => c.path)).toEqual(["/design"]);
      expect(error.mock.calls).toEqual([
        ["emvb: stored layout is unreadable", { pageId: "about", path: "", code: "invalid_json" }],
      ]);
    } finally {
      error.mockRestore();
    }
  });
});

describe("resolveEmVBPage(Astro, { visitor }) (W-329)", () => {
  test("a Visitors rule on a segment the host passes shows the element; without it, hides it", async () => {
    const members: LayoutNode = {
      id: "head0002",
      type: "heading",
      props: { text: "Welcome back, member", level: 2 },
      audience: { segments: ["member"] },
    };
    lookup = async () => page({ title: "About", layout: layout(heading, members) });
    const member = await resolveEmVBPage(astro({ slug: "about" }), {
      visitor: { segments: ["member", "pro"] },
    });
    expect(member?.html).toContain("Welcome back, member");
    const guest = await resolveEmVBPage(astro({ slug: "about" }));
    expect(guest?.html).not.toContain("Welcome back, member");
    expect(guest?.html).toContain("Hello");
  });
});

describe("Loop Item parts on a page (W-666)", () => {
  test("a Visitors rule inside a Loop Item part sees the visitor", async () => {
    const itemPart = {
      id: "LIPART1",
      data: {
        id: "LIPART1",
        title: "Team card",
        part_type: "loop_item",
        layout: layout(
          { id: "ptit0001", type: "post-title", props: { level: 3 } },
          {
            id: "head0003",
            type: "heading",
            props: { text: "Members see this", level: 4 },
            audience: { segments: ["member"] },
          },
        ),
      },
    };
    const original = content.getCollection;
    content.getCollection = (async (collection: string) =>
      collection === "emvb_theme_parts"
        ? { entries: [itemPart] }
        : collection === "team"
          ? { entries: [{ id: "e1", slug: "ann", data: { id: "e1", title: "Ann", slug: "ann" } }] }
          : { entries: [] }) as never;
    try {
      const loop = {
        id: "loop0001",
        type: "loop",
        props: { collection: "team", partId: "LIPART1" },
        children: [],
      } as unknown as LayoutNode;
      lookup = async () => page({ title: "Team", layout: layout(loop) });
      const resolved = await resolveEmVBPage(astro({ slug: "team" }), {
        visitor: { segments: ["member"] },
      });
      expect(resolved?.html).toContain("Ann");
      expect(resolved?.html).toContain("Members see this");
    } finally {
      content.getCollection = original;
    }
  });
});

describe("resolveEmVBPage(Astro, { collection, field }) (W-901)", () => {
  test("a host entry renders its emvb:canvas field, always in the site layout", async () => {
    lookup = async (collection) =>
      collection === "pages"
        ? page({ title: "About", canvas: JSON.stringify(layout(heading)), canvas_mode: "blank" })
        : { entry: null };
    const resolved = await resolveEmVBPage(astro({ slug: "about" }), { collection: "pages" });
    expect(lookups).toEqual(["pages/about"]);
    expect(resolved?.html).toContain("Hello");
    expect(resolved?.canvasMode).toBe("site-layout");
    expect(resolved?.title).toBe("About");
    expect(resolved?.collection).toBe("pages");
  });

  test("an empty canvas field, or another field, leaves the entry to the host", async () => {
    lookup = async () => page({ title: "About", canvas: "", layout: layout(heading) });
    expect(await resolveEmVBPage(astro({ slug: "about" }), { collection: "pages" })).toBeNull();
    lookup = async () => page({ title: "About", body: layout(heading) });
    expect(
      (await resolveEmVBPage(astro({ slug: "about" }), { collection: "pages", field: "body" }))
        ?.html,
    ).toContain("Hello");
  });

  test("a collection the site doesn't list in canvasCollections warns once, and still renders (W-1036)", async () => {
    const forget = () => {
      const held = globalThis as unknown as Record<symbol, unknown>;
      delete held[Symbol.for("emvb.canvasCollections")];
      delete held[Symbol.for("emvb.canvasCollectionsWarned")];
    };
    const warn = spyOn(console, "warn").mockImplementation(() => {});
    lookup = async () => page({ title: "About", canvas: layout(heading) });
    const open = { collection: "pages" };
    try {
      forget();
      await resolveEmVBPage(astro({ slug: "about" }), open);
      setCanvasCollections(["pages"]);
      await resolveEmVBPage(astro({ slug: "about" }), open);
      await resolveEmVBPage(astro({ slug: "about" }));
      expect(warn.mock.calls.length).toBe(0);
      setCanvasCollections(["posts"]);
      const first = await resolveEmVBPage(astro({ slug: "about" }), open);
      await resolveEmVBPage(astro({ slug: "about" }), open);
      await resolveEmVBPage(astro({ slug: "about" }), { collection: "team" });
      expect(first?.html).toContain("Hello");
      expect(warn.mock.calls.map((call) => JSON.stringify(call))).toEqual([
        expect.stringContaining("canvasCollections"),
        expect.stringContaining("canvasCollections"),
      ]);
      expect(warn.mock.calls.map((call) => (call[1] as { collection: string }).collection)).toEqual(
        ["pages", "team"],
      );
      expect(JSON.stringify(warn.mock.calls)).not.toContain("Hello");
    } finally {
      warn.mockRestore();
      forget();
    }
  });
});

describe("per-language pages (W-935, D-068)", () => {
  const astroIn = (currentLocale?: string) => ({
    ...astro({ slug: "about" }),
    ...(currentLocale ? { currentLocale } : {}),
  });

  test("Astro's locale picks the translation; the page says which", async () => {
    lookup = async (_c, _k, options) =>
      page({ layout: layout({ ...heading, props: { text: `Hi ${options?.locale}`, level: 1 } }) });
    const fr = await resolveEmVBPage(astroIn("fr"));
    expect(lookups).toEqual(["emvb_pages/about@fr"]);
    expect(fr?.html).toContain("Hi fr");
    expect(fr?.locale).toBe("fr");
    expect(fr?.fallbackLocale).toBeUndefined();
  });

  test("an explicit locale wins over Astro's; a site without locales asks for none", async () => {
    lookup = async () => page({ layout: layout(heading) });
    await resolveEmVBPage(astroIn("fr"), { locale: "de" });
    const plain = await resolveEmVBPage(astroIn());
    expect(lookups).toEqual(["emvb_pages/about@de", "emvb_pages/about"]);
    expect(plain && "locale" in plain).toBe(false);
  });

  test("a missing translation served from the fallback chain is reported", async () => {
    lookup = async () => ({ ...page({ layout: layout(heading) }), fallbackLocale: "en" });
    const fr = await resolveEmVBPage(astroIn("fr"));
    expect(fr?.locale).toBe("fr");
    expect(fr?.fallbackLocale).toBe("en");
  });
});

describe("Language switcher links (W-937)", () => {
  type T = { id: string; locale: string; slug: string | null; status: string };
  const withTranslations = (translations: T[], defaultLocale = "en") =>
    ({
      ...content,
      getTranslations: async () => ({ translationGroup: "g", translations }),
      getI18nConfig: () => ({ defaultLocale, locales: ["en", "fr", "de"] }),
    }) as unknown as ContentPort;
  const switcher: LayoutNode = { id: "lang0001", type: "language-switcher", props: {} };

  test("published translations only, the shown page current, default locale without a prefix", async () => {
    lookup = async () => page({ layout: layout(switcher) });
    const resolved = await resolveEmVBPageWith(
      withTranslations([
        { id: "p1", locale: "en", slug: "about", status: "published" },
        { id: "p2", locale: "fr", slug: "a-propos", status: "published" },
        { id: "p3", locale: "de", slug: "uber", status: "draft" },
      ]),
      astro({ slug: "about" }),
    );
    expect(resolved?.translations).toEqual([
      { locale: "en", href: "/about", current: true },
      { locale: "fr", href: "/fr/a-propos", current: false },
    ]);
    expect(resolved?.html).toContain('href="/fr/a-propos"');
    expect(resolved?.html).not.toContain("/de/uber");
  });

  test("a host decides where translations live", async () => {
    lookup = async () => page({ layout: layout(switcher) });
    const resolved = await resolveEmVBPageWith(
      withTranslations([
        { id: "p1", locale: "en", slug: "about", status: "published" },
        { id: "p2", locale: "fr", slug: "a-propos", status: "published" },
      ]),
      astro({ slug: "about" }),
      { translationHref: (t) => `https://${t.locale}.example.com/${t.slug}` },
    );
    expect(resolved?.translations?.map((t) => t.href)).toEqual([
      "https://en.example.com/about",
      "https://fr.example.com/a-propos",
    ]);
  });
});

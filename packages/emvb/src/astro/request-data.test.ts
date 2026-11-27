import { setGeoTrust } from "../core/geo-trust.ts";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { Layout, LayoutNode } from "../core/index.ts";
import { emdashContent } from "./content-port.ts";
import { bindingDataFor } from "./request-data.ts";

// These cases send Cloudflare's country header, as the edge does (S-10, W-999: trusted on
// Cloudflare Workers; bun isn't one, so the tests trust it explicitly).
beforeAll(() => setGeoTrust(true));
afterAll(() => setGeoTrust(undefined));

const page = (children: LayoutNode[]): Layout =>
  ({
    schemaVersion: 18,
    root: { id: "root0001", type: "container", props: {}, children },
  }) as Layout;

/** A page whose only element is a synced section; the section part holds the dynamic bits. */
const synced: LayoutNode = {
  id: "sect0001",
  type: "part-ref",
  props: { partId: "SECT0001" },
  children: [],
} as never;

const cookieJar = () => {
  const jar = new Map<string, string>();
  return {
    jar,
    get: (name: string) => (jar.has(name) ? { value: jar.get(name) ?? "" } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
  };
};

const astroFor = (url: string, headers: Record<string, string> = {}) => {
  const cookies = cookieJar();
  const response = { headers: new Headers() };
  return {
    cookies,
    response,
    astro: { url: new URL(url), request: new Request(url, { headers }), cookies, response },
  };
};

describe("W-312/W-313 request data covers synced sections", () => {
  const template = page([
    {
      id: "head0001",
      type: "heading",
      props: { text: "A", level: 2 },
      variant: { test: "hero", arm: "a" },
    },
    {
      id: "head0002",
      type: "heading",
      props: { text: "B", level: 2 },
      variant: { test: "hero", arm: "b" },
    },
    {
      id: "text0001",
      type: "text",
      props: { text: "Hi" },
      audience: { countries: ["CA"] },
    },
    {
      id: "text0002",
      type: "text",
      props: { text: "x" },
      bind: { text: { source: "param", key: "ref" } },
    },
  ] as never);

  test("A/B arms, the visitor and URL parameters are read for a section's elements", async () => {
    const { astro, cookies, response } = astroFor("https://site.test/?ref=news", {
      "cf-ipcountry": "CA",
    });
    const data = await bindingDataFor(page([synced]), astro.url, astro as never, [template]);
    // A fresh pick, kept in the test's cookie.
    expect(data.abArms?.["hero"]).toMatch(/^[ab]$/);
    expect(cookies.jar.get("emvb_ab_hero")).toBe(data.abArms?.["hero"]);
    expect(data.visitor?.country).toBe("CA");
    expect(data.params).toEqual({ ref: "news" });
    // W-307: URL-parameter links are held to the page's own origin.
    expect(data.origin).toBe("https://site.test");
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  });

  test("without templates the page alone decides, and a static page stays cacheable", async () => {
    const { astro, cookies, response } = astroFor("https://site.test/");
    const data = await bindingDataFor(page([synced]), astro.url, astro as never);
    expect(data).toEqual({});
    expect(cookies.jar.size).toBe(0);
    expect(response.headers.get("Cache-Control")).toBeNull();
  });
});

describe("W-329 the host's visitor facts reach the request data", () => {
  test("segments from the host are in data.visitor, so Visitors rules can match them", async () => {
    const { astro } = astroFor("https://site.test/");
    const members = page([
      {
        id: "text0003",
        type: "text",
        props: { text: "Members only" },
        audience: { segments: ["member"] },
      },
    ] as never);
    const data = await bindingDataFor(members, astro.url, astro as never, [], {
      visitor: { segments: ["member", "pro"] },
    });
    expect(data.visitor?.segments).toEqual(["member", "pro"]);
    const none = await bindingDataFor(members, astro.url, astro as never);
    expect(none.visitor?.segments).toBeUndefined();
  });
});

describe("W-1047 Share buttons get the page's address", () => {
  test("a page with Share buttons gets its URL without query or hash; others don't", async () => {
    const url = new URL("https://example.com/blog/post?utm_source=x#top");
    const sharing = page([
      { id: "shar0001", type: "share-buttons", props: {}, children: [] } as never,
    ]);
    expect((await bindingDataFor(sharing, url)).pageUrl).toBe("https://example.com/blog/post");
    expect((await bindingDataFor(page([]), url)).pageUrl).toBeUndefined();
  });
});

test("W-1126: a page with a Search form gets the words searched for; others don't", async () => {
  const url = new URL("https://example.com/search?q=+red+shoes+&page=2");
  const searching = page([{ id: "srch0001", type: "search-form", props: {} } as never]);
  expect((await bindingDataFor(searching, url)).search).toEqual({
    path: "/search",
    query: "red shoes",
  });
  expect((await bindingDataFor(page([]), url)).search).toBeUndefined();
  expect((await bindingDataFor(searching, new URL("https://example.com/search"))).search).toBe(
    undefined,
  );
});

test("W-1111: each Loop scopes visitor filters and keeps stored restrictions", async () => {
  const calls: unknown[] = [];
  const taxonomies: string[] = [];
  const content = {
    ...emdashContent,
    getCollection: (async (_collection: string, options: unknown) => {
      calls.push(options);
      return { entries: [], cacheHint: {} };
    }) as typeof emdashContent.getCollection,
    getTaxonomyTerms: (async (taxonomy: string) => {
      taxonomies.push(taxonomy);
      return {
        data: [
          { slug: "general", label: "General" },
          { slug: "updates", label: "Updates" },
        ],
      };
    }) as NonNullable<typeof emdashContent.getTaxonomyTerms>,
  };
  const layout = page(
    ["first001", "second01"].map((id) => ({
      id,
      type: "loop",
      props: {
        collection: "posts",
        filterTaxonomy: "category",
        sortControls: true,
        ...(id === "second01" ? { filter: "category=general" } : {}),
      },
      children: [],
    })),
  );
  const url = new URL("https://site.test/blog");
  url.search = new URLSearchParams({
    "emvb-first001-term": "updates",
    "emvb-first001-order": "title",
    "emvb-second01-term": "updates",
    "emvb-second01-order": "unrecognized",
    source: "newsletter",
  }).toString();
  const result = await bindingDataFor(layout, url, undefined, [], {}, content);

  expect(taxonomies).toEqual(["category"]);
  expect(calls).toEqual([
    { status: "published", limit: 6, orderBy: { title: "asc" }, where: { category: "updates" } },
    {
      status: "published",
      limit: 6,
      orderBy: { published_at: "desc" },
      where: { category: "general" },
    },
  ]);
  expect(result.loopFilters?.["first001"]?.taxonomy?.selected).toBe("updates");
  expect(result.loopFilters?.["second01"]?.taxonomy).toEqual({
    name: "emvb-second01-term",
    kind: "category",
    selected: "",
    options: [{ value: "general", label: "General" }],
  });
  expect(result.loopFilters?.["first001"]?.preserved).toEqual([
    ["emvb-second01-term", "updates"],
    ["emvb-second01-order", "unrecognized"],
    ["source", "newsletter"],
  ]);
});

test("W-1112: a related Loop intersects the saved filter and omits the current entry", async () => {
  const requests: unknown[] = [];
  const content = {
    ...emdashContent,
    getCollection: (async (_collection: string, options: unknown) => {
      requests.push(options);
      return {
        entries: ["current", "related"].map((id) => ({ id, data: { id, slug: id, title: id } })),
        cacheHint: {},
      };
    }) as typeof emdashContent.getCollection,
  };
  const layout = page([
    {
      id: "related1",
      type: "loop",
      props: { relatedBy: "category", limit: 1, filter: "category=general; category=updates" },
      children: [],
    },
  ]);
  const url = new URL("https://site.test/posts/current");
  const post = {
    id: "current",
    slug: "current",
    title: "Current",
    excerpt: "",
    content: "",
    permalink: "/posts/current",
    taxonomyTerms: { category: ["general", "other"] },
  };
  const result = await bindingDataFor(layout, url, undefined, [], { post }, content);
  expect(requests).toEqual([
    {
      status: "published",
      limit: 2,
      orderBy: { published_at: "desc" },
      where: { category: "general" },
    },
  ]);
  expect(result.collections?.["related1"]?.map(({ id }) => id)).toEqual(["related"]);

  requests.length = 0;
  await bindingDataFor(layout, url, undefined, [], {}, content);
  expect(requests).toEqual([]);
});

/**
 * W-1185: real-world ecosystem fixtures. Each site under packages/emvb/test/fixtures/sites/<name>/
 * is a compact `site.json` (pages, theme parts, posts, media, forms, kits, imports); this module
 * expands it into EmVB layouts and builds the site on a running demo through the product's own
 * APIs: the content API for pages, theme parts, posts and translations, EmDash media, the forms
 * plugin, and EmVB's own Elementor and HTML importers. Generated volume (a blog's 10,000 posts,
 * a portfolio's images) is made at seed time, never committed.
 *
 * A compact node is `{ "t": type, "p": props, "s": style, "c": children, ...other node keys }`,
 * `{ "section": "<starter section id>" }` (core/templates) or `{ "starter": "<type>" }` (the Add
 * panel's new element, starter children included). Strings may name things made while seeding:
 * `{media:N}` (the Nth uploaded image's URL), `{form}`, `{page:<slug>}` (a page's path),
 * `{category}`. Ids come from a PRNG seeded by site and slug, so a fixture expands the same way
 * every time (the visual check publishes them on two demos and compares).
 *
 * Users: e2e/sites.e2e.ts (a smoke per fixture), e2e/parity.e2e.ts (EMVB_DIFF_FIXTURES), the
 * visual check (scripts/compat-look/screens.ts) and the soak (scripts/quality/soak.ts).
 */
import type { APIRequestContext } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import bulma from "../../examples/emvb-ext-bulma/src/index.ts";
import carbon from "../../examples/emvb-ext-carbon/src/index.ts";
import pure from "../../examples/emvb-ext-pure/src/index.ts";
import spectrum from "../../examples/emvb-ext-spectrum/src/index.ts";
import uikit from "../../examples/emvb-ext-uikit/src/index.ts";
import { newElement } from "../../packages/emvb/src/admin/editor/dnd/new-element.ts";
import { schemaDefaults } from "../../packages/emvb/src/core/extensions/schema.ts";
import { importElementor } from "../../packages/emvb/src/core/import/elementor/index.ts";
import { importHtml } from "../../packages/emvb/src/core/import/html/index.ts";
import type { Layout, LayoutNode } from "../../packages/emvb/src/core/schema/layout.ts";
import { emptyDesign } from "../../packages/emvb/src/core/schema/design.ts";
import {
  templatePageLayout,
  templateSectionNode,
} from "../../packages/emvb/src/core/templates/index.ts";
import { newNodeId } from "../../packages/emvb/src/core/tree-ops.ts";
import { validateLayout } from "../../packages/emvb/src/core/validate.ts";
import { encodePng } from "../compat-look/image.ts";

const ROOT = join(import.meta.dirname, "../..");
const SITES_DIR = join(ROOT, "packages/emvb/test/fixtures/sites");
const FIXTURES = join(ROOT, "packages/emvb/test/fixtures");

export type FixtureNode = {
  t?: string;
  p?: Record<string, unknown>;
  s?: Record<string, unknown>;
  c?: FixtureNode[];
  section?: string;
  starter?: string;
  [key: string]: unknown;
};
export type FixturePage = {
  slug: string;
  title: string;
  /** A page template (core/templates PAGE_TEMPLATES) instead of `nodes`. */
  template?: string;
  nodes?: FixtureNode[];
  /** A French translation of the page with this slug (the demos' second locale). */
  translationOf?: string;
  dir?: "rtl";
  /** Texts the published page must contain. */
  expect?: string[];
};
export type FixturePart = {
  slug: string;
  title: string;
  type: string;
  nodes: FixtureNode[];
  /** Where it shows: the fixture's own pages (default) or its category archive. */
  on?: "pages" | "archive";
  triggers?: unknown;
};
export type SiteFixture = {
  name: string;
  about: string;
  pages: FixturePage[];
  parts?: FixturePart[];
  /** Posts made at seed time in the fixture's own category; `count` is the full size. */
  posts?: { count: number };
  /** Coloured PNGs uploaded to the media library at seed time. */
  media?: { count: number; width: number; height: number };
  /** A forms-plugin contact form (`{form}`). */
  form?: boolean;
  /** One page per kit with every element of it (examples/emvb-ext-<kit>). */
  kits?: string[];
  /** Pages made by EmVB's importers from packages/emvb/test/fixtures/{elementor,html}. */
  imports?: { elementor?: string[]; html?: string[] };
  /** The host's global stylesheet (the e2e serves it as the site's /site.css). */
  hostCss?: string;
  /** The page and heading the smoke test edits, saves and publishes in the editor. */
  edit: { page: string; heading: string };
};

export const siteNames = (): string[] =>
  readdirSync(SITES_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .toSorted();

export function loadSite(name: string): SiteFixture {
  const site = JSON.parse(readFileSync(join(SITES_DIR, name, "site.json"), "utf8")) as Omit<
    SiteFixture,
    "name"
  >;
  return { ...site, name };
}

export const hostCss = (site: SiteFixture): string =>
  site.hostCss ? readFileSync(join(SITES_DIR, site.name, site.hostCss), "utf8") : "";

/** mulberry32, seeded from a string. */
function seededRandom(key: string): () => number {
  let state = [...key].reduce(
    (h, ch) => Math.imul(h ^ ch.charCodeAt(0), 16_777_619),
    2_166_136_261,
  );
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export type Refs = {
  media: string[];
  form: string;
  pages: Record<string, string>;
  category: string;
};
/** What a fixture's `{…}` references stand for when nothing was seeded (the visual check). */
const PLACEHOLDER_REFS: Refs = { media: [], form: "", pages: {}, category: "news" };

function fill(value: unknown, refs: Refs): unknown {
  if (typeof value === "string")
    return value.replace(/\{(media:\d+|form|page:[\w-]+|category)\}/g, (_, ref: string) => {
      if (ref === "form") return refs.form;
      if (ref === "category") return refs.category;
      if (ref.startsWith("media:"))
        return refs.media[Number(ref.slice(6)) % Math.max(1, refs.media.length)] ?? "";
      return refs.pages[ref.slice(5)] ?? `/${ref.slice(5)}`;
    });
  if (Array.isArray(value)) return value.map((v) => fill(v, refs));
  if (value && typeof value === "object")
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fill(v, refs)]));
  return value;
}

function expandNode(node: FixtureNode, random: () => number, built: Layout): LayoutNode {
  if (node.section) {
    const made = templateSectionNode(node.section, emptyDesign(), built, { random });
    if (!made) throw new Error(`no starter section ${node.section}`);
    return made;
  }
  if (node.starter) {
    const made = newElement(node.starter, random);
    if (!made) throw new Error(`no element ${node.starter}`);
    return { ...made, props: { ...made.props, ...node.p } } as LayoutNode;
  }
  const { t, p, s, c, ...rest } = node;
  if (!t) throw new Error(`a fixture node needs t, section or starter: ${JSON.stringify(node)}`);
  return {
    id: newNodeId(random),
    type: t,
    props: p ?? {},
    ...(s ? { style: s } : {}),
    ...(c ? { children: c.map((child) => expandNode(child, random, built)) } : {}),
    ...rest,
  } as LayoutNode;
}

/** A fixture's nodes as a page layout (a column container), checked by EmVB's own validator. */
export function layoutOf(
  key: string,
  nodes: readonly FixtureNode[],
  refs: Refs,
  dir?: "rtl",
): Layout {
  const random = seededRandom(key);
  const layout: Layout = {
    schemaVersion: 18,
    root: {
      id: newNodeId(random),
      type: "container",
      props: {},
      style: { flexDirection: "column", gap: { value: 24, unit: "px" } },
      children: [],
      ...(dir ? { dir } : {}),
    } as Layout["root"],
  };
  for (const node of nodes) layout.root.children?.push(expandNode(node, random, layout));
  return checked(key, fill(layout, refs) as Layout);
}

function checked(key: string, layout: Layout): Layout {
  const result = validateLayout(layout);
  if (!result.ok)
    throw new Error(`fixture ${key} is invalid: ${JSON.stringify(result).slice(0, 600)}`);
  return layout;
}

const KITS = Object.fromEntries(
  [bulma, carbon, pure, spectrum, uikit].map((kit) => [kit.id.replace("emvb-ext-", ""), kit]),
);

/** Every element of a kit with its schema defaults, as screens.ts's kit pages do. */
function kitLayout(name: string): Layout {
  const kit = KITS[name];
  if (!kit) throw new Error(`no kit ${name}`);
  const random = seededRandom(`kit-${name}`);
  return checked(`kit-${name}`, {
    schemaVersion: 18,
    root: {
      id: newNodeId(random),
      type: "container",
      props: {},
      children: [
        { id: newNodeId(random), type: "heading", props: { text: `Kit ${name}`, level: 1 } },
        ...(kit.elements ?? []).map((element) => {
          const node: Record<string, unknown> = {
            id: newNodeId(random),
            type: `ext:${kit.id}/${element.name}`,
            props: schemaDefaults(element.schema),
          };
          if (element.slots?.length) node["children"] = [];
          return node;
        }),
      ],
    } as Layout["root"],
  });
}

export type ImportedPage = { slug: string; title: string; layout: Layout; partType?: string };
/** Imported headers and footers become theme parts; any other template stays a page. */
const isPart = (page: ImportedPage) => page.partType === "header" || page.partType === "footer";

/** The fixture's imports, run through EmVB's importers as the Import dialog does. */
function importedPages(site: SiteFixture): ImportedPage[] {
  const out: ImportedPage[] = [];
  const random = seededRandom(`${site.name}-imports`);
  for (const file of site.imports?.elementor ?? []) {
    const result = importElementor(
      JSON.parse(readFileSync(join(FIXTURES, "elementor", file), "utf8")),
      {
        random,
      },
    );
    if (!result.ok) throw new Error(`importing ${file}: ${result.error}`);
    out.push({
      slug: `elementor-${file.replace(/\.json$/, "")}`,
      title: result.title ?? file,
      layout: checked(file, result.layout),
      ...(result.partType ? { partType: result.partType } : {}),
    });
  }
  for (const file of site.imports?.html ?? []) {
    const result = importHtml(readFileSync(join(FIXTURES, "html", file), "utf8"), { random });
    if (!result.ok) throw new Error(`importing ${file}: ${result.error}`);
    out.push({
      slug: `html-${file.replace(/\..*$/, "")}`,
      title: result.title ?? file,
      layout: checked(file, result.layout),
    });
  }
  return out;
}

/**
 * Every page layout of a fixture with nothing seeded (no media, form or posts): what the
 * differential and the visual check publish. Theme parts aren't pages and are left out.
 */
export function siteLayouts(site: SiteFixture, refs: Refs = PLACEHOLDER_REFS) {
  const pages = site.pages.map((page) => ({
    slug: page.slug,
    title: page.title,
    layout: page.template
      ? checked(
          page.slug,
          fill(
            templatePageLayout(
              page.template,
              emptyDesign(),
              seededRandom(`${site.name}-${page.slug}`),
            ),
            refs,
          ) as Layout,
        )
      : layoutOf(`${site.name}-${page.slug}`, page.nodes ?? [], refs, page.dir),
  }));
  const kits = (site.kits ?? []).map((kit) => ({
    slug: `kit-${kit}`,
    title: `Kit ${kit}`,
    layout: kitLayout(kit),
  }));
  return [...pages, ...kits, ...importedPages(site).filter((p) => !isPart(p))];
}

// ---------------------------------------------------------------------------------------------
// Seeding a running demo

const JSON_HEADERS = { "X-EmDash-Request": "1", "content-type": "application/json" };

/** One EmDash API call as the signed-in admin; throws with the answer on anything but 2xx. */
export async function call<T = Record<string, unknown>>(
  request: APIRequestContext,
  url: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const response = await request.fetch(url, {
    method,
    headers: body === undefined ? { "X-EmDash-Request": "1" } : JSON_HEADERS,
    ...(body === undefined ? {} : { data: JSON.stringify(body) }),
  });
  const text = await response.text();
  // Playwright keeps every body until disposed: thousands of saves held gigabytes (W-1179 soak).
  await response.dispose();
  if (!response.ok())
    throw new Error(`${method} ${url}: ${response.status()} ${text.slice(0, 500)}`);
  return (JSON.parse(text) as { data: T }).data;
}

type Created = { item: { id: string }; _rev: string };

/** Creates a draft in `collection` and publishes it; returns its id. */
async function createPublished(
  request: APIRequestContext,
  base: string,
  collection: string,
  body: Record<string, unknown>,
  publish = true,
): Promise<string> {
  const created = await call<Created>(
    request,
    `${base}/_emdash/api/content/${collection}`,
    "POST",
    body,
  );
  if (publish)
    await call(
      request,
      `${base}/_emdash/api/content/${collection}/${created.item.id}/publish`,
      "POST",
      {
        _rev: created["_rev"],
      },
    );
  return created.item.id;
}

/** Runs `work(i)` for i in [0, count) with at most `width` at once. */
async function pool(count: number, width: number, work: (i: number) => Promise<void>) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(width, count) }, async () => {
      while (next < count) {
        const i = next++;
        // oxlint-disable-next-line no-await-in-loop -- each lane works through its share in turn
        await work(i);
      }
    }),
  );
}

/** A solid PNG in a colour picked from `i`, so every upload is a new media item. */
function colourPng(i: number, width: number, height: number): Uint8Array {
  const data = new Uint8Array(width * height * 4);
  const [r, g, b] = [(i * 67) % 256, (i * 131 + 40) % 256, (i * 29 + 90) % 256];
  for (let p = 0; p < data.length; p += 4) data.set([r, g, b, 255], p);
  return encodePng({ width, height, data });
}

export type SeededPage = {
  slug: string;
  path: string;
  id: string;
  title: string;
  expect: string[];
};
export type SeededSite = {
  name: string;
  pages: SeededPage[];
  parts: { slug: string; id: string; type: string }[];
  /** The fixture's own category, when it has posts. */
  category?: string;
  posts: number;
  formId?: string;
  /** Seconds it took to make the posts. */
  postSeconds?: number;
};

const onPages = (ids: readonly string[]) => ({
  schemaVersion: 1,
  rules: ids.map((id, i) => ({
    id: `fixture-${i}`,
    op: "include",
    group: "singular",
    name: "entry",
    args: { collection: "emvb_pages", id },
  })),
});

/**
 * Builds `site` on the demo at `base`, every slug prefixed with `prefix` (specs share a demo).
 * Theme parts show only on the fixture's own pages (or its own category archive), so they never
 * change another spec's pages. `posts` overrides the fixture's post count (a smoke run uses few).
 */
export async function seedSite(
  request: APIRequestContext,
  base: string,
  site: SiteFixture,
  options: { prefix: string; posts?: number; concurrency?: number },
): Promise<SeededSite> {
  const { prefix } = options;
  const refs: Refs = { media: [], form: "", pages: {}, category: `${prefix}news`.slice(0, 60) };
  const out: SeededSite = { name: site.name, pages: [], parts: [], posts: 0 };
  for (const page of site.pages)
    refs.pages[page.slug] =
      `${page.translationOf ? "/fr" : ""}/${prefix}${page.translationOf ?? page.slug}`;

  if (site.media) {
    const { count, width, height } = site.media;
    for (let i = 0; i < count; i++) {
      // oxlint-disable-next-line no-await-in-loop -- uploads in order, so {media:N} is stable
      const response = await request.post(`${base}/_emdash/api/media`, {
        headers: { "X-EmDash-Request": "1" },
        multipart: {
          file: {
            name: `${prefix}${i}.png`,
            mimeType: "image/png",
            buffer: Buffer.from(colourPng(i + prefix.length, width, height)),
          },
          width: String(width),
          height: String(height),
          alt: `${site.name} image ${i + 1}`,
        },
      });
      // oxlint-disable-next-line no-await-in-loop -- same
      const text = await response.text();
      if (!response.ok()) throw new Error(`uploading media ${i}: ${response.status()} ${text}`);
      refs.media.push((JSON.parse(text) as { data: { item: { url: string } } }).data.item.url);
    }
  }
  if (site.form) {
    const form = await call<{ id: string }>(
      request,
      `${base}/_emdash/api/plugins/emdash-forms/forms/create`,
      "POST",
      {
        name: `${site.name} ${prefix}`,
        slug: `${prefix}contact`.slice(0, 60),
        pages: [
          {
            fields: [
              {
                id: "fld_email",
                type: "email",
                label: "Email",
                name: "email",
                required: true,
                width: "full",
              },
              {
                id: "fld_note",
                type: "textarea",
                label: "Note",
                name: "note",
                required: false,
                width: "full",
              },
            ],
          },
        ],
        settings: {
          confirmationMessage: "Thanks, we got your message.",
          spamProtection: "none",
          submitLabel: "Send",
          notifyEmails: [],
          digestEnabled: false,
          digestHour: 9,
          retentionDays: 0,
        },
      },
    );
    refs.form = form.id;
    out.formId = form.id;
  }
  if (site.posts) {
    await call(request, `${base}/_emdash/api/taxonomies/category/terms`, "POST", {
      slug: refs.category,
      label: `${site.name} ${prefix}`,
    });
    out.category = refs.category;
    const count = options.posts ?? site.posts.count;
    const started = performance.now();
    await pool(count, options.concurrency ?? 8, async (i) => {
      await createPublished(request, base, "posts", {
        slug: `${prefix}post-${i}`,
        data: { title: `${site.name} post ${i + 1}`, excerpt: `Excerpt of post ${i + 1}.` },
        taxonomies: { category: [refs.category] },
      });
    });
    out.posts = count;
    out.postSeconds = (performance.now() - started) / 1000;
  }

  const ids: Record<string, string> = {};
  for (const { slug, title, layout } of siteLayouts(site, refs)) {
    const page = site.pages.find((f) => f.slug === slug);
    const translationOf = page?.translationOf;
    // oxlint-disable-next-line no-await-in-loop -- in order: a translation needs its original
    const id = await createPublished(request, base, "emvb_pages", {
      data: { title, layout },
      slug: `${prefix}${translationOf ?? slug}`,
      ...(translationOf ? { locale: "fr", translationOf: ids[translationOf] } : {}),
    });
    ids[slug] = id;
    out.pages.push({
      slug,
      id,
      title,
      path: refs.pages[slug] ?? `/${prefix}${slug}`,
      expect: (page?.expect ?? []).map((t) => String(fill(t, refs))),
    });
  }

  const pageIds = out.pages.map((p) => p.id);
  const parts: {
    slug: string;
    title: string;
    type: string;
    layout: Layout;
    on?: string;
    triggers?: unknown;
  }[] = [
    ...(site.parts ?? []).map((part) =>
      Object.assign({}, part, {
        layout: layoutOf(`${site.name}-part-${part.slug}`, part.nodes, refs),
      }),
    ),
    ...importedPages(site)
      .filter(isPart)
      .map((p) => ({ slug: p.slug, title: p.title, type: p.partType as string, layout: p.layout })),
  ];
  for (const part of parts) {
    const conditions =
      part.on === "archive"
        ? {
            schemaVersion: 1,
            rules: [
              {
                id: "fixture-archive",
                op: "include",
                group: "archive",
                name: "taxonomy",
                args: { taxonomy: "category", slug: refs.category },
              },
            ],
          }
        : onPages(pageIds);
    // oxlint-disable-next-line no-await-in-loop -- parts in order
    const id = await createPublished(request, base, "emvb_theme_parts", {
      slug: `${prefix}${part.slug}`,
      data: {
        title: part.title,
        layout: part.layout,
        part_type: part.type,
        conditions,
        triggers: part.triggers ?? {
          schemaVersion: 1,
          open: [{ type: "page_load" }],
          advanced: {},
        },
      },
    });
    out.parts.push({ slug: part.slug, id, type: part.type });
  }
  return out;
}

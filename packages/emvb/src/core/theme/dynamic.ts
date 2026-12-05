import type { LoopFilterControls, LoopTaxonomy } from "./loop-filters.ts";
import type { BreadcrumbTrail } from "./breadcrumbs.ts";
import type { VisitorInfo } from "../audience/rules.ts";
import type { ArchivePagination } from "./pagination.ts";
import type { Layout, LayoutNode } from "../schema/layout.ts";
import { LOOP_FILTER, LOOP_PERMALINK } from "../schema/layout.ts";
import { forEachNode, knownChildren } from "../tree-ops.ts";
import { isRecord } from "../record.ts";

const FIELD_SLUG = /^[a-z][a-z0-9_]{0,63}$/;
import type { VNode } from "../render/vnode.ts";
import { sanitizeHref } from "../sanitize/href.ts";

/** Normalized post fields for server-side theme binding (framework-free). */
export type ThemePostFields = {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  /** Portable Text JSON, plain string, or already-normalized blocks. */
  content: unknown;
  featuredImageUrl?: string;
  featuredImageAlt?: string;
  /** Public path, e.g. `/posts/welcome`. */
  permalink: string;
  /** ISO date or a display string from the post. */
  publishedAt?: string;
  authorName?: string;
  /** The author's public website, if the post's byline supplies one. */
  authorUrl?: string;
  authorBio?: string;
  authorAvatarUrl?: string;
  taxonomyTerms?: Readonly<Partial<Record<LoopTaxonomy, readonly string[]>>>;
  /**
   * The entry's other plain fields (text, numbers, true/false) by field name, for data bindings
   * (W-307): a Loop over a Team collection binds a heading to `role`.
   */
  fields?: Readonly<Record<string, string | number | boolean>>;
};

/** Data passed into `renderPage` when resolving Single Post / Archive / Loop Item. */
export type ThemeDynamicData = {
  post?: ThemePostFields;
  /** The entry that owns an EmVB canvas, used only by live field bindings. */
  entry?: ThemePostFields;
  posts?: ThemePostFields[];
  /** Published Loop Item layouts keyed by theme-part entry id. */
  loopTemplates?: Record<string, Layout>;
  /** Published Section layouts keyed by theme-part entry id. */
  sectionTemplates?: Record<string, Layout>;
  /** Section part ids already being expanded, so a section cannot include itself. */
  sectionStack?: readonly string[];
  /** Loop item parts being rendered, outermost first, so a part that lists itself stops (W-654). */
  loopStack?: readonly string[];
  /**
   * Where the nodes being rendered come from (W-250): unset for the page itself, else the synced
   * section and loop item parts they were expanded from. Another layout can reuse an id.
   */
  idOrigin?: string;
  archiveTitle?: string;
  /** Published hierarchy for the Breadcrumbs element. */
  breadcrumbs?: BreadcrumbTrail;
  /** Which archive page is showing, for the Pagination element (W-221). */
  pagination?: ArchivePagination;
  /** Set inside a Loop's item, where a Pagination would repeat once per post (W-228). */
  inLoopItem?: boolean;
  /** What the host knows about the visitor, for visitor-aware elements (W-313). */
  visitor?: VisitorInfo;
  /** The visitor's arm per A/B test (W-312); hosts pick it on the server. */
  abArms?: Readonly<Record<string, "a" | "b">>;
  /** Entries for collection Loops (W-308), keyed by the Loop's node id. Hosts fill this. */
  collections?: Readonly<Record<string, ThemePostFields[]>>;
  /** Filters configured for each collection Loop, resolved from the request. */
  loopFilters?: Readonly<Record<string, LoopFilterControls>>;
  /** Site settings bound fields can read (W-307), e.g. `title`, `tagline`, `url`. */
  site?: Readonly<Record<string, string>>;
  /**
   * W-937: this page in each of its published languages, for the Language switcher: `href` is
   * where that language's version lives, `current` marks the page being shown.
   */
  translations?: readonly { locale: string; href: string; current: boolean }[];
  /** The request's URL parameters, first value per name (W-307). */
  params?: Readonly<Record<string, string>>;
  /** The page's own origin, e.g. `https://example.com`: URL-parameter links stay on it (W-307). */
  origin?: string;
  /** W-1047: this page's address, without its query, for Share buttons. Hosts fill this. */
  pageUrl?: string;
  /** W-1126: this page's path and its `q`, so a Search form sending to this page shows the words. */
  search?: { path: string; query: string };
};

/** Editor canvas placeholders when no live post is bound. */
export const SAMPLE_POST: ThemePostFields = {
  id: "sample",
  slug: "sample",
  title: "Post Title",
  excerpt: "Post excerpt…",
  content: "Post content…",
  permalink: "#",
  featuredImageAlt: "Featured image",
};

const BLOCK_STYLES = new Set(["normal", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote"]);
/** Portable Text decorators kept as their HTML element (W-328). */
const DECORATORS: Record<string, string> = {
  strong: "strong",
  em: "em",
  code: "code",
  underline: "u",
  "strike-through": "s",
};
const MAX_LIST_DEPTH = 6;

/** The links a block defines (`markDefs`), by key, with hrefs that pass the link check. */
function linkDefs(block: Record<string, unknown>): Map<string, string> {
  const links = new Map<string, string>();
  const defs = Array.isArray(block["markDefs"]) ? block["markDefs"] : [];
  for (const def of defs) {
    if (!isRecord(def) || def["_type"] !== "link" || typeof def["_key"] !== "string") continue;
    const href = typeof def["href"] === "string" ? sanitizeHref(def["href"]) : undefined;
    if (href) links.set(def["_key"], href);
  }
  return links;
}

/** Text with its line breaks as `<br>`. */
function withBreaks(text: string): (VNode | string)[] {
  const out: (VNode | string)[] = [];
  text.split("\n").forEach((part, i) => {
    if (i > 0) out.push({ tag: "br", attrs: {}, children: [] });
    if (part) out.push(part);
  });
  return out;
}

/**
 * A span's text wrapped in its marks; unknown marks and unsafe links leave plain text. Line
 * breaks become `<br>` inside the marks too: a bold or linked line break was lost (W-525).
 */
function spanNodes(span: Record<string, unknown>, links: Map<string, string>): (VNode | string)[] {
  const text = typeof span["text"] === "string" ? span["text"] : "";
  if (!text) return [];
  const marks = Array.isArray(span["marks"])
    ? span["marks"].filter((m) => typeof m === "string")
    : [];
  let nodes = withBreaks(text);
  // W-392: a link can't hold a link, so only the span's first (outermost) link mark is kept.
  const link = marks.find((mark) => !DECORATORS[mark] && links.has(mark));
  for (const mark of new Set(marks.toReversed())) {
    const tag = DECORATORS[mark];
    if (tag) nodes = [{ tag, attrs: {}, children: nodes }];
    else if (mark === link) {
      nodes = [{ tag: "a", attrs: { href: links.get(mark) as string }, children: nodes }];
    }
  }
  return nodes;
}

/** A block's spans, with line breaks kept as `<br>`. */
function inlineNodes(block: Record<string, unknown>): (VNode | string)[] {
  const links = linkDefs(block);
  const children = Array.isArray(block["children"]) ? block["children"] : [];
  const out: (VNode | string)[] = [];
  for (const child of children) {
    if (!isRecord(child) || (child["_type"] !== undefined && child["_type"] !== "span")) continue;
    out.push(...spanNodes(child, links));
  }
  return out;
}

/** Adjacent text joined, and the block's outer whitespace trimmed, as before W-328. */
function tidy(nodes: (VNode | string)[]): (VNode | string)[] {
  const out: (VNode | string)[] = [];
  for (const node of nodes) {
    const last = out.at(-1);
    if (typeof node === "string" && typeof last === "string") out[out.length - 1] = last + node;
    else out.push(node);
  }
  const first = out[0];
  if (typeof first === "string") out[0] = first.trimStart();
  const end = out.at(-1);
  if (typeof end === "string") out[out.length - 1] = end.trimEnd();
  return out.filter((node) => node !== "");
}

const hasText = (nodes: readonly (VNode | string)[]): boolean =>
  nodes.some((n) => (typeof n === "string" ? n.trim() !== "" : hasText(n.children)));

/**
 * Convert Portable Text (or a plain string) into safe VNodes (W-328). Kept: paragraphs, headings
 * (h1–h6), block quotes, bulleted and numbered lists (nested by level), bold, italic, code,
 * underline, strike-through and links whose href passes the link check. Everything else (custom
 * blocks, images, embeds, raw HTML) is left out; text is always escaped by the serializer.
 */
export function portableTextToVNodes(value: unknown): VNode[] {
  if (typeof value === "string") {
    // W-662: plain-text content kept its blank lines and line breaks as raw newlines, which
    // the page collapses, so every paragraph ran together into one.
    return value
      .replaceAll("\r\n", "\n")
      .split(/\n[ \t]*\n/)
      .map((para) => para.trim())
      .filter(Boolean)
      .map((para) => ({ tag: "p", attrs: {}, children: withBreaks(para) }));
  }
  if (!Array.isArray(value)) return [];
  const out: VNode[] = [];
  // The open lists, outermost first, while consecutive list items continue them.
  let lists: VNode[] = [];
  for (const block of value) {
    if (!isRecord(block) || block["_type"] !== "block") {
      lists = [];
      continue;
    }
    const inline = tidy(inlineNodes(block));
    const listItem = block["listItem"];
    if (listItem === "bullet" || listItem === "number") {
      const tag = listItem === "number" ? "ol" : "ul";
      const rawLevel = typeof block["level"] === "number" ? Math.floor(block["level"]) : 1;
      const level = Math.min(Math.max(rawLevel, 1), MAX_LIST_DEPTH);
      lists = lists.slice(0, level);
      if (lists.length === level && lists[level - 1]?.tag !== tag)
        lists = lists.slice(0, level - 1);
      while (lists.length < level) {
        const list: VNode = { tag, attrs: {}, children: [] };
        const parent = lists.at(-1);
        if (parent) {
          const lastItem = parent.children.at(-1);
          if (lastItem && typeof lastItem !== "string") lastItem.children.push(list);
          else parent.children.push({ tag: "li", attrs: {}, children: [list] });
        } else out.push(list);
        lists.push(list);
      }
      if (hasText(inline))
        lists[level - 1]?.children.push({ tag: "li", attrs: {}, children: inline });
      continue;
    }
    lists = [];
    if (!hasText(inline)) continue;
    const style =
      typeof block["style"] === "string" && BLOCK_STYLES.has(block["style"])
        ? block["style"]
        : "normal";
    const tag = style === "normal" ? "p" : style;
    out.push({ tag, attrs: {}, children: inline });
  }
  return pruneEmptyLists(out);
}

/**
 * Lists with no items dropped at every depth (W-585): a blank nested item used to leave an empty
 * `<ul>` inside its parent item, or an `<li>` holding only that empty list.
 */
const isList = (n: VNode): boolean => n.tag === "ul" || n.tag === "ol";

function pruneEmptyLists(nodes: VNode[]): VNode[] {
  const keep: VNode[] = [];
  for (const node of nodes) {
    if (isList(node)) {
      const items: VNode[] = [];
      for (const li of node.children) {
        if (typeof li === "string") continue;
        li.children = li.children.flatMap((c) =>
          typeof c !== "string" && isList(c) ? pruneEmptyLists([c]) : [c],
        );
        if (li.children.length > 0) items.push(li);
      }
      node.children = items;
      if (items.length > 0) keep.push(node);
    } else keep.push(node);
  }
  return keep;
}

/** Collect `loop.partId` values so hosts can load Loop Item templates. */
export function collectLoopItemPartIds(layout: Layout): string[] {
  const ids = new Set<string>();
  forEachNode(
    layout.root,
    (node) => {
      if (node.type !== "loop") return;
      const id =
        typeof (node.props as { partId?: unknown }).partId === "string"
          ? (node.props as { partId: string }).partId.trim()
          : "";
      if (id) ids.add(id);
    },
    knownChildren,
  );
  return [...ids];
}

/** A Loop that lists a collection (W-308): what hosts fetch for it. */
export type CollectionLoop = {
  nodeId: string;
  collection: string;
  limit: number;
  order: "newest" | "oldest" | "title";
  filterTaxonomy?: LoopTaxonomy;
  sortControls?: boolean;
  relatedBy?: LoopTaxonomy;
  /** W-330: where entries link, the image and excerpt fields, and `field = value` filters. */
  permalink?: string;
  imageField?: string;
  excerptField?: string;
  where?: Record<string, string | string[]>;
};

const MAX_LOOP_FILTERS = 5;

/**
 * `category=news; team=design` → `{ category: "news", team: "design" }` (W-330); the same field
 * twice becomes a list (either value). At most 5 pairs; anything malformed is left out.
 */
export function parseLoopFilter(text: unknown): Record<string, string | string[]> | undefined {
  if (typeof text !== "string" || !LOOP_FILTER.test(text)) return undefined;
  // W-391: a field named like an Object method (`constructor`) starts empty too.
  const where: Record<string, string | string[]> = Object.create(null) as Record<
    string,
    string | string[]
  >;
  let count = 0;
  for (const pair of text.split(";")) {
    const at = pair.indexOf("=");
    if (at < 0) continue;
    const field = pair.slice(0, at).trim();
    const value = pair.slice(at + 1).trim();
    if (!field || !value || count >= MAX_LOOP_FILTERS) continue;
    count += 1;
    const had = Object.hasOwn(where, field) ? where[field] : undefined;
    where[field] = had === undefined ? value : [...(Array.isArray(had) ? had : [had]), value];
  }
  return count > 0 ? Object.fromEntries(Object.entries(where)) : undefined;
}

/** Half of a surrogate pair (W-1162): encodeURIComponent throws on it; stored JSON may hold one. */
const LONE_SURROGATE = /[\uD800-\uDFFF]/gu;

/** An entry's link from a Loop's pattern (W-330): `{slug}` and `{id}` filled in, URL-encoded. */
export function loopPermalink(pattern: string, entry: { slug: string; id: string }): string {
  return pattern
    .replaceAll("{slug}", encodeURIComponent(entry.slug.replace(LONE_SURROGATE, "\uFFFD")))
    .replaceAll("{id}", encodeURIComponent(entry.id.replace(LONE_SURROGATE, "\uFFFD")));
}

/** Every collection Loop in a layout, so hosts can fetch their entries (W-308). */
export function collectCollectionLoops(layout: Layout): CollectionLoop[] {
  const loops: CollectionLoop[] = [];
  const walk = (node: LayoutNode): void => {
    if (node.type === "loop" && loops.length < 20) {
      const props = node.props as {
        collection?: unknown;
        limit?: unknown;
        order?: unknown;
        permalink?: unknown;
        imageField?: unknown;
        excerptField?: unknown;
        filter?: unknown;
        filterTaxonomy?: unknown;
        sortControls?: unknown;
        relatedBy?: unknown;
      };
      const relatedBy =
        props.relatedBy === "category" || props.relatedBy === "tag" ? props.relatedBy : undefined;
      const collection = relatedBy ? "posts" : props.collection;
      if (typeof collection === "string" && /^[a-z][a-z0-9_]{0,63}$/.test(collection)) {
        const limit =
          typeof props.limit === "number" && props.limit >= 1 && props.limit <= 50
            ? Math.floor(props.limit)
            : 6;
        const order = props.order === "oldest" || props.order === "title" ? props.order : "newest";
        const loop: CollectionLoop = {
          nodeId: node.id,
          collection,
          limit,
          order,
        };
        if (typeof props.permalink === "string" && LOOP_PERMALINK.test(props.permalink))
          loop.permalink = props.permalink;
        if (typeof props.imageField === "string" && FIELD_SLUG.test(props.imageField))
          loop.imageField = props.imageField;
        if (typeof props.excerptField === "string" && FIELD_SLUG.test(props.excerptField))
          loop.excerptField = props.excerptField;
        const where = parseLoopFilter(props.filter);
        if (where) loop.where = where;
        if (props.filterTaxonomy === "category" || props.filterTaxonomy === "tag")
          loop.filterTaxonomy = props.filterTaxonomy;
        if (props.sortControls === true) loop.sortControls = true;
        if (relatedBy) loop.relatedBy = relatedBy;
        loops.push(loop);
      }
    }
  };
  forEachNode(layout.root, walk, knownChildren);
  return loops;
}

/**
 * Collect `section.partId` values so hosts can load Section templates. W-1069: and the Section
 * parts mega menu items show (`menu-item` `panelPartId`).
 */
export function collectSectionPartIds(layout: Layout): string[] {
  const ids = new Set<string>();
  const walk = (node: LayoutNode): void => {
    const key =
      node.type === "part-ref" ? "partId" : node.type === "menu-item" ? "panelPartId" : undefined;
    if (key) {
      const value = (node.props as Record<string, unknown>)[key];
      const id = typeof value === "string" ? value.trim() : "";
      if (id) ids.add(id);
    }
  };
  forEachNode(layout.root, walk, knownChildren);
  return [...ids];
}

export function resolvePostForRender(
  dynamic: ThemeDynamicData | undefined,
  mode: "public" | "editor",
): ThemePostFields | undefined {
  if (dynamic?.post) return dynamic.post;
  if (mode === "editor") return SAMPLE_POST;
  return undefined;
}

export function resolvePostsForLoop(
  dynamic: ThemeDynamicData | undefined,
  mode: "public" | "editor",
): ThemePostFields[] {
  if (dynamic?.posts && dynamic.posts.length > 0) return dynamic.posts;
  if (mode === "editor") return [SAMPLE_POST];
  return [];
}

import { loopCollectionAllowed } from "../core/loop-collections.ts";
import { someNode } from "../core/tree-ops.ts";
import { collectEntryLists } from "../core/theme/data-tables.ts";
import { emdashContent, type ContentPort } from "./content-port.ts";
import { siteFor } from "./render-session.ts";
import {
  layoutUsesSource,
  paramsFromSearch,
  siteBindingValues,
  type CollectionLoop,
  type Layout,
  type ThemePostFields,
  type VisitorInfo,
} from "../core/index.ts";
import { loopFilters } from "./loop-filters.ts";
import type { LoopFilterControls } from "../core/theme/loop-filters.ts";
import { themePostFromEntry } from "./theme-posts.ts";
import { abArmsFor, visitorFor, type HostVisitor, type VisitorAstro } from "./visitor.ts";

type RequestData = {
  site?: Record<string, string>;
  params?: Record<string, string>;
  origin?: string;
  pageUrl?: string;
  entry?: ThemePostFields;
  collections?: Record<string, ThemePostFields[]>;
  loopFilters?: Record<string, LoopFilterControls>;
  abArms?: Record<string, "a" | "b">;
  visitor?: VisitorInfo;
  search?: { path: string; query: string };
};

// D1/SQLite columns are snake_case, so orderBy names the columns as stored.
const ORDER_BY: Record<CollectionLoop["order"], Record<string, "asc" | "desc">> = {
  newest: { published_at: "desc" },
  oldest: { published_at: "asc" },
  title: { title: "asc" },
};

/** Published entries for one collection Loop (W-308); a failing query lists nothing. */
async function loopEntries(
  loop: CollectionLoop,
  content: ContentPort,
  excludedId?: string,
): Promise<ThemePostFields[]> {
  // S-11 (W-1000): a site that lists its Loop collections shows nothing from the others.
  if (!loopCollectionAllowed(loop.collection)) return [];
  try {
    const result = await content.getCollection(loop.collection, {
      status: "published",
      limit: loop.limit + (excludedId ? 1 : 0),
      orderBy: ORDER_BY[loop.order],
      // W-330: field and taxonomy filters; EmDash tells taxonomy names from fields itself.
      ...(loop.where ? { where: loop.where } : {}),
    } as never);
    return (result.entries ?? [])
      .map((entry) =>
        themePostFromEntry(entry as never, {
          permalinkPrefix: `/${loop.collection}`,
          ...(loop.permalink ? { permalinkPattern: loop.permalink } : {}),
          ...(loop.imageField ? { imageField: loop.imageField } : {}),
          ...(loop.excerptField ? { excerptField: loop.excerptField } : {}),
        }),
      )
      .filter((post): post is ThemePostFields => post !== null && post.id !== excludedId)
      .slice(0, loop.limit);
  } catch {
    return [];
  }
}

/** A related Loop can only narrow its saved restrictions to terms shared with the current post. */
function relatedQuery(
  loop: CollectionLoop,
  post: ThemePostFields | undefined,
): CollectionLoop | undefined {
  const kind = loop.relatedBy;
  if (!kind) return loop;
  const saved = loop.where?.[kind];
  const matches = (post?.taxonomyTerms?.[kind] ?? []).filter(
    (slug) =>
      saved === undefined || saved === slug || (Array.isArray(saved) && saved.includes(slug)),
  );
  const [first] = matches;
  if (!first) return undefined;
  return {
    ...loop,
    where: { ...loop.where, [kind]: matches.length === 1 ? first : matches },
  };
}

/**
 * The layout plus the synced sections and Loop items it pulls in. Their elements render with the
 * same request data, so A/B tests, visitor rules, bindings and Loops inside them count too.
 */
function withTemplates(layout: Layout, templates: readonly Layout[]): Layout {
  if (templates.length === 0) return layout;
  const children = [...layout.root.children, ...templates.flatMap((t) => t.root.children)];
  return { ...layout, root: { ...layout.root, children } };
}

/**
 * Live values a layout needs on this request: site settings and URL parameters for bindings
 * (W-307), entries for collection Loops (W-308), A/B arms (W-312) and the visitor (W-313).
 * `templates` are the synced sections and Loop items the layout renders.
 */
export async function bindingDataFor(
  page: Layout | null,
  url: URL,
  astro?: VisitorAstro,
  templates: readonly Layout[] = [],
  options: {
    visitor?: HostVisitor;
    entry?: Parameters<typeof themePostFromEntry>[0];
    post?: ThemePostFields;
  } = {},
  content: ContentPort = emdashContent,
): Promise<RequestData> {
  if (!page) return {};
  const layout = withTemplates(page, templates);
  const data: RequestData = {};
  if (options.entry && layoutUsesSource(layout.root, "post")) {
    const entry = themePostFromEntry(options.entry);
    if (entry) data.entry = { ...entry, permalink: url.pathname };
  }
  // W-312: the visitor's arm of each A/B test, picked here on the server.
  const abArms = astro ? abArmsFor(layout, astro) : undefined;
  if (abArms) data.abArms = abArms;
  // W-313: what the server knows about the visitor, for visitor-aware elements.
  const visitor = astro ? visitorFor(layout, astro, options.visitor) : undefined;
  if (visitor) data.visitor = visitor;
  const loops = collectEntryLists(layout);
  if (loops.length > 0) {
    const configure = loopFilters(content, url);
    const lists = await Promise.all(
      loops.map(async (loop) => {
        if (!loopCollectionAllowed(loop.collection)) return { id: loop.nodeId, entries: [] };
        const scoped = relatedQuery(loop, options.post);
        if (!scoped) return { id: loop.nodeId, entries: [] };
        const { query, controls } = await configure(scoped);
        return {
          id: loop.nodeId,
          entries: await loopEntries(query, content, loop.relatedBy ? options.post?.id : undefined),
          controls,
        };
      }),
    );
    data.collections = Object.fromEntries(lists.map(({ id, entries }) => [id, entries]));
    const filters = lists.flatMap(({ id, controls }) =>
      controls ? [[id, controls] as const] : [],
    );
    if (filters.length > 0) data.loopFilters = Object.fromEntries(filters);
  }
  // W-1047: Share buttons share this page's address, without its query or hash.
  if (someNode(layout.root, (node) => node.type === "share-buttons")) {
    data.pageUrl = `${url.origin}${url.pathname}`;
  }
  // W-1126: the words searched for, shown in a Search form that sends to this page.
  const query = url.searchParams.get("q")?.trim();
  if (query && someNode(layout.root, (node) => node.type === "search-form")) {
    data.search = { path: url.pathname, query: query.slice(0, 200) };
  }
  if (layoutUsesSource(layout.root, "param")) {
    data.params = paramsFromSearch(url.searchParams);
    // W-307: URL-parameter links and images stay on this origin unless allowed outside.
    data.origin = url.origin;
  }
  if (layoutUsesSource(layout.root, "site")) {
    try {
      data.site = siteBindingValues(
        await (astro ? siteFor(astro, () => content.getSiteSettings()) : content.getSiteSettings()),
      );
    } catch {
      data.site = {};
    }
  }
  return data;
}

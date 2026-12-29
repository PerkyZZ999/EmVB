import {
  LOOP_ORDER_OPTIONS,
  type LoopFilterControls,
  type LoopTaxonomy,
} from "../core/theme/loop-filters.ts";
import type { CollectionLoop } from "../core/theme/dynamic.ts";
import type { ContentPort } from "./content-port.ts";

const TERM_LIMIT = 48;
const QUERY_LIMIT = 24;
const QUERY_VALUE_LIMIT = 2_048;

async function termOptions(content: ContentPort, kind: LoopTaxonomy) {
  try {
    const terms = await content.getTaxonomyTerms?.(kind, { includeCounts: false });
    return (terms?.data ?? []).map(({ slug, label }) => ({
      value: slug,
      label,
    }));
  } catch {
    return [];
  }
}

function preservedParams(params: URLSearchParams, taxonomyName: string, sortName: string) {
  const preserved: [string, string][] = [];
  for (const [name, value] of params) {
    if (name === taxonomyName || name === sortName) continue;
    if (name.length + value.length > QUERY_VALUE_LIMIT) continue;
    preserved.push([name, value]);
    if (preserved.length === QUERY_LIMIT) break;
  }
  return preserved;
}

/** Each Loop has its own controls. A term choice can only narrow configured filters. */
export function loopFilters(content: ContentPort, url: URL) {
  const terms = new Map<LoopTaxonomy, ReturnType<typeof termOptions>>();
  return async (
    loop: CollectionLoop,
  ): Promise<{ query: CollectionLoop; controls?: LoopFilterControls }> => {
    const kind = loop.filterTaxonomy;
    if (!kind && !loop.sortControls) return { query: loop };

    const taxonomyName = `emvb-${loop.nodeId}-term`;
    const sortName = `emvb-${loop.nodeId}-order`;
    const selectedSort = url.searchParams.get(sortName);
    const order = loop.sortControls
      ? (LOOP_ORDER_OPTIONS.find(({ value }) => value === selectedSort)?.value ?? loop.order)
      : loop.order;
    const query = { ...loop, order };
    const controls: LoopFilterControls = {
      // W-1195: the path only, as the Host header is the caller's; `//x` would name a host.
      action: url.pathname.replace(/^\/+/, "/"),
      preserved: preservedParams(url.searchParams, taxonomyName, sortName),
      ...(loop.sortControls ? { sort: { name: sortName, selected: order } } : {}),
    };
    if (kind) {
      const pending = terms.get(kind) ?? termOptions(content, kind);
      terms.set(kind, pending);
      const current = query.where?.[kind];
      const termsAllowed = (await pending)
        .filter(
          ({ value }) =>
            current === undefined ||
            current === value ||
            (Array.isArray(current) && current.includes(value)),
        )
        .slice(0, TERM_LIMIT);
      const selection = url.searchParams.get(taxonomyName);
      const selected = termsAllowed.find(({ value }) => value === selection)?.value ?? "";
      if (selected) query.where = { ...query.where, [kind]: selected };
      controls.taxonomy = { name: taxonomyName, kind, selected, options: termsAllowed };
    }
    return { query, controls };
  };
}

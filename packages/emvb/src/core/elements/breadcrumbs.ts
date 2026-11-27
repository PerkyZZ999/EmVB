import { clipText } from "../limits.ts";
import type { VNode } from "../render/vnode.ts";
import { sanitizeHref } from "../sanitize/href.ts";
import type { BreadcrumbsNode } from "../schema/layout.ts";
import type { BreadcrumbTrail } from "../theme/breadcrumbs.ts";
import { visitorText } from "../visitor-text.ts";
import type { ElementDefinition } from "./definition.ts";

const SCHEMA = "https://schema.org/";
const EXAMPLE: BreadcrumbTrail = {
  parents: [{ label: "Home", href: "/" }],
  current: "Current page",
};

function safeParents(parents: BreadcrumbTrail["parents"]) {
  const seen = new Set<string>();
  return parents.slice(0, 12).flatMap(({ label, href }) => {
    const safe = href.startsWith("/") && !href.startsWith("//") ? sanitizeHref(href) : undefined;
    const text = clipText(label.trim(), 200);
    if (!text || !safe || seen.has(safe)) return [];
    seen.add(safe);
    return [{ label: text, href: safe }];
  });
}

export function breadcrumbNav(
  node: BreadcrumbsNode,
  attrs: Record<string, string>,
  trail: BreadcrumbTrail,
  structured: boolean,
  lang?: string,
): VNode | undefined {
  const parents = safeParents(trail.parents);
  const current = clipText(trail.current.trim(), 200);
  if (!current || parents.length === 0) return undefined;
  const items: Array<{ label: string; href?: string }> = [...parents, { label: current }];
  return {
    tag: "nav",
    attrs: { ...attrs, "aria-label": node.props.label?.trim() || visitorText("Breadcrumb", lang) },
    children: [
      {
        tag: "ol",
        attrs: {
          role: "list",
          ...(structured ? { itemscope: "", itemtype: `${SCHEMA}BreadcrumbList` } : {}),
        },
        children: items.map(({ label, href }, index): VNode => {
          const name: VNode = {
            tag: "span",
            attrs: structured ? { itemprop: "name" } : {},
            children: [label],
          };
          const child: VNode = href
            ? {
                tag: "a",
                attrs: { href, ...(structured ? { itemprop: "item" } : {}) },
                children: [name],
              }
            : { ...name, attrs: { ...name.attrs, "aria-current": "page" } };
          return {
            tag: "li",
            attrs: structured
              ? { itemprop: "itemListElement", itemscope: "", itemtype: `${SCHEMA}ListItem` }
              : {},
            children: [
              ...(index
                ? [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["/"] }]
                : []),
              child,
              ...(structured
                ? [
                    {
                      tag: "data",
                      attrs: { itemprop: "position", hidden: "", value: String(index + 1) },
                      children: [],
                    },
                  ]
                : []),
            ],
          };
        }),
      },
    ],
  };
}

export const breadcrumbs: ElementDefinition<BreadcrumbsNode> = {
  baseCss:
    ".emvb-breadcrumbs ol{display:flex;flex-wrap:wrap;gap:.5em;margin:0;padding:0;list-style:none}" +
    ".emvb-breadcrumbs li{display:flex;gap:.5em;min-width:0;overflow-wrap:anywhere}.emvb-breadcrumbs a{color:inherit;text-decoration:underline}",
  defaults: () => ({ type: "breadcrumbs", props: {} }),
  descriptor: {
    type: "breadcrumbs",
    name: "Breadcrumbs",
    group: "dynamic",
    defaultTab: "content",
    fields: [{ key: "label", kind: "text", label: "Navigation label", optional: true }],
  },
  build: (node, attrs) =>
    breadcrumbNav(node, attrs, EXAMPLE, false) ?? { tag: "nav", attrs, children: [] },
};

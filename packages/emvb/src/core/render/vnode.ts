import { escapeAttr, escapeText } from "../sanitize/escape.ts";

export type VNode = { tag: string; attrs: Record<string, string>; children: (VNode | string)[] };

const TAGS = new Set([
  "div",
  "section",
  "header",
  "footer",
  "main",
  "article",
  "aside",
  "nav",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "p",
  "span",
  "a",
  "button",
  "ul",
  "ol",
  "li",
  "hr",
  "img",
  "figure",
  "figcaption",
  "table",
  "caption",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
  "iframe",
  "video",
  "form",
  "input",
  "textarea",
  "select",
  "option",
  "label",
  "fieldset",
  "legend",
  "details",
  "summary",
  "time",
  "data",
  // Post Content formatting (W-328)
  "strong",
  "em",
  "pre",
  "code",
  "u",
  "s",
  "br",
  "blockquote",
  // Lucide icon primitives (W-025 / A-04)
  "svg",
  "path",
  "circle",
  "ellipse",
  "line",
  "polyline",
  "polygon",
  "rect",
  "g",
  "title",
  "desc",
  "defs",
  "symbol",
  "use",
  "image",
  "lineargradient",
  "radialgradient",
  "stop",
  "clippath",
  "mask",
  "pattern",
  "marker",
  "text",
  "tspan",
  // Extension markup (extensionApi 1.5): core never emits these; only extension output names them.
  "dialog",
  "table",
  "caption",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
  "pre",
  "kbd",
]);
const VOID = new Set(["hr", "img", "input", "br"]);
// iframe/video are not void — they need closing tags.
const ATTR_NAME =
  /^(?:class|id|href|src|srcset|sizes|alt|width|height|loading|decoding|fetchpriority|dir|lang|hreflang|role|type|checked|target|rel|aria-[a-z][a-z0-9-]*|title|allow|referrerpolicy|preload|controls|allowfullscreen|sandbox|xmlns|viewBox|fill|stroke|stroke-width|stroke-linecap|stroke-linejoin|stroke-dasharray|stroke-opacity|fill-opacity|opacity|transform|focusable|d|cx|cy|r|x|y|x1|y1|x2|y2|points|rx|ry|xlink:href|preserveAspectRatio|gradientUnits|gradientTransform|offset|stop-color|stop-opacity|clipPathUnits|maskUnits|maskContentUnits|patternUnits|patternContentUnits|patternTransform|markerUnits|markerWidth|markerHeight|refX|refY|orient|font-size|font-family|font-weight|text-anchor|dominant-baseline|dx|dy|clip-path|mask|method|action|name|value|placeholder|for|tabindex|autocomplete|open|popover|popovertarget|popovertargetaction|datetime|muted|loop|playsinline|autoplay|required|novalidate|hidden|minlength|maxlength|min|max|pattern|step|start|selected|scope|rows|accept|inputmode|colspan|itemscope|itemtype|itemprop|data-[a-z][a-z0-9-]*)$/;

export const isAllowedTag = (tag: string) => TAGS.has(tag);
export const isAllowedAttr = (name: string) => ATTR_NAME.test(name);

/** A tag or attribute name outside the allowlist. */
class RefusedMarkup extends Error {}

/** How `serialize` handles refused markup inside a page instead of throwing (S-02). */
export type SoftSerialize = {
  /** True for the root node of a layout element: refused markup empties the nearest one. */
  isElement: (node: VNode) => boolean;
  onRefused: (element: VNode, error: Error) => void;
};

function write(node: VNode | string, inner: (child: VNode | string) => string): string {
  if (typeof node === "string") return escapeText(node);
  if (!TAGS.has(node.tag)) throw new RefusedMarkup(`EmVB: tag "${node.tag}" is not allowed`);
  let attrs = "";
  for (const [name, value] of Object.entries(node.attrs)) {
    if (!ATTR_NAME.test(name)) throw new RefusedMarkup(`EmVB: attribute "${name}" is not allowed`);
    attrs += ` ${name}="${escapeAttr(value)}"`;
  }
  if (VOID.has(node.tag)) return `<${node.tag}${attrs}>`;
  return `<${node.tag}${attrs}>${node.children.map(inner).join("")}</${node.tag}>`;
}

const strict = (node: VNode | string): string => write(node, strict);

function softWrite(node: VNode | string, soft: SoftSerialize): string {
  return write(node, (child) =>
    typeof child !== "string" && soft.isElement(child)
      ? guarded(child, soft)
      : softWrite(child, soft),
  );
}

function guarded(node: VNode, soft: SoftSerialize): string {
  try {
    return softWrite(node, soft);
  } catch (error) {
    if (!(error instanceof RefusedMarkup)) throw error;
    soft.onRefused(node, error);
    return "";
  }
}

/**
 * Serializes a VNode tree. Text and attribute values are always escaped; tags and attribute names
 * are allowlisted. A refused name throws, or with `soft` empties the element that holds it.
 */
export function serialize(node: VNode | string, soft?: SoftSerialize): string {
  if (!soft || typeof node === "string") return strict(node);
  return guarded(node, soft);
}

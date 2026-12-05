/**
 * Placeholder for a missing, throwing or illegal extension element (W-927, D-066).
 * Shown in the editor and in admin previews; visitors get nothing in its place (W-1088, #37).
 * Never runs extension code; never breaks siblings.
 */

import type { VNode } from "../render/vnode.ts";
import { parseExtensionType } from "./namespace.ts";

/** Public copy shown when an extension element cannot render. */
export const EXTENSION_PLACEHOLDER_TEXT = "This block needs an extension that is not installed.";

/** Editor copy names the missing type so authors can tell which package to add back. */
export function extensionPlaceholderLabel(type: string): string {
  const safe = parseExtensionType(type) ? type : "extension";
  return `Missing extension “${safe}”`;
}

export function extensionPlaceholderVNode(
  type: string,
  id: string | undefined,
  mode: "public" | "editor",
): VNode {
  const label = mode === "editor" ? extensionPlaceholderLabel(type) : EXTENSION_PLACEHOLDER_TEXT;
  const safeType = parseExtensionType(type) ? type : undefined;
  return {
    tag: "div",
    attrs: {
      class: "emvb-ext-missing",
      ...(safeType ? { "data-emvb-ext": safeType } : {}),
      ...(id ? { "data-emvb-id": id } : {}),
      ...(mode === "public" ? { role: "note" } : {}),
    },
    children: [label],
  };
}

/** W-1088: true for the node `extensionPlaceholderVNode` builds. */
export function isExtensionPlaceholder(node: VNode): boolean {
  return node.tag === "div" && node.attrs?.["class"] === "emvb-ext-missing";
}

/**
 * W1184-1: an output the admin has asked the server for and not heard back about yet. The editor's
 * outputs map holds it so the canvas draws a neutral loading box instead of "Missing extension".
 * Never in a public render (its outputs come complete from the server).
 */
export const EXTENSION_OUTPUT_PENDING: unique symbol = Symbol("emvb.extension-output-pending");

/** W1184-1: the box an extension element shows while its output is on its way. */
export function extensionPendingVNode(type: string, id: string | undefined): VNode {
  const safeType = parseExtensionType(type) ? type : undefined;
  return {
    tag: "div",
    attrs: {
      class: "emvb-ext-pending",
      role: "status",
      "aria-busy": "true",
      ...(safeType ? { "data-emvb-ext": safeType } : {}),
      ...(id ? { "data-emvb-id": id } : {}),
    },
    children: ["Loading extension…"],
  };
}

/** W1184-1: true for the node `extensionPendingVNode` builds. */
export function isExtensionPending(node: VNode): boolean {
  return node.tag === "div" && node.attrs?.["class"] === "emvb-ext-pending";
}

/** W1184-1: the placeholder's box, quieter; only on a page that draws a pending element. */
export const EXTENSION_PENDING_CSS =
  ".emvb-ext-pending{margin:0;padding:12px 16px;border:1px dashed currentColor;opacity:0.4;font:inherit}";

/** Minimal CSS so the placeholder is readable without any extension stylesheet. */
export const EXTENSION_PLACEHOLDER_CSS =
  ".emvb-ext-missing{margin:0;padding:12px 16px;border:1px dashed currentColor;opacity:0.7;font:inherit}" +
  ".emvb-ext{min-width:0}";

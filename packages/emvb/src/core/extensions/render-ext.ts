/**
 * Render one extension element node to a VNode (W-927, D-066).
 * Missing extension, throwing render, or illegal output → placeholder.
 */

import type { LayoutNode } from "../schema/layout.ts";
import type { VNode } from "../render/vnode.ts";
import {
  elementManifest,
  extensionClassAllowlist,
  extensionVarRule,
  liveElement,
  liveExtension,
} from "./registry.ts";
import { validateExtensionProps } from "./schema.ts";
import { safeExtensionOutput } from "./safe-nodes.ts";
import {
  EXTENSION_OUTPUT_PENDING,
  extensionPendingVNode,
  extensionPlaceholderVNode,
} from "./placeholder.ts";
import { scopeIds } from "./scope-ids.ts";
import { fillSlots } from "./slots.ts";
import type { ExtensionElementManifest, ExtensionRenderContext } from "./types.ts";
import { parseExtensionType } from "./namespace.ts";
import { cleanBoundText } from "../data/bindings.ts";
import { cssScopeToken, EXTENSION_WRAPPER_CLASS } from "../css/scope.ts";

export type ExtensionRenderMode = "public" | "editor";

function isThenable(value: unknown): value is Promise<unknown> {
  return !!value && typeof (value as { then?: unknown }).then === "function";
}

/** Longest source value kept, in UTF-16 code units. */
const MAX_SOURCE_VALUE = 2000;
/** Values kept per source. */
const MAX_SOURCE_FIELDS = 32;

/**
 * A source's result with bad keys and non-string values dropped, and each value cleaned like a
 * bound value (control characters and bidi overrides removed, length capped; W-1088).
 */
function cleanSourceRecord(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  let n = 0;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (n >= MAX_SOURCE_FIELDS) break;
    if (!/^[a-zA-Z][a-zA-Z0-9_.-]{0,63}$/.test(key)) continue;
    if (typeof value !== "string") continue;
    out[key] = cleanBoundText(value, MAX_SOURCE_VALUE);
    n += 1;
  }
  return out;
}

/**
 * Resolve source values for one package (sync resolvers only).
 * Async sources are left empty here; hosts that need them can pre-resolve later.
 */
export function syncSourceValues(pkg: string): Record<string, Record<string, string>> {
  const ext = liveExtension(pkg);
  if (!ext?.sources) return {};
  const out: Record<string, Record<string, string>> = {};
  for (const source of ext.sources) {
    try {
      const result = source.resolve();
      if (result && typeof result === "object" && !Array.isArray(result) && !isThenable(result)) {
        out[source.name] = cleanSourceRecord(result);
      } else {
        out[source.name] = {};
      }
    } catch {
      out[source.name] = {};
    }
  }
  return out;
}

/** How long the editor waits for one source (W-1088). */
const SOURCE_TIMEOUT_MS = 5000;

/**
 * W-1088 (#36): one source's values for the editor's extension panels, awaited (a source may be
 * async), cleaned like bound values. Undefined when the extension or source isn't live here, the
 * resolver throws, or it takes longer than `timeoutMs`.
 */
export async function resolveExtensionSource(
  pkg: string,
  name: string,
  timeoutMs = SOURCE_TIMEOUT_MS,
): Promise<Record<string, string> | undefined> {
  const source = liveExtension(pkg)?.sources?.find((s) => s.name === name);
  if (!source) return undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      Promise.resolve().then(() => source.resolve()),
      new Promise<undefined>((resolve) => {
        timer = setTimeout(() => resolve(undefined), timeoutMs);
      }),
    ]);
    if (!result || typeof result !== "object" || Array.isArray(result)) return undefined;
    return cleanSourceRecord(result);
  } catch {
    return undefined;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export type VisitChildren = (nodes: LayoutNode[]) => VNode[];

/** A stored extension element's children; an extension element may hold children in its slot. */
function storedChildrenOf(node: LayoutNode): LayoutNode[] {
  const children = (node as { children?: unknown }).children;
  return Array.isArray(children) ? (children as LayoutNode[]) : [];
}

/**
 * extensionApi 1.5: the stored children a slot takes. With `accepts`, a child must be on that list,
 * or be one of the element's `parts` (which only live here). Without `accepts`, any child.
 */
function slotChildren(
  stored: LayoutNode[],
  manifest: ExtensionElementManifest | undefined,
): LayoutNode[] {
  const accepts = manifest?.slots?.[0]?.accepts;
  if (!accepts) return stored;
  const parts = manifest?.parts ?? [];
  return stored.filter((child) => accepts.includes(child.type) || parts.includes(child.type));
}

const propsOf = (node: { props?: unknown }): Record<string, unknown> =>
  node.props && typeof node.props === "object" && !Array.isArray(node.props)
    ? (node.props as Record<string, unknown>)
    : {};

/** Stable JSON: object keys sorted, so equal props give equal keys. */
function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/**
 * W-1086: the key of one extension element's output: its type, its node id, the mode it is drawn
 * for, its stored child count and its props. The admin has no extension code, so the editor canvas
 * and the HTML export ask the server for outputs by key. The id is part of the key (#59), so two
 * elements with the same props each get their own request and output, and a pasted or duplicated
 * element (a new id) asks for its own. The mode and the child count are in the key because
 * `render()` is told both (#56, #57): each mode keeps its own output, and an element that gains a
 * child asks again. A node without an id, mode or count (a request from an older admin) keys with
 * no id, as `"public"` and with no children.
 */
export function extensionOutputKey(node: {
  id?: unknown;
  type: string;
  props?: unknown;
  mode?: unknown;
  childCount?: unknown;
}): string {
  const id = typeof node.id === "string" ? node.id : "";
  const mode = node.mode === "editor" ? "editor" : "public";
  const count =
    typeof node.childCount === "number" && node.childCount > 0 ? Math.floor(node.childCount) : 0;
  return `${node.type}\n${id}\n${mode}\n${count}\n${stableJson(propsOf(node))}`;
}

/** Raw render output per `extensionOutputKey`, rendered by the server for the admin. */
export type ExtensionOutputs = ReadonlyMap<string, unknown>;

/**
 * Run the live render() of a stored extension element and check its output. Undefined when the
 * extension is missing here, render throws, or nothing legal is left.
 */
export function liveExtensionOutput(
  node: { type: string; props?: unknown },
  mode: ExtensionRenderMode = "public",
  childCount = 0,
): LayoutNode[] | undefined {
  const parsed = parseExtensionType(node.type);
  const found = parsed ? liveElement(node.type) : undefined;
  if (!parsed || !found) return undefined;
  const checked = validateExtensionProps(found.manifest.schema, propsOf(node));
  const ctx: ExtensionRenderContext = { sources: syncSourceValues(parsed.pkg), mode, childCount };
  let raw: unknown;
  try {
    raw = found.element.render(checked.props, ctx);
  } catch {
    return undefined;
  }
  const safe = safeExtensionOutput(
    raw,
    Math.random,
    extensionClassAllowlist(parsed.pkg),
    extensionVarRule(parsed.pkg),
  );
  return safe.length > 0 ? safe : undefined;
}

/**
 * Build the VNode for a stored extension element. Always returns a node (placeholder
 * on failure) so siblings keep rendering.
 */
export function renderExtensionNode(
  node: LayoutNode,
  mode: ExtensionRenderMode,
  visitChildren: VisitChildren,
  /** W-1086: server-rendered outputs (the admin's canvas and export), by `extensionOutputKey`. */
  outputs?: ExtensionOutputs,
  /** W-1086: told the package id whenever one of its elements renders. */
  rendered?: (pkg: string) => void,
  /** extensionApi 1.5: the render's id space (`uniqueId`), which the output's ids are scoped by. */
  uniqueId: (base: string) => string = (base) => base,
): VNode {
  const id = typeof node.id === "string" ? node.id : undefined;
  const type = node.type;
  const parsed = parseExtensionType(type);
  if (!parsed) {
    return extensionPlaceholderVNode(type, id, mode);
  }

  const childCount = storedChildrenOf(node).length;
  const key = extensionOutputKey({ ...node, mode, childCount });
  let safe = liveExtensionOutput(node, mode, childCount);
  // W1184-1: not answered yet is not missing.
  if (!safe && !liveElement(type) && outputs?.get(key) === EXTENSION_OUTPUT_PENDING) {
    return extensionPendingVNode(type, id);
  }
  if (!safe && !liveElement(type) && outputs?.has(key)) {
    // The server's output is checked again here, with the allowlist the admin was sent.
    safe = safeExtensionOutput(
      outputs.get(key),
      Math.random,
      extensionClassAllowlist(parsed.pkg),
      extensionVarRule(parsed.pkg),
    );
  }
  if (!safe || safe.length === 0) {
    return extensionPlaceholderVNode(type, id, mode);
  }
  rendered?.(parsed.pkg);

  // extensionApi 1.5: the element's stored children render in its slot, and nowhere else. A marker
  // the manifest does not declare renders nothing. The manifest is the same on the server and in
  // the admin, so the canvas draws what the public page draws. With no manifest at all, the slot
  // takes every stored child.
  const manifest = elementManifest(type);
  const declared = manifest?.slots?.[0];
  const fill = (name: string): VNode[] => {
    if (manifest && declared?.name !== name) return [];
    return visitChildren(slotChildren(storedChildrenOf(node), manifest));
  };
  // The scope class its stylesheet is written against, on the wrapper.
  const token = cssScopeToken(parsed.pkg);
  // The extension's own ids are scoped first, with the slot markers carried through the copy, and
  // the slots are filled after. The author's content in a slot keeps the page's ids and links
  // exactly as outside an extension: scoping it as the extension's would rename its ids and drop
  // its links to the page.
  const scoped = scopeIds(
    {
      tag: "div",
      attrs: {
        class: token ? `emvb-ext ${EXTENSION_WRAPPER_CLASS(token)}` : "emvb-ext",
        "data-emvb-ext": type,
        ...(id && mode === "editor" ? { "data-emvb-id": id } : {}),
      },
      children: visitChildren(safe),
    },
    uniqueId,
  );
  return fillSlots(scoped, fill);
}

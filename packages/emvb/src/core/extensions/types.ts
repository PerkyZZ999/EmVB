/**
 * Extensions API v1 (W-927, D-066). Site owners register extensions through
 * `emvb({ extensions: [...] })` at build time. Stored data is namespaced
 * `ext:<pkg>/<name>`, validated, and render output goes through EmVB's sanitizer.
 *
 * Freeze rules match D-065: within extensionApi 1.x no key is removed, renamed or
 * changed in meaning; additions are optional; breaking changes wait for 2.0.
 */

import type { FieldDescriptor } from "../schema/descriptors.ts";
import type { LayoutNode } from "../schema/layout.ts";

/** Shipped API version. Same freeze rules as D-065 (see docs/EXTENSIONS.md). */
export const EXTENSION_API_VERSION = 1 as const;
export type ExtensionApiVersion = typeof EXTENSION_API_VERSION;

/**
 * Declarative prop schema EmVB compiles to Zod. Extensions must not hand us a
 * Zod instance (or any other code) as a "schema" — only this subset.
 */
export type ExtensionPropSchema =
  | {
      type: "string";
      maxLength?: number;
      minLength?: number;
      default?: string;
    }
  | {
      type: "number";
      min?: number;
      max?: number;
      integer?: boolean;
      default?: number;
    }
  | {
      type: "boolean";
      default?: boolean;
    }
  | {
      type: "enum";
      values: readonly string[];
      default?: string;
    }
  | {
      type: "array";
      items: ExtensionPropSchema;
      maxItems?: number;
      default?: readonly unknown[];
    }
  | {
      type: "object";
      properties: Readonly<Record<string, ExtensionPropSchema>>;
      required?: readonly string[];
    };

/** Inspector field: the same declarative kinds ElementDescriptor uses (W-021). */
export type ExtensionField = Pick<
  FieldDescriptor,
  "key" | "kind" | "label" | "options" | "message" | "optional" | "max" | "min"
>;

/**
 * W-1086: a node an extension's render() returns. Built-in node fields, plus `extClasses`: class
 * names from the extension's own `classes.allow` list. Names not on the list are dropped. This is
 * render output only; it is never stored in a layout.
 */
export type ExtensionOutputNode =
  | (WithOutputChildren<LayoutNode> & {
      extClasses?: readonly string[];
      /**
       * extensionApi 1.5: CSS custom properties for this node, `{ "--daisy-value": "70" }`. Names
       * start with `--` and the extension's class prefix, or are listed in `classes.vars`. Values
       * are checked like style values. Written into the node's own rule, never into a `style`
       * attribute.
       */
      extVars?: Readonly<Record<string, string>>;
    })
  | ExtensionMarkupNode
  | ExtensionSlotNode;
/**
 * A built-in node whose `children` (when it has them) are output nodes too, so a markup node can sit
 * inside a built-in container and the other way round. Optional `children` stay optional.
 */
type WithOutputChildren<N> = N extends unknown
  ? "children" extends keyof N
    ? Omit<N, "children"> &
        (Record<never, never> extends Pick<N, "children">
          ? { children?: readonly ExtensionOutputNode[] }
          : { children: readonly ExtensionOutputNode[] })
    : N
  : never;

/**
 * extensionApi 1.5: the generic markup node. `tag` must be on the serializer's list and each
 * attribute name on its list; a refused tag, attribute or URL refuses the whole element (markup.ts).
 * It is output only: it is never stored, and `text` and `children` are alternatives.
 */
export type ExtensionMarkupNode = {
  id?: string;
  type: "markup";
  props: { tag: string; attrs?: Readonly<Record<string, string>>; text?: string };
  children?: readonly ExtensionOutputNode[];
  extClasses?: readonly string[];
  /**
   * CSS custom properties for this node, as on any other output node: checked and written by the
   * `extVars` rules, so a kit's markup can set `--daisy-value`. Without those rules they are ignored.
   */
  extVars?: Readonly<Record<string, string>>;
};
/**
 * extensionApi 1.5: where the element's stored children render. `name` must be the slot the
 * element declares; any other name renders nothing. Output only: it is never stored.
 */
export type ExtensionSlotNode = { type: "ext-slot"; name: string };

/**
 * W-1086: the static class allowlist an extension declares. Every name starts with `prefix`
 * (lowercase letters, digits and hyphens, ending in `-`, never `emvb…`), so extension classes
 * can't clash with EmVB's `emvb-*` classes or a site's own design classes.
 */
export type ExtensionClasses = {
  prefix: string;
  allow: readonly string[];
  /**
   * extensionApi 1.5: custom property names `extVars` may set besides `--<prefix>…`. Only for a kit
   * whose CSS reads fixed names; a name that starts with `--` and the prefix needs no entry here.
   */
  vars?: readonly string[];
};

/** Context passed to an element render function (read-only source values and where it draws). */
export type ExtensionRenderContext = {
  /** Resolved values from this extension's sources, keyed by source name then field. */
  sources: Readonly<Record<string, Readonly<Record<string, string>>>>;
  /**
   * Where this output is drawn: `"editor"` for the editor canvas, `"public"` for the public page,
   * the HTML export and previews of the page. For editor affordances only: draw a modal open so
   * it can be edited, or show a hint in an empty element. Nothing a visitor reads or interacts
   * with may depend on it, because the public page never renders `"editor"`.
   */
  mode: "public" | "editor";
  /**
   * How many children are stored in this element, counted before the slot's `accepts` filters
   * them. With `mode`, a kit can draw an empty-state hint in the editor only.
   */
  childCount: number;
};

/**
 * extensionApi 1.5: a slot an element's output marks with `{ type: "ext-slot", name }`. Stored
 * children render there. `accepts` lists the child element names allowed (this extension's names,
 * or built-in types); absent means any child.
 */
export type ExtensionSlot = {
  name: string;
  label: string;
  accepts?: readonly string[];
};

/** A slot as the manifest holds it: `accepts` as stored types. */
export type ExtensionSlotManifest = {
  name: string;
  label: string;
  accepts?: readonly string[];
};

/**
 * A custom element. `name` becomes the stored type `ext:<extension.id>/<name>`.
 * `render` returns EmVB layout nodes (built-in types only), never HTML strings.
 */
export type ExtensionElement = {
  name: string;
  label: string;
  /** Optional Add-panel group; defaults to "content". */
  group?: "layout" | "content" | "form" | "dynamic";
  schema: ExtensionPropSchema;
  fields: readonly ExtensionField[];
  defaults?: () => Record<string, unknown>;
  /** extensionApi 1.5: where stored children render. One slot per element in 1.5. */
  slots?: readonly ExtensionSlot[];
  /** extensionApi 1.5: this extension's element names that may only live inside this element. */
  parts?: readonly string[];
  render: (
    props: Record<string, unknown>,
    ctx: ExtensionRenderContext,
  ) => ExtensionOutputNode | readonly ExtensionOutputNode[];
};

/**
 * Declarative editor panel. EmVB renders it in a Kumo slot with EmVB tokens.
 * Extensions may not inject global admin CSS (D-067).
 */
export type ExtensionPanel = {
  name: string;
  label: string;
  /** Short body shown in the slot (plain text; EmVB escapes it). */
  description?: string;
  /** Optional source name whose resolved fields are listed read-only in the panel. */
  source?: string;
};

/** What a read-only data source may return (W-927). */
export type ExtensionSourceCapability = "text" | "url" | "image";

/**
 * A read-only resolver. Results are treated as untrusted strings and run through
 * the same cleaning path bindings use before anything renders them.
 */
export type ExtensionSource = {
  name: string;
  label: string;
  capabilities: readonly ExtensionSourceCapability[];
  resolve: () => Readonly<Record<string, string>> | Promise<Readonly<Record<string, string>>>;
};

/** One extension package. `id` is usually the package name (unscoped), e.g. `emvb-ext-hello`. */
export type EmVBExtension = {
  extensionApi: ExtensionApiVersion;
  id: string;
  label?: string;
  elements?: readonly ExtensionElement[];
  panels?: readonly ExtensionPanel[];
  sources?: readonly ExtensionSource[];
  /**
   * W-1086: the module that exports this extension, as `import.meta.url`. EmVB bundles it into
   * the site's server build (Cloudflare Workers and production builds included), and resolves
   * `css` and `runtime` against it at build time.
   */
  module?: string;
  /** W-1086: class names render() may put on its nodes through `extClasses`. */
  classes?: ExtensionClasses;
  /**
   * W-1086: a stylesheet in the extension's own package, relative to `module` (`"./hello.css"`).
   * Read once at build time; written on pages (and in the editor canvas) that render one of the
   * extension's elements.
   */
  css?: string;
  /**
   * W-1086: a self-contained browser script in the extension's own package, relative to
   * `module` (`"./runtime.js"`): no `import` or `export`. Read once at build time; loaded only on
   * public pages that render one of the extension's elements, never in the admin.
   */
  runtime?: string;
};

/** W-1086: the file contents EmVB read at build time for `css` and `runtime`. */
export type ExtensionAssets = {
  css?: string;
  runtime?: string;
};

/**
 * Serializable manifest sent to the admin through `editor/config` (no functions).
 * Live render/resolve functions stay in the process registry.
 */
export type ExtensionElementManifest = {
  type: string;
  name: string;
  label: string;
  group: "layout" | "content" | "form" | "dynamic";
  schema: ExtensionPropSchema;
  fields: readonly ExtensionField[];
  defaults: Record<string, unknown>;
  /** extensionApi 1.5: at most one entry; types as stored (`ext:<pkg>/<name>` or a built-in type). */
  slots?: readonly ExtensionSlotManifest[];
  /** extensionApi 1.5: stored types that may only be children of this element. */
  parts?: readonly string[];
};

export type ExtensionPanelManifest = {
  id: string;
  name: string;
  label: string;
  description?: string;
  source?: string;
};

export type ExtensionSourceManifest = {
  id: string;
  name: string;
  label: string;
  capabilities: readonly ExtensionSourceCapability[];
};

export type ExtensionManifest = {
  extensionApi: ExtensionApiVersion;
  id: string;
  label: string;
  elements: readonly ExtensionElementManifest[];
  panels: readonly ExtensionPanelManifest[];
  sources: readonly ExtensionSourceManifest[];
  /** W-1086: the checked class allowlist; absent when the extension declares none. */
  classes?: ExtensionClasses;
  /** W-1086: stylesheet and runtime text read at build time; absent when there are none. */
  assets?: ExtensionAssets;
};

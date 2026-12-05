/**
 * Validate and turn a live EmVBExtension into a manifest + kept live object (W-927).
 */

import { normalizeClasses } from "./classes.ts";
import { extensionIdIssue, extensionNameIssue, extensionType } from "./namespace.ts";
import { isAllowedExtensionFieldKind, schemaDefaults, validateExtensionProps } from "./schema.ts";
import type {
  EmVBExtension,
  ExtensionElement,
  ExtensionManifest,
  ExtensionPanel,
  ExtensionSource,
} from "./types.ts";
import { EXTENSION_API_VERSION } from "./types.ts";
import { KNOWN_ELEMENT_TYPES } from "../schema/layout.ts";

/** A slot name: a lowercase word, as an output node's `name` (see slots.ts). */
const SLOT_NAME = /^[a-z][a-z0-9-]{0,31}$/;
/** Longest `accepts` list and `parts` list per element. */
const MAX_ACCEPTS = 32;
const MAX_PARTS = 16;

const isBuiltinType = (type: string): boolean =>
  (KNOWN_ELEMENT_TYPES as readonly string[]).includes(type);

export type NormalizedExtension = {
  live: EmVBExtension;
  manifest: ExtensionManifest;
};

/**
 * W-1166: one element, panel or source the way JavaScript can write it (a label that isn't text,
 * a schema property that isn't an object): dropped, not thrown, so it can't stop `emvb()` setup.
 */
function orDropped<A, T>(normalize: (pkg: string, item: A) => T | undefined) {
  return (pkg: string, item: A): T | undefined => {
    try {
      return normalize(pkg, item);
    } catch {
      return undefined;
    }
  };
}

const MAX_ELEMENTS = 128;
const MAX_PANELS = 8;
const MAX_SOURCES = 8;

function normalizeElement(
  pkg: string,
  element: ExtensionElement,
): ExtensionManifest["elements"][number] | undefined {
  if (extensionNameIssue(element.name)) return undefined;
  const type = extensionType(pkg, element.name);
  if (!type) return undefined;
  if (typeof element.render !== "function") return undefined;
  if (element.schema.type !== "object") return undefined;
  const fields = (element.fields ?? [])
    .filter(
      (f) =>
        typeof f.key === "string" &&
        /^[a-zA-Z][a-zA-Z0-9_]{0,31}$/.test(f.key) &&
        isAllowedExtensionFieldKind(f.kind) &&
        typeof f.label === "string" &&
        f.label.length > 0 &&
        f.label.length <= 80,
    )
    .slice(0, 32);
  // W-1166: the schema compiles now, or the element is dropped (render validates props with it).
  validateExtensionProps(element.schema, {});
  const defaults = {
    ...schemaDefaults(element.schema),
    ...(typeof element.defaults === "function" ? element.defaults() : {}),
  };
  // extensionApi 1.5: one slot per element; the shape allows more later without a breaking change.
  if ((element.slots?.length ?? 0) > 1) return undefined;
  const slots = (element.slots ?? []).flatMap((slot) => {
    if (!SLOT_NAME.test(slot.name) || typeof slot.label !== "string") return [];
    const accepts = slot.accepts?.slice(0, MAX_ACCEPTS).flatMap((name) => {
      const stored = storedChildType(pkg, name);
      return stored ? [stored] : [];
    });
    return [
      {
        name: slot.name,
        label: slot.label.trim().slice(0, 80) || slot.name,
        ...(accepts ? { accepts } : {}),
      },
    ];
  });
  const parts = (element.parts ?? []).slice(0, MAX_PARTS).flatMap((name) => {
    const partType = typeof name === "string" ? storedChildType(pkg, name) : undefined;
    return partType && !isBuiltinType(partType) ? [partType] : [];
  });
  return {
    type,
    name: element.name,
    label: element.label.trim().slice(0, 80) || element.name,
    group: element.group ?? "content",
    schema: element.schema,
    fields,
    defaults,
    ...(slots.length > 0 ? { slots } : {}),
    ...(parts.length > 0 ? { parts } : {}),
  };
}

/**
 * extensionApi 1.5: the stored type of a child an `accepts` list names: a built-in type as it is,
 * or one of this extension's elements.
 */
function storedChildType(pkg: string, name: unknown): string | undefined {
  if (typeof name !== "string") return undefined;
  if ((KNOWN_ELEMENT_TYPES as readonly string[]).includes(name)) return name;
  return extensionNameIssue(name) ? undefined : extensionType(pkg, name);
}

function normalizePanel(
  pkg: string,
  panel: ExtensionPanel,
): ExtensionManifest["panels"][number] | undefined {
  if (extensionNameIssue(panel.name)) return undefined;
  return {
    id: `ext:${pkg}/${panel.name}`,
    name: panel.name,
    label: panel.label.trim().slice(0, 80) || panel.name,
    ...(panel.description ? { description: panel.description.slice(0, 500) } : {}),
    ...(panel.source && !extensionNameIssue(panel.source) ? { source: panel.source } : {}),
  };
}

function normalizeSource(
  pkg: string,
  source: ExtensionSource,
): ExtensionManifest["sources"][number] | undefined {
  if (extensionNameIssue(source.name)) return undefined;
  if (typeof source.resolve !== "function") return undefined;
  const capabilities = (source.capabilities ?? []).filter(
    (c): c is "text" | "url" | "image" => c === "text" || c === "url" || c === "image",
  );
  if (capabilities.length === 0) return undefined;
  return {
    id: `ext:${pkg}/${source.name}`,
    name: source.name,
    label: source.label.trim().slice(0, 80) || source.name,
    capabilities,
  };
}

/**
 * Accept a live extension or refuse it (returns undefined). Refused extensions
 * are skipped so a bad neighbour cannot take down the site's EmVB plugin.
 */
export function normalizeExtension(input: unknown): NormalizedExtension | undefined {
  if (!input || typeof input !== "object") return undefined;
  const ext = input as EmVBExtension;
  if (ext.extensionApi !== EXTENSION_API_VERSION) return undefined;
  if (extensionIdIssue(ext.id)) return undefined;

  const elementsIn = Array.isArray(ext.elements) ? ext.elements.slice(0, MAX_ELEMENTS) : [];
  const panelsIn = Array.isArray(ext.panels) ? ext.panels.slice(0, MAX_PANELS) : [];
  const sourcesIn = Array.isArray(ext.sources) ? ext.sources.slice(0, MAX_SOURCES) : [];

  const elements = elementsIn
    .map((el) => orDropped(normalizeElement)(ext.id, el))
    .filter((el): el is NonNullable<typeof el> => el !== undefined);
  const panels = panelsIn
    .map((p) => orDropped(normalizePanel)(ext.id, p))
    .filter((p): p is NonNullable<typeof p> => p !== undefined);
  const sources = sourcesIn
    .map((s) => orDropped(normalizeSource)(ext.id, s))
    .filter((s): s is NonNullable<typeof s> => s !== undefined);

  // Keep only live pieces that survived normalization (drop bad entries).
  const liveElements = elementsIn.filter((el) => elements.some((m) => m.name === el?.name));
  const livePanels = panelsIn.filter((p) => panels.some((m) => m.name === p?.name));
  const liveSources = sourcesIn.filter((s) => sources.some((m) => m.name === s?.name));

  // W-1086: additive keys. The class allowlist is checked here; `module`, `css` and `runtime` are
  // read by the integration at build time (see extension-build.ts), never at request time.
  const classes = normalizeClasses(ext.classes);
  const strings = Object.fromEntries(
    (["module", "css", "runtime"] as const)
      .filter((key) => typeof ext[key] === "string" && ext[key].length <= 2048)
      .map((key) => [key, ext[key]]),
  );

  const label = typeof ext.label === "string" ? ext.label.trim().slice(0, 80) : "";
  const live: EmVBExtension = {
    extensionApi: EXTENSION_API_VERSION,
    id: ext.id,
    ...(label ? { label } : {}),
    elements: liveElements,
    panels: livePanels,
    sources: liveSources,
    ...strings,
    ...(classes ? { classes } : {}),
  };

  return {
    live,
    manifest: {
      extensionApi: EXTENSION_API_VERSION,
      id: ext.id,
      label: typeof ext.label === "string" ? label : ext.id.trim().slice(0, 80),
      elements,
      panels,
      sources,
      ...(classes ? { classes } : {}),
    },
  };
}

/**
 * Process-wide live extension registry (W-927).
 *
 * EmDash JSON.stringifies `emvb()` options before calling `createPlugin`, so render
 * and resolve functions cannot travel in `options`. `emvb()` stores the live objects
 * here (on `globalThis`, so Vite SSR module duplication still sees them); createPlugin
 * and the renderer look them up by id.
 */

import { clearSlotRules, setSlotRules } from "./slot-rules.ts";
import { cleanExtensionAssets, normalizeClasses, type ExtensionVarRule } from "./classes.ts";
import { normalizeExtension } from "./normalize.ts";
import type { EmVBExtension, ExtensionAssets, ExtensionManifest } from "./types.ts";
import { cssScopeToken, scopeExtensionCss } from "../css/scope.ts";

const KEY = Symbol.for("emvb.extensions.v1");

type Store = {
  byId: Map<string, EmVBExtension>;
  manifests: ExtensionManifest[];
  /** W-1086: stylesheet and runtime text read at build time, by extension id. */
  assets?: Map<string, ExtensionAssets>;
  /**
   * extensionApi 1.5: each extension's scoped stylesheet, by extension id. The rewrite is stable, so
   * a page render, a canvas render and the HTML export reuse it. It is dropped whenever the
   * extension's assets are set again or the extensions are cleared.
   */
  scoped?: Map<string, string>;
  /** W-1086: each extension's class allowlist as a set, by extension id. */
  allow?: Map<string, ReadonlySet<string>>;
  /** extensionApi 1.5: what each extension's `extVars` may set, by extension id. */
  varRules?: Map<string, ExtensionVarRule>;
};

function store(): Store {
  const g = globalThis as typeof globalThis & { [KEY]?: Store };
  if (!g[KEY]) g[KEY] = { byId: new Map(), manifests: [] };
  return g[KEY];
}

function assetsMap(): Map<string, ExtensionAssets> {
  const s = store();
  s.assets ??= new Map();
  return s.assets;
}

function allowMap(): Map<string, ReadonlySet<string>> {
  const s = store();
  s.allow ??= new Map();
  return s.allow;
}

function varRuleMap(): Map<string, ExtensionVarRule> {
  const s = store();
  s.varRules ??= new Map();
  return s.varRules;
}
/** Keep (or clear) the class allowlist and the `extVars` rule of extension `id`. */
function rememberClasses(id: string, classes: ExtensionManifest["classes"]): void {
  if (classes) {
    allowMap().set(id, new Set(classes.allow));
    varRuleMap().set(id, { prefix: classes.prefix, vars: new Set(classes.vars ?? []) });
  } else {
    allowMap().delete(id);
    varRuleMap().delete(id);
  }
}
function rememberManifest(manifest: ExtensionManifest): void {
  const s = store();
  s.manifests = s.manifests.filter((m) => m.id !== manifest.id);
  s.manifests.push(manifest);
  rememberClasses(manifest.id, manifest.classes);
  setSlotRules(s.manifests.flatMap((m) => m.elements));
}

/** Register live extensions from `emvb({ extensions })`. Returns serializable manifests. */
export function rememberExtensions(input: unknown): ExtensionManifest[] {
  const list = Array.isArray(input) ? input : [];
  const manifests: ExtensionManifest[] = [];
  const s = store();
  for (const item of list) {
    const normalized = normalizeExtension(item);
    if (!normalized) continue;
    s.byId.set(normalized.live.id, normalized.live);
    // Replace an existing manifest for the same id (re-import / HMR).
    rememberManifest(normalized.manifest);
    manifests.push(normalized.manifest);
  }
  return manifests;
}

/**
 * W-1086: called by the server entry the integration generates (extension-build.ts). Each pair is
 * an extension module's namespace and the extension id it exports; the export whose
 * `extensionApi` and `id` match is registered, so render functions reach Workers and production
 * builds, where astro.config never runs.
 */
export function registerBundledExtensions(entries: readonly (readonly [unknown, string])[]): void {
  const found: unknown[] = [];
  for (const [namespace, id] of entries) {
    if (!namespace || typeof namespace !== "object") continue;
    const match = Object.values(namespace).find(
      (value) =>
        !!value &&
        typeof value === "object" &&
        (value as { extensionApi?: unknown }).extensionApi === 1 &&
        (value as { id?: unknown }).id === id,
    );
    if (match) found.push(match);
  }
  rememberExtensions(found);
}

/**
 * W-1086: keep the build-time stylesheet and runtime text of extension `id`. Text that fails the
 * checks in classes.ts is dropped.
 */
export function rememberExtensionAssets(id: string, assets: unknown): void {
  const clean = cleanExtensionAssets(assets);
  if (clean) assetsMap().set(id, clean);
  else assetsMap().delete(id);
  store().scoped?.delete(id);
}

/** W-1086: the build-time stylesheet and runtime text of extension `id`, if any. */
export function extensionAssets(id: string): ExtensionAssets | undefined {
  return store().assets?.get(id);
}

/**
 * W-1086: the stylesheets of extensions `ids` (each once, by id), as one sheet. Pages and theme
 * parts that render apart (`renderPage` with `separateExtensionCss`) collect the ids they used
 * and write this once per document.
 */
export function extensionStylesheets(ids: Iterable<string>): string {
  return [...new Set(ids)]
    .toSorted()
    .flatMap((id) => {
      const css = extensionAssets(id)?.css;
      const token = cssScopeToken(id);
      return css && token ? [`/* ${id} */\n${scopedStylesheet(id, css, token)}\n`] : [];
    })
    .join("");
}
/** extensionApi 1.5: the stylesheet scoped to the extension's wrapper, rewritten once per text. */
function scopedStylesheet(id: string, css: string, token: string): string {
  const cache = (store().scoped ??= new Map());
  const hit = cache.get(id);
  if (hit !== undefined) return hit;
  const scoped = scopeExtensionCss(css, token);
  cache.set(id, scoped);
  return scoped;
}

/** W-1086: the class allowlist of extension `id` (empty when it declares none). */
export function extensionClassAllowlist(id: string): ReadonlySet<string> | undefined {
  return store().allow?.get(id);
}
/** extensionApi 1.5: what extension `id`'s `extVars` may set (none without a class prefix). */
export function extensionVarRule(id: string): ExtensionVarRule | undefined {
  return store().varRules?.get(id);
}
/**
 * W-1175 (S17-01): true when `name` is a `data-` attribute under an installed extension's class
 * prefix (`data-uk-…` with UIkit): a kit runtime may read those anywhere on the page.
 */
export function isExtensionAttribute(name: string): boolean {
  for (const rule of store().varRules?.values() ?? []) {
    if (name.startsWith(`data-${rule.prefix}`)) return true;
  }
  return false;
}

/**
 * W-1086: the admin has manifests (from editor/config) but no live extension code. Remembering
 * them gives the editor canvas and the HTML export the class allowlists and assets.
 */
export function rememberExtensionManifests(input: readonly unknown[]): void {
  for (const item of input) {
    if (!item || typeof item !== "object") continue;
    const m = item as ExtensionManifest;
    if (m.extensionApi !== 1 || typeof m.id !== "string" || !Array.isArray(m.elements)) continue;
    const classes = normalizeClasses(m.classes);
    const { assets, ...rest } = m;
    rememberManifest({ ...rest, ...(classes ? { classes } : {}) });
    rememberExtensionAssets(m.id, assets);
  }
}

/** Manifests currently remembered (for editor/config), with their build-time assets. */
export function listedExtensionManifests(): ExtensionManifest[] {
  return store().manifests.map((m) => {
    const assets = extensionAssets(m.id);
    return assets ? Object.assign({}, m, { assets }) : m;
  });
}

/** Live extension by package id. */
export function liveExtension(id: string): EmVBExtension | undefined {
  return store().byId.get(id);
}

/** Live element by stored type `ext:pkg/name`. */
export function liveElement(type: string):
  | {
      extension: EmVBExtension;
      element: NonNullable<EmVBExtension["elements"]>[number];
      manifest: ExtensionManifest["elements"][number];
    }
  | undefined {
  const manifests = store().manifests;
  for (const manifest of manifests) {
    const elManifest = manifest.elements.find((e) => e.type === type);
    if (!elManifest) continue;
    const extension = store().byId.get(manifest.id);
    const element = extension?.elements?.find((e) => e.name === elManifest.name);
    if (!extension || !element) continue;
    return { extension, element, manifest: elManifest };
  }
  return undefined;
}

/**
 * The manifest of a stored element type, from the manifests remembered here. The admin has these
 * (from editor/config) without any live extension code, so slot rules read this, not `liveElement`.
 */
export function elementManifest(type: string): ExtensionManifest["elements"][number] | undefined {
  for (const manifest of store().manifests) {
    const found = manifest.elements.find((e) => e.type === type);
    if (found) return found;
  }
  return undefined;
}
/** Test helper: drop every registered extension. */
export function clearExtensions(): void {
  const s = store();
  s.byId.clear();
  s.manifests = [];
  s.scoped?.clear();
  clearSlotRules();
  s.assets?.clear();
  s.allow?.clear();
  s.varRules?.clear();
}

/** Rebuild manifests from options.extensions after createPlugin (ids only or full manifests). */
export function manifestsFromOptions(input: unknown): ExtensionManifest[] {
  if (!Array.isArray(input)) return listedExtensionManifests();
  // W-1086: the integration read `css` and `runtime` at build time and passed their text in the
  // serialized options; a Workers or production server has no files to read them from.
  for (const item of input) {
    if (!item || typeof item !== "object") continue;
    const { id, assets } = item as { id?: unknown; assets?: unknown };
    if (typeof id === "string" && assets !== undefined) rememberExtensionAssets(id, assets);
  }
  // W-1086: a Worker or production server has live code only for the extensions the generated
  // entry bundled (those that name their `module`). Every other extension still has its serialized
  // manifest, so merge by id: the live manifest wins, the serialized one fills the gaps.
  const live = new Map(listedExtensionManifests().map((m) => [m.id, m]));
  const out: ExtensionManifest[] = [];
  const seen = new Set<string>();
  for (const item of input) {
    if (!item || typeof item !== "object") continue;
    const m = item as ExtensionManifest;
    if (m.extensionApi !== 1 || typeof m.id !== "string" || !Array.isArray(m.elements)) continue;
    if (seen.has(m.id)) continue;
    seen.add(m.id);
    const own = live.get(m.id);
    if (own) {
      out.push(own);
      continue;
    }
    const { assets: _assets, ...rest } = m;
    const classes = normalizeClasses(m.classes);
    const manifest = { ...rest, ...(classes ? { classes } : {}) };
    if (classes) rememberClasses(m.id, classes);
    const assets = extensionAssets(m.id);
    out.push(assets ? { ...manifest, assets } : manifest);
  }
  for (const [id, manifest] of live) if (!seen.has(id)) out.push(manifest);
  return out;
}

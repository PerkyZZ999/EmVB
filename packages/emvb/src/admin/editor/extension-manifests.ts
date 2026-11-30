import { setSlotRules, type ExtensionManifest } from "../../core/index.ts";

/** Admin-side cache of manifests from editor/config (no render functions). */
let cache: readonly ExtensionManifest[] = [];

export function setAdminExtensionManifests(manifests: readonly ExtensionManifest[]): void {
  cache = manifests;
  // extensionApi 1.5: the drop rules for slots and parts come from the same manifests.
  setSlotRules(manifests.flatMap((m) => m.elements));
}

export function adminExtensionDefaults(type: string): Record<string, unknown> | undefined {
  for (const ext of cache) {
    const el = ext.elements.find((e) => e.type === type);
    if (el) return { ...el.defaults };
  }
  return undefined;
}

/** The manifest label of an extension element's type, or undefined for any other type. */
export function adminExtensionLabel(type: string): string | undefined {
  for (const ext of cache) {
    const el = ext.elements.find((e) => e.type === type);
    if (el) return el.label || el.name;
  }
  return undefined;
}
/** W-933: whether the site registered the extension for `type`, as the editor's manifests say. */
export const adminExtensionInstalled = (type: string): boolean =>
  cache.some((ext) => ext.elements.some((e) => e.type === type));

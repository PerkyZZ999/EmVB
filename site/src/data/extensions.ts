/// <reference types="astro/client" />
/** The Extension Registry (W-1106, D-075): registry/*.json, checked and read at build time. */
import {
  entrySlug,
  importName,
  registryEntry,
  type RegistryEntry,
} from "../../../scripts/registry.ts";

export type Listing = RegistryEntry & { slug: string; importName: string };

const files = import.meta.glob<unknown>("../../../registry/*.json", {
  eager: true,
  import: "default",
});

/** Every entry, official first, then by name. An invalid entry fails the site build. */
export const listings: Listing[] = Object.entries(files)
  .filter(([path]) => !path.endsWith("/schema.json"))
  .map(([path, json]) => {
    const parsed = registryEntry.safeParse(json);
    if (!parsed.success) throw new Error(`${path}: ${parsed.error.message}`);
    const slug = entrySlug(parsed.data);
    return Object.assign(parsed.data, { slug, importName: importName(slug) });
  })
  .toSorted(
    (a, b) =>
      Number(a.kind === "community") - Number(b.kind === "community") ||
      a.name.localeCompare(b.name),
  );

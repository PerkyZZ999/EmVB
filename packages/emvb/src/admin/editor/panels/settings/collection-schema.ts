import * as React from "react";
import { requestJson, type Fetcher } from "../../../api.ts";

export type SchemaField = {
  slug: string;
  type: string;
  label?: string | null;
  validation?: { options?: unknown; targetCollection?: unknown } | null;
  options?: { collection?: unknown } | null;
};

type CollectionSchema = { fields: SchemaField[]; urlPattern: string | null };

/** A collection's fields and URL pattern from EmDash's schema API; null when it can't be read. */
async function loadCollectionSchema(
  fetcher: Fetcher,
  collection: string,
): Promise<CollectionSchema | null> {
  try {
    const data = await requestJson<{
      item?: { fields?: SchemaField[]; urlPattern?: string | null };
    }>(
      fetcher,
      `/_emdash/api/schema/collections/${encodeURIComponent(collection)}?includeFields=true`,
    );
    return { fields: data.item?.fields ?? [], urlPattern: data.item?.urlPattern ?? null };
  } catch {
    return null;
  }
}

/**
 * The Loop's collection schema (W-1090, W-1148). Keyed by collection, so a changed Collection
 * never shows the previous one's fields; null without a collection, while loading or on failure.
 */
export function useCollectionSchema(
  fetcher: Fetcher,
  collection: string | undefined,
): CollectionSchema | null {
  const [loaded, setLoaded] = React.useState<{
    collection: string;
    schema: CollectionSchema | null;
  } | null>(null);
  React.useEffect(() => {
    if (!collection) return;
    let cancelled = false;
    void loadCollectionSchema(fetcher, collection).then((schema) => {
      if (!cancelled) setLoaded({ collection, schema });
    });
    return () => {
      cancelled = true;
    };
  }, [fetcher, collection]);
  return collection && loaded?.collection === collection ? loaded.schema : null;
}

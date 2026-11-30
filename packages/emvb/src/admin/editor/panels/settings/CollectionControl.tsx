import * as React from "react";
import type { FieldDescriptor, LayoutNode } from "../../../../core/index.ts";
import { PLUGIN_ID } from "../../../../constants.ts";
import { requestJson, type Fetcher } from "../../../api.ts";
import { editorText } from "../../editor-language.ts";
import { PickOrType } from "./PickOrType.tsx";

type Collection = { slug: string; label: string };

/**
 * The site's visible collections a Loop may list: EmDash's schema list, narrowed to the host's
 * `loopCollections` allowlist (from editor/config) when it has one. Null when it can't be read.
 */
async function loadCollections(fetcher: Fetcher): Promise<Collection[] | null> {
  try {
    const [list, config] = await Promise.all([
      requestJson<{ items?: { slug: string; label?: string; hidden?: boolean }[] }>(
        fetcher,
        "/_emdash/api/schema/collections",
      ),
      requestJson<{ loopCollections?: unknown }>(
        fetcher,
        `/_emdash/api/plugins/${PLUGIN_ID}/editor/config`,
      ).catch(() => ({ loopCollections: undefined })),
    ]);
    const allowed = Array.isArray(config.loopCollections) ? config.loopCollections : undefined;
    return (list.items ?? [])
      .filter((c) => !c.hidden && (!allowed || allowed.includes(c.slug)))
      .map((c) => ({ slug: c.slug, label: c.label?.trim() || c.slug }));
  } catch {
    return null;
  }
}

/**
 * W-1138: a Loop's or Data table's Collection, picked from the site's collections. The slug box
 * stays below the list, so a collection that isn't listed can still be typed; a value not in the
 * list stays chosen. When the list can't be read or is empty, it is the plain text field.
 */
export function CollectionControl({
  field,
  node,
  fetcher,
  onChange,
}: {
  field: FieldDescriptor;
  node: LayoutNode;
  fetcher: Fetcher;
  onChange: (node: LayoutNode) => void;
}) {
  const [collections, setCollections] = React.useState<Collection[] | null>(null);
  React.useEffect(() => {
    let cancelled = false;
    void loadCollections(fetcher).then((next) => {
      if (!cancelled) setCollections(next);
    });
    return () => {
      cancelled = true;
    };
  }, [fetcher]);

  return (
    <PickOrType
      field={field}
      node={node}
      options={collections?.map((c) => ({ value: c.slug, label: c.label })) ?? null}
      emptyLabel={editorText("No collection")}
      notListed={(value) => editorText("{value} (not in the list)", { value })}
      typedLabel={editorText("{label} slug", { label: field.label })}
      marker="collection-picker"
      onChange={onChange}
    />
  );
}

import { Select } from "@cloudflare/kumo";
import * as React from "react";
import type { FieldDescriptor, LayoutNode } from "../../../../core/index.ts";
import { PLUGIN_ID } from "../../../../constants.ts";
import { requestJson, type Fetcher } from "../../../api.ts";
import { FIELD } from "../../../ui.ts";
import { DraftTextField } from "./DraftTextField.tsx";
import { propsOf, withProp } from "./node-props.ts";

const NONE = "__none__";
const CURRENT = "__current__";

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

  const listed = collections !== null && collections.length > 0;
  const raw = propsOf(node)[field.key];
  const value = typeof raw === "string" ? raw : "";
  const known = listed && collections.some((c) => c.slug === value);
  const labelOf = (current: string) => {
    if (current === NONE) return "No collection";
    if (current === CURRENT) return `${value} (not in the list)`;
    return collections?.find((c) => c.slug === current)?.label ?? current;
  };
  // One tree in both states, so the slug box stays the same element when the list arrives (W-1094).
  return (
    <div className="emvb-field-group" data-emvb-collection-picker={listed ? "list" : "manual"}>
      {listed && (
        <Select
          label={field.label}
          className={FIELD}
          value={value === "" ? NONE : known ? value : CURRENT}
          renderValue={(current: unknown) => labelOf(String(current))}
          onValueChange={(next) => {
            if (!next || next === CURRENT) return;
            onChange(withProp(node, field.key, next === NONE ? undefined : String(next)));
          }}
        >
          <Select.Option value={NONE}>
            <span data-emvb-option={NONE}>{labelOf(NONE)}</span>
          </Select.Option>
          {!known && value ? (
            <Select.Option value={CURRENT}>
              <span data-emvb-option={CURRENT}>{labelOf(CURRENT)}</span>
            </Select.Option>
          ) : null}
          {collections?.map((c) => (
            <Select.Option key={c.slug} value={c.slug}>
              <span data-emvb-option={c.slug}>{c.label}</span>
            </Select.Option>
          ))}
        </Select>
      )}
      <DraftTextField
        field={listed ? { ...field, label: `${field.label} slug` } : field}
        node={node}
        onChange={onChange}
      />
    </div>
  );
}

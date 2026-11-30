import { Button, Input, Select } from "@cloudflare/kumo";
import * as React from "react";
import {
  LOOP_FILTER,
  LOOP_PERMALINK,
  type FieldDescriptor,
  type LayoutNode,
} from "../../../../core/index.ts";
import { requestJson, type Fetcher } from "../../../api.ts";
import { titleOf, type ContentItem } from "../../../content-item.ts";
import { FIELD } from "../../../ui.ts";
import { editorText } from "../../editor-language.ts";
import { DraftTextField } from "./DraftTextField.tsx";
import { useCollectionSchema, type SchemaField } from "./collection-schema.ts";
import { propsOf, withProp } from "./node-props.ts";
import { PickOrType, type PickOption } from "./PickOrType.tsx";

type Props = {
  field: FieldDescriptor;
  node: LayoutNode;
  collection: string | undefined;
  fetcher: Fetcher;
  onChange: (node: LayoutNode) => void;
};

const labelOf = (f: SchemaField) => f.label?.trim() || f.slug;

/** Post excerpt prints string values only (theme-posts.ts), so plain text fields are offered. */
const excerptOptions = (fields: readonly SchemaField[]): PickOption[] =>
  fields
    .filter((f) => f.type === "string" || f.type === "text")
    .map((f) => ({ value: f.slug, label: labelOf(f) }));

/** W-1148: the Loop's Excerpt field, picked from the collection's text fields, or typed. */
export function ExcerptFieldControl({ field, node, collection, fetcher, onChange }: Props) {
  const schema = useCollectionSchema(fetcher, collection);
  return (
    <PickOrType
      field={field}
      node={node}
      options={schema ? excerptOptions(schema.fields) : null}
      emptyLabel={editorText("Excerpt (default)")}
      notListed={(value) => `${value} (not a text field here)`}
      typedLabel={editorText("Excerpt field name")}
      marker="excerpt-picker"
      onChange={onChange}
    />
  );
}

/**
 * The collection's own URL pattern, when a Loop may store it: a site path with {slug} or {id}
 * and no other placeholder (LOOP_PERMALINK), the only ones loopPermalink() fills in.
 */
export function permalinkOptions(urlPattern: string | null): PickOption[] {
  if (!urlPattern || !LOOP_PERMALINK.test(urlPattern)) return [];
  return [{ value: urlPattern, label: `${urlPattern} (the collection's URL pattern)` }];
}

/** W-1148: the Loop's Link pattern, picked from the collection's URL pattern, or typed. */
export function PermalinkControl({ field, node, collection, fetcher, onChange }: Props) {
  const schema = useCollectionSchema(fetcher, collection);
  return (
    <PickOrType
      field={field}
      node={node}
      options={schema ? permalinkOptions(schema.urlPattern) : null}
      emptyLabel={`Default (/${collection ?? "collection"}/{slug})`}
      notListed={(value) => value}
      typedLabel={editorText("Custom link pattern")}
      marker="permalink-picker"
      onChange={onChange}
    />
  );
}

/** Fields a `field=value` filter can compare as stored text. */
const FILTERABLE = new Set([
  "string",
  "text",
  "slug",
  "url",
  "number",
  "integer",
  "select",
  "boolean",
  "reference",
]);

/** The values a filter field is known to take, or null when it is typed. */
export function knownValues(f: SchemaField): PickOption[] | null {
  if (f.type === "boolean") {
    // Stored as 1 or 0; EmDash compares filter values as text.
    return [
      { value: "1", label: editorText("Yes") },
      { value: "0", label: editorText("No") },
    ];
  }
  if (f.type === "select") {
    const options = Array.isArray(f.validation?.options) ? f.validation.options : [];
    const values = options.filter((o): o is string => typeof o === "string" && o !== "");
    return values.length > 0 ? values.map((value) => ({ value, label: value })) : null;
  }
  return null;
}

/** A reference field's target collection (EmDash 1.6 `targetCollection`, older `collection`). */
export function referenceTarget(f: SchemaField): string | null {
  if (f.type !== "reference") return null;
  const target = f.validation?.targetCollection ?? f.options?.collection;
  return typeof target === "string" && target ? target : null;
}

/** Appends one pair to a `field=value; …` filter (parseLoopFilter reads it). */
export const addFilterPair = (filter: string, field: string, value: string) =>
  [filter.trim(), `${field}=${value}`].filter(Boolean).join("; ");

function useReferenceEntries(fetcher: Fetcher, target: string | null): PickOption[] | null {
  const [loaded, setLoaded] = React.useState<{ target: string; options: PickOption[] } | null>(
    null,
  );
  React.useEffect(() => {
    if (!target) return;
    let cancelled = false;
    // shortcut: the first 50 entries only; type any other id in the value box.
    requestJson<{ items?: ContentItem[] }>(
      fetcher,
      `/_emdash/api/content/${encodeURIComponent(target)}?limit=50`,
    ).then(
      (body) => {
        if (cancelled) return;
        const options = (body.items ?? []).map((item) => ({
          value: item.id,
          label: titleOf(item, item.slug || item.id),
        }));
        setLoaded({ target, options });
      },
      () => {
        if (!cancelled) setLoaded({ target, options: [] });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [fetcher, target]);
  return target && loaded?.target === target && loaded.options.length > 0 ? loaded.options : null;
}

const NO_FIELD = "__none__";

/**
 * W-1148: the Loop's "Only entries where" text stays as it is; below it, a field from the
 * collection's schema and one of its known values (select, yes/no, referenced entries) or a typed
 * value add one `field=value` pair to it.
 */
export function LoopFilterControl({ field, node, collection, fetcher, onChange }: Props) {
  const schema = useCollectionSchema(fetcher, collection);
  const fields = (schema?.fields ?? []).filter((f) => FILTERABLE.has(f.type));
  const [picked, setPicked] = React.useState("");
  const [value, setValue] = React.useState("");
  const chosen = fields.find((f) => f.slug === picked);
  const references = useReferenceEntries(fetcher, chosen ? referenceTarget(chosen) : null);
  const values = chosen ? (knownValues(chosen) ?? references) : null;
  const raw = propsOf(node)[field.key];
  const filter = typeof raw === "string" ? raw : "";
  const pickField = (next: string) => {
    setPicked(next === NO_FIELD ? "" : next);
    setValue("");
  };
  const pair = chosen && value.trim() ? addFilterPair(filter, chosen.slug, value.trim()) : null;
  // The layout schema refuses a filter outside LOOP_FILTER, so such a pair is never added.
  const valid = pair !== null && LOOP_FILTER.test(pair);
  const add = () => {
    if (!valid || pair === null) return;
    onChange(withProp(node, field.key, pair));
    setValue("");
  };
  return (
    <div
      className="emvb-field-group"
      data-emvb-filter-picker={fields.length > 0 ? "list" : "manual"}
    >
      <DraftTextField field={field} node={node} onChange={onChange} />
      {fields.length > 0 && (
        <fieldset className="emvb-field-group" data-emvb-filter-add="">
          <legend className="emvb-field-label">{editorText("Add a condition")}</legend>
          <Select
            label={editorText("Filter field")}
            className={FIELD}
            value={picked || NO_FIELD}
            renderValue={(current: unknown) =>
              current === NO_FIELD
                ? editorText("Choose a field")
                : labelOf(
                    fields.find((f) => f.slug === current) ?? { slug: String(current), type: "" },
                  )
            }
            onValueChange={(next) => pickField(String(next ?? NO_FIELD))}
          >
            <Select.Option value={NO_FIELD}>{editorText("Choose a field")}</Select.Option>
            {fields.map((f) => (
              <Select.Option key={f.slug} value={f.slug}>
                <span data-emvb-option={f.slug}>{labelOf(f)}</span>
              </Select.Option>
            ))}
          </Select>
          {chosen && values ? (
            <Select
              label={editorText("Filter value")}
              className={FIELD}
              value={value || NO_FIELD}
              renderValue={(current: unknown) =>
                current === NO_FIELD
                  ? editorText("Choose a value")
                  : (values.find((v) => v.value === current)?.label ?? String(current))
              }
              onValueChange={(next) => setValue(next && next !== NO_FIELD ? String(next) : "")}
            >
              <Select.Option value={NO_FIELD}>{editorText("Choose a value")}</Select.Option>
              {values.map((v) => (
                <Select.Option key={v.value} value={v.value}>
                  <span data-emvb-option={v.value}>{v.label}</span>
                </Select.Option>
              ))}
            </Select>
          ) : chosen ? (
            <Input
              label={editorText("Filter value")}
              data-emvb-filter-value=""
              className={FIELD}
              value={value}
              onChange={(event) => setValue(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  add();
                }
              }}
            />
          ) : null}
          {pair !== null && !valid && (
            <p className="emvb-helper" data-emvb-filter-add-hint="">
              {editorText("A value can't hold ; = < or >, or start or end with a space.")}
            </p>
          )}
          <Button
            type="button"
            variant="secondary"
            size="sm"
            data-emvb-filter-add-button=""
            disabled={!valid}
            onClick={add}
          >
            {editorText("Add condition")}
          </Button>
        </fieldset>
      )}
    </div>
  );
}

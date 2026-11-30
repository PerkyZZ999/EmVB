import { Select } from "@cloudflare/kumo";
import { editorText } from "../../editor-language.ts";
import { imageFieldsOf, type FieldDescriptor, type LayoutNode } from "../../../../core/index.ts";
import type { Fetcher } from "../../../api.ts";
import { FIELD } from "../../../ui.ts";
import { useCollectionSchema } from "./collection-schema.ts";
import { DraftTextField } from "./DraftTextField.tsx";
import { propsOf, withProp } from "./node-props.ts";

const AUTO = "__auto__";
const CURRENT = "__current__";

/**
 * W-1090 (#32): a collection Loop's Image field, picked from the collection's image fields.
 * Unset is Automatic: `featured_image`, else the collection's first image field, as published
 * pages read it. A name not in the list (typed before, or a field since removed) stays chosen.
 * Without a collection, or when the schema can't be read, it is the plain text field.
 */
export function ImageFieldControl({
  field,
  node,
  collection,
  fetcher,
  onChange,
}: {
  field: FieldDescriptor;
  node: LayoutNode;
  collection: string | undefined;
  fetcher: Fetcher;
  onChange: (node: LayoutNode) => void;
}) {
  const schema = useCollectionSchema(fetcher, collection);
  const fields = schema ? imageFieldsOf(schema.fields) : null;
  if (!collection || !fields || fields.length === 0) {
    return <DraftTextField field={field} node={node} onChange={onChange} />;
  }

  const raw = propsOf(node)[field.key];
  const value = typeof raw === "string" ? raw : "";
  const known = fields.some((f) => f.slug === value);
  const automatic = editorText("Automatic ({name})", { name: fields[0]?.label ?? "" });
  const labelOf = (current: string) => {
    if (current === AUTO) return automatic;
    if (current === CURRENT) return editorText("{name} (not an image field here)", { name: value });
    return fields.find((f) => f.slug === current)?.label ?? current;
  };
  return (
    <div data-emvb-field={field.key} data-emvb-image-field="list">
      <Select
        label={field.label}
        className={FIELD}
        value={value === "" ? AUTO : known ? value : CURRENT}
        renderValue={(current: unknown) => labelOf(String(current))}
        onValueChange={(next) => {
          if (!next || next === CURRENT) return;
          onChange(withProp(node, field.key, next === AUTO ? undefined : String(next)));
        }}
      >
        <Select.Option value={AUTO}>{automatic}</Select.Option>
        {!known && value ? <Select.Option value={CURRENT}>{labelOf(CURRENT)}</Select.Option> : null}
        {fields.map((f) => (
          <Select.Option key={f.slug} value={f.slug}>
            {f.label}
          </Select.Option>
        ))}
      </Select>
      <p className="emvb-helper">
        {editorText(
          "The image Post image shows. Automatic uses the featured image, or else the collection's first image field.",
        )}
      </p>
    </div>
  );
}

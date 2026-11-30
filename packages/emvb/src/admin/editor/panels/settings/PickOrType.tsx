import { Select } from "@cloudflare/kumo";
import type { FieldDescriptor, LayoutNode } from "../../../../core/index.ts";
import { FIELD } from "../../../ui.ts";
import { DraftTextField } from "./DraftTextField.tsx";
import { propsOf, withProp } from "./node-props.ts";

const NONE = "__none__";
const CURRENT = "__current__";

export type PickOption = { value: string; label: string };

/**
 * W-1138, W-1148: a text setting picked from a list, with the text box kept below it for any
 * other value. A value not in the list stays chosen. Without options it is the plain text box,
 * in the same tree, so the box stays the same element when the list arrives (W-1094).
 */
export function PickOrType({
  field,
  node,
  options,
  emptyLabel,
  notListed,
  typedLabel,
  marker,
  onChange,
}: {
  field: FieldDescriptor;
  node: LayoutNode;
  /** Null while loading or when the list can't be read. */
  options: readonly PickOption[] | null;
  /** The list's label for an empty value. */
  emptyLabel: string;
  /** The list's label for a value it doesn't hold. */
  notListed: (value: string) => string;
  /** The text box's label while the list shows. */
  typedLabel: string;
  /** `data-emvb-<marker>` holds "list" or "manual". */
  marker: string;
  onChange: (node: LayoutNode) => void;
}) {
  const listed = options !== null && options.length > 0;
  const raw = propsOf(node)[field.key];
  const value = typeof raw === "string" ? raw : "";
  const known = listed && options.some((o) => o.value === value);
  const labelOf = (current: string) => {
    if (current === NONE) return emptyLabel;
    if (current === CURRENT) return notListed(value);
    return options?.find((o) => o.value === current)?.label ?? current;
  };
  return (
    <div className="emvb-field-group" {...{ [`data-emvb-${marker}`]: listed ? "list" : "manual" }}>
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
          {options?.map((o) => (
            <Select.Option key={o.value} value={o.value}>
              <span data-emvb-option={o.value}>{o.label}</span>
            </Select.Option>
          ))}
        </Select>
      )}
      <DraftTextField
        field={listed ? { ...field, label: typedLabel } : field}
        node={node}
        onChange={onChange}
      />
    </div>
  );
}

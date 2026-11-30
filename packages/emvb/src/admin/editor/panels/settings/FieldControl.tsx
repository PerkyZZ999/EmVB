import * as React from "react";
import { Select } from "@cloudflare/kumo";
import { editorField, editorText } from "../../editor-language.ts";
import type { FieldDescriptor, LayoutNode } from "../../../../core/index.ts";
import type { Fetcher } from "../../../api.ts";
import { FIELD } from "../../../ui.ts";
import { DraftTextField } from "./DraftTextField.tsx";
import { CollectionControl } from "./CollectionControl.tsx";
import { FieldBindControl } from "./FieldBindControl.tsx";
import { FormBindControl } from "./FormBindControl.tsx";
import { HintedSwitch } from "./HintedSwitch.tsx";
import { RequiredFieldsNotice } from "./RequiredFieldsNotice.tsx";
import { LoopItemBindControl } from "./LoopItemBindControl.tsx";
import { IconPicker } from "./IconPicker.tsx";
import { ImageFieldControl } from "./ImageFieldControl.tsx";
import { ExcerptFieldControl, LoopFilterControl, PermalinkControl } from "./LoopFieldPickers.tsx";
import { ImageSourcesField } from "./ImageSourcesField.tsx";
import { MediaPicker } from "./MediaPicker.tsx";
import { propsOf, withProp } from "./node-props.ts";
import { TextMarksControl } from "./TextMarksControl.tsx";

const LOOP_PICKERS = new Set(["excerptField", "permalink", "filter"]);

/** Content-tab control driven by a FieldDescriptor (W-021 / W-024). */
export function FieldControl({
  field: source,
  node,
  onChange,
  fetcher,
  parentFormId,
  device = "desktop",
  duplicateName = false,
}: {
  field: FieldDescriptor;
  node: LayoutNode;
  /** The canvas device: a field with `devices` edits that device's value (W-139). */
  device?: "desktop" | "tablet" | "mobile";
  onChange: (node: LayoutNode) => void;
  /** Required for media library / upload fields (W-024). */
  fetcher?: Fetcher;
  /** Enclosing form's formId for field pickers (W-036). */
  parentFormId?: string;
  /** Another control in the same form uses this field name (W-194). */
  duplicateName?: boolean;
}) {
  const field = editorField(source);
  const props = propsOf(node);
  const raw = props[field.key];

  if (field.key === "formId" && fetcher) {
    return (
      <React.Fragment key={field.key}>
        <FormBindControl
          value={typeof raw === "string" ? raw : ""}
          fetcher={fetcher}
          onChange={(formId) => onChange(withProp(node, "formId", formId))}
        />
        <RequiredFieldsNotice node={node} fetcher={fetcher} />
      </React.Fragment>
    );
  }

  if (
    field.key === "collection" &&
    (node.type === "loop" || node.type === "data-table") &&
    fetcher
  ) {
    // W-1138: picked from the site's collections, or typed.
    return (
      <CollectionControl
        key={field.key}
        field={field}
        node={node}
        fetcher={fetcher}
        onChange={onChange}
      />
    );
  }

  if (field.key === "imageField" && node.type === "loop" && fetcher) {
    // W-1090 (#32): picked from the collection's image fields.
    return (
      <ImageFieldControl
        key={field.key}
        field={field}
        node={node}
        collection={typeof props["collection"] === "string" ? props["collection"] : undefined}
        fetcher={fetcher}
        onChange={onChange}
      />
    );
  }

  if (node.type === "loop" && fetcher && LOOP_PICKERS.has(field.key)) {
    // W-1148: picked from the collection's schema, or typed.
    const picker = {
      field,
      node,
      collection: typeof props["collection"] === "string" ? props["collection"] : undefined,
      fetcher,
      onChange,
    };
    if (field.key === "filter") return <LoopFilterControl key={field.key} {...picker} />;
    if (field.key === "permalink") return <PermalinkControl key={field.key} {...picker} />;
    return <ExcerptFieldControl key={field.key} {...picker} />;
  }

  if (field.key === "partId" && node.type === "loop" && fetcher) {
    return (
      <LoopItemBindControl
        key={field.key}
        value={typeof raw === "string" ? raw : ""}
        fetcher={fetcher}
        onChange={(partId) => onChange(withProp(node, "partId", partId || undefined))}
      />
    );
  }

  if (field.key === "partId" && node.type === "part-ref" && fetcher) {
    return (
      <LoopItemBindControl
        key={field.key}
        value={typeof raw === "string" ? raw : ""}
        fetcher={fetcher}
        partType="section"
        label={editorText("Section part")}
        emptyLabel={editorText("Inline section")}
        marker="section"
        onChange={(partId) => onChange(withProp(node, "partId", partId || undefined))}
      />
    );
  }

  if (field.key === "panelPartId" && node.type === "menu-item" && fetcher) {
    // W-1069: a mega menu item's panel is a Section theme part.
    return (
      <LoopItemBindControl
        key={field.key}
        value={typeof raw === "string" ? raw : ""}
        fetcher={fetcher}
        partType="section"
        label={editorText("Mega panel")}
        emptyLabel={editorText("No mega panel")}
        marker="mega-panel"
        partName={editorText("Section")}
        helper={editorText(
          "Optional published Section theme part. Its layout fills this item's panel in place of the items under it.",
        )}
        onChange={(partId) => onChange(withProp(node, "panelPartId", partId || undefined))}
      />
    );
  }

  if (field.key === "field" && fetcher) {
    return (
      <React.Fragment key={field.key}>
        <FieldBindControl
          key={field.key}
          value={typeof raw === "string" ? raw : ""}
          formId={parentFormId}
          fetcher={fetcher}
          onChange={(name, label) => {
            const next = withProp(node, "field", name);
            onChange(label ? withProp(next, "label", label) : next);
          }}
        />
        {duplicateName && (
          <p className="emvb-inline-error" role="alert" data-emvb-duplicate-field>
            {editorText(
              "Another field in this form uses this name, so only one value is submitted. Give each field its own name.",
            )}
          </p>
        )}
      </React.Fragment>
    );
  }

  if (field.kind === "icon") {
    return (
      <IconPicker
        key={field.key}
        node={node}
        fetcher={fetcher}
        onChange={onChange}
        optional={field.optional === true}
      />
    );
  }

  if (field.kind === "marks") {
    return <TextMarksControl key={field.key} node={node} onChange={onChange} />;
  }

  if (field.kind === "image-sources") {
    return <ImageSourcesField key={field.key} node={node} onChange={onChange} />;
  }

  if (field.kind === "media") {
    if (!fetcher) {
      return (
        <p key={field.key} className="emvb-helper" data-emvb-field={field.key}>
          {editorText("Media library needs a signed-in session.")}
        </p>
      );
    }
    return (
      <MediaPicker
        key={field.key}
        node={node}
        fetcher={fetcher}
        onChange={onChange}
        editable={node.type === "image"}
      />
    );
  }

  if (field.kind === "boolean") {
    return (
      <HintedSwitch
        label={field.label}
        checked={Boolean(raw)}
        onCheckedChange={(checked) => onChange(withProp(node, field.key, checked || undefined))}
        hint={hintOf(SWITCH_HINTS[`${node.type}.${field.key}`])}
        data={{ "data-emvb-field": field.key }}
        hintData={{ "data-emvb-field-hint": "" }}
      />
    );
  }

  if (field.kind === "select" && field.options && field.devices) {
    return (
      <DeviceSelectField
        field={field}
        devices={field.devices}
        node={node}
        device={device}
        onChange={onChange}
      />
    );
  }

  if (field.kind === "select" && field.options) {
    const value = raw ?? field.options[0]?.value ?? "";
    return (
      <div data-emvb-field={field.key}>
        <Select
          label={field.label}
          className={FIELD}
          value={String(value)}
          onValueChange={(next) => {
            const option = field.options?.find((o) => String(o.value) === String(next));
            onChange(withProp(node, field.key, option ? option.value : next));
          }}
          renderValue={(current: unknown) =>
            field.options?.find((o) => String(o.value) === String(current))?.label ??
            String(current)
          }
        >
          {field.options.map((option) => (
            <Select.Option key={String(option.value)} value={String(option.value)}>
              {option.label}
            </Select.Option>
          ))}
        </Select>
      </div>
    );
  }

  return <DraftTextField field={field} node={node} onChange={onChange} />;
}

const hintOf = (hint: string | undefined) => (hint ? editorText(hint) : undefined);

/** UX-042, UX-043: switches whose label alone doesn't say when to turn them on. */
const SWITCH_HINTS: Readonly<Record<string, string>> = {
  "image.decorative": "For images that add nothing to the text. Screen readers skip them.",
  "image.priority": "For the first large image on the page. Others load as they scroll into view.",
  "post-image.decorative": "For images that add nothing to the text. Screen readers skip them.",
  "icon.decorative": "For icons that repeat nearby text. Screen readers skip them.",
  "svg.decorative": "For graphics that add nothing to the text. Screen readers skip them.",
  "menu-item.wide": "The dropdown spans the width of the menu.",
};

/**
 * A select with tablet and mobile values (W-139): on Desktop it edits the field and lists the
 * device values under it; on Tablet or Mobile it edits that device's value, where the first
 * option follows the next wider device.
 */
function DeviceSelectField({
  field,
  devices,
  node,
  device,
  onChange,
}: {
  field: FieldDescriptor;
  devices: { tablet: string; mobile: string };
  node: LayoutNode;
  device: "desktop" | "tablet" | "mobile";
  onChange: (node: LayoutNode) => void;
}) {
  const props = propsOf(node);
  const options = field.options ?? [];
  const labelOf = (value: unknown) =>
    options.find((o) => String(o.value) === String(value))?.label ?? String(value);
  const desktop = props[field.key] ?? options[0]?.value;
  const tablet = props[devices.tablet];
  const mobile = props[devices.mobile];
  if (device === "desktop") {
    const notes = [
      tablet !== undefined ? editorText("Tablet {value}", { value: labelOf(tablet) }) : null,
      mobile !== undefined ? editorText("Mobile {value}", { value: labelOf(mobile) }) : null,
    ].filter((note): note is string => note !== null);
    return (
      <div data-emvb-field={field.key}>
        <Select
          label={field.label}
          className={FIELD}
          value={String(desktop ?? "")}
          onValueChange={(next) => {
            const option = options.find((o) => String(o.value) === String(next));
            onChange(withProp(node, field.key, option ? option.value : next));
          }}
          renderValue={(current: unknown) => labelOf(current)}
        >
          {options.map((option) => (
            <Select.Option key={String(option.value)} value={String(option.value)}>
              {option.label}
            </Select.Option>
          ))}
        </Select>
        {notes.length > 0 && (
          <p className="emvb-helper" data-emvb-device-values={field.key}>
            {editorText("{values}. Switch the canvas to Tablet or Mobile to change them.", {
              values: notes.join(" · "),
            })}
          </p>
        )}
      </div>
    );
  }
  const key = devices[device];
  const own = props[key];
  const wider = device === "mobile" && tablet !== undefined ? tablet : desktop;
  const SAME = "same";
  const sameLabel = editorText(
    device === "mobile" && tablet !== undefined
      ? "Same as tablet ({value})"
      : "Same as desktop ({value})",
    { value: labelOf(wider) },
  );
  return (
    <div data-emvb-field={key}>
      <Select
        label={editorText(device === "tablet" ? "{label} on tablet" : "{label} on mobile", {
          label: field.label,
        })}
        className={FIELD}
        value={own === undefined ? SAME : String(own)}
        onValueChange={(next) => {
          if (next === SAME) {
            onChange(withProp(node, key, undefined));
            return;
          }
          const option = options.find((o) => String(o.value) === String(next));
          onChange(withProp(node, key, option ? option.value : next));
        }}
        renderValue={(current: unknown) => (current === SAME ? sameLabel : labelOf(current))}
      >
        <Select.Option value={SAME}>{sameLabel}</Select.Option>
        {options.map((option) => (
          <Select.Option key={String(option.value)} value={String(option.value)}>
            {option.label}
          </Select.Option>
        ))}
      </Select>
    </div>
  );
}

/** Field kinds the panel implements — coverage tests assert this stays complete. */
export const IMPLEMENTED_FIELD_KINDS = [
  "text",
  "textarea",
  "number",
  "int",
  "decimal",
  "select",
  "boolean",
  "href",
  "media",
  "icon",
  "list-items",
  "image-sources",
  "marks",
] as const;

import { Input, Select } from "@cloudflare/kumo";
import * as React from "react";
import { editorText } from "../../editor-language.ts";
import type { Fetcher } from "../../../api.ts";
import {
  loadFormsCapability,
  type FormListItem,
  type FormsCapability,
} from "../../../forms-api.ts";
import { FIELD } from "../../../ui.ts";
import { useAdminLinks } from "../../host.ts";

const MANUAL = "__manual__";

/** W-326: a paused form is marked, since the page then shows it isn't accepting responses. */
const formLabel = (form: FormListItem) =>
  form.paused ? editorText("{name} (paused)", { name: form.name }) : form.name;

/**
 * Form id binder (W-036 / D-015): pick from forms/list (Forms 0.2.12+ lets Editors read it, W-1139); a refused list falls back to typing the id.
 */
export function FormBindControl({
  value,
  fetcher,
  onChange,
}: {
  value: string;
  fetcher: Fetcher;
  onChange: (formId: string) => void;
}) {
  const [capability, setCapability] = React.useState<FormsCapability | null>(null);
  const adminLinks = useAdminLinks();

  React.useEffect(() => {
    let cancelled = false;
    void loadFormsCapability(fetcher).then((next) => {
      if (!cancelled) setCapability(next);
    });
    return () => {
      cancelled = true;
    };
  }, [fetcher]);

  if (capability?.status === "missing") {
    return (
      <p className="emvb-helper" data-emvb-forms-missing="">
        {editorText(
          "The forms plugin is not installed. Form elements are unavailable until it is added to the site.",
        )}
      </p>
    );
  }

  // W-1094: one tree for both states, so the Form id input stays the same element when the forms
  // list arrives. Swapping trees remounted it, so a person typing there lost focus and the next
  // Delete or Backspace reached the editor, which offered to delete the selected Form.
  const listed = capability?.status === "ready" && capability.forms.length > 0;
  const known = listed && capability.forms.some((form) => form.id === value);
  const placeholder = editorText(!known && value ? "Current id (not in list)" : "Choose a form…");
  return (
    <div className="emvb-field-group" data-emvb-form-bind={listed ? "list" : "manual"}>
      {listed && (
        <Select
          label={editorText("Form")}
          className={FIELD}
          value={known ? value : MANUAL}
          onValueChange={(next) => {
            if (!next || next === MANUAL) return;
            onChange(next);
          }}
          renderValue={(current: unknown) => {
            const form = capability.forms.find((item) => item.id === current);
            return form ? formLabel(form) : placeholder;
          }}
        >
          <Select.Option value={MANUAL}>{placeholder}</Select.Option>
          {capability.forms.map((form: FormListItem) => (
            <Select.Option key={form.id} value={form.id}>
              {formLabel(form)}
            </Select.Option>
          ))}
        </Select>
      )}
      <Input
        label={editorText("Form id")}
        className={`${FIELD} emvb-mono`}
        value={value}
        onChange={(event) => onChange(event.target.value.trim())}
      />
      {listed ? (
        adminLinks && (
          <p className="emvb-helper">
            <a href="/_emdash/admin/plugins/emdash-forms/pages">
              {editorText("Create or edit forms")}
            </a>
          </p>
        )
      ) : (
        <p className="emvb-helper">
          {editorText("Paste a forms-plugin form id.")}
          {adminLinks && (
            <>
              {" "}
              <a href="/_emdash/admin/plugins/emdash-forms/pages">{editorText("Open Forms")}</a>
            </>
          )}
        </p>
      )}
    </div>
  );
}

import { Checkbox } from "@cloudflare/kumo";
import type { ImportedForm, ImportedFormField } from "../../core/index.ts";
import type { FormsCapability } from "../forms-api.ts";
import { editorText } from "../editor/editor-language.ts";

/** How a field reads in the list: "Email (email, required)". */
function fieldSummary(field: ImportedFormField): string {
  const notes = [field.type, ...(field.required ? [editorText("required")] : [])];
  const label = field.label === field.name ? field.name : `${field.label} [${field.name}]`;
  return `${label} (${notes.join(", ")})`;
}

/**
 * W-1091 (#27): Elementor forms arrive as EmVB Forms that aren't connected to a form yet, so they
 * show nothing on the live site. The import says so where it can't be missed, lists each form's
 * fields (names and types) and success message, and offers to create them in EmDash Forms.
 */
export function ImportForms({
  forms,
  capability,
  create,
  onCreateChange,
}: {
  forms: readonly ImportedForm[];
  /** The forms plugin: there and listable, there for an id only, or not installed. */
  capability: FormsCapability | undefined;
  create: boolean;
  onCreateChange: (create: boolean) => void;
}) {
  if (forms.length === 0) return null;
  const one = forms.length === 1;
  return (
    <section
      className="emvb-import-forms"
      aria-label={editorText("Forms")}
      data-emvb-import-forms=""
    >
      <p className="emvb-import-summary">
        {one
          ? editorText(
              "This page has a form that needs connecting to an EmDash form. Until it is, it doesn't show on your live site.",
            )
          : editorText(
              "This page has {n} forms that need connecting to EmDash forms. Until they are, they don't show on your live site.",
              { n: forms.length },
            )}
      </p>
      <ul>
        {forms.map((form) => {
          const fields = form.pages.flatMap((page) => page.fields);
          return (
            <li key={form.nodeId} data-emvb-import-form="">
              <strong>{editorText("{name}:", { name: form.name })}</strong>{" "}
              {fields.length > 0 ? fields.map(fieldSummary).join(", ") : editorText("no fields")}.
              {form.successMessage
                ? ` ${editorText("Success message: “{message}”", { message: form.successMessage })}`
                : ""}
            </li>
          );
        })}
      </ul>
      {capability?.status === "missing" ? (
        <p className="emvb-helper">
          {editorText(
            one
              ? "Install the EmDash Forms plugin, create the form there, then pick it in the Form's settings."
              : "Install the EmDash Forms plugin, create the forms there, then pick each in the Form's settings.",
          )}
        </p>
      ) : (
        <>
          <Checkbox
            label={editorText("Create the forms in EmDash Forms")}
            checked={create}
            onCheckedChange={(checked: boolean) => onCreateChange(checked)}
          />
          <p className="emvb-helper">
            {editorText(
              create
                ? "Each becomes an EmDash form with these fields, types and success message, connected to the page. Needs an administrator."
                : "Or create them in Forms yourself, then pick each in the Form's settings.",
            )}
          </p>
        </>
      )}
    </section>
  );
}

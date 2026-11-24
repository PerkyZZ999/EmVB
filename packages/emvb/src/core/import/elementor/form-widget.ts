import { FIELD_NAME_PATTERN, MAX_INPUT_NUMBER } from "../../schema/layout.ts";
import type { ImportedForm, ImportedFormField } from "./context.ts";
import { isRecord, num, type Settings, str } from "./values.ts";
import { type N, node, plain, type Widget } from "./widget-node.ts";

const FIELD_TYPES: Record<string, string> = {
  text: "text-input",
  email: "text-input",
  url: "text-input",
  tel: "text-input",
  number: "text-input",
  date: "text-input",
  time: "text-input",
  password: "text-input",
  textarea: "textarea",
  select: "select",
  radio: "radio",
  checkbox: "checkbox",
  acceptance: "checkbox",
};

/** W-1065: an Elementor date limit as YYYY-MM-DD (its date picker also allows "today"). */
const ELEMENTOR_DATE = /^[1-9]\d{3}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/;
const isoDate = (value: unknown) => {
  const text = str(value)?.trim() ?? "";
  if (!ELEMENTOR_DATE.test(text)) return undefined;
  const [y, m, d] = text.split("-").map(Number) as [number, number, number];
  const day = new Date(Date.UTC(y, m - 1, d));
  return day.getUTCMonth() === m - 1 && day.getUTCDate() === d ? text : undefined;
};
const inputNumber = (value: unknown) => {
  const n = num(value);
  return n !== undefined && Math.abs(n) <= MAX_INPUT_NUMBER ? n : undefined;
};

const defined = (props: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(props).filter(([, value]) => value !== undefined));

/** W-1065: a number or date field's own box and limits. */
function typedField(type: string, raw: Settings): Record<string, unknown> {
  if (type === "number") {
    const min = inputNumber(raw["field_min"]);
    const max = inputNumber(raw["field_max"]);
    const range = min !== undefined && max !== undefined && min > max ? {} : { min, max };
    return defined({ inputType: "number", ...range });
  }
  if (type === "date") {
    const minDate = isoDate(raw["min_date"]);
    const maxDate = isoDate(raw["max_date"]);
    const range = minDate && maxDate && minDate > maxDate ? {} : { minDate, maxDate };
    return defined({ inputType: "date", ...range });
  }
  return {};
}

const MAX_FORM_STEPS = 20;

/** W-1091 (#27): the forms plugin's field type for an Elementor field type. */
const PLUGIN_FIELD_TYPES: Record<string, string> = {
  text: "text",
  email: "email",
  url: "url",
  tel: "tel",
  number: "number",
  date: "date",
  time: "text",
  password: "text",
  textarea: "textarea",
  select: "select",
  radio: "radio",
  checkbox: "checkbox",
  acceptance: "checkbox",
};

/**
 * W-1091 (#27): a field name the forms plugin accepts (a letter, then letters, digits, `_`, `-`):
 * Elementor's own id when it has one, cleaned up, else the label's words, else the field type.
 * Each name is used once per form; a repeat gets `_2`, `_3`.
 */
function formFieldName(
  candidates: readonly { text: string | undefined; lower?: boolean }[],
  taken: ReadonlySet<string>,
  fallback: string,
): string {
  let base = "";
  for (const { text, lower } of candidates) {
    const clean = (text ?? "")
      .normalize("NFKD")
      .replaceAll(/[\u0300-\u036f]/g, "")
      .trim()
      .replaceAll(/[^a-zA-Z0-9_-]+/g, "_")
      .replace(/^[^a-zA-Z]+/, "")
      .replace(/[_-]+$/, "")
      .slice(0, 72);
    if (clean && FIELD_NAME_PATTERN.test(clean)) {
      base = lower ? clean.toLowerCase() : clean;
      break;
    }
  }
  base ||= fallback;
  let name = base;
  for (let n = 2; taken.has(name); n++) name = `${base}_${n}`;
  return name;
}

/** W-1091 (#27): Elementor's `field_options` lines ("Label" or "Label|value") as options. */
function formOptions(value: unknown): { label: string; value: string }[] {
  const options: { label: string; value: string }[] = [];
  const seen = new Set<string>();
  for (const line of (str(value) ?? "").split(/\r?\n/).slice(0, 100)) {
    const [rawLabel = "", rawValue] = line.split("|");
    const label = plain(rawLabel).text.trim().slice(0, 200);
    const option = (rawValue === undefined ? label : plain(rawValue).text.trim()).slice(0, 200);
    if (!label || !option || seen.has(option)) continue;
    seen.add(option);
    options.push({ label, value: option });
  }
  return options;
}

const isOn = (value: unknown) => value === true || value === "true" || value === "yes";

export const form: Widget = (s, ctx, el) => {
  const fields = Array.isArray(s["form_fields"]) ? s["form_fields"].slice(0, 100) : [];
  const loose: N[] = [];
  const steps: { title: string; children: N[] }[] = [];
  // W-1091 (#27): the same fields as the forms plugin holds them, page by page.
  const loosePlan: ImportedFormField[] = [];
  const stepPlans: ImportedFormField[][] = [];
  const names = new Set<string>();
  let nextLabel = "";
  let prevLabel = "";
  let checkboxLists = 0;
  fields.forEach((raw, i) => {
    if (!isRecord(raw)) return;
    const type = str(raw["field_type"]) ?? "text";
    // W-1065: a Step field starts a step; the fields after it, up to the next, are its fields.
    if (type === "step") {
      if (steps.length >= MAX_FORM_STEPS) return;
      steps.push({ title: plain(raw["field_label"]).text.slice(0, 200), children: [] });
      stepPlans.push([]);
      nextLabel ||= plain(raw["next_button"]).text.slice(0, 80);
      prevLabel ||= plain(raw["previous_button"]).text.slice(0, 80);
      return;
    }
    const nodeType = FIELD_TYPES[type];
    if (!nodeType) {
      ctx.note("skipped", el, `Form field type "${type}" was left out.`);
      return;
    }
    const label =
      plain(raw["field_label"]).text.slice(0, 200) ||
      (type === "acceptance" ? plain(raw["acceptance_text"]).text.slice(0, 200) : "");
    // W-1091 (#27): Elementor's field id (cleaned), else the label, so `name` and `email` stay.
    const name = formFieldName(
      [{ text: str(raw["custom_id"]) }, { text: label, lower: true }, { text: type }],
      names,
      `field_${i + 1}`,
    );
    names.add(name);
    const placeholder = plain(raw["placeholder"]).text.slice(0, 200);
    const field = node(ctx, nodeType, {
      field: name,
      ...(label ? { label } : {}),
      ...(placeholder && nodeType !== "checkbox" ? { placeholder } : {}),
      ...typedField(type, raw),
    });
    const options =
      nodeType === "select" || nodeType === "radio" ? formOptions(raw["field_options"]) : [];
    if (type === "checkbox" && formOptions(raw["field_options"]).length > 1) checkboxLists += 1;
    const typed = typedField(type, raw) as { min?: number; max?: number };
    const planned: ImportedFormField = {
      name,
      label: label || name,
      type: PLUGIN_FIELD_TYPES[type] ?? "text",
      required: isOn(raw["required"]) || type === "acceptance",
      ...(placeholder && nodeType !== "checkbox" ? { placeholder } : {}),
      ...(options.length > 0 ? { options } : {}),
      ...(typed.min !== undefined ? { min: typed.min } : {}),
      ...(typed.max !== undefined ? { max: typed.max } : {}),
    };
    const step = steps[steps.length - 1];
    if (step) {
      step.children.push(field);
      stepPlans[stepPlans.length - 1]?.push(planned);
    } else {
      loose.push(field);
      loosePlan.push(planned);
    }
  });
  // Fields before the first Step field are a step of their own, as Elementor shows them.
  if (steps.length > 0 && loose.length > 0) {
    steps.unshift({ title: "", children: loose.splice(0) });
    stepPlans.unshift(loosePlan.splice(0));
  }
  const children: N[] = [
    ...loose,
    ...steps.map((step) =>
      node(ctx, "form-step", step.title ? { title: step.title } : {}, { children: step.children }),
    ),
  ];
  const label = plain(s["button_text"]).text.slice(0, 80) || "Send";
  children.push(node(ctx, "submit", { label }));
  ctx.note(
    "approximated",
    el,
    "Each form needs connecting to an EmDash form before it shows on your site; the import can create it in EmDash Forms. Email actions weren't imported.",
  );
  if (checkboxLists > 0) {
    ctx.note("approximated", el, "A checkbox list became one checkbox; its options weren't kept.");
  }
  if (steps.length > 0) {
    ctx.note(
      "approximated",
      el,
      'Form steps became EmVB form steps; one Next and one Previous label serve every step, and the step indicator is EmDash\'s "Step 1 of 3".',
    );
  }
  const labels = {
    ...(steps.length > 0 && nextLabel ? { nextLabel } : {}),
    ...(steps.length > 0 && prevLabel ? { prevLabel } : {}),
  };
  const built = node(
    ctx,
    "form",
    { formId: "", ...labels },
    { style: { gap: { value: 10, unit: "px" } }, children },
  );
  const successMessage = plain(s["success_message"]).text.trim().slice(0, 500);
  const plan: ImportedForm = {
    nodeId: built.id,
    name: plain(s["form_name"]).text.trim().slice(0, 200) || "Imported form",
    pages:
      steps.length > 0
        ? steps.map((step, i) =>
            step.title
              ? { title: step.title, fields: stepPlans[i] ?? [] }
              : { fields: stepPlans[i] ?? [] },
          )
        : [{ fields: loosePlan }],
    submitLabel: label,
    ...(successMessage ? { successMessage } : {}),
    ...labels,
  };
  if (ctx.forms.length < 50) ctx.forms.push(plan);
  return [built];
};

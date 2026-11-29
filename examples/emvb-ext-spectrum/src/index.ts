import { defineExtension, type ExtensionOutputNode } from "@perkyzz/emvb";
import { newNodeId } from "@perkyzz/emvb/core";

const BUTTON_VARIANTS = ["accent", "primary", "secondary", "negative"] as const;
const BUTTON_TREATMENTS = ["fill", "outline"] as const;
const BADGE_VARIANTS = [
  "neutral",
  "accent",
  "informative",
  "positive",
  "notice",
  "negative",
] as const;
const DIVIDER_SIZES = { s: "spectrum-Divider--sizeS", m: undefined, l: "spectrum-Divider--sizeL" };

const capital = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);
const options = (values: readonly string[]) =>
  values.map((value) => ({ value, label: capital(value) }));

function textOr(value: unknown, fallback: string): string {
  const text = typeof value === "string" ? value.trim() : "";
  return text || fallback;
}
/** The prop when it is one of `values`, else the first value. */
function oneOf<T extends string>(value: unknown, values: readonly T[]): T {
  return values.find((v) => v === value) ?? (values[0] as T);
}

const spectrum = defineExtension({
  id: "emvb-ext-spectrum",
  label: "Spectrum CSS",
  module: import.meta.url,
  classes: {
    prefix: "spectrum-",
    allow: [
      "spectrum-Button",
      "spectrum-Button-label",
      ...BUTTON_VARIANTS.map((v) => `spectrum-Button--${v}`),
      ...BUTTON_TREATMENTS.map((t) => `spectrum-Button--${t}`),
      "spectrum-Badge",
      "spectrum-Badge-label",
      ...BADGE_VARIANTS.map((v) => `spectrum-Badge--${v}`),
      "spectrum-Divider",
      "spectrum-Divider--sizeS",
      "spectrum-Divider--sizeL",
    ],
  },
  css: "./spectrum.css",
  elements: [
    {
      // Element names may not equal a built-in type (`button`, `divider`).
      name: "link-button",
      label: "Spectrum Button",
      group: "content",
      schema: {
        type: "object",
        properties: {
          text: { type: "string", minLength: 1, maxLength: 200, default: "Get started" },
          href: { type: "string", maxLength: 2000, default: "/" },
          variant: { type: "enum", values: [...BUTTON_VARIANTS], default: "accent" },
          treatment: { type: "enum", values: [...BUTTON_TREATMENTS], default: "fill" },
        },
        required: ["text", "href", "variant", "treatment"],
      },
      fields: [
        { key: "text", kind: "text", label: "Text" },
        { key: "href", kind: "href", label: "URL" },
        { key: "variant", kind: "select", label: "Variant", options: options(BUTTON_VARIANTS) },
        { key: "treatment", kind: "select", label: "Style", options: options(BUTTON_TREATMENTS) },
      ],
      render: (props): ExtensionOutputNode => ({
        id: newNodeId(),
        type: "markup",
        props: { tag: "a", attrs: { href: typeof props.href === "string" ? props.href : "/" } },
        extClasses: [
          "spectrum-Button",
          `spectrum-Button--${oneOf(props.variant, BUTTON_VARIANTS)}`,
          `spectrum-Button--${oneOf(props.treatment, BUTTON_TREATMENTS)}`,
        ],
        children: [
          {
            type: "markup",
            props: { tag: "span", text: textOr(props.text, "Get started") },
            extClasses: ["spectrum-Button-label"],
          },
        ],
      }),
    },
    {
      name: "badge",
      label: "Spectrum Badge",
      group: "content",
      schema: {
        type: "object",
        properties: {
          text: { type: "string", minLength: 1, maxLength: 40, default: "New" },
          variant: { type: "enum", values: [...BADGE_VARIANTS], default: "neutral" },
        },
        required: ["text", "variant"],
      },
      fields: [
        { key: "text", kind: "text", label: "Label" },
        { key: "variant", kind: "select", label: "Variant", options: options(BADGE_VARIANTS) },
      ],
      render: (props): ExtensionOutputNode => ({
        id: newNodeId(),
        type: "markup",
        props: { tag: "span" },
        extClasses: ["spectrum-Badge", `spectrum-Badge--${oneOf(props.variant, BADGE_VARIANTS)}`],
        children: [
          {
            type: "markup",
            props: { tag: "span", text: textOr(props.text, "New") },
            extClasses: ["spectrum-Badge-label"],
          },
        ],
      }),
    },
    {
      name: "separator",
      label: "Spectrum Divider",
      group: "content",
      schema: {
        type: "object",
        properties: { size: { type: "enum", values: ["s", "m", "l"], default: "m" } },
        required: ["size"],
      },
      fields: [
        {
          key: "size",
          kind: "select",
          label: "Size",
          options: [
            { value: "s", label: "Small" },
            { value: "m", label: "Medium" },
            { value: "l", label: "Large" },
          ],
        },
      ],
      render: (props): ExtensionOutputNode => {
        // Medium is Spectrum's default size, with no class of its own.
        const size = DIVIDER_SIZES[oneOf(props.size, ["m", "s", "l"] as const)];
        return {
          id: newNodeId(),
          type: "markup",
          props: { tag: "hr" },
          extClasses: size ? ["spectrum-Divider", size] : ["spectrum-Divider"],
        };
      },
    },
  ],
});

export default spectrum;

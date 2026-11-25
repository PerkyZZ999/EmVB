import { defineExtension, type ExtensionOutputNode } from "@perkyzz/emvb";
import { newNodeId } from "@perkyzz/emvb/core";

const DEFAULT_LABEL = "Continue";

function buttonLabel(value: unknown): string {
  const label = typeof value === "string" ? value.trim() : "";
  return label || DEFAULT_LABEL;
}

const carbon = defineExtension({
  id: "emvb-ext-carbon",
  label: "Carbon",
  module: import.meta.url,
  classes: {
    prefix: "cds-",
    allow: ["cds--btn", "cds--btn--primary", "cds--btn--secondary", "cds--emvb-link"],
  },
  css: "./button.css",
  elements: [
    {
      name: "link-button",
      label: "Carbon Link Button",
      group: "content",
      schema: {
        type: "object",
        properties: {
          text: { type: "string", minLength: 1, maxLength: 200, default: DEFAULT_LABEL },
          href: { type: "string", maxLength: 2000, default: "/" },
          variant: { type: "enum", values: ["primary", "secondary"], default: "primary" },
        },
        required: ["text", "href", "variant"],
      },
      fields: [
        { key: "text", kind: "text", label: "Text" },
        { key: "href", kind: "href", label: "URL" },
        {
          key: "variant",
          kind: "select",
          label: "Variant",
          options: [
            { value: "primary", label: "Primary" },
            { value: "secondary", label: "Secondary" },
          ],
        },
      ],
      render: (props): ExtensionOutputNode => ({
        id: newNodeId(),
        type: "link",
        props: {
          text: buttonLabel(props.text),
          href: typeof props.href === "string" ? props.href : "/",
        },
        extClasses: [
          "cds--btn",
          "cds--emvb-link",
          props.variant === "secondary" ? "cds--btn--secondary" : "cds--btn--primary",
        ],
      }),
    },
  ],
});

export default carbon;

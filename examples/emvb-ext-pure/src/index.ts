import { defineExtension, type ExtensionOutputNode } from "@perkyzz/emvb";
import { newNodeId } from "@perkyzz/emvb/core";

const DEFAULT_LABEL = "Read more";

function buttonLabel(text: unknown): string {
  const label = typeof text === "string" ? text.trim() : "";
  return label || DEFAULT_LABEL;
}

const pure = defineExtension({
  id: "emvb-ext-pure",
  label: "Pure.css",
  module: import.meta.url,
  classes: { prefix: "pure-", allow: ["pure-button", "pure-button-primary"] },
  css: "./buttons.css",
  elements: [
    {
      name: "link-button",
      label: "Pure Link Button",
      group: "content",
      schema: {
        type: "object",
        properties: {
          text: { type: "string", minLength: 1, maxLength: 200, default: DEFAULT_LABEL },
          href: { type: "string", maxLength: 2000, default: "/" },
          variant: { type: "enum", values: ["default", "primary"], default: "default" },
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
            { value: "default", label: "Default" },
            { value: "primary", label: "Primary" },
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
        extClasses:
          props.variant === "primary" ? ["pure-button", "pure-button-primary"] : ["pure-button"],
      }),
    },
  ],
});

export default pure;

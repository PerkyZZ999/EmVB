import { defineExtension, type ExtensionOutputNode } from "@perkyzz/emvb";
import { newNodeId } from "@perkyzz/emvb/core";

const DEFAULT_LABEL = "3 updates";

const uikit = defineExtension({
  id: "emvb-ext-uikit",
  label: "UIkit",
  module: import.meta.url,
  classes: { prefix: "uk-", allow: ["uk-badge"] },
  css: "./badge.css",
  elements: [
    {
      name: "badge",
      label: "UIkit Badge",
      group: "content",
      schema: {
        type: "object",
        properties: {
          text: { type: "string", minLength: 1, maxLength: 24, default: DEFAULT_LABEL },
        },
        required: ["text"],
      },
      fields: [{ key: "text", kind: "text", label: "Badge text" }],
      render: (props): ExtensionOutputNode => {
        const label = typeof props.text === "string" ? props.text.trim() : "";
        return {
          id: newNodeId(),
          type: "label",
          props: { text: label || DEFAULT_LABEL },
          extClasses: ["uk-badge"],
        };
      },
    },
  ],
});

export default uikit;

import { defineExtension, type ExtensionOutputNode } from "@perkyzz/emvb";
import { newNodeId } from "@perkyzz/emvb/core";

const DEFAULT_TITLE = "Card title";
const DEFAULT_BODY = "Add a short description.";

function cardTitle(value: unknown): string {
  const title = typeof value === "string" ? value.trim() : "";
  return title || DEFAULT_TITLE;
}

const bulma = defineExtension({
  id: "emvb-ext-bulma",
  label: "Bulma",
  module: import.meta.url,
  classes: {
    prefix: "bulma-",
    allow: ["bulma-card", "bulma-card-content", "bulma-card-header", "bulma-card-header-title"],
  },
  css: "./card.css",
  elements: [
    {
      name: "card",
      label: "Bulma Card",
      group: "content",
      schema: {
        type: "object",
        properties: {
          title: { type: "string", minLength: 1, maxLength: 200, default: DEFAULT_TITLE },
          body: { type: "string", maxLength: 1000, default: DEFAULT_BODY },
          level: { type: "enum", values: ["2", "3", "4", "5", "6"], default: "2" },
        },
        required: ["title", "body", "level"],
      },
      fields: [
        { key: "title", kind: "text", label: "Title" },
        { key: "body", kind: "textarea", label: "Body" },
        {
          key: "level",
          kind: "select",
          label: "Heading level",
          options: ["2", "3", "4", "5", "6"].map((value) => ({ value, label: `H${value}` })),
        },
      ],
      render: (props): ExtensionOutputNode => {
        const title: ExtensionOutputNode = {
          id: newNodeId(),
          type: "heading",
          props: { text: cardTitle(props.title), level: Number(props.level) || 2 },
          extClasses: ["bulma-card-header-title"],
        };
        const body: ExtensionOutputNode = {
          id: newNodeId(),
          type: "text",
          props: { text: typeof props.body === "string" ? props.body : DEFAULT_BODY },
        };
        const children: ExtensionOutputNode[] = [
          {
            id: newNodeId(),
            type: "div-block",
            props: {},
            extClasses: ["bulma-card-header"],
            children: [title],
          },
          {
            id: newNodeId(),
            type: "div-block",
            props: {},
            extClasses: ["bulma-card-content"],
            children: [body],
          },
        ];
        return {
          id: newNodeId(),
          type: "div-block",
          props: {},
          extClasses: ["bulma-card"],
          children,
        };
      },
    },
  ],
});

export default bulma;

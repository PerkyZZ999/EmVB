import { defineExtension, type ExtensionOutputNode } from "@perkyzz/emvb";
import { newNodeId } from "@perkyzz/emvb/core";

const DEFAULT_TITLE = "Card title";
const LEVELS = ["2", "3", "4", "5", "6"];
const COLORS = ["primary", "link", "info", "success", "warning", "danger"] as const;
const SIZES = ["small", "medium", "large"] as const;

function text(value: unknown, fallback: string): string {
  const trimmed = typeof value === "string" ? value.trim() : "";
  return trimmed || fallback;
}

/** Bulma's `bulma-is-<name>` modifier for an allowed value, or none for "default"/unknown. */
function modifier(value: unknown, names: readonly string[]): string[] {
  return typeof value === "string" && names.includes(value) ? [`bulma-is-${value}`] : [];
}

const colorProp = { type: "enum", values: ["default", ...COLORS], default: "default" } as const;
const colorField = {
  key: "color",
  kind: "select",
  label: "Colour",
  options: ["default", ...COLORS].map((value) => ({
    value,
    label: value[0]?.toUpperCase() + value.slice(1),
  })),
} as const;

const bulma = defineExtension({
  id: "emvb-ext-bulma",
  label: "Bulma",
  module: import.meta.url,
  classes: {
    prefix: "bulma-",
    allow: [
      "bulma-button",
      "bulma-card",
      "bulma-card-content",
      "bulma-card-header",
      "bulma-card-header-title",
      "bulma-notification",
      "bulma-tag",
      ...COLORS.map((color) => `bulma-is-${color}`),
      ...SIZES.map((size) => `bulma-is-${size}`),
    ],
  },
  css: "./bulma.css",
  elements: [
    {
      name: "card",
      label: "Bulma Card",
      group: "content",
      schema: {
        type: "object",
        properties: {
          title: { type: "string", minLength: 1, maxLength: 200, default: DEFAULT_TITLE },
          // Cards saved before 1.5 hold their text here; new cards take content in the slot.
          body: { type: "string", maxLength: 1000, default: "" },
          level: { type: "enum", values: LEVELS, default: "2" },
        },
        required: ["title", "body", "level"],
      },
      fields: [
        { key: "title", kind: "text", label: "Title" },
        { key: "body", kind: "textarea", label: "Intro text (optional)" },
        {
          key: "level",
          kind: "select",
          label: "Heading level",
          options: LEVELS.map((value) => ({ value, label: `H${value}` })),
        },
      ],
      slots: [{ name: "body", label: "Body" }],
      render: (props): ExtensionOutputNode => {
        const body = typeof props.body === "string" ? props.body.trim() : "";
        const content: ExtensionOutputNode[] = [{ type: "ext-slot", name: "body" }];
        if (body) content.unshift({ id: newNodeId(), type: "text", props: { text: body } });
        return {
          id: newNodeId(),
          type: "div-block",
          props: {},
          extClasses: ["bulma-card"],
          children: [
            {
              id: newNodeId(),
              type: "div-block",
              props: {},
              extClasses: ["bulma-card-header"],
              children: [
                {
                  id: newNodeId(),
                  type: "heading",
                  props: {
                    text: text(props.title, DEFAULT_TITLE),
                    level: Number(props.level) || 2,
                  },
                  extClasses: ["bulma-card-header-title"],
                },
              ],
            },
            {
              id: newNodeId(),
              type: "div-block",
              props: {},
              extClasses: ["bulma-card-content"],
              children: content,
            },
          ],
        };
      },
    },
    {
      name: "link-button",
      label: "Bulma Button",
      group: "content",
      schema: {
        type: "object",
        properties: {
          text: { type: "string", minLength: 1, maxLength: 200, default: "Get started" },
          href: { type: "string", maxLength: 2000, default: "/" },
          color: { ...colorProp, default: "primary" },
          size: { type: "enum", values: ["normal", ...SIZES], default: "normal" },
        },
        required: ["text", "href", "color", "size"],
      },
      fields: [
        { key: "text", kind: "text", label: "Text" },
        { key: "href", kind: "href", label: "URL" },
        colorField,
        {
          key: "size",
          kind: "select",
          label: "Size",
          options: ["normal", ...SIZES].map((value) => ({
            value,
            label: value[0]?.toUpperCase() + value.slice(1),
          })),
        },
      ],
      render: (props): ExtensionOutputNode => ({
        id: newNodeId(),
        type: "link",
        props: {
          text: text(props.text, "Get started"),
          href: typeof props.href === "string" ? props.href : "/",
        },
        extClasses: [
          "bulma-button",
          ...modifier(props.color, COLORS),
          ...modifier(props.size, SIZES),
        ],
      }),
    },
    {
      name: "tag",
      label: "Bulma Tag",
      group: "content",
      schema: {
        type: "object",
        properties: {
          text: { type: "string", minLength: 1, maxLength: 60, default: "New" },
          color: colorProp,
        },
        required: ["text", "color"],
      },
      fields: [{ key: "text", kind: "text", label: "Text" }, colorField],
      render: (props): ExtensionOutputNode => ({
        type: "markup",
        props: { tag: "span", text: text(props.text, "New") },
        extClasses: ["bulma-tag", ...modifier(props.color, COLORS)],
      }),
    },
    {
      name: "notification",
      label: "Bulma Notification",
      group: "content",
      schema: {
        type: "object",
        properties: {
          text: { type: "string", minLength: 1, maxLength: 1000, default: "Add a short notice." },
          color: { ...colorProp, default: "info" },
        },
        required: ["text", "color"],
      },
      fields: [{ key: "text", kind: "textarea", label: "Text" }, colorField],
      render: (props): ExtensionOutputNode => ({
        type: "markup",
        props: { tag: "div", text: text(props.text, "Add a short notice.") },
        extClasses: ["bulma-notification", ...modifier(props.color, COLORS)],
      }),
    },
  ],
});

export default bulma;

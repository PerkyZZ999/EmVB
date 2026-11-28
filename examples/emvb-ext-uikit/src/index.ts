import { defineExtension, type ExtensionOutputNode } from "@perkyzz/emvb";
import { newNodeId } from "@perkyzz/emvb/core";

const DEFAULT_LABEL = "3 updates";

/** The trimmed text, or `fallback` when it is empty or not a string. */
const textOr = (value: unknown, fallback: string): string =>
  (typeof value === "string" ? value.trim() : "") || fallback;

/** `value` when it is one of `values`, else the first of them. */
const oneOf = <T extends string>(value: unknown, values: readonly [T, ...T[]]): T =>
  values.find((v) => v === value) ?? values[0];

const BUTTONS = ["default", "primary", "secondary", "danger", "text"] as const;
const CARDS = ["default", "primary", "secondary"] as const;
const ALERTS = ["primary", "success", "warning", "danger"] as const;
const LEVELS = ["2", "3", "4", "5", "6"] as const;

const label = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);
const variantField = (values: readonly string[]) => ({
  key: "variant",
  kind: "select" as const,
  label: "Style",
  options: values.map((value) => ({ value, label: label(value) })),
});

const uikit = defineExtension({
  id: "emvb-ext-uikit",
  label: "UIkit",
  module: import.meta.url,
  classes: {
    prefix: "uk-",
    allow: [
      "uk-badge",
      "uk-button",
      ...BUTTONS.map((v) => `uk-button-${v}`),
      "uk-card",
      ...CARDS.map((v) => `uk-card-${v}`),
      "uk-card-body",
      "uk-card-title",
      "uk-alert",
      ...ALERTS.map((v) => `uk-alert-${v}`),
      "uk-accordion",
      "uk-accordion-default",
      "uk-accordion-title",
      "uk-accordion-content",
    ],
  },
  css: "./uikit.css",
  // UIkit's own core bundle, unchanged: it runs the Accordion (no icon set).
  runtime: "./uikit-core.min.js",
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
      render: (props): ExtensionOutputNode => ({
        id: newNodeId(),
        type: "label",
        props: { text: textOr(props.text, DEFAULT_LABEL) },
        extClasses: ["uk-badge"],
      }),
    },
    {
      name: "link-button",
      label: "UIkit Button",
      group: "content",
      schema: {
        type: "object",
        properties: {
          text: { type: "string", minLength: 1, maxLength: 200, default: "Read more" },
          href: { type: "string", maxLength: 2000, default: "/" },
          variant: { type: "enum", values: [...BUTTONS], default: "default" },
        },
        required: ["text", "href", "variant"],
      },
      fields: [
        { key: "text", kind: "text", label: "Text" },
        { key: "href", kind: "href", label: "URL" },
        variantField(BUTTONS),
      ],
      render: (props): ExtensionOutputNode => ({
        type: "markup",
        props: {
          tag: "a",
          attrs: { href: typeof props.href === "string" && props.href ? props.href : "/" },
          text: textOr(props.text, "Read more"),
        },
        extClasses: ["uk-button", `uk-button-${oneOf(props.variant, BUTTONS)}`],
      }),
    },
    {
      name: "card",
      label: "UIkit Card",
      group: "layout",
      schema: {
        type: "object",
        properties: {
          title: { type: "string", maxLength: 200, default: "Card title" },
          level: { type: "enum", values: [...LEVELS], default: "3" },
          variant: { type: "enum", values: [...CARDS], default: "default" },
        },
        required: ["level", "variant"],
      },
      fields: [
        { key: "title", kind: "text", label: "Title (optional)" },
        {
          key: "level",
          kind: "select",
          label: "Title heading level",
          options: LEVELS.map((value) => ({ value, label: `H${value}` })),
        },
        variantField(CARDS),
      ],
      slots: [{ name: "body", label: "Body" }],
      render: (props): ExtensionOutputNode => {
        const title = typeof props.title === "string" ? props.title.trim() : "";
        return {
          type: "markup",
          props: { tag: "div" },
          extClasses: ["uk-card", `uk-card-${oneOf(props.variant, CARDS)}`, "uk-card-body"],
          children: [
            ...(title
              ? [
                  {
                    type: "markup" as const,
                    props: { tag: `h${oneOf(props.level, LEVELS)}`, text: title },
                    extClasses: ["uk-card-title"],
                  },
                ]
              : []),
            { type: "ext-slot", name: "body" },
          ],
        };
      },
    },
    {
      name: "alert-box",
      label: "UIkit Alert",
      group: "content",
      schema: {
        type: "object",
        properties: {
          text: {
            type: "string",
            minLength: 1,
            maxLength: 1000,
            default: "Your changes were saved.",
          },
          variant: { type: "enum", values: [...ALERTS], default: "primary" },
        },
        required: ["text", "variant"],
      },
      fields: [{ key: "text", kind: "textarea", label: "Text" }, variantField(ALERTS)],
      render: (props): ExtensionOutputNode => ({
        type: "markup",
        props: { tag: "div", text: textOr(props.text, "Your changes were saved.") },
        extClasses: ["uk-alert", `uk-alert-${oneOf(props.variant, ALERTS)}`],
      }),
    },
    {
      name: "accordion-group",
      label: "UIkit Accordion",
      group: "layout",
      schema: { type: "object", properties: {} },
      fields: [],
      slots: [{ name: "items", label: "Items", accepts: ["accordion-panel"] }],
      parts: ["accordion-panel"],
      // UIkit's runtime starts every element with `data-uk-accordion`; each child is one item.
      render: (): ExtensionOutputNode => ({
        type: "markup",
        props: { tag: "div", attrs: { "data-uk-accordion": "" } },
        extClasses: ["uk-accordion", "uk-accordion-default"],
        children: [{ type: "ext-slot", name: "items" }],
      }),
    },
    {
      name: "accordion-panel",
      label: "UIkit Accordion Item",
      group: "layout",
      schema: {
        type: "object",
        properties: {
          title: { type: "string", minLength: 1, maxLength: 200, default: "Item title" },
          text: { type: "string", maxLength: 2000, default: "Item text." },
        },
        required: ["title"],
      },
      fields: [
        { key: "title", kind: "text", label: "Title" },
        { key: "text", kind: "textarea", label: "Text" },
      ],
      // A real button (EmVB drops a bare `href="#"`); UIkit adds aria-expanded and aria-controls.
      render: (props): ExtensionOutputNode[] => [
        {
          type: "markup",
          props: {
            tag: "button",
            attrs: { type: "button" },
            text: textOr(props.title, "Item title"),
          },
          extClasses: ["uk-accordion-title"],
        },
        {
          type: "markup",
          props: { tag: "div" },
          extClasses: ["uk-accordion-content"],
          children: [
            {
              type: "markup",
              props: { tag: "p", text: typeof props.text === "string" ? props.text : "" },
            },
          ],
        },
      ],
    },
  ],
});

export default uikit;

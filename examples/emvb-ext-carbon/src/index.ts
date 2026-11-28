import { defineExtension, type ExtensionOutputNode } from "@perkyzz/emvb";
import { newNodeId } from "@perkyzz/emvb/core";

const DEFAULT_LABEL = "Continue";
const BUTTON_VARIANTS = ["primary", "secondary", "tertiary", "ghost", "danger"] as const;
const TAG_TYPES = [
  "gray",
  "cool-gray",
  "warm-gray",
  "red",
  "magenta",
  "purple",
  "blue",
  "cyan",
  "teal",
  "green",
  "high-contrast",
  "outline",
] as const;
const KINDS = ["info", "success", "warning", "error"] as const;
const LEVELS = ["2", "3", "4", "5", "6"];

const text = (value: unknown, fallback = ""): string =>
  (typeof value === "string" ? value.trim() : "") || fallback;
const titleCase = (value: string) =>
  value.charAt(0).toUpperCase() + value.slice(1).replace("-", " ");
const choice = <T extends string>(values: readonly T[], value: unknown): T =>
  (values.includes(value as T) ? value : values[0]) as T;
const optionsOf = (values: readonly string[]) =>
  values.map((value) => ({ value, label: titleCase(value) }));

const line = (cls: string, children: ExtensionOutputNode[]): ExtensionOutputNode => ({
  type: "markup",
  props: { tag: "div" },
  extClasses: [cls],
  children,
});
const span = (value: string, extClasses: string[] = []): ExtensionOutputNode => ({
  type: "markup",
  props: { tag: "span", text: value },
  extClasses,
});

const carbon = defineExtension({
  id: "emvb-ext-carbon",
  label: "Carbon",
  module: import.meta.url,
  classes: {
    prefix: "cds-",
    allow: [
      "cds--emvb-theme",
      "cds--emvb-link",
      "cds--btn",
      ...BUTTON_VARIANTS.map((v) => `cds--btn--${v}`),
      "cds--tag",
      "cds--tag__label",
      ...TAG_TYPES.map((t) => `cds--tag--${t}`),
      "cds--tile",
      "cds--inline-notification",
      "cds--inline-notification--hide-close-button",
      ...KINDS.map((k) => `cds--inline-notification--${k}`),
      "cds--inline-notification__details",
      "cds--inline-notification__text-wrapper",
      "cds--inline-notification__title",
      "cds--inline-notification__subtitle",
      "cds--visually-hidden",
    ],
  },
  css: "./carbon.css",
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
          variant: { type: "enum", values: [...BUTTON_VARIANTS], default: "primary" },
        },
        required: ["text", "href", "variant"],
      },
      fields: [
        { key: "text", kind: "text", label: "Text" },
        { key: "href", kind: "href", label: "URL" },
        { key: "variant", kind: "select", label: "Variant", options: optionsOf(BUTTON_VARIANTS) },
      ],
      render: (props): ExtensionOutputNode => ({
        id: newNodeId(),
        type: "link",
        props: {
          text: text(props.text, DEFAULT_LABEL),
          href: typeof props.href === "string" ? props.href : "/",
        },
        extClasses: [
          "cds--emvb-theme",
          "cds--btn",
          "cds--emvb-link",
          `cds--btn--${choice(BUTTON_VARIANTS, props.variant)}`,
        ],
      }),
    },
    {
      name: "tag",
      label: "Carbon Tag",
      group: "content",
      schema: {
        type: "object",
        properties: {
          label: { type: "string", minLength: 1, maxLength: 100, default: "Tag" },
          type: { type: "enum", values: [...TAG_TYPES], default: "gray" },
        },
        required: ["label", "type"],
      },
      fields: [
        { key: "label", kind: "text", label: "Label" },
        { key: "type", kind: "select", label: "Colour", options: optionsOf(TAG_TYPES) },
      ],
      render: (props): ExtensionOutputNode => ({
        type: "markup",
        props: { tag: "span" },
        extClasses: ["cds--emvb-theme", "cds--tag", `cds--tag--${choice(TAG_TYPES, props.type)}`],
        children: [
          {
            type: "markup",
            props: { tag: "span", text: text(props.label, "Tag") },
            extClasses: ["cds--tag__label"],
          },
        ],
      }),
    },
    {
      name: "tile",
      label: "Carbon Tile",
      group: "layout",
      schema: {
        type: "object",
        properties: {
          heading: { type: "string", maxLength: 200, default: "Tile heading" },
          level: { type: "enum", values: LEVELS, default: "3" },
        },
        required: ["heading", "level"],
      },
      fields: [
        { key: "heading", kind: "text", label: "Heading (optional)" },
        {
          key: "level",
          kind: "select",
          label: "Heading level",
          options: LEVELS.map((value) => ({ value, label: `H${value}` })),
        },
      ],
      slots: [{ name: "content", label: "Content" }],
      render: (props): ExtensionOutputNode => {
        const heading = text(props.heading);
        return {
          type: "markup",
          props: { tag: "div" },
          extClasses: ["cds--emvb-theme", "cds--tile"],
          children: [
            ...(heading
              ? [
                  {
                    id: newNodeId(),
                    type: "heading",
                    props: { text: heading, level: Number(props.level) || 3 },
                  },
                ]
              : []),
            { type: "ext-slot", name: "content" },
          ],
        };
      },
    },
    {
      name: "inline-notification",
      label: "Carbon Inline Notification",
      group: "content",
      schema: {
        type: "object",
        properties: {
          kind: { type: "enum", values: [...KINDS], default: "info" },
          title: { type: "string", minLength: 1, maxLength: 200, default: "Notification title" },
          subtitle: { type: "string", maxLength: 1000, default: "Add a short message." },
        },
        required: ["kind", "title"],
      },
      fields: [
        { key: "kind", kind: "select", label: "Kind", options: optionsOf(KINDS) },
        { key: "title", kind: "text", label: "Title" },
        { key: "subtitle", kind: "textarea", label: "Subtitle" },
      ],
      render: (props): ExtensionOutputNode => {
        const kind = choice(KINDS, props.kind);
        const subtitle = text(props.subtitle);
        return {
          type: "markup",
          // An error interrupts; the other kinds are announced politely.
          props: { tag: "div", attrs: { role: kind === "error" ? "alert" : "status" } },
          extClasses: [
            "cds--emvb-theme",
            "cds--inline-notification",
            "cds--inline-notification--hide-close-button",
            `cds--inline-notification--${kind}`,
          ],
          children: [
            line("cds--inline-notification__details", [
              line("cds--inline-notification__text-wrapper", [
                line("cds--inline-notification__title", [
                  // Carbon names the kind with its icon; without one, screen readers get it here.
                  span(`${titleCase(kind)}:`, ["cds--visually-hidden"]),
                  span(text(props.title, "Notification")),
                ]),
                ...(subtitle ? [line("cds--inline-notification__subtitle", [span(subtitle)])] : []),
              ]),
            ]),
          ],
        };
      },
    },
  ],
});

export default carbon;

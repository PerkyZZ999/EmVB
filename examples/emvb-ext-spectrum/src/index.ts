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
const SIZES = ["M", "S", "L", "XL"] as const;
const HEADING_SIZES = ["L", "XS", "S", "M", "XL", "XXL"] as const;
const LEVELS = ["2", "1", "3", "4", "5", "6"] as const;
const LINK_VARIANTS = ["primary", "secondary", "quiet"] as const;
const STATUS_VARIANTS = [
  "neutral",
  "accent",
  "informative",
  "positive",
  "notice",
  "negative",
] as const;
const AVATAR_SIZES = ["100", "50", "75", "200", "300", "400", "500", "600", "700"] as const;
/** Spectrum's ChevronSize100 UI icon, the breadcrumb separator. */
const CHEVRON =
  "M3 9.95a.875.875 0 0 1-.615-1.498L5.88 5 2.385 1.547A.875.875 0 0 1 3.615.302L7.74 4.377a.876.876 0 0 1 0 1.246L3.615 9.698A.872.872 0 0 1 3 9.95Z";
const MAX_CRUMBS = 10;

const capital = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);
const options = (values: readonly string[]) =>
  values.map((value) => ({ value, label: capital(value) }));
const sizeField = (values: readonly string[]) => ({
  key: "size",
  kind: "select" as const,
  label: "Size",
  options: values.map((value) => ({ value, label: value })),
});
const levelField = {
  key: "level",
  kind: "select" as const,
  label: "Heading level",
  options: LEVELS.toSorted().map((value) => ({ value, label: `H${value}` })),
};
const hrefOf = (value: unknown) => (typeof value === "string" ? value : "/");

/** A markup node: `tag` with Spectrum classes, and either text or children. */
function markup(
  tag: string,
  extClasses: string[],
  content: string | ExtensionOutputNode[] = [],
  attrs: Record<string, string> = {},
): ExtensionOutputNode {
  return typeof content === "string"
    ? { type: "markup", props: { tag, attrs, text: content }, extClasses }
    : { type: "markup", props: { tag, attrs }, extClasses, children: content };
}
/** The element's root output node, which carries the id. */
const root = (node: ExtensionOutputNode): ExtensionOutputNode => ({ id: newNodeId(), ...node });

/**
 * The breadcrumb trail from the Items text: one `Label | /url` per line, the last line the current
 * page (its URL, if any, is not linked). Blank lines are skipped.
 */
function crumbs(value: unknown): { label: string; href?: string }[] {
  const lines = (typeof value === "string" ? value : "").split("\n").flatMap((line) => {
    const [label = "", href = ""] = line.split("|").map((part) => part.trim());
    return label ? [{ label, ...(href ? { href } : {}) }] : [];
  });
  return lines.slice(0, MAX_CRUMBS);
}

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
      "spectrum-ActionButton",
      "spectrum-ActionButton-label",
      "spectrum-ActionButton--quiet",
      ...SIZES.map((s) => `spectrum-ActionButton--size${s}`),
      "spectrum-Link",
      "spectrum-Link--secondary",
      "spectrum-Link--quiet",
      "spectrum-Tag",
      "spectrum-Tag-itemLabel",
      ...SIZES.filter((s) => s !== "XL").map((s) => `spectrum-Tag--size${s}`),
      "spectrum-StatusLight",
      ...SIZES.map((s) => `spectrum-StatusLight--size${s}`),
      ...STATUS_VARIANTS.map((v) => `spectrum-StatusLight--${v === "informative" ? "info" : v}`),
      "spectrum-Avatar",
      "spectrum-Avatar-image",
      ...AVATAR_SIZES.map((s) => `spectrum-Avatar--size${s}`),
      "spectrum-Heading",
      ...HEADING_SIZES.map((s) => `spectrum-Heading--size${s}`),
      "spectrum-Body",
      ...SIZES.map((s) => `spectrum-Body--size${s}`),
      "spectrum-Detail",
      ...SIZES.map((s) => `spectrum-Detail--size${s}`),
      "spectrum-Well",
      "spectrum-Card",
      "spectrum-Card-body",
      "spectrum-Card-header",
      "spectrum-Card-title",
      "spectrum-Card-content",
      "spectrum-Card-description",
      "spectrum-Breadcrumbs",
      "spectrum-Breadcrumbs-item",
      "spectrum-Breadcrumbs-itemLink",
      "spectrum-Breadcrumbs-itemSeparator",
      "spectrum-ProgressBar",
      ...SIZES.map((s) => `spectrum-ProgressBar--size${s}`),
      "spectrum-ProgressBar-label",
      "spectrum-ProgressBar-percentage",
      "spectrum-ProgressBar-track",
      "spectrum-ProgressBar-fill",
    ],
    vars: ["--spectrum-progressbar-value"],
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

    {
      name: "action-button",
      label: "Spectrum Action Button",
      group: "content",
      schema: {
        type: "object",
        properties: {
          text: { type: "string", minLength: 1, maxLength: 200, default: "Edit" },
          href: { type: "string", maxLength: 2000, default: "/" },
          size: { type: "enum", values: [...SIZES], default: "M" },
          quiet: { type: "boolean", default: false },
        },
        required: ["text", "href", "size", "quiet"],
      },
      fields: [
        { key: "text", kind: "text", label: "Text" },
        { key: "href", kind: "href", label: "URL" },
        sizeField(SIZES),
        { key: "quiet", kind: "boolean", label: "Quiet" },
      ],
      // A link, not a <button>: a static page has no script to give a button an action.
      render: (props) =>
        root(
          markup(
            "a",
            [
              "spectrum-ActionButton",
              `spectrum-ActionButton--size${oneOf(props.size, SIZES)}`,
              ...(props.quiet === true ? ["spectrum-ActionButton--quiet"] : []),
            ],
            [markup("span", ["spectrum-ActionButton-label"], textOr(props.text, "Edit"))],
            { href: hrefOf(props.href) },
          ),
        ),
    },
    {
      name: "text-link",
      label: "Spectrum Link",
      group: "content",
      schema: {
        type: "object",
        properties: {
          text: { type: "string", minLength: 1, maxLength: 200, default: "Learn more" },
          href: { type: "string", maxLength: 2000, default: "/" },
          variant: { type: "enum", values: [...LINK_VARIANTS], default: "primary" },
        },
        required: ["text", "href", "variant"],
      },
      fields: [
        { key: "text", kind: "text", label: "Text" },
        { key: "href", kind: "href", label: "URL" },
        { key: "variant", kind: "select", label: "Variant", options: options(LINK_VARIANTS) },
      ],
      render: (props) => {
        // Primary is Spectrum's default link, with no class of its own.
        const variant = oneOf(props.variant, LINK_VARIANTS);
        return root(
          markup(
            "a",
            variant === "primary"
              ? ["spectrum-Link"]
              : ["spectrum-Link", `spectrum-Link--${variant}`],
            textOr(props.text, "Learn more"),
            { href: hrefOf(props.href) },
          ),
        );
      },
    },
    {
      name: "tag",
      label: "Spectrum Tag",
      group: "content",
      schema: {
        type: "object",
        properties: {
          text: { type: "string", minLength: 1, maxLength: 60, default: "Design" },
          size: { type: "enum", values: ["M", "S", "L"], default: "M" },
        },
        required: ["text", "size"],
      },
      fields: [{ key: "text", kind: "text", label: "Label" }, sizeField(["S", "M", "L"])],
      render: (props) =>
        root(
          markup(
            "span",
            ["spectrum-Tag", `spectrum-Tag--size${oneOf(props.size, ["M", "S", "L"] as const)}`],
            [markup("span", ["spectrum-Tag-itemLabel"], textOr(props.text, "Design"))],
          ),
        ),
    },
    {
      name: "status-light",
      label: "Spectrum Status Light",
      group: "content",
      schema: {
        type: "object",
        properties: {
          text: { type: "string", minLength: 1, maxLength: 100, default: "Approved" },
          variant: { type: "enum", values: [...STATUS_VARIANTS], default: "positive" },
          size: { type: "enum", values: [...SIZES], default: "M" },
        },
        required: ["text", "variant", "size"],
      },
      fields: [
        { key: "text", kind: "text", label: "Label" },
        { key: "variant", kind: "select", label: "Variant", options: options(STATUS_VARIANTS) },
        sizeField(SIZES),
      ],
      // The label always names the status, so the dot's colour is never the only cue.
      render: (props) => {
        const variant = oneOf(props.variant, STATUS_VARIANTS);
        return root(
          markup(
            "div",
            [
              "spectrum-StatusLight",
              `spectrum-StatusLight--size${oneOf(props.size, SIZES)}`,
              `spectrum-StatusLight--${variant === "informative" ? "info" : variant}`,
            ],
            textOr(props.text, "Approved"),
          ),
        );
      },
    },
    {
      name: "avatar",
      label: "Spectrum Avatar",
      group: "content",
      schema: {
        type: "object",
        properties: {
          src: { type: "string", maxLength: 2000, default: "" },
          alt: { type: "string", maxLength: 200, default: "" },
          size: { type: "enum", values: [...AVATAR_SIZES], default: "100" },
        },
        required: ["src", "alt", "size"],
      },
      fields: [
        { key: "src", kind: "href", label: "Image URL" },
        { key: "alt", kind: "text", label: "Alt text (empty when decorative)" },
        sizeField(AVATAR_SIZES),
      ],
      render: (props) =>
        root(
          markup(
            "div",
            ["spectrum-Avatar", `spectrum-Avatar--size${oneOf(props.size, AVATAR_SIZES)}`],
            [
              markup("img", ["spectrum-Avatar-image"], [], {
                src: typeof props.src === "string" ? props.src : "",
                alt: typeof props.alt === "string" ? props.alt.trim() : "",
              }),
            ],
          ),
        ),
    },
    {
      // `heading` is a built-in element type.
      name: "kit-heading",
      label: "Spectrum Heading",
      group: "content",
      schema: {
        type: "object",
        properties: {
          text: { type: "string", minLength: 1, maxLength: 300, default: "Heading" },
          level: { type: "enum", values: [...LEVELS], default: "2" },
          size: { type: "enum", values: [...HEADING_SIZES], default: "L" },
        },
        required: ["text", "level", "size"],
      },
      fields: [{ key: "text", kind: "text", label: "Text" }, levelField, sizeField(HEADING_SIZES)],
      render: (props) =>
        root(
          markup(
            `h${oneOf(props.level, LEVELS)}`,
            ["spectrum-Heading", `spectrum-Heading--size${oneOf(props.size, HEADING_SIZES)}`],
            textOr(props.text, "Heading"),
          ),
        ),
    },
    {
      name: "body-text",
      label: "Spectrum Body",
      group: "content",
      schema: {
        type: "object",
        properties: {
          text: { type: "string", minLength: 1, maxLength: 5000, default: "Body text." },
          size: { type: "enum", values: [...SIZES], default: "M" },
        },
        required: ["text", "size"],
      },
      fields: [{ key: "text", kind: "textarea", label: "Text" }, sizeField(SIZES)],
      render: (props) =>
        root(
          markup(
            "p",
            ["spectrum-Body", `spectrum-Body--size${oneOf(props.size, SIZES)}`],
            textOr(props.text, "Body text."),
          ),
        ),
    },
    {
      name: "detail",
      label: "Spectrum Detail",
      group: "content",
      schema: {
        type: "object",
        properties: {
          text: { type: "string", minLength: 1, maxLength: 200, default: "Detail" },
          size: { type: "enum", values: [...SIZES], default: "M" },
        },
        required: ["text", "size"],
      },
      fields: [{ key: "text", kind: "text", label: "Text" }, sizeField(SIZES)],
      render: (props) =>
        root(
          markup(
            "p",
            ["spectrum-Detail", `spectrum-Detail--size${oneOf(props.size, SIZES)}`],
            textOr(props.text, "Detail"),
          ),
        ),
    },
    {
      name: "well",
      label: "Spectrum Well",
      group: "layout",
      schema: { type: "object", properties: {}, required: [] },
      fields: [],
      slots: [{ name: "body", label: "Content" }],
      render: () => root(markup("div", ["spectrum-Well"], [{ type: "ext-slot", name: "body" }])),
    },
    {
      name: "card",
      label: "Spectrum Card",
      group: "layout",
      schema: {
        type: "object",
        properties: {
          title: { type: "string", minLength: 1, maxLength: 200, default: "Card title" },
          level: { type: "enum", values: [...LEVELS], default: "3" },
        },
        required: ["title", "level"],
      },
      fields: [{ key: "title", kind: "text", label: "Title" }, levelField],
      slots: [{ name: "body", label: "Body" }],
      // Not focusable: Spectrum's tabindex is for cards that act as one control, which this isn't.
      render: (props) =>
        root(
          markup(
            "div",
            ["spectrum-Card"],
            [
              markup(
                "div",
                ["spectrum-Card-body"],
                [
                  markup(
                    "div",
                    ["spectrum-Card-header"],
                    [
                      markup(
                        `h${oneOf(props.level, ["3", ...LEVELS] as const)}`,
                        ["spectrum-Card-title"],
                        textOr(props.title, "Card title"),
                      ),
                    ],
                  ),
                  markup(
                    "div",
                    ["spectrum-Card-content"],
                    // Card-content is a flex row: one block holds the author's elements.
                    [
                      markup(
                        "div",
                        ["spectrum-Card-description"],
                        [{ type: "ext-slot", name: "body" }],
                      ),
                    ],
                  ),
                ],
              ),
            ],
          ),
        ),
    },
    {
      // `breadcrumbs` is a built-in element type.
      name: "kit-breadcrumbs",
      label: "Spectrum Breadcrumbs",
      group: "content",
      schema: {
        type: "object",
        properties: {
          items: {
            type: "string",
            minLength: 1,
            maxLength: 2000,
            default: "Home | /\nGuides | /guides\nThis page",
          },
          label: { type: "string", minLength: 1, maxLength: 100, default: "Breadcrumbs" },
        },
        required: ["items", "label"],
      },
      fields: [
        { key: "items", kind: "textarea", label: "Items (one per line: Label | /url)" },
        { key: "label", kind: "text", label: "Accessible name" },
      ],
      render: (props) => {
        const trail = crumbs(props.items);
        const items = trail.map(({ label, href }, index) => {
          const current = index === trail.length - 1;
          const link = current
            ? markup("span", ["spectrum-Breadcrumbs-itemLink"], label, { "aria-current": "page" })
            : href
              ? markup("a", ["spectrum-Breadcrumbs-itemLink"], label, { href })
              : markup("span", ["spectrum-Breadcrumbs-itemLink"], label);
          const separator = markup(
            "svg",
            ["spectrum-Breadcrumbs-itemSeparator"],
            [{ type: "markup", props: { tag: "path", attrs: { d: CHEVRON } } }],
            {
              viewBox: "0 0 10 10",
              width: "10",
              height: "10",
              fill: "currentColor",
              "aria-hidden": "true",
              focusable: "false",
            },
          );
          return markup("li", ["spectrum-Breadcrumbs-item"], current ? [link] : [link, separator]);
        });
        return root(
          markup("nav", [], [markup("ul", ["spectrum-Breadcrumbs"], items)], {
            "aria-label": textOr(props.label, "Breadcrumbs"),
          }),
        );
      },
    },
    {
      // `progress` is a built-in element type.
      name: "progress-bar",
      label: "Spectrum Progress Bar",
      group: "content",
      schema: {
        type: "object",
        properties: {
          label: { type: "string", minLength: 1, maxLength: 100, default: "Progress" },
          value: { type: "number", min: 0, max: 100, integer: true, default: 50 },
          size: { type: "enum", values: [...SIZES], default: "M" },
        },
        required: ["label", "value", "size"],
      },
      fields: [
        { key: "label", kind: "text", label: "Label" },
        { key: "value", kind: "int", label: "Value (%)", min: 0, max: 100 },
        sizeField(SIZES),
      ],
      render: (props) => {
        const value = Math.min(100, Math.max(0, Math.round(Number(props.value) || 0)));
        const label = textOr(props.label, "Progress");
        return root(
          markup(
            "div",
            ["spectrum-ProgressBar", `spectrum-ProgressBar--size${oneOf(props.size, SIZES)}`],
            [
              // A progressbar's children are presentational: aria-label and the values name it.
              markup("span", ["spectrum-ProgressBar-label"], label),
              markup("span", ["spectrum-ProgressBar-percentage"], `${value}%`),
              markup(
                "div",
                ["spectrum-ProgressBar-track"],
                [
                  {
                    id: newNodeId(),
                    ...markup("div", ["spectrum-ProgressBar-fill"]),
                    extVars: { "--spectrum-progressbar-value": `${value}%` },
                  },
                ],
              ),
            ],
            {
              role: "progressbar",
              "aria-label": label,
              "aria-valuemin": "0",
              "aria-valuemax": "100",
              "aria-valuenow": String(value),
              "aria-valuetext": `${value}%`,
            },
          ),
        );
      },
    },
  ],
});

export default spectrum;

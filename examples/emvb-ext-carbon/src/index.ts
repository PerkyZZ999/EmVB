import { defineExtension, type ExtensionOutputNode } from "@perkyzz/emvb";
import { newNodeId, sanitizeHref } from "@perkyzz/emvb/core";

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
const LINK_SIZES = ["md", "sm", "lg"] as const;
const PROGRESS_SIZES = ["big", "small"] as const;
const TABLE_SIZES = ["lg", "xs", "sm", "md", "xl"] as const;
const SNIPPETS = ["single", "multi"] as const;
// Carbon's ChevronRight (16 px) from @carbon/icons, Apache-2.0.
const CHEVRON = "M11 8L6 13 5.3 12.3 9.6 8 5.3 3.7 6 3z";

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
const tag = (
  name: string,
  extClasses: string[],
  children: ExtensionOutputNode[],
  attrs?: Record<string, string>,
): ExtensionOutputNode => ({
  type: "markup",
  props: { tag: name, ...(attrs ? { attrs } : {}) },
  extClasses,
  children,
});
const textTag = (name: string, value: string, extClasses: string[] = []): ExtensionOutputNode => ({
  type: "markup",
  props: { tag: name, text: value },
  extClasses,
});
/** The non-empty lines of a textarea, at most `max`. */
const linesOf = (value: unknown, max: number): string[] =>
  text(value)
    .split("\n")
    .map((row) => row.trim())
    .filter(Boolean)
    .slice(0, max);
/** One line's cells, split on `|`. */
const cellsOf = (row: string): string[] => row.split("|").map((cell) => cell.trim());
const levelField = {
  key: "level",
  kind: "select",
  label: "Heading level",
  options: LEVELS.map((value) => ({ value, label: `H${value}` })),
} as const;
/** A header row and body rows from "a | b" lines; each body row is padded to the header's width. */
function tableRows(value: unknown): { head: string[]; body: string[][] } {
  const [head = [], ...body] = linesOf(value, 101).map((row) => cellsOf(row).slice(0, 12));
  return { head, body: body.map((row) => head.map((_, i) => row[i] ?? "")) };
}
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
      "cds--accordion",
      "cds--accordion--start",
      "cds--accordion__item",
      "cds--accordion__heading",
      "cds--accordion__arrow",
      "cds--accordion__title",
      "cds--accordion__wrapper",
      "cds--accordion__content",
      "cds--breadcrumb",
      "cds--breadcrumb--no-trailing-slash",
      "cds--breadcrumb-item",
      "cds--breadcrumb-item--current",
      "cds--link",
      "cds--link--inline",
      ...LINK_SIZES.map((size) => `cds--link--${size}`),
      "cds--progress-bar",
      ...PROGRESS_SIZES.map((size) => `cds--progress-bar--${size}`),
      "cds--progress-bar__label",
      "cds--progress-bar__label-text",
      "cds--progress-bar__track",
      "cds--progress-bar__bar",
      "cds--progress-bar__helper-text",
      "cds--emvb-progress",
      "cds--structured-list",
      "cds--structured-list--condensed",
      "cds--structured-list-thead",
      "cds--structured-list-tbody",
      "cds--structured-list-row",
      "cds--structured-list-row--header-row",
      "cds--structured-list-th",
      "cds--structured-list-td",
      "cds--data-table-container",
      "cds--data-table-header",
      "cds--data-table-header__title",
      "cds--data-table-header__description",
      "cds--data-table-content",
      "cds--data-table",
      "cds--data-table--zebra",
      ...TABLE_SIZES.map((size) => `cds--data-table--${size}`),
      "cds--table-header-label",
      "cds--snippet",
      "cds--snippet--no-copy",
      ...SNIPPETS.map((kind) => `cds--snippet--${kind}`),
      "cds--snippet-container",
      "cds--emvb-snippet",
    ],
    vars: ["--cds-emvb-value"],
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
      fields: [{ key: "heading", kind: "text", label: "Heading (optional)" }, levelField],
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
    {
      name: "accordion-group",
      label: "Carbon Accordion",
      group: "layout",
      schema: {
        type: "object",
        properties: { align: { type: "enum", values: ["end", "start"], default: "end" } },
        required: ["align"],
      },
      fields: [
        {
          key: "align",
          kind: "select",
          label: "Chevron",
          options: [
            { value: "end", label: "End" },
            { value: "start", label: "Start" },
          ],
        },
      ],
      slots: [{ name: "panels", label: "Panels", accepts: ["accordion-panel"] }],
      parts: ["accordion-panel"],
      render: (props): ExtensionOutputNode =>
        tag(
          "div",
          [
            "cds--emvb-theme",
            "cds--accordion",
            ...(props.align === "start" ? ["cds--accordion--start"] : []),
          ],
          [{ type: "ext-slot", name: "panels" }],
        ),
    },
    {
      name: "accordion-panel",
      label: "Carbon Accordion Panel",
      group: "layout",
      schema: {
        type: "object",
        properties: {
          title: { type: "string", minLength: 1, maxLength: 200, default: "Panel title" },
          open: { type: "boolean", default: false },
        },
        required: ["title", "open"],
      },
      fields: [
        { key: "title", kind: "text", label: "Title" },
        { key: "open", kind: "boolean", label: "Open at first" },
      ],
      slots: [{ name: "content", label: "Content" }],
      // A native <details>: the browser opens and closes it with the keyboard and tells screen
      // readers whether it is expanded, with no script.
      render: (props): ExtensionOutputNode =>
        tag(
          "details",
          ["cds--accordion__item"],
          [
            tag(
              "summary",
              ["cds--accordion__heading"],
              [
                tag(
                  "svg",
                  ["cds--accordion__arrow"],
                  [{ type: "markup", props: { tag: "path", attrs: { d: CHEVRON } } }],
                  {
                    viewBox: "0 0 16 16",
                    width: "16",
                    height: "16",
                    "aria-hidden": "true",
                    focusable: "false",
                  },
                ),
                textTag("div", text(props.title, "Panel title"), ["cds--accordion__title"]),
              ],
            ),
            tag(
              "div",
              ["cds--accordion__wrapper"],
              [tag("div", ["cds--accordion__content"], [{ type: "ext-slot", name: "content" }])],
            ),
          ],
          props.open === true ? { open: "" } : undefined,
        ),
    },
    {
      name: "breadcrumb-trail",
      label: "Carbon Breadcrumb",
      group: "content",
      schema: {
        type: "object",
        properties: {
          items: {
            type: "string",
            maxLength: 4000,
            default: "Home | /\nGuides | /guides\nThis page",
          },
          label: { type: "string", maxLength: 80, default: "Breadcrumb" },
        },
        required: ["items"],
      },
      fields: [
        {
          key: "items",
          kind: "textarea",
          label: "Items (one per line: Label | URL; last is this page)",
        },
        { key: "label", kind: "text", label: "Label for screen readers" },
      ],
      render: (props): ExtensionOutputNode => {
        const items = linesOf(props.items, 20).map(cellsOf);
        return tag(
          "nav",
          ["cds--emvb-theme"],
          [
            tag(
              "ol",
              ["cds--breadcrumb", "cds--breadcrumb--no-trailing-slash"],
              items.map(([label = "", href = ""], i) => {
                if (i === items.length - 1) {
                  return tag(
                    "li",
                    ["cds--breadcrumb-item", "cds--breadcrumb-item--current"],
                    [
                      {
                        type: "markup",
                        props: { tag: "span", text: label, attrs: { "aria-current": "page" } },
                      },
                    ],
                  );
                }
                const safe = href ? sanitizeHref(href) : undefined;
                return tag(
                  "li",
                  ["cds--breadcrumb-item"],
                  [
                    safe
                      ? {
                          type: "markup",
                          props: { tag: "a", text: label, attrs: { href: safe } },
                          extClasses: ["cds--link"],
                        }
                      : textTag("span", label),
                  ],
                );
              }),
            ),
          ],
          { "aria-label": text(props.label, "Breadcrumb") },
        );
      },
    },
    {
      name: "text-link",
      label: "Carbon Link",
      group: "content",
      schema: {
        type: "object",
        properties: {
          text: { type: "string", minLength: 1, maxLength: 200, default: "Read more" },
          href: { type: "string", maxLength: 2000, default: "/" },
          size: { type: "enum", values: [...LINK_SIZES], default: "md" },
          inline: { type: "boolean", default: false },
        },
        required: ["text", "href", "size"],
      },
      fields: [
        { key: "text", kind: "text", label: "Text" },
        { key: "href", kind: "href", label: "URL" },
        {
          key: "size",
          kind: "select",
          label: "Size",
          options: [
            { value: "sm", label: "Small" },
            { value: "md", label: "Medium" },
            { value: "lg", label: "Large" },
          ],
        },
        { key: "inline", kind: "boolean", label: "Inline (underlined, inside text)" },
      ],
      render: (props): ExtensionOutputNode => ({
        id: newNodeId(),
        type: "link",
        props: {
          text: text(props.text, "Read more"),
          href: typeof props.href === "string" ? props.href : "/",
        },
        extClasses: [
          "cds--emvb-theme",
          "cds--link",
          `cds--link--${choice(LINK_SIZES, props.size)}`,
          ...(props.inline === true ? ["cds--link--inline"] : []),
        ],
      }),
    },
    {
      name: "progress-bar",
      label: "Carbon Progress Bar",
      group: "content",
      schema: {
        type: "object",
        properties: {
          label: { type: "string", minLength: 1, maxLength: 200, default: "Progress" },
          value: { type: "number", min: 0, max: 100, default: 40 },
          helper: { type: "string", maxLength: 300, default: "" },
          size: { type: "enum", values: [...PROGRESS_SIZES], default: "big" },
        },
        required: ["label", "value", "size"],
      },
      fields: [
        { key: "label", kind: "text", label: "Label" },
        { key: "value", kind: "number", label: "Value (0 to 100)" },
        { key: "helper", kind: "text", label: "Helper text" },
        { key: "size", kind: "select", label: "Size", options: optionsOf(PROGRESS_SIZES) },
      ],
      render: (props): ExtensionOutputNode => {
        const raw =
          typeof props.value === "number" && Number.isFinite(props.value) ? props.value : 0;
        const value = Math.round(Math.min(100, Math.max(0, raw)));
        const label = text(props.label, "Progress");
        const helper = text(props.helper);
        return {
          ...tag(
            "div",
            [
              "cds--emvb-theme",
              "cds--progress-bar",
              `cds--progress-bar--${choice(PROGRESS_SIZES, props.size)}`,
            ],
            [
              // The percentage is written out, so the value never depends on the bar's colour.
              tag(
                "div",
                ["cds--progress-bar__label"],
                [
                  textTag("span", label, ["cds--progress-bar__label-text"]),
                  textTag("span", `${value}%`),
                ],
              ),
              tag(
                "div",
                ["cds--progress-bar__track"],
                [tag("div", ["cds--progress-bar__bar", "cds--emvb-progress"], [])],
                {
                  role: "progressbar",
                  "aria-label": label,
                  "aria-valuemin": "0",
                  "aria-valuemax": "100",
                  "aria-valuenow": String(value),
                },
              ),
              ...(helper ? [textTag("div", helper, ["cds--progress-bar__helper-text"])] : []),
            ],
          ),
          extVars: { "--cds-emvb-value": String(value / 100) },
        };
      },
    },
    {
      name: "structured-list",
      label: "Carbon Structured List",
      group: "content",
      schema: {
        type: "object",
        properties: {
          rows: {
            type: "string",
            maxLength: 20000,
            default: "Plan | Storage | Support\nLite | 5 GB | Community\nPlus | 50 GB | Email",
          },
          condensed: { type: "boolean", default: false },
        },
        required: ["rows"],
      },
      fields: [
        {
          key: "rows",
          kind: "textarea",
          label: "Rows (first line is the header; cells split by |)",
        },
        { key: "condensed", kind: "boolean", label: "Condensed" },
      ],
      render: (props): ExtensionOutputNode => {
        const { head, body } = tableRows(props.rows);
        const row = (cells: ExtensionOutputNode[], header = false) =>
          tag(
            "tr",
            [
              "cds--structured-list-row",
              ...(header ? ["cds--structured-list-row--header-row"] : []),
            ],
            cells,
          );
        return tag(
          "table",
          [
            "cds--emvb-theme",
            "cds--structured-list",
            ...(props.condensed === true ? ["cds--structured-list--condensed"] : []),
          ],
          [
            tag(
              "thead",
              ["cds--structured-list-thead"],
              [
                row(
                  head.map((cell) => ({
                    type: "markup",
                    props: { tag: "th", text: cell, attrs: { scope: "col" } },
                    extClasses: ["cds--structured-list-th"],
                  })),
                  true,
                ),
              ],
            ),
            tag(
              "tbody",
              ["cds--structured-list-tbody"],
              body.map((cells) =>
                row(cells.map((cell) => textTag("td", cell, ["cds--structured-list-td"]))),
              ),
            ),
          ],
        );
      },
    },
    {
      name: "kit-data-table",
      label: "Carbon Data Table",
      group: "content",
      schema: {
        type: "object",
        properties: {
          title: { type: "string", maxLength: 200, default: "Table title" },
          level: { type: "enum", values: LEVELS, default: "3" },
          description: { type: "string", maxLength: 1000, default: "" },
          rows: {
            type: "string",
            maxLength: 20000,
            default:
              "Name | Status | Region\nLoad balancer 1 | Active | Dallas\nLoad balancer 2 | Disabled | Frankfurt",
          },
          size: { type: "enum", values: [...TABLE_SIZES], default: "lg" },
          zebra: { type: "boolean", default: false },
        },
        required: ["rows", "level", "size"],
      },
      fields: [
        { key: "title", kind: "text", label: "Title (optional)" },
        levelField,
        { key: "description", kind: "text", label: "Description" },
        {
          key: "rows",
          kind: "textarea",
          label: "Rows (first line is the header; cells split by |)",
        },
        {
          key: "size",
          kind: "select",
          label: "Row height",
          options: [
            { value: "xs", label: "Extra small" },
            { value: "sm", label: "Small" },
            { value: "md", label: "Medium" },
            { value: "lg", label: "Large" },
            { value: "xl", label: "Extra large" },
          ],
        },
        { key: "zebra", kind: "boolean", label: "Zebra stripes" },
      ],
      render: (props): ExtensionOutputNode => {
        const title = text(props.title);
        const description = text(props.description);
        const level = LEVELS.includes(String(props.level)) ? String(props.level) : "3";
        const { head, body } = tableRows(props.rows);
        return tag(
          "div",
          ["cds--emvb-theme", "cds--data-table-container"],
          [
            ...(title || description
              ? [
                  tag(
                    "div",
                    ["cds--data-table-header"],
                    [
                      ...(title
                        ? [textTag(`h${level}`, title, ["cds--data-table-header__title"])]
                        : []),
                      ...(description
                        ? [textTag("p", description, ["cds--data-table-header__description"])]
                        : []),
                    ],
                  ),
                ]
              : []),
            // A wide table scrolls sideways; the region takes keyboard focus so it can be scrolled.
            tag(
              "div",
              ["cds--data-table-content"],
              [
                tag(
                  "table",
                  [
                    "cds--data-table",
                    `cds--data-table--${choice(TABLE_SIZES, props.size)}`,
                    ...(props.zebra === true ? ["cds--data-table--zebra"] : []),
                  ],
                  [
                    tag(
                      "thead",
                      [],
                      [
                        tag(
                          "tr",
                          [],
                          head.map((cell) =>
                            tag("th", [], [textTag("div", cell, ["cds--table-header-label"])], {
                              scope: "col",
                            }),
                          ),
                        ),
                      ],
                    ),
                    tag(
                      "tbody",
                      [],
                      body.map((cells) =>
                        tag(
                          "tr",
                          [],
                          cells.map((cell) => textTag("td", cell)),
                        ),
                      ),
                    ),
                  ],
                ),
              ],
              { role: "region", tabindex: "0", "aria-label": title || "Data table" },
            ),
          ],
        );
      },
    },
    {
      name: "code-snippet",
      label: "Carbon Code Snippet",
      group: "content",
      schema: {
        type: "object",
        properties: {
          code: { type: "string", minLength: 1, maxLength: 2000, default: "npm i @perkyzz/emvb" },
          kind: { type: "enum", values: [...SNIPPETS], default: "single" },
          label: { type: "string", maxLength: 80, default: "Code snippet" },
        },
        required: ["code", "kind"],
      },
      fields: [
        { key: "code", kind: "textarea", label: "Code" },
        {
          key: "kind",
          kind: "select",
          label: "Type",
          options: [
            { value: "single", label: "Single line" },
            { value: "multi", label: "Multi-line" },
          ],
        },
        { key: "label", kind: "text", label: "Label for screen readers" },
      ],
      // Static: Carbon's copy button and "show more" need its script. The container takes focus
      // so a keyboard can scroll long code.
      render: (props): ExtensionOutputNode => {
        const kind = choice(SNIPPETS, props.kind);
        const raw = typeof props.code === "string" ? props.code.replace(/\s+$/, "") : "";
        const code = kind === "single" ? raw.replace(/\s*\n\s*/g, " ").trim() : raw;
        return tag(
          "div",
          [
            "cds--emvb-theme",
            "cds--snippet",
            `cds--snippet--${kind}`,
            "cds--snippet--no-copy",
            "cds--emvb-snippet",
          ],
          [
            tag(
              "div",
              ["cds--snippet-container"],
              [tag("pre", [], [textTag("code", code || " ")])],
              {
                role: "region",
                tabindex: "0",
                "aria-label": text(props.label, "Code snippet"),
              },
            ),
          ],
        );
      },
    },
  ],
});

export default carbon;

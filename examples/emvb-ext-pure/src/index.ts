import { defineExtension, type ExtensionOutputNode } from "@perkyzz/emvb";
import { newNodeId, sanitizeHref } from "@perkyzz/emvb/core";

const DEFAULT_LABEL = "Read more";
/** Rows and columns a Table keeps, so its output stays within EmVB's 200-node cap per element. */
const MAX_ROWS = 15;
const MAX_COLUMNS = 8;
const MAX_MENU_ITEMS = 12;
const WIDTHS = ["1", "1-2", "1-3", "2-3", "1-4", "3-4"] as const;
const WIDTH_LABELS: Record<(typeof WIDTHS)[number], string> = {
  "1": "Full width",
  "1-2": "1/2",
  "1-3": "1/3",
  "2-3": "2/3",
  "1-4": "1/4",
  "3-4": "3/4",
};
const TABLE_VARIANTS = ["default", "bordered", "horizontal", "striped"] as const;

const DEFAULT_TABLE = "Plan | Price | Storage\nStarter | Free | 1 GB\nTeam | $8 | 50 GB";
const DEFAULT_MENU = "Home | /\nGuide | /guide\nContact | /contact";

function buttonLabel(text: unknown): string {
  const label = typeof text === "string" ? text.trim() : "";
  return label || DEFAULT_LABEL;
}

const str = (value: unknown, fallback = ""): string =>
  typeof value === "string" ? value : fallback;

/** Non-empty lines of a textarea, each split on `|` into trimmed cells. */
const rowsOf = (text: string): string[][] =>
  text
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => line.split("|").map((cell) => cell.trim()));

const markup = (
  tag: string,
  children: ExtensionOutputNode[] | string,
  extClasses: string[] = [],
  attrs: Record<string, string> = {},
): ExtensionOutputNode => ({
  type: "markup",
  props: { tag, attrs, ...(typeof children === "string" ? { text: children } : {}) },
  ...(typeof children === "string" ? {} : { children }),
  ...(extClasses.length > 0 ? { extClasses } : {}),
});

function renderTable(props: Record<string, unknown>): ExtensionOutputNode {
  const [head = [], ...body] = rowsOf(str(props.rows, DEFAULT_TABLE)).slice(0, MAX_ROWS + 1);
  const columns = Math.min(Math.max(head.length, 1), MAX_COLUMNS);
  const cells = (row: string[]) => Array.from({ length: columns }, (_, i) => row[i] ?? "");
  const caption = str(props.caption).trim();
  const variant = str(props.variant);
  return markup(
    "table",
    [
      ...(caption ? [markup("caption", caption)] : []),
      markup("thead", [
        markup(
          "tr",
          cells(head).map((text) => markup("th", text, [], { scope: "col" })),
        ),
      ]),
      markup(
        "tbody",
        body.map((row) =>
          markup(
            "tr",
            cells(row).map((text) => markup("td", text)),
          ),
        ),
      ),
    ],
    variant === "default" || !TABLE_VARIANTS.includes(variant as never)
      ? ["pure-table"]
      : ["pure-table", `pure-table-${variant}`],
  );
}

function renderMenu(props: Record<string, unknown>): ExtensionOutputNode {
  const current = typeof props.current === "number" ? props.current : 0;
  const items = rowsOf(str(props.items, DEFAULT_MENU)).slice(0, MAX_MENU_ITEMS);
  return markup(
    "nav",
    [
      markup(
        "ul",
        items.flatMap(([label = "", url = ""], i) => {
          const href = sanitizeHref(url);
          // A link without a safe URL is left out; its line still counts for "Current link".
          if (!href) return [];
          const selected = i + 1 === current;
          return markup(
            "li",
            [
              markup("a", label || url, ["pure-menu-link"], {
                href,
                ...(selected ? { "aria-current": "page" } : {}),
              }),
            ],
            selected ? ["pure-menu-item", "pure-menu-selected"] : ["pure-menu-item"],
          );
        }),
        ["pure-menu-list"],
      ),
    ],
    ["pure-menu", "pure-menu-horizontal"],
    { "aria-label": str(props.label).trim() || "Menu" },
  );
}

const pure = defineExtension({
  id: "emvb-ext-pure",
  label: "Pure.css",
  module: import.meta.url,
  classes: {
    prefix: "pure-",
    allow: [
      "pure-button",
      "pure-button-primary",
      "pure-table",
      ...TABLE_VARIANTS.filter((v) => v !== "default").map((v) => `pure-table-${v}`),
      "pure-g",
      ...WIDTHS.map((w) => `pure-u-${w}`),
      "pure-menu",
      "pure-menu-horizontal",
      "pure-menu-list",
      "pure-menu-item",
      "pure-menu-selected",
      "pure-menu-link",
    ],
  },
  css: "./pure.css",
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
    {
      name: "table",
      label: "Pure Table",
      group: "content",
      schema: {
        type: "object",
        properties: {
          caption: { type: "string", maxLength: 200, default: "Plans" },
          rows: { type: "string", maxLength: 8000, default: DEFAULT_TABLE },
          variant: { type: "enum", values: TABLE_VARIANTS, default: "default" },
        },
        required: ["caption", "rows", "variant"],
      },
      fields: [
        { key: "caption", kind: "text", label: "Caption" },
        {
          key: "rows",
          kind: "textarea",
          label: "Rows",
          message: `One row per line, cells separated by |. The first line is the header. Up to ${MAX_ROWS} rows of ${MAX_COLUMNS} columns.`,
        },
        {
          key: "variant",
          kind: "select",
          label: "Variant",
          options: [
            { value: "default", label: "Default" },
            { value: "bordered", label: "Bordered" },
            { value: "horizontal", label: "Horizontal" },
            { value: "striped", label: "Striped" },
          ],
        },
      ],
      render: renderTable,
    },
    {
      name: "horizontal-menu",
      label: "Pure Horizontal Menu",
      group: "content",
      schema: {
        type: "object",
        properties: {
          label: { type: "string", maxLength: 100, default: "Main" },
          items: { type: "string", maxLength: 4000, default: DEFAULT_MENU },
          current: { type: "number", min: 0, max: MAX_MENU_ITEMS, integer: true, default: 1 },
        },
        required: ["label", "items", "current"],
      },
      fields: [
        { key: "label", kind: "text", label: "Menu name" },
        {
          key: "items",
          kind: "textarea",
          label: "Links",
          message: `One link per line: Label | URL. Up to ${MAX_MENU_ITEMS} links; a line without a valid URL is skipped.`,
        },
        {
          key: "current",
          kind: "int",
          label: "Current link",
          min: 0,
          max: MAX_MENU_ITEMS,
          message: "Its position in the list (1 is the first); 0 for none.",
        },
      ],
      render: renderMenu,
    },
    {
      name: "grid-row",
      label: "Pure Grid",
      group: "layout",
      schema: { type: "object", properties: {} },
      fields: [],
      slots: [{ name: "units", label: "Units", accepts: ["grid-unit"] }],
      parts: ["grid-unit"],
      render: () => markup("div", [{ type: "ext-slot", name: "units" }], ["pure-g"]),
    },
    {
      name: "grid-unit",
      label: "Pure Grid Unit",
      group: "layout",
      schema: {
        type: "object",
        properties: { width: { type: "enum", values: WIDTHS, default: "1-2" } },
        required: ["width"],
      },
      fields: [
        {
          key: "width",
          kind: "select",
          label: "Width",
          options: WIDTHS.map((value) => ({ value, label: WIDTH_LABELS[value] })),
        },
      ],
      slots: [{ name: "content", label: "Content" }],
      render: (props) =>
        markup(
          "div",
          [{ type: "ext-slot", name: "content" }],
          [`pure-u-${WIDTHS.includes(props.width as never) ? str(props.width) : "1-2"}`],
        ),
    },
  ],
});

export default pure;

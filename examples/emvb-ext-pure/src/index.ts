import { defineExtension, type ExtensionOutputNode } from "@perkyzz/emvb";
import { newNodeId, sanitizeHref } from "@perkyzz/emvb/core";

const DEFAULT_LABEL = "Read more";
/** Rows and columns a Table keeps, so its output stays within EmVB's 200-node cap per element. */
const MAX_ROWS = 15;
const MAX_COLUMNS = 8;
const MAX_MENU_ITEMS = 12;
/** Lines a Dropdown Menu keeps: its links and their dropdowns stay well under the node cap. */
const MAX_DROPDOWN_LINES = 24;
const MAX_IMAGES = 24;
const WIDTHS = ["1", "1-2", "1-3", "2-3", "1-4", "3-4"] as const;
const WIDTH_LABELS: Record<(typeof WIDTHS)[number], string> = {
  "1": "Full width",
  "1-2": "1/2",
  "1-3": "1/3",
  "2-3": "2/3",
  "1-4": "1/4",
  "3-4": "3/4",
};
/** Pure's responsive grid breakpoints (grids-responsive): sm 35.5em, md 48em, lg 64em, xl 80em. */
const BREAKPOINTS = { sm: "568px", md: "768px", lg: "1024px", xl: "1280px" } as const;
const BREAKPOINT_KEYS = Object.keys(BREAKPOINTS) as (keyof typeof BREAKPOINTS)[];
/** A breakpoint width that adds no class, so the unit keeps its smaller-screen width. */
const SAME = "same";
const BUTTON_VARIANTS = ["default", "primary", "active", "disabled"] as const;
const BUTTON_SIZES = ["xsmall", "small", "default", "large", "xlarge"] as const;
const TABLE_VARIANTS = ["default", "bordered", "horizontal", "striped"] as const;

const DEFAULT_TABLE = "Plan | Price | Storage\nStarter | Free | 1 GB\nTeam | $8 | 50 GB";
const DEFAULT_MENU = "Home | /\nGuide | /guide\nContact | /contact";
const DEFAULT_DROPDOWN =
  "Home | /\nProducts\n- Widgets | /widgets\n- Gadgets | /gadgets\nContact | /contact";
const DEFAULT_IMAGES = "/images/one.jpg | First photo\n/images/two.jpg | Second photo";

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

const isWidth = (value: unknown): value is (typeof WIDTHS)[number] =>
  WIDTHS.includes(value as never);

/** Optional props (absent on 1.5 units): one width per breakpoint, or SAME. */
const breakpointProps = Object.fromEntries(
  BREAKPOINT_KEYS.map((key) => [
    key,
    { type: "enum", values: [SAME, ...WIDTHS], default: SAME } as const,
  ]),
);
const breakpointFields = BREAKPOINT_KEYS.map((key) => ({
  key,
  kind: "select" as const,
  label: `Width from ${BREAKPOINTS[key]}`,
  options: [
    { value: SAME, label: "Same as smaller screens" },
    ...WIDTHS.map((value) => ({ value, label: WIDTH_LABELS[value] })),
  ],
}));
/** `pure-u-<width>` and a `pure-u-<bp>-<width>` per breakpoint that sets one. */
const unitClasses = (props: Record<string, unknown>, fallback: (typeof WIDTHS)[number]) => [
  `pure-u-${isWidth(props.width) ? props.width : fallback}`,
  ...BREAKPOINT_KEYS.flatMap((key) => {
    const width = props[key];
    return isWidth(width) ? [`pure-u-${key}-${width}`] : [];
  }),
];

function renderButton(props: Record<string, unknown>): ExtensionOutputNode {
  const variant = BUTTON_VARIANTS.includes(props.variant as never) ? str(props.variant) : "default";
  const size = BUTTON_SIZES.includes(props.size as never) ? str(props.size) : "default";
  const extClasses = [
    "pure-button",
    ...(variant === "default" ? [] : [`pure-button-${variant}`]),
    ...(size === "default" ? [] : [`pure-button-${size}`]),
  ];
  // A link that looks disabled must not work either: no href, so it is not focusable or followed.
  if (variant === "disabled") {
    return markup("a", buttonLabel(props.text), extClasses, {
      role: "link",
      "aria-disabled": "true",
    });
  }
  return {
    id: newNodeId(),
    type: "link",
    props: {
      text: buttonLabel(props.text),
      href: typeof props.href === "string" ? props.href : "/",
    },
    extClasses,
  };
}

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

type MenuLink = { label: string; href: string; selected: boolean };
type MenuGroup = { label: string; links: MenuLink[] };

/**
 * The menu's links from `Label | URL` lines. With `nested`, a line without a URL starts a
 * dropdown and the `- Label | URL` lines under it are its links.
 */
function menuEntries(text: string, current: number, nested: boolean): (MenuLink | MenuGroup)[] {
  const entries: (MenuLink | MenuGroup)[] = [];
  let group: MenuGroup | undefined;
  rowsOf(text)
    .slice(0, nested ? MAX_DROPDOWN_LINES : MAX_MENU_ITEMS)
    .forEach(([label = "", url = ""], i) => {
      const child = group !== undefined && label.startsWith("-");
      if (nested && !child && !url) {
        group = { label, links: [] };
        entries.push(group);
        return;
      }
      if (!child) group = undefined;
      const href = sanitizeHref(url);
      // A link without a safe URL is left out; its line still counts for "Current link".
      if (!href) return;
      const selected = i + 1 === current;
      const name = child ? label.slice(1).trim() : label;
      (group?.links ?? entries).push({ label: name || url, href, selected });
    });
  return entries.filter((entry) => !("links" in entry) || entry.links.length > 0);
}

const menuLink = ({ label, href, selected }: MenuLink): ExtensionOutputNode =>
  markup(
    "li",
    [
      markup("a", label, ["pure-menu-link"], {
        href,
        ...(selected ? { "aria-current": "page" } : {}),
      }),
    ],
    selected ? ["pure-menu-item", "pure-menu-selected"] : ["pure-menu-item"],
  );

/** A dropdown opens with its summary (a native `<details>`), so it needs no script. */
const menuGroup = ({ label, links }: MenuGroup): ExtensionOutputNode =>
  markup(
    "li",
    [
      markup(
        "details",
        [
          markup("summary", label, ["pure-menu-link"]),
          markup("ul", links.map(menuLink), ["pure-menu-children"]),
        ],
        ["pure-menu-has-children"],
      ),
    ],
    ["pure-menu-item"],
  );

function renderMenu(
  props: Record<string, unknown>,
  layout: "horizontal" | "vertical" | "dropdown",
): ExtensionOutputNode {
  const current = typeof props.current === "number" ? props.current : 0;
  const nested = layout === "dropdown";
  const entries = menuEntries(
    str(props.items, nested ? DEFAULT_DROPDOWN : DEFAULT_MENU),
    current,
    nested,
  );
  return markup(
    "nav",
    [
      markup(
        "ul",
        entries.map((entry) => ("links" in entry ? menuGroup(entry) : menuLink(entry))),
        ["pure-menu-list"],
      ),
    ],
    layout === "vertical" ? ["pure-menu"] : ["pure-menu", "pure-menu-horizontal"],
    { "aria-label": str(props.label).trim() || "Menu" },
  );
}

/** Images from `URL | Alt text` lines, each a `pure-img` in its own grid unit. */
function renderImageGrid(props: Record<string, unknown>): ExtensionOutputNode {
  const units = rowsOf(str(props.images, DEFAULT_IMAGES))
    .slice(0, MAX_IMAGES)
    .flatMap(([url = "", alt = ""]) => {
      const src = sanitizeHref(url);
      if (!src) return [];
      return markup(
        "div",
        [markup("img", [], ["pure-img"], { src, alt, loading: "lazy", decoding: "async" })],
        unitClasses(props, "1-2"),
      );
    });
  return markup("div", units, ["pure-g"]);
}

const menuSchema = (items: string, max: number) => ({
  type: "object" as const,
  properties: {
    label: { type: "string" as const, maxLength: 100, default: "Main" },
    items: { type: "string" as const, maxLength: 4000, default: items },
    current: { type: "number" as const, min: 0, max, integer: true, default: 1 },
  },
  required: ["label", "items", "current"],
});
const menuFields = (max: number, linesHelp: string) => [
  { key: "label", kind: "text" as const, label: "Menu name" },
  { key: "items", kind: "textarea" as const, label: "Links", message: linesHelp },
  {
    key: "current",
    kind: "int" as const,
    label: "Current link",
    min: 0,
    max,
    message: "Its position in the list (1 is the first); 0 for none.",
  },
];
const FLAT_LINES = `One link per line: Label | URL. Up to ${MAX_MENU_ITEMS} links; a line without a valid URL is skipped.`;

const pure = defineExtension({
  id: "emvb-ext-pure",
  label: "Pure.css",
  module: import.meta.url,
  classes: {
    prefix: "pure-",
    allow: [
      "pure-button",
      ...BUTTON_VARIANTS.filter((v) => v !== "default").map((v) => `pure-button-${v}`),
      ...BUTTON_SIZES.filter((v) => v !== "default").map((v) => `pure-button-${v}`),
      "pure-table",
      ...TABLE_VARIANTS.filter((v) => v !== "default").map((v) => `pure-table-${v}`),
      "pure-g",
      ...WIDTHS.map((w) => `pure-u-${w}`),
      ...BREAKPOINT_KEYS.flatMap((key) => WIDTHS.map((w) => `pure-u-${key}-${w}`)),
      "pure-img",
      "pure-menu",
      "pure-menu-horizontal",
      "pure-menu-list",
      "pure-menu-item",
      "pure-menu-selected",
      "pure-menu-link",
      "pure-menu-has-children",
      "pure-menu-children",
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
          variant: { type: "enum", values: BUTTON_VARIANTS, default: "default" },
          // Added in 1.6, so optional: 1.5 buttons have no size.
          size: { type: "enum", values: BUTTON_SIZES, default: "default" },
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
            { value: "active", label: "Active" },
            { value: "disabled", label: "Disabled look (not a working link)" },
          ],
        },
        {
          key: "size",
          kind: "select",
          label: "Size",
          options: [
            { value: "xsmall", label: "Extra small" },
            { value: "small", label: "Small" },
            { value: "default", label: "Default" },
            { value: "large", label: "Large" },
            { value: "xlarge", label: "Extra large" },
          ],
        },
      ],
      render: renderButton,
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
      schema: menuSchema(DEFAULT_MENU, MAX_MENU_ITEMS),
      fields: menuFields(MAX_MENU_ITEMS, FLAT_LINES),
      render: (props) => renderMenu(props, "horizontal"),
    },
    {
      name: "vertical-menu",
      label: "Pure Vertical Menu",
      group: "content",
      schema: menuSchema(DEFAULT_MENU, MAX_MENU_ITEMS),
      fields: menuFields(MAX_MENU_ITEMS, FLAT_LINES),
      render: (props) => renderMenu(props, "vertical"),
    },
    {
      name: "dropdown-menu",
      label: "Pure Dropdown Menu",
      group: "content",
      schema: menuSchema(DEFAULT_DROPDOWN, MAX_DROPDOWN_LINES),
      fields: menuFields(
        MAX_DROPDOWN_LINES,
        `One link per line: Label | URL. A line with only a label starts a dropdown; the lines under it that start with - are its links. Up to ${MAX_DROPDOWN_LINES} lines.`,
      ),
      render: (props) => renderMenu(props, "dropdown"),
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
        // The breakpoint widths were added in 1.6, so they are optional: 1.5 units have none.
        properties: { width: { type: "enum", values: WIDTHS, default: "1-2" }, ...breakpointProps },
        required: ["width"],
      },
      fields: [
        {
          key: "width",
          kind: "select",
          label: "Width",
          options: WIDTHS.map((value) => ({ value, label: WIDTH_LABELS[value] })),
        },
        ...breakpointFields,
      ],
      slots: [{ name: "content", label: "Content" }],
      render: (props) =>
        markup("div", [{ type: "ext-slot", name: "content" }], unitClasses(props, "1-2")),
    },
    {
      name: "image-grid",
      label: "Pure Image Grid",
      group: "content",
      schema: {
        type: "object",
        properties: {
          images: { type: "string", maxLength: 8000, default: DEFAULT_IMAGES },
          width: { type: "enum", values: WIDTHS, default: "1-2" },
          ...breakpointProps,
        },
        required: ["images", "width"],
      },
      fields: [
        {
          key: "images",
          kind: "textarea",
          label: "Images",
          message: `One image per line: URL | Alt text. Leave the alt text empty for a decorative image. Up to ${MAX_IMAGES} images; a line without a valid URL is skipped.`,
        },
        {
          key: "width",
          kind: "select",
          label: "Image width",
          options: WIDTHS.map((value) => ({ value, label: WIDTH_LABELS[value] })),
        },
        ...breakpointFields,
      ],
      render: renderImageGrid,
    },
  ],
});

export default pure;

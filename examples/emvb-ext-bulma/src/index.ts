import { defineExtension, type ExtensionOutputNode } from "@perkyzz/emvb";
import { newNodeId, sanitizeHref } from "@perkyzz/emvb/core";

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

const HERO_SIZES = ["small", "medium", "large", "halfheight", "fullheight"] as const;
const COLUMN_SIZES = [
  "narrow",
  "full",
  "three-quarters",
  "two-thirds",
  "half",
  "one-third",
  "one-quarter",
] as const;
const IMAGE_SIZES = ["48", "64", "96", "128"] as const;
const SEPARATORS = ["arrow", "bullet", "dot", "succeeds"] as const;
const ALIGNS = ["centered", "right"] as const;
const TABLE_OPTIONS = ["bordered", "striped", "narrow", "hoverable", "fullwidth"] as const;
/** Rows and columns a Table keeps, so its output stays within EmVB's 200-node cap per element. */
const MAX_ROWS = 15;
const MAX_COLUMNS = 8;
const MAX_LINKS = 8;
const MAX_LEVEL_ITEMS = 6;
const MAX_PAGES = 999;

const DEFAULT_TABLE = "Plan | Price | Storage\nStarter | Free | 1 GB\nTeam | $8 | 50 GB";
const DEFAULT_TRAIL = "Home | /\nGuides | /guides\nInstall";
const DEFAULT_STATS = "Posts | 3,456\nFollowing | 123\nFollowers | 456K";

const str = (value: unknown, fallback = ""): string =>
  typeof value === "string" ? value : fallback;

const capitalised = (value: string) => value[0]?.toUpperCase() + value.slice(1).replace("-", " ");
const selectField = (key: string, label: string, values: readonly string[]) => ({
  key,
  kind: "select" as const,
  label,
  options: values.map((value) => ({ value, label: capitalised(value) })),
});

/** Non-empty lines of a textarea, each split on `|` into trimmed cells. */
const rowsOf = (value: unknown, fallback: string): string[][] =>
  str(value, fallback)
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

/** Bulma's `bulma-<name>` helper for a boolean prop that is on. */
const flags = (props: Record<string, unknown>, names: readonly string[], form = "is") =>
  names.filter((name) => props[name] === true).map((name) => `bulma-${form}-${name}`);

function renderTable(props: Record<string, unknown>): ExtensionOutputNode {
  const [head = [], ...body] = rowsOf(props.rows, DEFAULT_TABLE).slice(0, MAX_ROWS + 1);
  const columns = Math.min(Math.max(head.length, 1), MAX_COLUMNS);
  const cells = (row: string[]) => Array.from({ length: columns }, (_, i) => row[i] ?? "");
  const caption = str(props.caption).trim();
  return markup(
    "div",
    [
      markup(
        "table",
        [
          ...(caption ? [markup("caption", caption)] : []),
          markup("thead", [
            markup(
              "tr",
              cells(head).map((cell) => markup("th", cell, [], { scope: "col" })),
            ),
          ]),
          markup(
            "tbody",
            body.map((row) =>
              markup(
                "tr",
                cells(row).map((cell) => markup("td", cell)),
              ),
            ),
          ),
        ],
        ["bulma-table", ...flags(props, TABLE_OPTIONS)],
      ),
    ],
    ["bulma-table-container"],
  );
}

function renderBreadcrumb(props: Record<string, unknown>): ExtensionOutputNode {
  const items = rowsOf(props.items, DEFAULT_TRAIL).slice(0, MAX_LINKS);
  const separator = str(props.separator);
  return markup(
    "nav",
    [
      markup(
        "ul",
        items.flatMap(([label = "", url = ""], i) => {
          const href = sanitizeHref(url);
          // The last line is the current page and needs no URL; other lines need a safe one.
          if (i < items.length - 1)
            return href ? markup("li", [markup("a", label, [], { href })]) : [];
          const attrs = { ...(href ? { href } : {}), "aria-current": "page" };
          return markup("li", [markup("a", label || url, [], attrs)], ["bulma-is-active"]);
        }),
      ),
    ],
    SEPARATORS.includes(separator as never)
      ? ["bulma-breadcrumb", `bulma-has-${separator}-separator`]
      : ["bulma-breadcrumb"],
    { "aria-label": text(props.label, "Breadcrumb") },
  );
}

/** Page numbers to show around `current`, with null for a gap of two or more pages. */
function pageWindow(current: number, total: number): (number | null)[] {
  const pages = [...new Set([1, current - 1, current, current + 1, total])]
    .filter((n) => n >= 1 && n <= total)
    .toSorted((a, b) => a - b);
  return pages.flatMap((n, i) => {
    const gap = n - (pages[i - 1] ?? n);
    if (gap === 2) return [n - 1, n];
    return gap > 2 ? [null, n] : [n];
  });
}

function renderPagination(props: Record<string, unknown>): ExtensionOutputNode {
  const total = Math.min(Math.max(Math.trunc(Number(props.pages)) || 1, 1), MAX_PAGES);
  const current = Math.min(Math.max(Math.trunc(Number(props.current)) || 1, 1), total);
  const href = (n: number) =>
    sanitizeHref(str(props.url, "/page/{n}").replaceAll("{n}", String(n)));
  const step = (n: number, label: string, cls: string) => {
    const to = n >= 1 && n <= total ? href(n) : undefined;
    return to
      ? markup("a", label, [cls], { href: to })
      : markup("a", label, [cls, "bulma-is-disabled"], { "aria-disabled": "true" });
  };
  return markup(
    "nav",
    [
      step(current - 1, text(props.previous, "Previous"), "bulma-pagination-previous"),
      step(current + 1, text(props.next, "Next"), "bulma-pagination-next"),
      markup(
        "ul",
        pageWindow(current, total).map((n) => {
          if (n === null) {
            const ellipsis = markup("span", "…", ["bulma-pagination-ellipsis"], {
              "aria-hidden": "true",
            });
            return markup("li", [ellipsis]);
          }
          const to = href(n);
          const own = n === current;
          return markup("li", [
            markup(
              "a",
              String(n),
              own ? ["bulma-pagination-link", "bulma-is-current"] : ["bulma-pagination-link"],
              { ...(to ? { href: to } : {}), ...(own ? { "aria-current": "page" } : {}) },
            ),
          ]);
        }),
        ["bulma-pagination-list"],
      ),
    ],
    ["bulma-pagination", ...modifier(props.align, ALIGNS)],
    { "aria-label": text(props.label, "Pagination") },
  );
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
      "bulma-box",
      "bulma-hero",
      "bulma-hero-body",
      ...HERO_SIZES.map((size) => `bulma-is-${size}`),
      "bulma-title",
      "bulma-subtitle",
      "bulma-is-6",
      "bulma-message",
      "bulma-message-header",
      "bulma-message-body",
      "bulma-columns",
      "bulma-column",
      "bulma-is-mobile",
      "bulma-is-multiline",
      "bulma-is-vcentered",
      ...COLUMN_SIZES.map((size) => `bulma-is-${size}`),
      "bulma-media",
      "bulma-media-left",
      "bulma-media-content",
      "bulma-image",
      ...IMAGE_SIZES.map((size) => `bulma-is-${size}x${size}`),
      "bulma-level",
      "bulma-level-item",
      "bulma-breadcrumb",
      "bulma-is-active",
      ...SEPARATORS.map((separator) => `bulma-has-${separator}-separator`),
      "bulma-pagination",
      "bulma-pagination-previous",
      "bulma-pagination-next",
      "bulma-pagination-list",
      "bulma-pagination-link",
      "bulma-pagination-ellipsis",
      "bulma-is-current",
      "bulma-is-disabled",
      ...ALIGNS.map((align) => `bulma-is-${align}`),
      "bulma-progress",
      "bulma-table-container",
      "bulma-table",
      ...TABLE_OPTIONS.map((option) => `bulma-is-${option}`),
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
    {
      name: "box",
      label: "Bulma Box",
      group: "layout",
      schema: { type: "object", properties: {} },
      fields: [],
      slots: [{ name: "content", label: "Content" }],
      render: () => markup("div", [{ type: "ext-slot", name: "content" }], ["bulma-box"]),
    },
    {
      name: "hero-banner",
      label: "Bulma Hero",
      group: "layout",
      schema: {
        type: "object",
        properties: {
          title: { type: "string", minLength: 1, maxLength: 200, default: "Hero title" },
          subtitle: { type: "string", maxLength: 400, default: "A short line under the title." },
          level: { type: "enum", values: ["1", ...LEVELS], default: "1" },
          color: { ...colorProp, default: "primary" },
          size: { type: "enum", values: ["normal", ...HERO_SIZES], default: "medium" },
        },
        required: ["title", "subtitle", "level", "color", "size"],
      },
      fields: [
        { key: "title", kind: "text", label: "Title" },
        { key: "subtitle", kind: "textarea", label: "Subtitle (optional)" },
        {
          key: "level",
          kind: "select",
          label: "Heading level",
          options: ["1", ...LEVELS].map((value) => ({ value, label: `H${value}` })),
        },
        colorField,
        {
          key: "size",
          kind: "select",
          label: "Height",
          options: [
            { value: "normal", label: "Normal" },
            { value: "small", label: "Small" },
            { value: "medium", label: "Medium" },
            { value: "large", label: "Large" },
            { value: "halfheight", label: "Half the screen" },
            { value: "fullheight", label: "Full screen" },
          ],
        },
      ],
      slots: [{ name: "content", label: "Content" }],
      render: (props): ExtensionOutputNode => {
        const subtitle = str(props.subtitle).trim();
        return markup(
          "section",
          [
            markup(
              "div",
              [
                markup(`h${Number(props.level) || 1}`, text(props.title, "Hero title"), [
                  "bulma-title",
                ]),
                ...(subtitle ? [markup("p", subtitle, ["bulma-subtitle"])] : []),
                { type: "ext-slot", name: "content" },
              ],
              ["bulma-hero-body"],
            ),
          ],
          ["bulma-hero", ...modifier(props.color, COLORS), ...modifier(props.size, HERO_SIZES)],
        );
      },
    },
    {
      name: "message",
      label: "Bulma Message",
      group: "content",
      schema: {
        type: "object",
        properties: {
          title: { type: "string", maxLength: 200, default: "Heads up" },
          text: { type: "string", maxLength: 1000, default: "Add the message text." },
          color: { ...colorProp, default: "info" },
        },
        required: ["title", "text", "color"],
      },
      fields: [
        { key: "title", kind: "text", label: "Title (optional)" },
        { key: "text", kind: "textarea", label: "Text" },
        colorField,
      ],
      slots: [{ name: "body", label: "Body" }],
      render: (props): ExtensionOutputNode => {
        const title = str(props.title).trim();
        const body = str(props.text).trim();
        return markup(
          "article",
          [
            ...(title ? [markup("div", [markup("p", title)], ["bulma-message-header"])] : []),
            markup(
              "div",
              [...(body ? [markup("p", body)] : []), { type: "ext-slot", name: "body" }],
              ["bulma-message-body"],
            ),
          ],
          ["bulma-message", ...modifier(props.color, COLORS)],
        );
      },
    },
    {
      name: "columns",
      label: "Bulma Columns",
      group: "layout",
      schema: {
        type: "object",
        properties: {
          mobile: { type: "boolean", default: false },
          multiline: { type: "boolean", default: false },
          vcentered: { type: "boolean", default: false },
        },
        required: ["mobile", "multiline", "vcentered"],
      },
      fields: [
        { key: "mobile", kind: "boolean", label: "Side by side on phones too" },
        { key: "multiline", kind: "boolean", label: "Wrap columns onto more rows" },
        { key: "vcentered", kind: "boolean", label: "Centre columns vertically" },
      ],
      slots: [{ name: "columns", label: "Columns", accepts: ["column"] }],
      parts: ["column"],
      render: (props) =>
        markup(
          "div",
          [{ type: "ext-slot", name: "columns" }],
          ["bulma-columns", ...flags(props, ["mobile", "multiline", "vcentered"])],
        ),
    },
    {
      name: "column",
      label: "Bulma Column",
      group: "layout",
      schema: {
        type: "object",
        properties: { size: { type: "enum", values: ["auto", ...COLUMN_SIZES], default: "auto" } },
        required: ["size"],
      },
      fields: [selectField("size", "Width", ["auto", ...COLUMN_SIZES])],
      slots: [{ name: "content", label: "Content" }],
      render: (props) =>
        markup(
          "div",
          [{ type: "ext-slot", name: "content" }],
          ["bulma-column", ...modifier(props.size, COLUMN_SIZES)],
        ),
    },
    {
      name: "media-object",
      label: "Bulma Media Object",
      group: "layout",
      schema: {
        type: "object",
        properties: {
          image: { type: "string", maxLength: 2000, default: "" },
          alt: { type: "string", maxLength: 300, default: "" },
          imageSize: { type: "enum", values: IMAGE_SIZES, default: "64" },
        },
        required: ["image", "alt", "imageSize"],
      },
      fields: [
        { key: "image", kind: "href", label: "Image URL" },
        { key: "alt", kind: "text", label: "Image description (alt text)" },
        {
          key: "imageSize",
          kind: "select",
          label: "Image size",
          options: IMAGE_SIZES.map((value) => ({ value, label: `${value} px` })),
        },
      ],
      slots: [{ name: "content", label: "Content" }],
      render: (props): ExtensionOutputNode => {
        const src = sanitizeHref(str(props.image).trim());
        const size = IMAGE_SIZES.includes(props.imageSize as never) ? str(props.imageSize) : "64";
        const image = markup("img", [], [], {
          src: src ?? "",
          alt: str(props.alt).trim(),
          width: size,
          height: size,
          loading: "lazy",
        });
        return markup(
          "article",
          [
            // Without a usable image URL the media object is its content alone.
            ...(src
              ? [
                  markup(
                    "figure",
                    [markup("p", [image], ["bulma-image", `bulma-is-${size}x${size}`])],
                    ["bulma-media-left"],
                  ),
                ]
              : []),
            markup("div", [{ type: "ext-slot", name: "content" }], ["bulma-media-content"]),
          ],
          ["bulma-media"],
        );
      },
    },
    {
      name: "level",
      label: "Bulma Level",
      group: "content",
      schema: {
        type: "object",
        properties: { items: { type: "string", maxLength: 2000, default: DEFAULT_STATS } },
        required: ["items"],
      },
      fields: [
        {
          key: "items",
          kind: "textarea",
          label: "Items",
          message: `One item per line: Label | Value. Up to ${MAX_LEVEL_ITEMS} items.`,
        },
      ],
      render: (props) =>
        markup(
          "div",
          rowsOf(props.items, DEFAULT_STATS)
            .slice(0, MAX_LEVEL_ITEMS)
            .map(([label = "", value = ""]) =>
              markup(
                "div",
                [
                  markup("div", [
                    markup("p", label, ["bulma-subtitle", "bulma-is-6"]),
                    markup("p", value, ["bulma-title"]),
                  ]),
                ],
                ["bulma-level-item"],
              ),
            ),
          ["bulma-level"],
        ),
    },
    {
      name: "breadcrumb",
      label: "Bulma Breadcrumb",
      group: "content",
      schema: {
        type: "object",
        properties: {
          label: { type: "string", maxLength: 100, default: "Breadcrumb" },
          items: { type: "string", maxLength: 4000, default: DEFAULT_TRAIL },
          separator: { type: "enum", values: ["slash", ...SEPARATORS], default: "slash" },
        },
        required: ["label", "items", "separator"],
      },
      fields: [
        { key: "label", kind: "text", label: "Name for screen readers" },
        {
          key: "items",
          kind: "textarea",
          label: "Links",
          message: `One link per line: Label | URL. The last line is the current page and needs no URL. Up to ${MAX_LINKS} lines.`,
        },
        selectField("separator", "Separator", ["slash", ...SEPARATORS]),
      ],
      render: renderBreadcrumb,
    },
    {
      name: "kit-pagination",
      label: "Bulma Pagination",
      group: "content",
      schema: {
        type: "object",
        properties: {
          label: { type: "string", maxLength: 100, default: "Pagination" },
          pages: { type: "number", min: 1, max: MAX_PAGES, integer: true, default: 10 },
          current: { type: "number", min: 1, max: MAX_PAGES, integer: true, default: 1 },
          url: { type: "string", maxLength: 2000, default: "/page/{n}" },
          previous: { type: "string", maxLength: 60, default: "Previous" },
          next: { type: "string", maxLength: 60, default: "Next" },
          align: { type: "enum", values: ["left", ...ALIGNS], default: "left" },
        },
        required: ["label", "pages", "current", "url", "previous", "next", "align"],
      },
      fields: [
        { key: "label", kind: "text", label: "Name for screen readers" },
        { key: "pages", kind: "int", label: "Number of pages", min: 1, max: MAX_PAGES },
        { key: "current", kind: "int", label: "Current page", min: 1, max: MAX_PAGES },
        {
          key: "url",
          kind: "text",
          label: "Page URL",
          message: "{n} is replaced by the page number, such as /blog/page/{n}.",
        },
        { key: "previous", kind: "text", label: "Previous link text" },
        { key: "next", kind: "text", label: "Next link text" },
        selectField("align", "Alignment", ["left", ...ALIGNS]),
      ],
      render: renderPagination,
    },
    {
      name: "kit-progress",
      label: "Bulma Progress",
      group: "content",
      schema: {
        type: "object",
        properties: {
          label: { type: "string", minLength: 1, maxLength: 200, default: "Progress" },
          value: { type: "number", min: 0, max: 100, integer: true, default: 60 },
          color: { ...colorProp, default: "primary" },
        },
        required: ["label", "value", "color"],
      },
      fields: [
        { key: "label", kind: "text", label: "Label" },
        { key: "value", kind: "int", label: "Value (%)", min: 0, max: 100 },
        colorField,
      ],
      render: (props): ExtensionOutputNode[] => {
        const value = Math.min(Math.max(Math.round(Number(props.value)) || 0, 0), 100);
        const label = text(props.label, "Progress");
        return [
          markup("p", `${label}: ${value}%`, [], { "aria-hidden": "true" }),
          {
            ...markup("div", [], ["bulma-progress", ...modifier(props.color, COLORS)], {
              role: "progressbar",
              "aria-label": label,
              "aria-valuemin": "0",
              "aria-valuemax": "100",
              "aria-valuenow": String(value),
              "aria-valuetext": `${value}%`,
            }),
            extVars: { "--bulma-progress-fill": `${value}%` },
          },
        ];
      },
    },
    {
      name: "table",
      label: "Bulma Table",
      group: "content",
      schema: {
        type: "object",
        properties: {
          caption: { type: "string", maxLength: 200, default: "Plans" },
          rows: { type: "string", maxLength: 8000, default: DEFAULT_TABLE },
          bordered: { type: "boolean", default: false },
          striped: { type: "boolean", default: true },
          narrow: { type: "boolean", default: false },
          hoverable: { type: "boolean", default: false },
          fullwidth: { type: "boolean", default: true },
        },
        required: ["caption", "rows", ...TABLE_OPTIONS],
      },
      fields: [
        { key: "caption", kind: "text", label: "Caption" },
        {
          key: "rows",
          kind: "textarea",
          label: "Rows",
          message: `One row per line, cells separated by |. The first line is the header. Up to ${MAX_ROWS} rows of ${MAX_COLUMNS} columns.`,
        },
        { key: "bordered", kind: "boolean", label: "Borders" },
        { key: "striped", kind: "boolean", label: "Striped rows" },
        { key: "narrow", kind: "boolean", label: "Compact cells" },
        { key: "hoverable", kind: "boolean", label: "Highlight the row under the pointer" },
        { key: "fullwidth", kind: "boolean", label: "Full width" },
      ],
      render: renderTable,
    },
  ],
});

export default bulma;

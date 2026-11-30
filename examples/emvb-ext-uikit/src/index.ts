import { defineExtension, type ExtensionOutputNode } from "@perkyzz/emvb";
import { type ExtensionRenderContext, newNodeId, sanitizeHref } from "@perkyzz/emvb/core";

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

const LABELS = ["default", "success", "warning", "danger"] as const;
const COLUMNS = ["1", "2", "3", "4", "5", "6"] as const;
const GAPS = ["default", "small", "medium", "large", "collapse"] as const;
const SECTIONS = ["default", "muted", "primary", "secondary"] as const;
const SECTION_SIZES = ["default", "xsmall", "small", "large", "xlarge"] as const;
const OVERLAYS = ["default", "primary"] as const;
const OVERLAY_POSITIONS = ["bottom", "top", "center"] as const;
const SUBNAVS = ["default", "divider", "pill"] as const;
const SWITCHERS = ["tab", "pill"] as const;
const ARTICLE_LEVELS = ["1", ...LEVELS] as const;
const MAX_LINKS = 12;
const MAX_TABS = 12;
const DEFAULT_TRAIL = "Home | /\nGuides | /guides\nInstall";
const DEFAULT_SUBNAV = "All\nNews | /news\nGuides | /guides";
const DEFAULT_TABS = "Overview\nDetails";

const label = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);
const variantField = (values: readonly string[]) => ({
  key: "variant",
  kind: "select" as const,
  label: "Style",
  options: values.map((value) => ({ value, label: label(value) })),
});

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

/** Non-empty lines of a textarea, each split on the first `|` into a trimmed label and URL. */
const linesOf = (value: unknown, fallback: string, max: number): [string, string][] =>
  (typeof value === "string" ? value : fallback)
    .split("\n")
    .filter((line) => line.trim() !== "")
    .slice(0, max)
    .map((line) => {
      const [text = "", ...url] = line.split("|");
      return [text.trim(), url.join("|").trim()];
    });

/** An editor-only hint in a container whose slot is still empty; the public page never gets it. */
const hint = (ctx: ExtensionRenderContext, text: string): ExtensionOutputNode[] =>
  ctx.mode === "editor" && ctx.childCount === 0 ? [markup("div", text, ["uk-placeholder"])] : [];

const slot = (name: string): ExtensionOutputNode => ({ type: "ext-slot", name });

/** UIkit's close icon button; its JS draws the icon. */
const closeButton = (extClasses: string[]): ExtensionOutputNode =>
  markup("button", [], [...extClasses, "uk-close"], {
    type: "button",
    "aria-label": "Close",
    "data-uk-close": "",
  });

/** A named navigation landmark with UIkit's list of links; a line without a URL is the current page. */
function linkNav(
  props: Record<string, unknown>,
  list: string[],
  lines: [string, string][],
  current: (index: number, url: string) => boolean,
): ExtensionOutputNode {
  return markup(
    "nav",
    [
      markup(
        "ul",
        lines.flatMap(([text, url], i) => {
          if (current(i, url)) {
            return markup(
              "li",
              [markup("span", text || url, [], { "aria-current": "page" })],
              ["uk-active"],
            );
          }
          const href = sanitizeHref(url);
          return href && text ? markup("li", [markup("a", text, [], { href })]) : [];
        }),
        list,
      ),
    ],
    [],
    { "aria-label": textOr(props.label, "Breadcrumb") },
  );
}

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
      "uk-alert-close",
      "uk-close",
      "uk-placeholder",
      "uk-label",
      ...LABELS.slice(1).map((v) => `uk-label-${v}`),
      "uk-grid",
      ...GAPS.slice(1).map((v) => `uk-grid-${v}`),
      "uk-child-width-1-1",
      ...COLUMNS.map((n) => `uk-child-width-1-${n}@m`),
      "uk-inline",
      "uk-overlay",
      ...OVERLAYS.map((v) => `uk-overlay-${v}`),
      ...OVERLAY_POSITIONS.map((v) => `uk-position-${v}`),
      "uk-section",
      ...SECTIONS.map((v) => `uk-section-${v}`),
      ...SECTION_SIZES.slice(1).map((v) => `uk-section-${v}`),
      "uk-container",
      "uk-subnav",
      "uk-subnav-divider",
      "uk-subnav-pill",
      "uk-active",
      "uk-breadcrumb",
      "uk-article",
      "uk-article-title",
      "uk-article-meta",
      "uk-tab",
      "uk-switcher",
      "uk-slider-items",
      "uk-slidenav",
      "uk-slidenav-container",
      "uk-modal",
      "uk-modal-dialog",
      "uk-modal-body",
      "uk-modal-title",
      "uk-modal-close-default",
      "uk-open",
    ],
  },
  css: "./uikit.css",
  // UIkit's own core bundle and its Slider component, unchanged: they run the Accordion, the closable
  // Alert, Grid, Switcher, Slider and Modal (no icon set; core draws the close and arrow icons).
  runtime: "./uikit-runtime.min.js",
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
      render: (props, ctx): ExtensionOutputNode => {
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
            ...hint(ctx, "Add elements to the card"),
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
          closable: { type: "boolean", default: false },
        },
        required: ["text", "variant"],
      },
      fields: [
        { key: "text", kind: "textarea", label: "Text" },
        variantField(ALERTS),
        { key: "closable", kind: "boolean", label: "Close button" },
      ],
      render: (props): ExtensionOutputNode => {
        const text = textOr(props.text, "Your changes were saved.");
        const classes = ["uk-alert", `uk-alert-${oneOf(props.variant, ALERTS)}`];
        // Without a close button the output is 1.5's, so existing pages render unchanged.
        if (props.closable !== true) return markup("div", text, classes);
        return markup("div", [closeButton(["uk-alert-close"]), markup("p", text)], classes, {
          "data-uk-alert": "",
        });
      },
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
      render: (_props, ctx): ExtensionOutputNode => ({
        type: "markup",
        props: { tag: "div", attrs: { "data-uk-accordion": "" } },
        extClasses: ["uk-accordion", "uk-accordion-default"],
        children: [{ type: "ext-slot", name: "items" }, ...hint(ctx, "Add UIkit Accordion Items")],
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
    {
      name: "kit-label",
      label: "UIkit Label",
      group: "content",
      schema: {
        type: "object",
        properties: {
          text: { type: "string", minLength: 1, maxLength: 60, default: "New" },
          variant: { type: "enum", values: [...LABELS], default: "default" },
        },
        required: ["text", "variant"],
      },
      fields: [{ key: "text", kind: "text", label: "Text" }, variantField(LABELS)],
      render: (props): ExtensionOutputNode => {
        const variant = oneOf(props.variant, LABELS);
        return markup(
          "span",
          textOr(props.text, "New"),
          variant === "default" ? ["uk-label"] : ["uk-label", `uk-label-${variant}`],
        );
      },
    },
    {
      name: "kit-grid",
      label: "UIkit Grid",
      group: "layout",
      schema: {
        type: "object",
        properties: {
          columns: { type: "enum", values: [...COLUMNS], default: "3" },
          gap: { type: "enum", values: [...GAPS], default: "default" },
        },
        required: ["columns", "gap"],
      },
      fields: [
        {
          key: "columns",
          kind: "select",
          label: "Columns from 960 px (one column below)",
          options: COLUMNS.map((value) => ({ value, label: value })),
        },
        { ...variantField(GAPS), key: "gap", label: "Gap" },
      ],
      slots: [{ name: "items", label: "Items" }],
      // UIkit's JS marks the first column and the wrapped rows so their gaps line up.
      render: (props, ctx): ExtensionOutputNode => {
        const gap = oneOf(props.gap, GAPS);
        return markup(
          "div",
          [slot("items"), ...hint(ctx, "Add elements to the grid")],
          [
            "uk-grid",
            ...(gap === "default" ? [] : [`uk-grid-${gap}`]),
            "uk-child-width-1-1",
            `uk-child-width-1-${oneOf(props.columns, COLUMNS)}@m`,
          ],
          { "data-uk-grid": "" },
        );
      },
    },
    {
      name: "overlay",
      label: "UIkit Overlay",
      group: "content",
      schema: {
        type: "object",
        properties: {
          text: { type: "string", maxLength: 500, default: "Caption over the image" },
          variant: { type: "enum", values: [...OVERLAYS], default: "default" },
          position: { type: "enum", values: [...OVERLAY_POSITIONS], default: "bottom" },
        },
        required: ["variant", "position"],
      },
      fields: [
        { key: "text", kind: "textarea", label: "Overlay text" },
        variantField(OVERLAYS),
        { ...variantField(OVERLAY_POSITIONS), key: "position", label: "Position" },
      ],
      slots: [{ name: "media", label: "Image", accepts: ["image"] }],
      render: (props, ctx): ExtensionOutputNode => {
        const text = typeof props.text === "string" ? props.text.trim() : "";
        return markup(
          "div",
          [
            slot("media"),
            ...hint(ctx, "Add an Image"),
            ...(text
              ? [
                  markup(
                    "div",
                    [markup("p", text)],
                    [
                      "uk-overlay",
                      `uk-overlay-${oneOf(props.variant, OVERLAYS)}`,
                      `uk-position-${oneOf(props.position, OVERLAY_POSITIONS)}`,
                    ],
                  ),
                ]
              : []),
          ],
          ["uk-inline"],
        );
      },
    },
    {
      name: "kit-section",
      label: "UIkit Section",
      group: "layout",
      schema: {
        type: "object",
        properties: {
          variant: { type: "enum", values: [...SECTIONS], default: "default" },
          size: { type: "enum", values: [...SECTION_SIZES], default: "default" },
        },
        required: ["variant", "size"],
      },
      fields: [
        variantField(SECTIONS),
        { ...variantField(SECTION_SIZES), key: "size", label: "Padding" },
      ],
      slots: [{ name: "content", label: "Content" }],
      render: (props, ctx): ExtensionOutputNode => {
        const size = oneOf(props.size, SECTION_SIZES);
        return markup(
          "section",
          [
            markup(
              "div",
              [slot("content"), ...hint(ctx, "Add elements to the section")],
              ["uk-container"],
            ),
          ],
          [
            "uk-section",
            `uk-section-${oneOf(props.variant, SECTIONS)}`,
            ...(size === "default" ? [] : [`uk-section-${size}`]),
          ],
        );
      },
    },
    {
      name: "subnav",
      label: "UIkit Subnav",
      group: "content",
      schema: {
        type: "object",
        properties: {
          label: { type: "string", maxLength: 100, default: "Sections" },
          items: { type: "string", maxLength: 4000, default: DEFAULT_SUBNAV },
          variant: { type: "enum", values: [...SUBNAVS], default: "default" },
        },
        required: ["label", "items", "variant"],
      },
      fields: [
        { key: "label", kind: "text", label: "Name for screen readers" },
        {
          key: "items",
          kind: "textarea",
          label: "Links",
          message: `One link per line: Label | URL. A line without a URL is the current page. Up to ${MAX_LINKS} lines.`,
        },
        variantField(SUBNAVS),
      ],
      render: (props): ExtensionOutputNode => {
        const variant = oneOf(props.variant, SUBNAVS);
        return linkNav(
          { label: textOr(props.label, "Sections") },
          variant === "default" ? ["uk-subnav"] : ["uk-subnav", `uk-subnav-${variant}`],
          linesOf(props.items, DEFAULT_SUBNAV, MAX_LINKS),
          (_, url) => url === "",
        );
      },
    },
    {
      name: "breadcrumb",
      label: "UIkit Breadcrumb",
      group: "content",
      schema: {
        type: "object",
        properties: {
          label: { type: "string", maxLength: 100, default: "Breadcrumb" },
          items: { type: "string", maxLength: 4000, default: DEFAULT_TRAIL },
        },
        required: ["label", "items"],
      },
      fields: [
        { key: "label", kind: "text", label: "Name for screen readers" },
        {
          key: "items",
          kind: "textarea",
          label: "Links",
          message: `One link per line: Label | URL. The last line is the current page and needs no URL. Up to ${MAX_LINKS} lines.`,
        },
      ],
      render: (props): ExtensionOutputNode => {
        const lines = linesOf(props.items, DEFAULT_TRAIL, MAX_LINKS);
        return linkNav(props, ["uk-breadcrumb"], lines, (i) => i === lines.length - 1);
      },
    },
    {
      name: "article",
      label: "UIkit Article",
      group: "layout",
      schema: {
        type: "object",
        properties: {
          title: { type: "string", maxLength: 200, default: "Article title" },
          level: { type: "enum", values: [...ARTICLE_LEVELS], default: "2" },
          meta: {
            type: "string",
            maxLength: 300,
            default: "Written by Jane Doe on 12 April 2026.",
          },
        },
        required: ["level"],
      },
      fields: [
        { key: "title", kind: "text", label: "Title (optional)" },
        {
          key: "level",
          kind: "select",
          label: "Title heading level",
          options: ARTICLE_LEVELS.map((value) => ({ value, label: `H${value}` })),
        },
        { key: "meta", kind: "text", label: "Meta line (optional)" },
      ],
      slots: [{ name: "body", label: "Body" }],
      render: (props, ctx): ExtensionOutputNode => {
        const title = typeof props.title === "string" ? props.title.trim() : "";
        const meta = typeof props.meta === "string" ? props.meta.trim() : "";
        return markup(
          "article",
          [
            ...(title
              ? [markup(`h${oneOf(props.level, ARTICLE_LEVELS)}`, title, ["uk-article-title"])]
              : []),
            ...(meta ? [markup("p", meta, ["uk-article-meta"])] : []),
            slot("body"),
            ...hint(ctx, "Add the article's text"),
          ],
          ["uk-article"],
        );
      },
    },
    {
      name: "switcher",
      label: "UIkit Switcher",
      group: "layout",
      schema: {
        type: "object",
        properties: {
          label: { type: "string", maxLength: 100, default: "Tabs" },
          tabs: { type: "string", maxLength: 2000, default: DEFAULT_TABS },
          variant: { type: "enum", values: [...SWITCHERS], default: "tab" },
        },
        required: ["label", "tabs", "variant"],
      },
      fields: [
        { key: "label", kind: "text", label: "Name for screen readers" },
        {
          key: "tabs",
          kind: "textarea",
          label: "Tab titles",
          message: `One title per line, in the order of the UIkit Switcher Panes inside. Up to ${MAX_TABS}.`,
        },
        variantField(SWITCHERS),
      ],
      slots: [{ name: "panes", label: "Panes", accepts: ["switcher-pane"] }],
      parts: ["switcher-pane"],
      // UIkit's JS makes the list a tablist: roles, aria-selected, arrow keys, Home and End. The
      // editor shows every pane, one under the other, since its canvas runs no script.
      render: (props, ctx): ExtensionOutputNode[] => {
        const titles = linesOf(props.tabs, DEFAULT_TABS, MAX_TABS).map(([text]) => text || "Tab");
        return [
          markup(
            "ul",
            titles.map((title, i) =>
              markup(
                "li",
                [markup("button", title, [], { type: "button" })],
                i === 0 ? ["uk-active"] : [],
              ),
            ),
            oneOf(props.variant, SWITCHERS) === "tab"
              ? ["uk-tab"]
              : ["uk-subnav", "uk-subnav-pill"],
            { "data-uk-switcher": "", "aria-label": textOr(props.label, "Tabs") },
          ),
          markup(
            "div",
            [slot("panes"), ...hint(ctx, "Add UIkit Switcher Panes, one per tab title")],
            ctx.mode === "editor" ? [] : ["uk-switcher"],
          ),
        ];
      },
    },
    {
      name: "switcher-pane",
      label: "UIkit Switcher Pane",
      group: "layout",
      schema: { type: "object", properties: {} },
      fields: [],
      slots: [{ name: "content", label: "Content" }],
      render: (_props, ctx): ExtensionOutputNode[] => [
        slot("content"),
        ...hint(ctx, "Add this tab's content"),
      ],
    },
    {
      name: "slider",
      label: "UIkit Slider",
      group: "layout",
      schema: {
        type: "object",
        properties: {
          label: { type: "string", maxLength: 100, default: "Slider" },
          columns: { type: "enum", values: [...COLUMNS], default: "3" },
        },
        required: ["label", "columns"],
      },
      fields: [
        { key: "label", kind: "text", label: "Name for screen readers" },
        {
          key: "columns",
          kind: "select",
          label: "Slides in view from 960 px (one below)",
          options: COLUMNS.map((value) => ({ value, label: value })),
        },
      ],
      slots: [{ name: "slides", label: "Slides" }],
      // UIkit's JS slides the list, labels each slide, hides the ones out of view from screen
      // readers and keyboards, and hides the arrows when every slide fits. The editor's canvas runs
      // no script, so it wraps the slides instead.
      render: (props, ctx): ExtensionOutputNode => {
        const arrow = (direction: "previous" | "next", text: string) =>
          markup("button", [], ["uk-slidenav"], {
            type: "button",
            "aria-label": text,
            [`data-uk-slidenav-${direction}`]: "",
            "data-uk-slider-item": direction,
          });
        const editor = ctx.mode === "editor";
        return markup(
          "div",
          [
            markup(
              "div",
              [slot("slides"), ...hint(ctx, "Add elements, one per slide")],
              [
                ...(editor ? [] : ["uk-slider-items"]),
                "uk-grid",
                "uk-child-width-1-1",
                `uk-child-width-1-${oneOf(props.columns, COLUMNS)}@m`,
              ],
            ),
            markup(
              "div",
              [arrow("previous", "Previous slide"), arrow("next", "Next slide")],
              ["uk-slidenav-container"],
            ),
          ],
          [],
          { "data-uk-slider": "", role: "region", "aria-label": textOr(props.label, "Slider") },
        );
      },
    },
    {
      name: "modal",
      label: "UIkit Modal",
      group: "layout",
      schema: {
        type: "object",
        properties: {
          button: { type: "string", minLength: 1, maxLength: 200, default: "Open dialog" },
          variant: { type: "enum", values: [...BUTTONS], default: "primary" },
          title: { type: "string", maxLength: 200, default: "Dialog title" },
          level: { type: "enum", values: [...LEVELS], default: "2" },
        },
        required: ["button", "variant", "level"],
      },
      fields: [
        { key: "button", kind: "text", label: "Button text" },
        { ...variantField(BUTTONS), label: "Button style" },
        { key: "title", kind: "text", label: "Dialog title (optional)" },
        {
          key: "level",
          kind: "select",
          label: "Title heading level",
          options: LEVELS.map((value) => ({ value, label: `H${value}` })),
        },
      ],
      slots: [{ name: "body", label: "Body" }],
      // On the page the dialog is closed until the button opens it; UIkit's JS gives it the dialog
      // role, moves focus into it, keeps focus there, closes it with Escape and returns focus to the
      // button. The modal stays where it is written (`container: false`), inside the kit's scope.
      // In the editor the dialog is drawn open under the button, so its content can be edited.
      render: (props, ctx): ExtensionOutputNode[] => {
        const button = textOr(props.button, "Open dialog");
        const title = typeof props.title === "string" ? props.title.trim() : "";
        const editor = ctx.mode === "editor";
        const dialog = markup(
          "div",
          [
            closeButton(["uk-modal-close-default"]),
            ...(title
              ? [
                  markup(`h${oneOf(props.level, LEVELS)}`, title, ["uk-modal-title"], {
                    id: "modal-title",
                  }),
                ]
              : []),
            slot("body"),
            ...hint(ctx, "Add the dialog's content"),
          ],
          ["uk-modal-dialog", "uk-modal-body"],
          title ? { "aria-labelledby": "modal-title" } : { "aria-label": button },
        );
        return [
          markup("button", button, ["uk-button", `uk-button-${oneOf(props.variant, BUTTONS)}`], {
            type: "button",
            "aria-haspopup": "dialog",
            "aria-expanded": "false",
            "data-uk-toggle": "target: + .uk-modal",
          }),
          editor
            ? markup("div", [dialog], ["uk-open"])
            : markup("div", [dialog], ["uk-modal"], { "data-uk-modal": "container: false" }),
        ];
      },
    },
  ],
});

export default uikit;

import { resolveBinding } from "../data/bindings.ts";
import type { VNode } from "../render/vnode.ts";
import { DATA_TABLE_ROWS, type DataTableNode } from "../schema/layout.ts";
import { DEFAULT_DATA_TABLE_ROWS } from "../theme/data-tables.ts";
import type { ThemePostFields } from "../theme/dynamic.ts";
import { visitorText } from "../visitor-text.ts";
import type { ElementDefinition } from "./definition.ts";

export function renderDataTable(
  node: DataTableNode,
  attrs: Record<string, string>,
  entries?: readonly ThemePostFields[],
  lang?: string,
): VNode {
  const t = (text: string) => visitorText(text, lang);
  const { props } = node;
  const columns = props.columns;
  const fields = props.fields ?? [];
  const rows = props.collection
    ? (entries ?? [])
        .slice(0, props.limit ?? DEFAULT_DATA_TABLE_ROWS)
        .map((entry) =>
          fields.map((key) => resolveBinding({ source: "post", key }, { post: entry }) ?? ""),
        )
    : (props.rows ?? []).map((row) => row.split(row.includes("\t") ? "\t" : "|", columns.length));
  const caption = props.caption?.trim();
  const body: VNode[] = rows.map((row) => ({
    tag: "tr",
    attrs: {},
    children: columns.map((_column, index) => ({
      tag: "td",
      attrs: {},
      children: [row[index]?.trim() ?? ""],
    })),
  }));
  if (rows.length === 0 && props.collection)
    body.push({
      tag: "tr",
      attrs: {},
      children: [
        {
          tag: "td",
          attrs: { colspan: String(columns.length) },
          children: [t("No entries to display.")],
        },
      ],
    });
  const children: VNode[] = caption ? [{ tag: "caption", attrs: {}, children: [caption] }] : [];
  children.push(
    {
      tag: "thead",
      attrs: {},
      children: [
        {
          tag: "tr",
          attrs: {},
          children: columns.map((column) => ({
            tag: "th",
            attrs: { scope: "col" },
            children: [column],
          })),
        },
      ],
    },
    { tag: "tbody", attrs: {}, children: body },
  );
  return {
    tag: "div",
    attrs: { ...attrs, role: "region", "aria-label": t("Scrollable data table"), tabindex: "0" },
    children: [{ tag: "table", attrs: caption ? {} : { "aria-label": t("Data table") }, children }],
  };
}

export const dataTable: ElementDefinition<DataTableNode> = {
  baseCss:
    ".emvb-data-table{max-width:100%;min-width:0;overflow:auto}" +
    ".emvb-data-table table{border-collapse:collapse;width:100%;text-align:start}" +
    ".emvb-data-table :is(th,td){text-align:start;min-width:7rem;padding:.6em .8em;border-block-end:1px solid color-mix(in srgb,currentColor 25%,transparent);overflow-wrap:anywhere}" +
    ".emvb-data-table caption{text-align:start;font-weight:600;padding-block-end:.5em}",
  defaults: () => ({
    type: "data-table",
    props: { columns: ["Name", "Details"], rows: ["First item | Description"] },
  }),
  descriptor: {
    type: "data-table",
    name: "Data table",
    group: "content",
    defaultTab: "content",
    fields: [
      { key: "caption", kind: "text", label: "Caption", optional: true },
      {
        key: "columns",
        kind: "list-items",
        label: "Column headings",
        message: "One heading per line.",
      },
      {
        key: "rows",
        kind: "list-items",
        label: "Manual rows",
        message: "One row per line. Separate cells with | or paste tab-separated cells.",
        optional: true,
      },
      {
        key: "collection",
        kind: "text",
        label: "Collection",
        message: "Use a collection slug, such as posts. Leave blank to show manual rows.",
        optional: true,
      },
      {
        key: "fields",
        kind: "list-items",
        label: "Collection field keys",
        message: "One field key per line, in the same order as the headings.",
        optional: true,
      },
      {
        key: "limit",
        kind: "int",
        label: "Maximum collection rows",
        max: DATA_TABLE_ROWS,
        optional: true,
      },
    ],
  },
  build: (node, attrs) => renderDataTable(node, attrs),
};

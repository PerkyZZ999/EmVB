import { LOOP_ORDER_OPTIONS, type LoopFilterControls } from "../theme/loop-filters.ts";
import { visitorText } from "../visitor-text.ts";
import type { VNode } from "./vnode.ts";

export const LOOP_FILTER_CSS =
  ".emvb-loop-filters{display:flex;flex-wrap:wrap;align-items:end;gap:.75rem}" +
  ".emvb-loop-filters label{display:grid;gap:.25rem}" +
  ".emvb-loop-filters :is(select,button){font:inherit}";

function select(
  label: string,
  name: string,
  selected: string,
  options: readonly { label: string; value: string }[],
): VNode {
  return {
    tag: "label",
    attrs: {},
    children: [
      label,
      {
        tag: "select",
        attrs: { name },
        children: options.map(({ label: text, value }) => ({
          tag: "option",
          attrs: { value, ...(value === selected ? { selected: "" } : {}) },
          children: [text],
        })),
      },
    ],
  };
}

export function loopFilterForm(
  { action, preserved, taxonomy, sort }: LoopFilterControls,
  lang?: string,
): VNode {
  const t = (text: string) => visitorText(text, lang);
  const controls: VNode[] = preserved.map(([name, value]) => ({
    tag: "input",
    attrs: { type: "hidden", name, value },
    children: [],
  }));
  if (taxonomy) {
    const category = taxonomy.kind === "category";
    controls.push(
      select(t(category ? "Category" : "Tag"), taxonomy.name, taxonomy.selected, [
        { value: "", label: t(category ? "All categories" : "All tags") },
        ...taxonomy.options,
      ]),
    );
  }
  if (sort)
    controls.push(
      select(
        t("Sort by"),
        sort.name,
        sort.selected,
        LOOP_ORDER_OPTIONS.map(({ value, label }) => ({ value, label: t(label) })),
      ),
    );
  controls.push({ tag: "button", attrs: { type: "submit" }, children: [t("Apply filters")] });
  return {
    tag: "form",
    attrs: { class: "emvb-loop-filters", action, method: "get", "aria-label": t("Filter entries") },
    children: controls,
  };
}

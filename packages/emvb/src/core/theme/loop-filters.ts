import type { LOOP_ORDERS } from "../schema/layout.ts";

export type LoopTaxonomy = "category" | "tag";
export type LoopOrder = (typeof LOOP_ORDERS)[number];

export const LOOP_ORDER_OPTIONS: { value: LoopOrder; label: string }[] = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "title", label: "By title" },
];

export type LoopFilterControls = {
  action: string;
  preserved: readonly [string, string][];
  taxonomy?: {
    name: string;
    kind: LoopTaxonomy;
    selected: string;
    options: { value: string; label: string }[];
  };
  sort?: { name: string; selected: LoopOrder };
};

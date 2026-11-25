import type { DataTableNode, Layout } from "../schema/layout.ts";
import { forEachNode, knownChildren } from "../tree-ops.ts";
import { collectCollectionLoops, type CollectionLoop } from "./dynamic.ts";

const MAX_COLLECTION_LISTS = 20;
export const DEFAULT_DATA_TABLE_ROWS = 20;

/** The same published collection lookup supplies rows for Loops and Data tables. */
export function collectEntryLists(layout: Layout): CollectionLoop[] {
  const lists = collectCollectionLoops(layout);
  forEachNode(
    layout.root,
    (node) => {
      if (node.type !== "data-table" || lists.length >= MAX_COLLECTION_LISTS) return;
      const { collection, fields, limit } = (node as DataTableNode).props;
      if (!collection || !fields?.length) return;
      lists.push({
        nodeId: node.id,
        collection,
        limit: limit ?? DEFAULT_DATA_TABLE_ROWS,
        order: "newest",
      });
    },
    knownChildren,
  );
  return lists;
}

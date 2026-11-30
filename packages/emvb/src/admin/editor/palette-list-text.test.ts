import { describe, expect, test } from "bun:test";
import { emptyDesign, type Layout } from "../../core/index.ts";
import { filterPalette } from "./palette.ts";
import { paletteItems } from "./palette-items.ts";
import { setAdminExtensionManifests } from "./extension-manifests.ts";

// W-618: a List keeps its items as plain strings, so Find text couldn't find them.
const layout: Layout = {
  schemaVersion: 18,
  root: {
    id: "root0001",
    type: "container",
    props: {},
    children: [
      { id: "list0001", type: "list", props: { items: ["Free shipping", "Lifetime warranty"] } },
    ],
  },
};

describe("palette Find text on a List (W-618)", () => {
  test("finds a word from a list item", () => {
    const items = paletteItems({
      layout,
      design: emptyDesign(),
      selected: null,
      formsAvailable: false,
      insert: () => {},
      select: () => {},
      applyClass: () => {},
      actions: [],
    });
    const found = filterPalette(items, "/warranty");
    expect(found.map((item) => item.id)).toContain("find:list0001");
  });
});

describe("palette names extension elements by their label (#58)", () => {
  test("Jump to lists the manifest label, not ext:pkg/name; editorLabel still wins", () => {
    const withExt: Layout = {
      schemaVersion: 18,
      root: {
        id: "root0001",
        type: "container",
        props: {},
        children: [
          { id: "ext00001", type: "ext:kit/card", props: {} },
          { id: "ext00002", type: "ext:kit/card", props: {}, editorLabel: "Plan A" },
        ],
      },
    } as never;
    setAdminExtensionManifests([
      {
        extensionApi: 1,
        id: "kit",
        label: "Kit",
        elements: [{ type: "ext:kit/card", name: "card", label: "Pricing card" }],
        panels: [],
        sources: [],
      } as never,
    ]);
    try {
      const items = paletteItems({
        layout: withExt,
        design: emptyDesign(),
        selected: null,
        formsAvailable: false,
        insert: () => {},
        select: () => {},
        applyClass: () => {},
        actions: [],
      });
      const label = (id: string) => items.find((item) => item.id === id)?.label;
      expect(label("layer:ext00001")).toBe("Pricing card");
      expect(label("layer:ext00002")).toBe("Plan A");
    } finally {
      setAdminExtensionManifests([]);
    }
  });
});

import { describe, expect, test } from "bun:test";
import { s1Page } from "../../test/fixtures/layouts.ts";
import {
  findNode,
  forEachNode,
  indexLayout,
  insertNode,
  knownChildren,
  newNodeId,
  nodeIdAtPath,
  removeNode,
  pageSlug,
  slugify,
  someNode,
  starterLayout,
  updateNode,
} from "./tree-ops.ts";
import { validateLayout } from "./validate.ts";

const twoHeadings = () => {
  const page = s1Page();
  page.root.children.push({ id: "head0002", type: "heading", props: { text: "Second", level: 2 } });
  return page;
};

describe("tree operations (A-07)", () => {
  test("updateNode changes only the target and never mutates the input", () => {
    const before = s1Page();
    const snapshot = structuredClone(before);
    const after = updateNode(before, "head0001", (node) =>
      node.type === "heading" ? { ...node, props: { ...node.props, text: "Changed" } } : node,
    );
    expect(before).toEqual(snapshot);
    expect(findNode(after, "head0001")).toMatchObject({ props: { text: "Changed", level: 1 } });
    expect(findNode(after, "root0001")).toMatchObject({ style: before.root.style });
  });

  test("removeNode reports the parent and index, and insertNode puts it back exactly", () => {
    const page = twoHeadings();
    const { layout, removed } = removeNode(page, "head0001");
    expect(removed).toMatchObject({ parentId: "root0001", index: 0, node: { id: "head0001" } });
    expect(layout.root.children.map((c) => c.id)).toEqual(["head0002"]);
    if (!removed) throw new Error("expected a removal");
    expect(insertNode(layout, removed.parentId, removed.index, removed.node)).toEqual(page);
  });

  test("the root can't be removed, and unknown ids change nothing", () => {
    const page = s1Page();
    expect(removeNode(page, "root0001")).toEqual({ layout: page });
    expect(removeNode(page, "nope0000")).toEqual({ layout: page });
    const node = { id: "head0009", type: "heading" as const, props: { text: "x", level: 3 } };
    expect(insertNode(page, "nope0000", 0, node)).toEqual(page);
  });

  test("insertNode clamps the index", () => {
    const page = s1Page();
    const node = { id: "head0009", type: "heading" as const, props: { text: "x", level: 3 } };
    expect(insertNode(page, "root0001", 99, node).root.children.map((c) => c.id)).toEqual([
      "head0001",
      "head0009",
    ]);
  });

  test.each([
    ["root.children[1].props.level", "head0002"],
    ["root.style.gap", "root0001"],
    ["root.children[7].props.text", "root0001"],
    ["layout", undefined],
  ])("nodeIdAtPath(%s) = %s", (path, id) => {
    expect(nodeIdAtPath(twoHeadings(), path)).toBe(id);
  });
});

describe("new pages", () => {
  test("the starter layout is valid and uses the title as its heading", () => {
    const layout = starterLayout("Pricing");
    expect(validateLayout(layout).ok).toBe(true);
    expect(layout.root.children[0]).toMatchObject({ type: "heading", props: { text: "Pricing" } });
    expect(layout.root.id).not.toBe(layout.root.children[0]?.id);
  });

  test("new ids match the id pattern", () => {
    for (let i = 0; i < 50; i++) expect(newNodeId()).toMatch(/^[a-z0-9]{8}$/);
  });

  test.each([
    ["Pricing", "pricing"],
    ["  Hello, World! ", "hello-world"],
    ["Café crème", "cafe-creme"],
    ["---", ""],
    ["a".repeat(100), "a".repeat(80)],
  ])("slugify(%p) = %p", (input, slug) => {
    expect(slugify(input)).toBe(slug);
  });

  // W-554: page slugs are made the way EmDash makes them, so other scripts keep their letters.
  test.each([
    ["About Us", "about-us"],
    ["  Hello, World! ", "hello-world"],
    ["Café crème", "café-crème"],
    ["Cafe\u0301 cre\u0300me", "café-crème"],
    ["日本語のページ", "日本語のページ"],
    ["مرحبا بالعالم", "مرحبا-بالعالم"],
    ["snake_case title", "snake-case-title"],
    ["ＦＵＬＬ　ｗｉｄｔｈ", "full-width"],
    ["🎉🎉", ""],
    ["---", ""],
    ["\u200b", ""],
    ["a".repeat(100), "a".repeat(80)],
    [`${"a".repeat(79)}é`, `${"a".repeat(79)}é`],
    [`${"a".repeat(79)}e\u0301`, `${"a".repeat(79)}é`],
  ])("pageSlug(%p) = %p", (input, slug) => {
    expect(pageSlug(input)).toBe(slug);
  });
});

describe("layout index (W-373)", () => {
  test("one walk answers a node and its parent", () => {
    const page = twoHeadings();
    const index = indexLayout(page);
    expect(index.byId.get("head0002")?.type).toBe("heading");
    expect(index.parentOf.get("head0002")).toBe("root0001");
    expect(index.parentOf.get("root0001")).toBeUndefined();
    expect(indexLayout(page)).toBe(index);
    const withUnknownPage = twoHeadings();
    withUnknownPage.root.children.push({
      id: "car00001",
      type: "future-widget",
      props: {},
      children: [{ id: "head0009", type: "heading", props: { text: "Slide", level: 2 } }],
    } as (typeof page.root.children)[number]);
    const withUnknown = indexLayout(withUnknownPage);
    expect(withUnknown.parentOf.get("car00001")).toBe("root0001");
    expect(withUnknown.parentOf.get("head0009")).toBeUndefined();
    expect(withUnknown.byId.get("head0009")?.id).toBe("head0009");
  });
});

describe("shared tree walk (W-353)", () => {
  test("forEachNode visits children of an unknown node; knownChildren does not", () => {
    const unknown = {
      id: "car00001",
      type: "future-widget",
      props: {},
      children: [{ id: "head0009", type: "heading" as const, props: { text: "Slide", level: 2 } }],
    };
    const seen: string[] = [];
    forEachNode(unknown, (node) => seen.push(node.id));
    expect(seen).toEqual(["car00001", "head0009"]);
    expect(someNode(unknown, (node) => node.id === "head0009", knownChildren)).toBe(false);
    expect(someNode(unknown, (node) => node.id === "head0009")).toBe(true);
  });
});

// W-1167: gaps mutation testing found (Stryker survivors on tree-ops.ts).
describe("tree edits around unknown and leaf nodes (W-1167)", () => {
  const withUnknown = () => {
    const page = twoHeadings();
    page.root.children.push({
      id: "car00001",
      type: "future-widget",
      props: {},
      children: [{ id: "head0009", type: "heading", props: { text: "Slide", level: 2 } }],
    } as (typeof page.root.children)[number]);
    return page;
  };

  test("an unknown node whose children isn't a list has none", () => {
    const odd = { id: "odd00001", type: "future-widget", props: {}, children: "head0001" };
    const seen: string[] = [];
    forEachNode(odd as never, (node) => seen.push(node.id));
    expect(seen).toEqual(["odd00001"]);
  });

  test("updateNode reaches a node under an unknown node and keeps the unknown node", () => {
    const after = updateNode(withUnknown(), "head0009", (node) => ({
      ...node,
      props: { text: "Moved", level: 3 },
    }));
    expect(findNode(after, "car00001")?.type).toBe("future-widget");
    expect(findNode(after, "head0009")).toMatchObject({ props: { text: "Moved", level: 3 } });
  });

  test("removeNode and insertNode never edit inside an unknown node or a leaf", () => {
    const page = withUnknown();
    expect(removeNode(page, "head0009")).toEqual({ layout: page });
    const node = { id: "head0010", type: "heading" as const, props: { text: "x", level: 3 } };
    expect(insertNode(page, "head0001", 0, node)).toEqual(page);
    expect(insertNode(page, "car00001", 0, node)).toEqual(page);
  });

  test("the index keeps the first node of a repeated id, gives the root no parent, and ends on a cycle", () => {
    const page = twoHeadings();
    page.root.children.push({
      id: "head0001",
      type: "heading",
      props: { text: "Again", level: 3 },
    });
    const index = indexLayout(page);
    expect(index.byId.get("head0001")).toMatchObject({ props: { text: "Welcome" } });
    expect(index.parentOf.has("root0001")).toBe(false);
    const looped = s1Page();
    (looped.root.children as unknown[]).push(looped.root);
    expect(indexLayout(looped).byId.size).toBe(2);
  });

  test("a validation path with a two-digit index finds its element", () => {
    const page = s1Page();
    for (let i = 2; i <= 12; i++)
      page.root.children.push({
        id: `head${String(i).padStart(4, "0")}`,
        type: "heading",
        props: { text: `H${i}`, level: 2 },
      });
    expect(nodeIdAtPath(page, "root.children[11].props.text")).toBe("head0012");
  });

  test("a new page's root is a column with a 16 px gap", () => {
    expect(starterLayout("x").root.style).toEqual({
      flexDirection: "column",
      gap: { value: 16, unit: "px" },
    });
  });

  test.each([
    ["a - b", "a-b"],
    ["́", ""],
    [`${"a".repeat(79)} b`, "a".repeat(79)],
  ])("pageSlug(%p) = %p", (input, slug) => {
    expect(pageSlug(input)).toBe(slug);
  });

  test("slugify drops a hyphen left at the 80-character cut", () => {
    expect(slugify(`${"a".repeat(79)} b`)).toBe("a".repeat(79));
  });
});

import { describe, expect, test } from "bun:test";
import { emptyDesign, type Layout } from "../index.ts";
import { auditPage } from "./audit.ts";

const page = (box: Record<string, unknown>): Layout =>
  ({
    schemaVersion: 18,
    root: {
      id: "root0001",
      type: "container",
      props: {},
      children: [{ id: "box00001", type: "container", ...box }],
    },
  }) as unknown as Layout;
const flagged = (box: Record<string, unknown>) =>
  auditPage(page(box), emptyDesign()).issues.some((i) => i.id === "link-name:box00001");
const icon = (props: Record<string, unknown>) => ({
  id: "ic000001",
  type: "icon",
  props: { iconId: "arrow-right", ...props },
});

describe("W-798 a linked box needs something to name its link", () => {
  test("a linked box holding only a decorative icon is flagged", () => {
    expect(flagged({ props: { href: "/e" }, children: [icon({ decorative: true })] })).toBe(true);
    expect(flagged({ props: { href: "/e" }, children: [] })).toBe(true);
  });
  test("text, a heading, an image's alt or an icon's title name it", () => {
    expect(
      flagged({
        props: { href: "/e" },
        children: [{ id: "tx000001", type: "text", props: { text: "Go" } }],
      }),
    ).toBe(false);
    expect(
      flagged({
        props: { href: "/e" },
        children: [{ id: "im000001", type: "image", props: { src: "/a.png", alt: "Shop" } }],
      }),
    ).toBe(false);
    expect(flagged({ props: { href: "/e" }, children: [icon({ title: "Next" })] })).toBe(false);
  });
  test("a box that is not a link is not flagged", () => {
    expect(flagged({ props: {}, children: [icon({ decorative: true })] })).toBe(false);
    expect(
      flagged({ props: { href: "/e", tag: "section" }, children: [icon({ decorative: true })] }),
    ).toBe(false);
    expect(
      flagged({ props: { href: "javascript:x" }, children: [icon({ decorative: true })] }),
    ).toBe(false);
    expect(
      flagged({
        props: { href: "/e" },
        children: [
          icon({ decorative: true }),
          { id: "ln000001", type: "link", props: { text: "In", href: "/x" } },
        ],
      }),
    ).toBe(false);
  });
  // W-1186 (found by scripts/quality/a11y-axe.ts): a binding names the link only when it binds a
  // field that is text; a Loop card whose link is the post's URL still needs words inside.
  test("a box whose only binding is its link is flagged; a bound text names it (W-1186)", () => {
    const toPost = { href: { source: "post", key: "url" } };
    expect(
      flagged({ props: { href: "/e" }, bind: toPost, children: [icon({ decorative: true })] }),
    ).toBe(true);
    expect(flagged({ props: { href: "/e" }, bind: {}, children: [] })).toBe(true);
    // Its link only bound, with no typed one: still a link on the page.
    expect(flagged({ props: {}, bind: toPost, children: [icon({ decorative: true })] })).toBe(true);
    expect(
      flagged({
        props: { href: "/e" },
        bind: toPost,
        children: [
          {
            id: "hd000001",
            type: "heading",
            props: { text: "", level: 3 },
            bind: { text: { source: "post", key: "title" } },
          },
        ],
      }),
    ).toBe(false);
    expect(
      flagged({
        props: { href: "/e" },
        children: [
          {
            id: "im000001",
            type: "image",
            props: { src: "/a.png", alt: "" },
            bind: { alt: { source: "post", key: "title" } },
          },
        ],
      }),
    ).toBe(false);
  });
});

// W-1186 (found by scripts/quality/a11y-axe.ts): a name the page doesn't show is no name. Text
// hidden on a device, or shown only to an audience or one running A/B arm, leaves the link empty
// there, so it doesn't name the link; the box itself being hidden there is fine.
describe("W-1186 a linked box's name must show wherever the link does", () => {
  const go = (more: Record<string, unknown>) => ({
    id: "tx000001",
    type: "text",
    props: { text: "Go" },
    ...more,
  });
  const linked = (...children: unknown[]) => ({
    props: { href: "/e" },
    children,
  });
  test("text hidden on one device doesn't name the link", () => {
    expect(flagged(linked(go({ hiddenOn: ["laptop"] })))).toBe(true);
    // Shrunk from the nightly's layout 179: a titled icon hidden on laptop and desktop.
    expect(flagged(linked({ ...icon({ title: "Star" }), hiddenOn: ["laptop", "desktop"] }))).toBe(
      true,
    );
  });
  test("text shown wherever the box is, or a second text on that device, names it", () => {
    expect(
      flagged({
        ...linked(go({ hiddenOn: ["mobile"] })),
        hiddenOn: ["mobile"],
      }),
    ).toBe(false);
    expect(
      flagged(
        linked(go({ hiddenOn: ["mobile"] }), {
          id: "tx000002",
          type: "text",
          props: { text: "Go" },
          hiddenOn: ["desktop", "laptop", "tablet"],
        }),
      ),
    ).toBe(false);
  });
  test("text only some visitors get doesn't name the link", () => {
    expect(flagged(linked(go({ audience: { visitor: "new" } })))).toBe(true);
    expect(
      flagged(
        linked(go({ variant: { test: "t", arm: "a" } }), {
          ...icon({ decorative: true }),
          variant: { test: "t", arm: "b" },
        }),
      ),
    ).toBe(true);
  });
  test("each running arm with its own text, or a lone arm, names it", () => {
    expect(
      flagged(
        linked(go({ variant: { test: "t", arm: "a" } }), {
          ...go({ variant: { test: "t", arm: "b" } }),
          id: "tx000002",
        }),
      ),
    ).toBe(false);
    // A test with only one arm isn't run: its element shows to everyone (W-625).
    expect(flagged(linked(go({ variant: { test: "t", arm: "b" } })))).toBe(false);
  });
});

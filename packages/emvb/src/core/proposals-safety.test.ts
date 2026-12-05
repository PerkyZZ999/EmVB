// W-1167: proposalSafetyRefusal on its own. Stryker scored this module 53 %: the proposal tests
// reach it only through whole proposals, so most of its rules could be broken unseen. Each test
// names the rule a surviving mutant broke.
import { describe, expect, test } from "bun:test";
import { proposalSafetyRefusal } from "./proposals-safety.ts";
import type { DesignSystem } from "./schema/design.ts";
import type { Layout } from "./schema/layout.ts";

type Loose = Record<string, unknown>;
const page = (...children: Loose[]): Layout =>
  ({
    schemaVersion: 18,
    root: { id: "root0001", type: "container", props: {}, children },
  }) as unknown as Layout;
const design = (extra: Loose = {}, fonts: Loose[] = []): DesignSystem =>
  ({ schemaVersion: 17, variables: { colors: [], fonts }, ...extra }) as unknown as DesignSystem;
const heading = (style?: Loose, props: Loose = {}): Loose => ({
  id: "head0001",
  type: "heading",
  props: { text: "Hi", level: 2, ...props },
  ...(style ? { style } : {}),
});
const D = design();
/** The refusal for a page that goes from `before` to `after`, with the design unchanged. */
const refusal = (before: Layout, after: Layout) => proposalSafetyRefusal(before, after, D, D);
const fresh = (node: Loose) => refusal(page(), page(node));

describe("proposal safety: style values (W-1167)", () => {
  test("an unsafe value on a new or changed node is refused, naming its key", () => {
    expect(fresh(heading({ color: "red;}body{" }))).toBe("Unsafe style value at color.");
    expect(fresh(heading({ background: { color: "x</style>" } }))).toBe(
      "Unsafe style value at color.",
    );
    expect(fresh(heading({ shadows: ["red", "url(x)"] }))).toBe("Unsafe style value at shadows.");
    expect(fresh(heading({ fontFamily: "Inter;}" }))).toBe("Unsafe style value at fontFamily.");
    for (const key of ["states", "devices", "query"])
      expect(fresh({ ...heading(), [key]: { hover: { color: "a\nb" } } })).toBe(
        "Unsafe style value at color.",
      );
  });

  test("a quoted font stack is safe as fontFamily, and an empty value is no value", () => {
    expect(fresh(heading({ fontFamily: '"Open Sans", serif', color: "" }))).toBeUndefined();
    expect(fresh(heading({ color: '"Open Sans", serif' }))).toBe("Unsafe style value at color.");
  });

  test("background media URLs go through the media URL rule, not the CSS value rule", () => {
    expect(fresh(heading({ background: { src: "javascript:alert(1)" } }))).toBe(
      "Unsafe background media URL.",
    );
    expect(fresh(heading({ background: { url: "javascript:alert(1)" } }))).toBe(
      "Unsafe background media URL.",
    );
    expect(
      fresh(heading({ background: { src: "https://e.com/a;b.png", url: "  " } })),
    ).toBeUndefined();
    expect(fresh(heading({ background: { title: "https://e.com/a;b.png" } }))).toBe(
      "Unsafe style value at title.",
    );
    expect(fresh(heading({ background: { src: 7, color: "red" } }))).toBeUndefined();
  });

  test("an unsafe value that was already there and didn't change stays readable", () => {
    const old = page(heading({ color: "red;}body{" }, { href: "javascript:alert(1)" }));
    const same = page(heading({ color: "red;}body{" }, { href: "javascript:alert(1)" }));
    expect(refusal(old, same)).toBeUndefined();
    const edited = page(
      heading({ color: "red;}body{" }, { href: "javascript:alert(1)", text: "New" }),
    );
    expect(refusal(old, edited)).toBeUndefined();
  });
});

describe("proposal safety: links, media and SVG (W-1167)", () => {
  test("a new unsafe link is refused; the first unsafe node is the one named", () => {
    const bad = (id: string): Loose => ({
      ...heading(undefined, { href: "javascript:alert(1)" }),
      id,
    });
    expect(refusal(page(), page(bad("head0001"), bad("head0002")))).toBe(
      "Unsafe link on head0001.href.",
    );
    expect(fresh(heading(undefined, { href: "   " }))).toBeUndefined();
  });

  test("image and video sources, every image source, and blank ones", () => {
    const image = (props: Loose): Loose => ({
      id: "imag0001",
      type: "image",
      props: { alt: "", ...props },
    });
    expect(fresh(image({ src: "javascript:alert(1)" }))).toBe("Unsafe media URL on imag0001.");
    expect(fresh({ id: "vide0001", type: "video", props: { src: "javascript:alert(1)" } })).toBe(
      "Unsafe media URL on vide0001.",
    );
    expect(
      fresh(image({ src: "/a.png", sources: [{ src: "/b.png" }, { src: "javascript:alert(1)" }] })),
    ).toBe("Unsafe media URL on imag0001.");
    expect(fresh(image({ src: "  ", sources: [{ src: "/b.png" }] }))).toBeUndefined();
    expect(
      fresh({ id: "head0001", type: "heading", props: { text: "x", src: "javascript:alert(1)" } }),
    ).toBeUndefined();
  });

  test("SVG markup and icon SVG are checked; blank markup is not refused", () => {
    const evil = "<svg><script>1</script></svg>";
    expect(fresh({ id: "svgg0001", type: "svg", props: { markup: evil } })).toBe(
      "Unsafe SVG on svgg0001.",
    );
    expect(fresh({ id: "icon0001", type: "icon", props: { iconSvg: evil } })).toBe(
      "Unsafe SVG on icon0001.",
    );
    expect(fresh({ id: "svgg0001", type: "svg", props: { markup: "  " } })).toBeUndefined();
    expect(
      fresh({ id: "head0001", type: "heading", props: { text: "x", markup: evil } }),
    ).toBeUndefined();
  });

  test("unchanged unsafe media and SVG stay readable", () => {
    const node = {
      id: "imag0001",
      type: "image",
      props: { src: "javascript:alert(1)", iconSvg: "<svg><script/></svg>" },
    };
    expect(refusal(page(node), page(structuredClone(node)))).toBeUndefined();
  });
});

describe("proposal safety: site styles (W-1167)", () => {
  const cls = (style: Loose, id = "cls1"): Loose => ({ id, name: id, style });

  test("a new or changed class with an unsafe value is refused, in its style, states or devices", () => {
    const check = (c: Loose) =>
      proposalSafetyRefusal(
        page(),
        page(),
        D,
        design({ classes: [cls({ color: "red" }, "safe"), c] }),
      );
    expect(check(cls({ color: "red;}" }))).toBe("Unsafe style value at color.");
    expect(check({ id: "cls1", name: "x", style: {}, states: { hover: { color: "a;}" } } })).toBe(
      "Unsafe style value at color.",
    );
    expect(check({ id: "cls1", name: "x", style: {}, devices: { mobile: { color: "a;}" } } })).toBe(
      "Unsafe style value at color.",
    );
  });

  test("an unchanged unsafe class is left alone; a changed one is refused even beside others", () => {
    const old = design({ classes: [cls({ color: "red;}" }), cls({ color: "blue" }, "cls2")] });
    const same = design({ classes: [cls({ color: "red;}" }), cls({ color: "blue" }, "cls2")] });
    expect(proposalSafetyRefusal(page(), page(), old, same)).toBeUndefined();
    const changed = design({
      classes: [cls({ color: "red;}" }), cls({ color: "blue;}" }, "cls2")],
    });
    expect(proposalSafetyRefusal(page(), page(), old, changed)).toBe(
      "Unsafe style value at color.",
    );
  });

  test("a new or changed unsafe font stack is refused; an unchanged one is not", () => {
    const font = (value: string, id = "body") => ({ id, name: id, value });
    const old = design({}, [font("Inter;}"), font("Lora", "head")]);
    expect(
      proposalSafetyRefusal(
        page(),
        page(),
        old,
        design({}, [font("Inter;}"), font("Lora", "head")]),
      ),
    ).toBeUndefined();
    expect(
      proposalSafetyRefusal(
        page(),
        page(),
        old,
        design({}, [font("Inter;}"), font("x;}", "head")]),
      ),
    ).toBe("Unsafe font stack.");
    expect(
      proposalSafetyRefusal(page(), page(), design(), design({}, [font('"Open Sans", serif')])),
    ).toBeUndefined();
  });

  test("a node's refusal is kept when the design is unsafe too", () => {
    const unsafeDesign = design({ classes: [cls({ color: "x;}" })] }, [
      { id: "f", name: "f", value: "y;}" },
    ]);
    expect(
      proposalSafetyRefusal(page(), page(heading({ color: "red;}" })), design(), unsafeDesign),
    ).toBe("Unsafe style value at color.");
    expect(
      proposalSafetyRefusal(
        page(),
        page(),
        design(),
        design({}, [{ id: "f", name: "f", value: "y;}" }]),
      ),
    ).toBe("Unsafe font stack.");
  });
});

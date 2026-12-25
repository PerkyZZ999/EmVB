import { describe, expect, test } from "bun:test";
import * as fc from "fast-check";
import { designArb } from "../../test/arbitraries/design.ts";
import { fcParams } from "../../test/arbitraries/fc.ts";
import { invalidLayoutArb, layoutArb, nodeArb } from "../../test/arbitraries/layout.ts";
import { hostileUrl } from "../../test/arbitraries/strings.ts";
import {
  editLayoutArb,
  expectAdd,
  freshIn,
  holdsKids,
  idsOf,
  kidsOf,
  locateIn,
  newNodeArb,
  nodesOf,
  relabel,
  repeatingRandom,
  type Expected,
} from "../../test/arbitraries/tree.ts";
import { REASONS } from "./arrange.ts";
import {
  applyStyle,
  CLIP_REASONS,
  CLIPBOARD_FORMAT,
  CLIPBOARD_VERSION,
  droppedNotice,
  elementClip,
  encodeClip,
  pasteNode,
  pastePlace,
  peekClipKind,
  prepareElement,
  prepareStyle,
  readClip,
  styleClip,
  styleOf,
  type CopiedStyle,
  type Dropped,
} from "./clipboard.ts";
import { forEachStyleRef } from "./design/variables.ts";
import { ELEMENT_DESCRIPTORS, ELEMENTS, type ElementType } from "./elements/index.ts";
import { MAX_LAYOUT_BYTES } from "./limits.ts";
import { serialize } from "./render/vnode.ts";
import { sanitizeHref } from "./sanitize/href.ts";
import { sanitizeMediaUrl } from "./sanitize/media-url.ts";
import { sanitizeSvgReport } from "./sanitize/svg.ts";
import type { DesignSystem } from "./schema/design.ts";
import { LAYOUT_SCHEMA_VERSION, type Layout, type LayoutNode } from "./schema/layout.ts";
import type { StyleProps } from "./schema/style.ts";
import { validateLayout } from "./validate.ts";

/**
 * W-1161: copy and paste (W-093) as properties. A clip round-trips; anything else read back is
 * refused for the right reason; a pasted element gets fresh ids and keeps only what the page and
 * the site allow, and says what it left out; it lands where the drop rules let it (the model in
 * `test/arbitraries/tree.ts`).
 */

type N = LayoutNode & { children?: LayoutNode[]; props: Record<string, unknown> };

/** Elements of generated pages, each a valid subtree. */
const copiedNodeArb = layoutArb().chain((layout) => fc.constantFrom(...nodesOf(layout)));

/** `node` as the save keeps it: what validateLayout gives back for a page holding it. */
function savedForm(node: LayoutNode): LayoutNode {
  const checked = validateLayout({
    schemaVersion: LAYOUT_SCHEMA_VERSION,
    root: { id: "wrapper0", type: "container", props: {}, children: [node] },
  });
  if (!checked.ok) throw new Error(JSON.stringify(checked.issues));
  return checked.layout.root.children[0] as LayoutNode;
}

describe("clipboard text (W-1161)", () => {
  test("an element and a style clip read back as they were copied, without sharing objects", async () => {
    await fc.assert(
      fc.asyncProperty(copiedNodeArb, (generated) => {
        // As saved: text (-0 reads back as 0), through the validator (labels trimmed).
        const orig = savedForm(JSON.parse(JSON.stringify(generated)) as LayoutNode);
        const node = structuredClone(orig);
        const clip = elementClip(node);
        const style = styleClip(node);
        // Changing the page after a copy doesn't change the clip.
        (node as N).props["changed"] = 1;
        node.id = "changed0";
        kidsOf(node).splice(0);
        if (node.style) (node.style as Record<string, unknown>)["changed"] = 1;
        const element = readClip(encodeClip(clip));
        expect(element).toEqual({ ok: true, clip: { kind: "element", node: orig } });
        expect(peekClipKind(encodeClip(clip))).toBe("element");
        expect(readClip(encodeClip(style))).toEqual({
          ok: true,
          clip: { kind: "style", style: styleOf(orig) },
        });
        expect(peekClipKind(encodeClip(style))).toBe("style");
      }),
      fcParams(),
    );
  });

  /** A valid header, with one field broken (or none). */
  const headerArb = fc
    .tuple(
      fc.constantFrom("none", "format", "version", "schemaVersion", "kind"),
      fc.constantFrom<unknown>("emvb-clip", "", undefined),
      fc.constantFrom<unknown>(2, 0, 1.5, "1", undefined),
      fc.constantFrom<unknown>(19, 0, -1, "18", 1, 12),
      fc.constantFrom<unknown>("element", "style", "page", undefined),
    )
    .map(([broken, format, version, schemaVersion, kind]) => ({
      format: broken === "format" ? format : CLIPBOARD_FORMAT,
      version: broken === "version" ? version : CLIPBOARD_VERSION,
      schemaVersion: broken === "schemaVersion" ? schemaVersion : LAYOUT_SCHEMA_VERSION,
      kind: broken === "kind" ? kind : "element",
    }));
  const isCount = (v: unknown) => typeof v === "number" && Number.isInteger(v) && v >= 1;

  test("a foreign, newer, malformed or invalid clip is refused for its reason", async () => {
    await fc.assert(
      fc.asyncProperty(
        headerArb,
        copiedNodeArb,
        invalidLayoutArb({}, ["bad-prop", "bad-id"]),
        fc.constantFrom(
          "valid",
          "valid",
          "invalid",
          "invalid",
          "not-json",
          "array",
          "empty",
          "huge",
        ),
        (header, node, broken, body) => {
          const bad = broken.layout.root.children.at(-1);
          const data = { ...header, node: body === "invalid" ? bad : node, style: node.style };
          const raw =
            body === "not-json"
              ? `${JSON.stringify(data)}}`
              : body === "array"
                ? JSON.stringify([data])
                : body === "empty"
                  ? ""
                  : body === "huge"
                    ? JSON.stringify({ ...data, pad: "x".repeat(MAX_LAYOUT_BYTES) })
                    : JSON.stringify(data);
          const read = readClip(raw);
          const foreign =
            body === "not-json" || body === "array" || header.format !== CLIPBOARD_FORMAT;
          let reason: string | undefined;
          if (body === "empty") reason = CLIP_REASONS.empty;
          else if (body === "huge") reason = CLIP_REASONS.tooLarge;
          else if (foreign) reason = CLIP_REASONS.unreadable;
          else if (!isCount(header.version) || !isCount(header.schemaVersion)) {
            reason = CLIP_REASONS.unreadable;
          } else if (
            (header.version as number) > CLIPBOARD_VERSION ||
            (header.schemaVersion as number) > LAYOUT_SCHEMA_VERSION
          ) {
            reason = CLIP_REASONS.newer;
          } else if (header.kind !== "element" && header.kind !== "style") {
            reason = CLIP_REASONS.unreadable;
          }
          if (reason) expect(read.ok ? "read" : read.reason).toBe(reason);
          const kind = header.kind === "element" || header.kind === "style" ? header.kind : null;
          expect(peekClipKind(raw)).toBe(foreign || body === "empty" ? null : kind);
          if (!read.ok || read.clip.kind !== "element") return;
          // Whatever is read is a node the page validator takes.
          expect(body).not.toBe("invalid");
          const checked = validateLayout({
            schemaVersion: LAYOUT_SCHEMA_VERSION,
            root: { id: "wrapper0", type: "container", props: {}, children: [read.clip.node] },
          });
          expect(checked.ok ? [] : checked.issues).toEqual([]);
        },
      ),
      fcParams(),
    );
  });
});

// ---- paste: the page, the site's design and the copied element share names on purpose ----

const VARS = ["brand", "accent", "space-s", "body"] as const;
const CLASSES = ["card", "hero", "btn"] as const;
const HTML_IDS = ["main", "hero", "cta"] as const;
const LISTS = ["colors", "fonts", "fontSizes", "spacings"] as const;
const KINDS = ["color", "font", "fontSize", "spacing"] as const;

const SVGS = [
  '<svg viewBox="0 0 1 1"><path d="M0 0h1v1z"/></svg>',
  '<svg viewBox="0 0 1 1"><image href="https://evil.example/x.png" width="1" height="1"/></svg>',
  '<svg><script>alert(1)</script><path d="M0 0"/></svg>',
  '<svg onload="alert(1)"><path d="M0 0"/></svg>',
  "<div>not svg</div>",
  '<svg viewBox="0 0 1 1"><image href="/media/a.png" width="1" height="1"/></svg>',
];

/** A design whose variable and class ids come from the shared pools. */
const sharedDesignArb = fc
  .tuple(designArb(), fc.array(fc.nat(), { minLength: 5, maxLength: 5 }))
  .map(([orig, offsets]) => {
    const design = structuredClone(orig);
    for (const [i, list] of LISTS.entries()) {
      const items = (design.variables[list] ?? []) as { id: string }[];
      const seen = new Set<string>();
      design.variables[list] = items.filter((item, j) => {
        item.id = VARS[((offsets[i] ?? 0) + j) % VARS.length] as string;
        return !seen.has(item.id) && seen.add(item.id);
      }) as never;
    }
    const seen = new Set<string>();
    design.classes = (design.classes ?? []).filter((cls, j) => {
      cls.id = CLASSES[((offsets[4] ?? 0) + j) % CLASSES.length] as string;
      return !seen.has(cls.id) && seen.add(cls.id);
    });
    return design;
  });

/** Style slots of a node: own, each state, each device, the container query. */
function slotsOf(node: LayoutNode): [string, StyleProps | undefined][] {
  const n = node as LayoutNode & { query?: { style?: StyleProps } };
  return [
    ["style", n.style],
    ...Object.entries(n.states ?? {}).map(([k, v]) => [`states.${k}`, v] as [string, StyleProps]),
    ...Object.entries(n.devices ?? {}).map(([k, v]) => [`devices.${k}`, v] as [string, StyleProps]),
    ["query", n.query?.style],
  ];
}

type Ref = { at: string; var: string; kind: string };
const refsIn = (node: LayoutNode): Ref[] => {
  const refs: Ref[] = [];
  for (const [slot, style] of slotsOf(node)) {
    forEachStyleRef(style, (value, path) => {
      if (value && typeof value === "object" && typeof (value as Ref).var === "string") {
        const v = value as { var: string; from?: string };
        refs.push({ at: `${slot}.${path}`, var: v.var, kind: v.from ?? "color" });
      }
    });
  }
  return refs;
};

const known = (design: DesignSystem, ref: Ref) =>
  (design.variables[LISTS[KINDS.indexOf(ref.kind as never)] ?? "colors"] ?? []).some(
    (v: { id: string }) => v.id === ref.var,
  );

/**
 * Refs after a paste: none the site lacks, and every one it has kept where it was, except in a
 * gradient or overlay, which goes whole with any missing stop (W-949). Returns the known ones.
 */
function checkRefs(from: LayoutNode, to: LayoutNode, design: DesignSystem): Ref[] {
  const keep = refsIn(from).filter((r) => known(design, r));
  const after = refsIn(to);
  expect(after.filter((r) => !known(design, r))).toEqual([]);
  const sure = keep.filter((r) => !/gradient|overlay/.test(r.at));
  expect(after.filter((r) => !/gradient|overlay/.test(r.at))).toEqual(sure);
  return keep;
}

/** `node` with its refs, classes, CSS ids, links, pictures and SVGs drawn from the pools. */
function seasoned(orig: LayoutNode, picks: number[], urls: string[]): LayoutNode {
  const node = structuredClone(orig);
  let k = 0;
  const pick = () => picks[k++ % picks.length] ?? 0;
  for (const n of nodesOf({ root: node } as Layout)) {
    for (const [, style] of slotsOf(n)) {
      forEachStyleRef(style, (value) => {
        if (value && typeof value === "object" && "var" in value) {
          const ref = value as { var: string; from?: string };
          ref.var = VARS[pick() % VARS.length] as string;
          ref.from = KINDS[pick() % KINDS.length];
        }
      });
    }
    if (n.classes || pick() % 3 === 0) {
      n.classes = [...new Set([CLASSES[pick() % 3], CLASSES[pick() % 3], "gone-class"])].slice(
        0,
        1 + (pick() % 3),
      ) as string[];
    }
    if (pick() % 3 === 0) n.htmlId = `${HTML_IDS[pick() % 3]}${n === node ? "" : n.id}`;
    if (pick() % 2 === 0) n.htmlId = HTML_IDS[pick() % 3];
    const props = (n as N).props;
    for (const field of fieldsOf(n.type)) {
      if (pick() % 2 === 0) props[field.key] = urls[pick() % urls.length];
    }
    if (n.type === "svg") props["markup"] = SVGS[pick() % SVGS.length];
    if (n.type === "icon" && pick() % 2 === 0) props["iconSvg"] = SVGS[pick() % SVGS.length];
  }
  // A CSS id twice in the copy would be a second problem; keep the first.
  const seen = new Set<string>();
  for (const n of nodesOf({ root: node } as Layout)) {
    if (n.htmlId && seen.has(n.htmlId)) delete n.htmlId;
    else if (n.htmlId) seen.add(n.htmlId);
  }
  return node;
}

const fieldsOf = (type: string) =>
  (ELEMENT_DESCRIPTORS.find((d) => d.type === type)?.fields ?? []).filter(
    (f) => f.kind === "href" || f.kind === "media",
  ) as { key: string; kind: "href" | "media"; optional?: boolean }[];

const SANITIZE = { href: sanitizeHref, media: sanitizeMediaUrl } as const;

/** The page gets CSS ids from the pool too, once each. */
const withPageHtmlIds = (orig: Layout, picks: number[]): Layout => {
  const layout = structuredClone(orig);
  const free: string[] = [...HTML_IDS];
  for (const [i, n] of nodesOf(layout).entries()) {
    delete n.htmlId;
    if (free.length > 0 && (picks[i % picks.length] ?? 0) % 4 === 0) n.htmlId = free.shift();
  }
  return layout;
};

const pasteArb = fc
  .tuple(
    editLayoutArb,
    fc.oneof(
      { arbitrary: newNodeArb, weight: 3 },
      fc.constantFrom("svg", "icon", "button", "image").chain((t) => nodeArb(t)),
    ),
    sharedDesignArb,
    fc.array(fc.nat(), { minLength: 8, maxLength: 40 }),
    fc.array(fc.oneof(hostileUrl, fc.constantFrom("https://example.com/a", "/page", "#top", " ")), {
      minLength: 1,
      maxLength: 6,
    }),
    fc.nat(),
  )
  .map(([layout, node, design, picks, urls, seed]) => ({
    layout: withPageHtmlIds(layout, picks),
    node: seasoned(node, picks, urls),
    design,
    seed,
  }));

/** What a paste must have done to one element, from the original and the site. */
function checkPasted(
  from: LayoutNode,
  to: LayoutNode,
  design: DesignSystem,
  pageHtmlIds: Set<string>,
  count: Dropped,
): void {
  expect(to.type).toBe(from.type);
  const keep = checkRefs(from, to, design);
  count.variables += refsIn(from).length - keep.length;
  // Classes the site has, in order.
  const classes = (from.classes ?? []).filter((id) =>
    (design.classes ?? []).some((c) => c.id === id),
  );
  expect(to.classes ?? []).toEqual(classes);
  count.classes += (from.classes ?? []).length - classes.length;
  // A CSS id already on the page goes; others stay.
  const taken = Boolean(from.htmlId && pageHtmlIds.has(from.htmlId));
  expect(to.htmlId).toBe((taken ? undefined : from.htmlId) as string);
  if (taken) count.htmlIds++;
  expect(to.variant).toBeUndefined();
  // Links and pictures: safe as stored; a refused one falls back or goes.
  const type = from.type as ElementType;
  const defaults =
    type in ELEMENTS ? (ELEMENTS[type].defaults() as { props: N["props"] }).props : {};
  const before = (from as N).props;
  const after = (to as N).props;
  for (const field of fieldsOf(from.type)) {
    const value = before[field.key];
    if (typeof value !== "string" || value.trim() === "") {
      expect(after[field.key]).toEqual(value);
      continue;
    }
    const safe = SANITIZE[field.kind](value);
    if (safe !== undefined) {
      expect(after[field.key]).toBe(safe);
      continue;
    }
    count.unsafe++;
    const fallback =
      field.optional || defaults[field.key] === undefined ? undefined : defaults[field.key];
    expect(after[field.key]).toEqual(fallback);
  }
  for (const key of ["markup", "iconSvg"] as const) {
    const markup = before[key];
    if (
      typeof markup !== "string" ||
      !(from.type === "svg" ? key === "markup" : from.type === "icon" && key === "iconSvg")
    ) {
      continue;
    }
    const report = sanitizeSvgReport(markup);
    if (!report.tree) {
      count.unsafe++;
      expect(after[key]).toEqual(key === "markup" ? defaults["markup"] : undefined);
    } else if (report.images > 0) {
      count.images = (count.images ?? 0) + report.images;
      expect(after[key]).toBe(serialize(report.tree));
      // What is stored no longer names the outside picture (W-231).
      expect(sanitizeSvgReport(after[key] as string).images).toBe(0);
    } else {
      expect(after[key]).toBe(markup);
    }
  }
  // Nothing else changes.
  const rest = (n: LayoutNode) => {
    const { id: _i, htmlId: _h, variant: _v, classes: _c, children: _k, ...others } = n as N;
    const props = { ...others.props };
    for (const field of fieldsOf(n.type)) delete props[field.key];
    delete props["markup"];
    delete props["iconSvg"];
    const out: Record<string, unknown> = { ...others, props };
    for (const [slot] of slotsOf(n)) delete out[slot.split(".")[0] as string];
    return out;
  };
  expect(rest(to)).toEqual(rest(from));
  const kids = kidsOf(from);
  expect(kidsOf(to).length).toBe(kids.length);
  for (const [i, child] of kids.entries()) {
    checkPasted(child, kidsOf(to)[i] as LayoutNode, design, pageHtmlIds, count);
  }
}

/** The notice names every count that isn't zero, and nothing else. */
function checkNotice(dropped: Dropped): void {
  const notice = droppedNotice(dropped);
  const counts: [number, RegExp][] = [
    [dropped.classes, /(\d+) class(?:es)?\b/],
    [dropped.variables, /(\d+) variables?\b/],
    [dropped.htmlIds, /(\d+) CSS ids? already/],
    [dropped.unsafe, /(\d+) links?, images? or SVGs? that/],
    [dropped.images ?? 0, /(\d+) external images?\b/],
  ];
  if (counts.every(([n]) => n === 0)) {
    expect(notice).toBeNull();
    return;
  }
  for (const [n, words] of counts) {
    expect(`${words.source}: ${words.exec(notice ?? "")?.[1] ?? 0}`).toBe(`${words.source}: ${n}`);
  }
  expect((notice ?? "").includes("this site doesn't have")).toBe(
    dropped.classes + dropped.variables > 0,
  );
}

describe("paste (W-1161)", () => {
  test("a pasted element gets fresh ids and keeps only what the page and the site allow", async () => {
    await fc.assert(
      fc.asyncProperty(pasteArb, ({ layout, node, design, seed }) => {
        const before = JSON.stringify([layout, node, design]);
        const { node: pasted, dropped } = prepareElement(
          node,
          layout,
          design,
          repeatingRandom(seed),
        );
        expect(freshIn(pasted, idsOf(layout))).toBe(true);
        const pageHtmlIds = new Set(nodesOf(layout).flatMap((n) => (n.htmlId ? [n.htmlId] : [])));
        const count: Dropped = { classes: 0, variables: 0, htmlIds: 0, unsafe: 0 };
        checkPasted(node, pasted, design, pageHtmlIds, count);
        // A ref cleared on a parent is cleared in its children in the same pass (counted once).
        expect(dropped.variables <= count.variables).toBe(true);
        expect(dropped.variables > 0).toBe(count.variables > 0);
        expect({ ...dropped, variables: 0 }).toEqual({
          ...count,
          variables: 0,
          ...(count.images ? {} : dropped.images === undefined ? {} : { images: 0 }),
        });
        checkNotice(dropped);
        expect(JSON.stringify([layout, node, design])).toBe(before);
      }),
      fcParams(),
    );
  });

  test("a pasted style keeps only the site's variables; Icon glyph keys stay on Icons", async () => {
    await fc.assert(
      fc.asyncProperty(pasteArb, copiedNodeArb, glyphArb, ({ node, design }, target, glyph) => {
        const style = (glyph ?? styleOf(node)) as CopiedStyle;
        const { style: pasted, dropped } = prepareStyle(style, design);
        const holder = (s: CopiedStyle) =>
          ({
            id: "x",
            type: "divider",
            props: {},
            ...s,
          }) as LayoutNode;
        const keep = checkRefs(holder(style), holder(pasted), design);
        expect(dropped.variables > 0).toBe(keep.length < refsIn(holder(style)).length);
        checkNotice(dropped);
        // Onto any element: everything but the glyph keys, which only an Icon keeps (W-292).
        const styled = applyStyle(target, pasted);
        const { style: _s, states: _t, devices: _d, hiddenOn: _h, ...rest } = styled;
        const { style: _s2, states: _t2, devices: _d2, hiddenOn: _h2, ...was } = target;
        expect(rest).toEqual(was);
        expect(styleOf(styled)).toEqual(
          target.type === "icon" ? styleOf(holder(pasted)) : withoutGlyph(pasted),
        );
      }),
      fcParams(),
    );
  });

  test("a paste lands after the selection, else inside it, as the drop rules allow", async () => {
    await fc.assert(
      fc.asyncProperty(pasteArb, fc.nat(), fc.boolean(), ({ layout, node, seed }, pick, inside) => {
        const ids = idsOf(layout);
        const selected = pick % 7 === 0 ? null : (ids[pick % ids.length] as string);
        const pasted = relabel(node, `p${seed % 1000}x`);
        const mode = inside ? "inside" : "auto";
        const want = expectPaste(layout, pasted, selected, mode);
        const place = pastePlace(layout, pasted, selected, mode);
        if (!want.ok) {
          expect(place.ok ? "placed" : place.reason).toBeOneOf([...want.reasons]);
        } else {
          expect(place).toEqual({ ok: true, place: want.place });
          const result = pasteNode(layout, pasted, selected, mode);
          expect(result.ok && result.layout).toEqual(want.layout);
        }
      }),
      fcParams(),
    );
  });
});

/** Sometimes a style that holds only an Icon's glyph keys, in any group (W-292). */
const glyphArb = fc.option(
  fc
    .tuple(fc.constantFrom("style", "hover", "mobile"), fc.integer({ min: -360, max: 360 }))
    .map(([at, deg]): CopiedStyle =>
      at === "style"
        ? { style: { iconRotate: deg } }
        : at === "hover"
          ? { states: { hover: { iconRotate: deg } } }
          : { devices: { mobile: { iconRotate: deg } } },
    ),
  { freq: 3 },
);

const GLYPH = [
  "iconRotate",
  "iconFlip",
  "iconScale",
  "iconStrokeWidth",
  "iconShadow",
  "iconAnimation",
];

/** A style without the Icon's glyph keys; empty groups go (W-292). */
function withoutGlyph(style: CopiedStyle): CopiedStyle {
  const clean = (s: object | undefined): object | undefined => {
    if (!s) return undefined;
    const out: Record<string, unknown> = { ...s };
    const motion = out["motion"] as Record<string, unknown> | undefined;
    if (!GLYPH.some((key) => key in out) && !(motion && "icon" in motion)) return s;
    for (const key of GLYPH) delete out[key];
    if (motion && "icon" in motion) {
      const { icon: _icon, ...others } = motion;
      if (Object.keys(others).length > 0) out["motion"] = others;
      else delete out["motion"];
    }
    return Object.keys(out).length > 0 ? out : undefined;
  };
  const group = (g: Record<string, object> | undefined) => {
    if (!g) return undefined;
    const out = Object.fromEntries(
      Object.entries(g).flatMap(([k, v]) => {
        const c = clean(v);
        return c ? [[k, c]] : [];
      }),
    );
    return Object.keys(out).length > 0 ? out : undefined;
  };
  const out: Record<string, unknown> = {
    style: clean(style.style),
    states: group(style.states as never),
    devices: group(style.devices as never),
    hiddenOn: style.hiddenOn,
  };
  for (const key of Object.keys(out)) if (out[key] === undefined) delete out[key];
  return out as CopiedStyle;
}

/** Where a paste goes (W-093): after the selection; refused there, inside it; or inside only. */
function expectPaste(
  layout: Layout,
  node: LayoutNode,
  selected: string | null,
  mode: "auto" | "inside",
):
  | (Expected & { ok: false })
  | { ok: true; place: { parentId: string; index: number }; layout: Layout } {
  const target =
    (selected ? locateIn(layout, selected) : undefined) ?? locateIn(layout, layout.root.id);
  if (!target) throw new Error("no root");
  const inside = () => {
    const end = kidsOf(target.node).length;
    const want = expectAdd(layout, node, target.node.id, end);
    return want.ok
      ? { ok: true as const, place: { parentId: target.node.id, index: end }, layout: want.layout }
      : (want as Expected & { ok: false });
  };
  if (mode === "inside" || !target.parent) {
    return holdsKids(target.node) ? inside() : { ok: false, reasons: [REASONS.notContainer] };
  }
  const after = expectAdd(layout, node, target.parent.id, target.index + 1);
  if (after.ok) {
    return {
      ok: true,
      place: { parentId: target.parent.id, index: target.index + 1 },
      layout: after.layout,
    };
  }
  if (holdsKids(target.node)) {
    const into = inside();
    if (into.ok) return into;
  }
  return after;
}

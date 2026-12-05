import * as fc from "fast-check";
import { SVG_ATTRS, SVG_TAGS } from "../../src/core/sanitize/svg.ts";
import { hostileCss, hostileText, hostileUrl } from "./strings.ts";

/**
 * Inputs for the untrusted-input fuzzers (W-1166, W-1177): grammar-built SVG, HTML and Gutenberg
 * markup, structural JSON mutations (proto keys, deep, wide, wrong types) and the tokens the
 * grey-box fuzzer (`scripts/quality/greybox.ts`) splices into strings. No `bun:` imports: Node
 * runs this file too.
 */

/** Values a hostile or careless document puts anywhere: hostile strings, odd numbers, wrong types. */
export const anyLeaf: fc.Arbitrary<unknown> = fc.oneof(
  hostileText,
  fc.string({ maxLength: 12 }),
  fc.constantFrom(0, -1, 1.5, 1e308, -1e308, 2 ** 53, 0.1 + 0.2),
  fc.integer(),
  fc.boolean(),
  fc.constant(null),
  fc.constant([]),
  fc.constant({}),
);

/** Keys that change an object's prototype when assigned, or shadow what every object has. */
const PROTO_KEYS = ["__proto__", "constructor", "prototype"] as const;

type Json = unknown;
type Step = string | number;
const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * A copy that keeps own `__proto__` keys as own keys (`structuredClone` and spreads don't all
 * agree) and functions by reference, so extension manifests copy too.
 */
export function cloneValue<T>(value: T): T {
  if (Array.isArray(value)) return value.map(cloneValue) as T;
  if (!isObject(value)) return value;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(value))
    Object.defineProperty(out, key, {
      value: cloneValue(value[key]),
      enumerable: true,
      writable: true,
      configurable: true,
    });
  return out as T;
}

/** Every path into a JSON value, the root first (at most `max`, breadth first). */
export function jsonPaths(root: Json, max = 4000): Step[][] {
  const out: Step[][] = [];
  const queue: { value: Json; path: Step[] }[] = [{ value: root, path: [] }];
  for (let i = 0; i < queue.length && out.length < max; i++) {
    const item = queue[i] as { value: Json; path: Step[] };
    out.push(item.path);
    if (Array.isArray(item.value))
      item.value.forEach((v, k) => queue.push({ value: v, path: [...item.path, k] }));
    else if (isObject(item.value))
      for (const key of Object.keys(item.value))
        queue.push({ value: item.value[key], path: [...item.path, key] });
  }
  return out;
}

const getAt = (root: Json, path: readonly Step[]): Json =>
  path.reduce<Json>((v, step) => (v as Record<Step, unknown> | undefined)?.[step], root);

function setAt(root: Json, path: readonly Step[], value: Json): Json {
  if (path.length === 0) return value;
  const parent = getAt(root, path.slice(0, -1)) as Record<Step, unknown>;
  Object.defineProperty(parent, path.at(-1) as Step, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
  return root;
}

const MUTATIONS = ["set", "delete", "widen", "deepen", "proto", "retype", "graft"] as const;
export type Mutation = {
  kind: (typeof MUTATIONS)[number];
  /** Which path (modulo the number of paths). */
  at: number;
  leaf: unknown;
  /** How many copies (widen) or levels (deepen). */
  times: number;
};

/**
 * One structural mutation of `root` (changed in place; pass a copy): a leaf replaced, a key or
 * item removed, an array widened, a value nested deeper, a prototype key added, a type swapped,
 * or a subtree copied elsewhere.
 */
export function mutateJson(root: Json, m: Mutation): Json {
  const paths = jsonPaths(root);
  const path = paths[m.at % paths.length] ?? [];
  const value = getAt(root, path);
  switch (m.kind) {
    case "set":
      return setAt(root, path, cloneValue(m.leaf));
    case "delete": {
      if (path.length === 0) return root;
      const parent = getAt(root, path.slice(0, -1));
      const last = path.at(-1) as Step;
      if (Array.isArray(parent) && typeof last === "number") parent.splice(last, 1);
      else if (isObject(parent)) delete parent[last];
      return root;
    }
    case "widen":
      if (Array.isArray(value) && value.length > 0)
        for (let i = 0; i < m.times; i++) value.push(cloneValue(value[i % value.length]));
      return root;
    case "deepen": {
      let deep: Json = cloneValue(value);
      for (let i = 0; i < m.times; i++) deep = i % 2 ? [deep] : { children: [deep] };
      return setAt(root, path, deep);
    }
    case "proto": {
      const target = isObject(value) ? value : getAt(root, path.slice(0, -1));
      if (!isObject(target)) return root;
      const key = PROTO_KEYS[m.times % PROTO_KEYS.length] as string;
      // JSON.parse makes `__proto__` an own key, as a request body does.
      const payload = JSON.parse('{"polluted":"yes","prototype":{"polluted":"yes"}}') as Json;
      Object.defineProperty(target, key, {
        value: payload,
        enumerable: true,
        writable: true,
        configurable: true,
      });
      return root;
    }
    case "retype":
      return setAt(
        root,
        path,
        typeof value === "string"
          ? Number(value) || [value]
          : typeof value === "number"
            ? String(value)
            : Array.isArray(value)
              ? Object.fromEntries(value.map((v, i) => [String(i), v]))
              : isObject(value)
                ? Object.values(value)
                : String(value),
      );
    case "graft": {
      const from = getAt(root, paths[m.times % paths.length] ?? []);
      return path.length === 0 ? root : setAt(root, path, cloneValue(from));
    }
  }
}

export const mutationArb: fc.Arbitrary<Mutation> = fc.record({
  kind: fc.constantFrom(...MUTATIONS),
  at: fc.nat(),
  leaf: anyLeaf,
  times: fc.integer({ min: 1, max: 64 }),
});

/** `base` with up to `max` structural mutations applied (to a copy). */
export function mutatedArb<T>(base: fc.Arbitrary<T>, max = 4): fc.Arbitrary<unknown> {
  return fc
    .tuple(base, fc.array(mutationArb, { maxLength: max }))
    .map(([value, mutations]) => mutations.reduce(mutateJson, cloneValue(value as Json)));
}

const quote = fc.constantFrom('"', "'", "");
// A plain document (attributes and tags as a design tool writes them) gets past the sanitizer
// and reaches the serializer and the cleanup; a hostile one mixes in what must be refused.
const URL_REF = /^(?:mask|clip-path|filter|marker-(?:start|mid|end))$/;
const plainValue = (name: string): fc.Arbitrary<string> =>
  URL_REF.test(name)
    ? fc.constantFrom("url(#a)", "none")
    : /^(?:fill|stroke)$/.test(name)
      ? fc.constantFrom("url(#a)", "none", "#fff")
      : /transform/i.test(name)
        ? fc.constantFrom("translate(1 2)", "rotate(45) scale(2)", "matrix(1 0 0 1 0 0)")
        : name === "d"
          ? fc.constantFrom("M0 0L9 9", "M1 1h8v8z")
          : fc.oneof(
              fc.constantFrom("0", "10", "-1.5e3", "0 0 10 10", "a", "#fff"),
              fc.integer({ min: -1000, max: 1000 }).map(String),
            );
const PLAIN_TAGS = [...SVG_TAGS, "linearGradient", "clipPath"];
const HOSTILE_TAGS = [
  "script",
  "foreignObject",
  "style",
  "a",
  "animate",
  "metadata",
  "inkscape:grid",
  "sodipodi:namedview",
];
const HOSTILE_ATTRS = [
  "onload",
  "style",
  "href",
  "xlink:href",
  "class",
  "inkscape:label",
  "xmlns:sodipodi",
  "xml:space",
];

function svgGrammar(hostile: boolean) {
  const attr = (
    hostile ? fc.constantFrom(...SVG_ATTRS, "id", ...HOSTILE_ATTRS) : fc.constantFrom(...SVG_ATTRS)
  )
    .chain((name) =>
      fc.tuple(
        fc.constant(name),
        hostile
          ? fc.oneof(plainValue(name), hostileUrl, hostileCss, fc.string({ maxLength: 6 }))
          : plainValue(name),
        hostile ? quote : fc.constantFrom('"', "'"),
      ),
    )
    .map(([name, value, q]) => ` ${name}=${q}${value}${q}`);
  const tag = hostile
    ? fc.constantFrom(...PLAIN_TAGS, ...HOSTILE_TAGS)
    : fc.constantFrom(...PLAIN_TAGS);
  const text = hostile
    ? fc.oneof(
        fc.constantFrom("Label", "1 & 2", "&#233;"),
        hostileText,
        fc.constantFrom(...SVG_TOKENS),
      )
    : fc.constant(" ");
  const node = fc.letrec<{ node: string }>((tie) => ({
    node: fc.oneof(
      { depthSize: "small", withCrossShrink: true },
      text,
      fc
        .tuple(tag, fc.array(attr, { maxLength: 4 }), fc.array(tie("node"), { maxLength: 3 }))
        .map(([t, attrs, kids]) =>
          kids.length === 0
            ? `<${t}${attrs.join("")}/>`
            : `<${t}${attrs.join("")}>${kids.join("")}</${t}>`,
        ),
    ),
  })).node;
  return fc
    .tuple(
      hostile
        ? fc.constantFrom("", '<?xml version="1.0"?>', "<!DOCTYPE svg>", "<!-- x -->", "\uFEFF")
        : fc.constant(""),
      fc.array(attr, { maxLength: 3 }),
      fc.array(node, { maxLength: 5 }),
      // S-07 class: a file that ends inside an opener the tidy step must not rescan for.
      hostile
        ? fc.constantFrom("</svg>", "</svg>", "", "</svg><!--", "</svg><?", "<metadata>")
        : fc.constant("</svg>"),
    )
    .map(
      ([prolog, attrs, kids, end]) =>
        `${prolog}<svg viewBox="0 0 10 10"${attrs.join("")}>${kids.join("")}${end}`,
    );
}

/** Pieces of what design tools and attackers leave in SVG files: prologs, comments, half tags. */
export const SVG_TOKENS = [
  '<?xml version="1.0"?>',
  "<?",
  "?>",
  "<!--",
  "-->",
  "<!DOCTYPE svg [",
  "]>",
  "<![CDATA[",
  "]]>",
  "<metadata>",
  "</metadata>",
  "<metadata ",
  "<title>",
  "</title>",
  "<desc>",
  "<a:b>",
  "</a:b>",
  "<a:b/>",
  "<",
  ">",
  "/>",
  "</",
  "&#",
  "&amp;",
  ' style="fill:#f00;stroke:none"',
] as const;

/** An SVG document: an `<svg>` root holding grammar-built nodes, plain or with hostile parts. */
export const svgDocArb: fc.Arbitrary<string> = fc.oneof(svgGrammar(false), svgGrammar(true));

const htmlTag = fc.constantFrom(
  "div",
  "p",
  "h1",
  "h2",
  "span",
  "a",
  "img",
  "ul",
  "li",
  "table",
  "tr",
  "td",
  "main",
  "section",
  "figure",
  "blockquote",
  "pre",
  "button",
  "form",
  "input",
  "iframe",
  "video",
  "script",
  "style",
  "svg",
  "template",
  "noscript",
  "textarea",
  "br",
);
const htmlAttr = fc
  .tuple(
    fc.constantFrom(
      "href",
      "src",
      "srcset",
      "class",
      "id",
      "style",
      "alt",
      "title",
      "onerror",
      "data-x",
      "width",
      "__proto__",
    ),
    fc.oneof(hostileText, hostileUrl, hostileCss, fc.string({ maxLength: 6 })),
    quote,
  )
  .map(([name, value, q]) => ` ${name}=${q}${value}${q}`);
const block = fc.constantFrom(
  "paragraph",
  "heading",
  "image",
  "list",
  "buttons",
  "button",
  "columns",
  "column",
  "group",
  "cover",
  "quote",
  "embed",
  "separator",
  "html",
  "core/unknown",
);
const blockAttrs = fc.oneof(
  fc.constant(""),
  fc.constantFrom(
    '{"level":2}',
    '{"url":"javascript:alert(1)"}',
    '{"__proto__":{"x":1}}',
    "{",
    '{"a":[[[[[',
  ),
  fc.json({ maxDepth: 2 }),
);

/** Tokens HTML importers trip on: comments, block delimiters, entities, half tags. */
export const HTML_TOKENS = [
  "<!--",
  "-->",
  "<!-- wp:paragraph -->",
  "<!-- /wp:paragraph -->",
  "<!-- wp:",
  "<!DOCTYPE html>",
  "<![CDATA[",
  "<",
  ">",
  "</",
  "/>",
  "&#",
  "&amp;",
  "&#x110000;",
  "&lt;script&gt;",
  "<p",
  "<div>",
  "<blockquote><ul><li>",
  "</div>",
] as const;

const htmlNode: fc.Arbitrary<string> = fc.letrec<{ node: string }>((tie) => ({
  node: fc.oneof(
    { depthSize: "small", withCrossShrink: true },
    fc.oneof(hostileText, fc.constantFrom(...HTML_TOKENS)),
    fc
      .tuple(htmlTag, fc.array(htmlAttr, { maxLength: 3 }), fc.array(tie("node"), { maxLength: 3 }))
      .map(([tag, attrs, kids]) => `<${tag}${attrs.join("")}>${kids.join("")}</${tag}>`),
    fc
      .tuple(block, blockAttrs, fc.array(tie("node"), { maxLength: 3 }))
      .map(
        ([name, attrs, kids]) => `<!-- wp:${name} ${attrs} -->${kids.join("")}<!-- /wp:${name} -->`,
      ),
  ),
})).node;

/** An HTML page or WordPress post content, grammar-built. */
export const htmlDocArb: fc.Arbitrary<string> = fc
  .tuple(
    fc.constantFrom("", "<!DOCTYPE html><html><head><title>T</title></head><body>", "<main>"),
    fc.array(htmlNode, { minLength: 1, maxLength: 6 }),
  )
  .map(([head, nodes]) => head + nodes.join(""));

/**
 * `s` repeated to `bytes` characters: an input that is merely slow at fuzzing size shows its
 * worst case (a rescan per opener is quadratic) at the size a real request may have.
 */
export const pump = (s: string, bytes: number): string =>
  s.length === 0 ? s : s.repeat(Math.ceil(bytes / s.length)).slice(0, bytes);

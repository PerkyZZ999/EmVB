import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as fc from "fast-check";
import {
  applyBindings,
  bindableFields,
  type BindingData,
  MAX_BOUND_LENGTH,
} from "../../src/core/data/bindings.ts";
import { normalizeExtension } from "../../src/core/extensions/normalize.ts";
import { schemaDefaults, validateExtensionProps } from "../../src/core/extensions/schema.ts";
import { importElementor } from "../../src/core/import/elementor/index.ts";
import { WIDGETS } from "../../src/core/import/elementor/widgets.ts";
import { importHtml } from "../../src/core/import/html/index.ts";
import { MAX_LAYOUT_BYTES, MAX_NODES } from "../../src/core/limits.ts";
import { renderPage } from "../../src/core/render/index.ts";
import { serialize } from "../../src/core/render/vnode.ts";
import {
  cssColor,
  cssLength,
  isSafeCssValue,
  styleDeclarations,
  STYLE_PROPERTY_MAP,
} from "../../src/core/sanitize/css.ts";
import { resolveEmbedUrl } from "../../src/core/sanitize/embed-url.ts";
import { sanitizeHref } from "../../src/core/sanitize/href.ts";
import { sanitizeMediaUrl } from "../../src/core/sanitize/media-url.ts";
import { isSafeSvgMarkup, sanitizeSvgMarkup } from "../../src/core/sanitize/svg.ts";
import { prepareUploadedSvg, UPLOAD_SVG_MAX_BYTES } from "../../src/core/sanitize/svg-upload.ts";
import { emptyDesign } from "../../src/core/schema/design.ts";
import { ICON_SVG_MAX, type Layout, type LayoutNode } from "../../src/core/schema/layout.ts";
import { decodeSharedPage, encodeSharedPage } from "../../src/core/share/link.ts";
import { validateLayout } from "../../src/core/validate.ts";
import { extensionArb } from "../arbitraries/manifest.ts";
import { eachNode, layoutArb } from "../arbitraries/layout.ts";
import { hostileCss, hostileText, hostileUrl } from "../arbitraries/strings.ts";
import {
  anyLeaf,
  cloneValue,
  HTML_TOKENS,
  htmlDocArb,
  mutatedArb,
  pump,
  SVG_TOKENS,
  svgDocArb,
} from "../arbitraries/untrusted.ts";

/**
 * Fuzz targets (W-1166): one untrusted-input entry point each, an input generator and the oracles
 * every input must pass. `*.fuzz.test.ts` files run them under fast-check, the corpus replay test
 * replays `test/corpus/<name>/*.json` through them, and the grey-box fuzzer
 * (`scripts/quality/greybox.ts`, Node) mutates their inputs by coverage. No `bun:` imports here.
 *
 * Oracles: only typed results (no throw), output that validates and renders, sanitizers
 * idempotent, inert output, a time budget per input and per pumped input (ReDoS: S-07 class), and
 * bounded issues and heap for oversized input (S-03 class).
 */

/** A failed oracle: what broke, for the shrunk report. */
export class OracleError extends Error {
  override name = "OracleError";
}
export function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new OracleError(message);
}

/**
 * Per-input budgets in ms. Linear code takes 1–20 ms on the pumped sizes; a quadratic rescan
 * (S-07) takes 0.3–9 s. Generous, so a loaded machine doesn't fail them.
 */
export const BUDGET_MS = {
  input: 1500,
  pumped: 250,
  /**
   * A whole HTML page at 256 KB: the import re-validates the page after each pruning step, at
   * most 500 times, so a page full of refused parts takes up to ~2.2 s (measured, flat from
   * 512 KB to the 4 MB cap: the parse caps bound it). In the editor's own tab, not a server.
   */
  htmlImport: 5000,
} as const;
/** Pumped size where a target has no cap of its own (an upload is pumped to its 256 KB cap). */
const PUMP_BYTES = 64 * 1024;
/** S-03: validating a 512 KB layout may not hold more than this much new heap. */
/** S-03: what one validation may return (`capIssues`). */
const MAX_ISSUES = 50;
const HEAP_BUDGET_BYTES = 96 * 1024 * 1024;

/** Runs `fn` (sync or async), fails on a throw or on going over `budget` ms. */
export async function timed<T>(
  label: string,
  budget: number,
  fn: () => T | Promise<T>,
): Promise<T> {
  const start = performance.now();
  let out: T;
  try {
    out = await fn();
  } catch (error) {
    if (error instanceof OracleError) throw error;
    const e = error as Error;
    throw new OracleError(`${label} threw ${e?.name}: ${String(e?.message).slice(0, 200)}`);
  }
  const ms = performance.now() - start;
  check(ms <= budget, `${label} took ${Math.round(ms)} ms (budget ${budget} ms)`);
  return out;
}

const protoBefore = Object.getOwnPropertyNames(Object.prototype).join();
/** No global prototype pollution, and no object in `value` with a foreign prototype. */
export function checkPrototypes(value: unknown, label: string): void {
  check(
    Object.getOwnPropertyNames(Object.prototype).join() === protoBefore &&
      ({} as Record<string, unknown>)["polluted"] === undefined,
    `${label}: Object.prototype was changed`,
  );
  const seen = new Set<object>();
  const walk = (v: unknown, path: string): void => {
    if (typeof v !== "object" || v === null || seen.has(v)) return;
    seen.add(v);
    const proto = Object.getPrototypeOf(v);
    check(
      proto === Object.prototype || proto === Array.prototype || proto === null,
      `${label}: ${path || "the result"} has a foreign prototype`,
    );
    for (const key of Object.keys(v)) walk((v as Record<string, unknown>)[key], `${path}.${key}`);
  };
  walk(value, "");
}

const URL_ATTR = /^(?:href|src|action|formaction|poster|xlink:href|data)$/i;
const UNSAFE_URL = /^(?:javascript|vbscript|data:(?!image\/(?:png|jpe?g|gif|webp|avif)[;,]))/i;
const decodeEntities = (s: string) =>
  s
    .replace(/&#x([0-9a-f]+);?/gi, (_m, h: string) =>
      String.fromCodePoint(Number.parseInt(h, 16) % 0x110000),
    )
    .replace(/&#(\d+);?/g, (_m, d: string) => String.fromCodePoint(Number(d) % 0x110000))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

/**
 * Rendered markup is inert: no script-capable tag, no event handler, no script URL in a URL
 * attribute (after entity decoding, with whitespace and controls dropped as browsers do).
 */
export function checkInertHtml(html: string, label: string): void {
  for (const tag of html.matchAll(/<([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g)) {
    const name = (tag[1] ?? "").toLowerCase();
    check(
      ![
        "script",
        "object",
        "embed",
        "base",
        "meta",
        "frame",
        "frameset",
        "foreignobject",
        "style",
        "link",
      ].includes(name),
      `${label}: a <${name}> element in the output`,
    );
    for (const attr of (tag[2] ?? "").matchAll(
      /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g,
    )) {
      const attrName = (attr[1] ?? "").toLowerCase();
      check(!attrName.startsWith("on"), `${label}: event handler ${attrName} on <${name}>`);
      check(attrName !== "srcdoc", `${label}: srcdoc on <${name}>`);
      // As the URL parser reads it: tabs and newlines anywhere dropped, controls and spaces trimmed.
      const value = decodeEntities(attr[2] ?? attr[3] ?? attr[4] ?? "")
        .replace(/[\t\n\r]/g, "")
        // oxlint-disable-next-line no-control-regex -- the C0 controls browsers trim from URLs
        .replace(/^[\u0000-\u0020]+|[\u0000-\u0020]+$/g, "");
      if (URL_ATTR.test(attrName) || attrName === "srcset")
        check(
          !UNSAFE_URL.test(value),
          `${label}: ${attrName}="${value.slice(0, 60)}" on <${name}>`,
        );
    }
  }
}

/** A stylesheet that can't be broken out of: balanced braces, no forbidden tokens. */
export function checkCss(css: string, label: string): void {
  const bad = /<\/?style|@import|expression\(|javascript:|(?<![-\w])behavior:/i.exec(css);
  check(
    !bad,
    `${label}: "${bad?.[0]}" in CSS: …${css.slice(Math.max(0, (bad?.index ?? 0) - 60), (bad?.index ?? 0) + 40)}…`,
  );
  let depth = 0;
  for (const ch of css.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, "")) {
    if (ch === "{") depth++;
    else if (ch === "}") depth--;
    check(depth >= 0, `${label}: unbalanced } in CSS`);
  }
  check(depth === 0, `${label}: unbalanced { in CSS`);
}

/** A layout the server accepts renders without throwing, to inert markup and safe CSS. */
async function checkRenders(layout: Layout, label: string): Promise<void> {
  const result = await timed(`${label}: renderPage`, BUDGET_MS.input, () =>
    renderPage(layout, emptyDesign(), { scope: "emvb-fuzz" }),
  );
  checkInertHtml(result.html, label);
  checkCss(result.css, label);
}

export type FuzzTarget<T = unknown> = {
  /** Its corpus folder: `test/corpus/<name>/`. */
  name: string;
  /** Strings or JSON-like values (decides how the grey-box fuzzer mutates them). */
  kind: "string" | "json";
  arb: fc.Arbitrary<T>;
  /** Throws `OracleError` when an oracle fails. */
  run: (input: T) => Promise<void>;
  /** Tokens the grey-box fuzzer splices into string inputs. */
  tokens?: readonly string[];
};

const target = <T>(t: FuzzTarget<T>): FuzzTarget => t as FuzzTarget;

// --- SVG ---------------------------------------------------------------------------------------

const svgSanitize = target<string>({
  name: "svg-sanitize",
  kind: "string",
  arb: svgDocArb,
  tokens: SVG_TOKENS,
  async run(input) {
    const tree = await timed("sanitizeSvgMarkup", BUDGET_MS.input, () => sanitizeSvgMarkup(input));
    await timed("sanitizeSvgMarkup (pumped)", BUDGET_MS.pumped, () =>
      sanitizeSvgMarkup(pump(input, PUMP_BYTES)),
    );
    if (!tree) return;
    // S-02: whatever the sanitizer keeps, the serializer must write.
    const out = await timed("serialize", BUDGET_MS.input, () => serialize(tree));
    checkInertHtml(out, "sanitized SVG");
    // Escaping can grow the text past the markup cap (ICON_SVG_MAX), which uploads check.
    if (out.length > ICON_SVG_MAX) return;
    const again = sanitizeSvgMarkup(out);
    check(again !== undefined, "sanitized SVG is refused when sanitized again");
    check(serialize(again) === out, "sanitizing twice changes the SVG");
  },
});

const svgUpload = target<string>({
  name: "svg-upload",
  kind: "string",
  arb: svgDocArb,
  tokens: SVG_TOKENS,
  async run(input) {
    const prepared = await timed("prepareUploadedSvg", BUDGET_MS.input, () =>
      prepareUploadedSvg(input),
    );
    // S-07: the cleanup reads the file once, so a file at the upload cap stays fast.
    await timed("prepareUploadedSvg (pumped)", BUDGET_MS.pumped, () =>
      prepareUploadedSvg(pump(input, UPLOAD_SVG_MAX_BYTES)),
    );
    if (!prepared.ok) {
      check(
        typeof prepared.message === "string" && prepared.message.length > 0,
        "refused without a message",
      );
      return;
    }
    check(isSafeSvgMarkup(prepared.svg), "a prepared upload fails the SVG sanitizer");
    checkInertHtml(prepared.svg, "prepared upload");
    const again = prepareUploadedSvg(prepared.svg);
    check(again.ok && again.svg === prepared.svg, "preparing an upload twice changes it");
  },
});

// --- CSS ---------------------------------------------------------------------------------------

const styleKey = fc.oneof(
  { weight: 4, arbitrary: fc.constantFrom(...Object.keys(STYLE_PROPERTY_MAP)) },
  fc.constantFrom("__proto__", "constructor", "background", "loopMotion", "sticky", "x-unknown"),
);
const lengthValue = fc.oneof(
  fc.record({
    value: fc.oneof(fc.double(), fc.integer({ min: -10, max: 20_000 })),
    unit: fc.constantFrom("px", "rem", "%", "em", "vw", "", "px;}", "x)"),
  }),
  fc.record({
    var: fc.oneof(hostileText, fc.constantFrom("brand", "s-1")),
    from: fc.constantFrom("color", "spacing", "fontSize", "x"),
  }),
  fc.record({
    fluid: fc.record({ min: anyLeaf, max: fc.oneof(fc.integer({ min: 0, max: 200 }), anyLeaf) }),
  }),
);
const styleValue = fc.oneof(
  hostileCss,
  hostileText,
  fc.constantFrom(
    "12px",
    "1.5rem",
    "calc(1px + 2%)",
    "var(--x)",
    "#abc",
    "rgb(1 2 3 / 50%)",
    "red",
    "-0",
    "1e999px",
  ),
  lengthValue,
  anyLeaf,
);

const css = target<{ style: Record<string, unknown>; value: unknown }>({
  name: "css",
  kind: "json",
  arb: fc.record({
    style: fc.dictionary(styleKey, styleValue, { maxKeys: 8 }),
    value: fc.oneof(styleValue, lengthValue),
  }),
  async run({ style, value }) {
    const { declarations } = await timed("styleDeclarations", BUDGET_MS.input, () =>
      styleDeclarations(style),
    );
    for (const d of declarations) {
      check(
        /^-{0,2}[a-z][a-z0-9-]*$/.test(d.property),
        `unsafe property name ${d.property.slice(0, 40)}`,
      );
      // Backgrounds write `url("…")` themselves, around a URL the media sanitizer passed.
      const checked = d.property.startsWith("background")
        ? d.value.replace(/url\("[^"\\\n<>]*"\)/g, "u")
        : d.value;
      check(
        isSafeCssValue(checked) ||
          (d.property === "font-family" && !/[{};<>\\`]|\/\*|@import/.test(d.value)),
        `unsafe value for ${d.property}: ${d.value.slice(0, 60)}`,
      );
    }
    for (const [name, fn] of [
      ["cssColor", cssColor],
      ["cssLength", cssLength],
    ] as const) {
      // oxlint-disable-next-line no-await-in-loop -- one sanitizer after the other, each timed
      const once = await timed(name, BUDGET_MS.input, () => fn(value));
      if (typeof value === "string")
        // oxlint-disable-next-line no-await-in-loop -- see above
        await timed(`${name} (pumped)`, BUDGET_MS.pumped, () => fn(pump(value, 4096)));
      if (once === undefined) continue;
      check(isSafeCssValue(once), `${name} gave an unsafe value: ${once.slice(0, 60)}`);
      // A colour reads its own output back (lengths take objects, not text).
      if (name !== "cssColor" || typeof value !== "string") continue;
      check(
        fn(once) === once,
        `${name} is not idempotent on ${JSON.stringify(value).slice(0, 60)}`,
      );
    }
  },
});

// --- URLs --------------------------------------------------------------------------------------

const embedUrlArb = fc.oneof(
  hostileUrl,
  hostileText,
  fc
    .tuple(
      fc.constantFrom("https://", "http://", "//", "", "HTTPS://", "javascript:"),
      fc.constantFrom(
        "youtube.com",
        "www.youtube.com",
        "youtu.be",
        "vimeo.com",
        "player.vimeo.com",
        "evil.example",
        "youtube.com.evil.example",
        "music.youtube.com",
      ),
      fc.constantFrom(
        "/watch?v=",
        "/embed/",
        "/",
        "/shorts/",
        "/video/",
        "/live/",
        "/playlist?list=",
      ),
      fc.oneof(fc.stringMatching(/^[\w-]{0,14}$/), fc.stringMatching(/^\d{0,10}$/), hostileText),
      fc.constantFrom(
        "",
        "&t=1m30s",
        "#t=90",
        "?autoplay=1",
        "&list=x",
        "&start=-1",
        '"onload=',
        "%00",
      ),
    )
    .map((parts) => parts.join("")),
);

const embedUrl = target<string>({
  name: "embed-url",
  kind: "string",
  arb: embedUrlArb,
  async run(input) {
    const out = await timed("resolveEmbedUrl", BUDGET_MS.input, () => resolveEmbedUrl(input));
    await timed("resolveEmbedUrl (pumped)", BUDGET_MS.pumped, () =>
      resolveEmbedUrl(pump(input, 8192)),
    );
    if (!out) return;
    if (out.kind === "iframe") {
      const url = new URL(out.src);
      check(url.protocol === "https:", `embed src is not https: ${out.src}`);
      check(
        ["www.youtube-nocookie.com", "player.vimeo.com"].includes(url.hostname),
        `embed src on ${url.hostname}`,
      );
      check(!/autoplay/i.test(url.search), "embed passes autoplay through");
    } else
      check(
        !UNSAFE_URL.test(out.src.trim()) && !/^[/\\]{2}/.test(out.src.trim()),
        `video src ${out.src}`,
      );
    const again = resolveEmbedUrl(out.src);
    check(again?.src === out.src, `resolving the embed URL again changes it: ${out.src}`);
  },
});

// --- Importers ---------------------------------------------------------------------------------

const htmlBases = ["gutenberg-post.html.txt", "plain-page.html.txt"].map((file) =>
  readFileSync(join(import.meta.dirname, "../fixtures/html", file), "utf8"),
);

const htmlImport = target<string>({
  name: "html-import",
  kind: "string",
  arb: fc.oneof(
    { weight: 3, arbitrary: htmlDocArb },
    fc
      .tuple(fc.constantFrom(...htmlBases), fc.nat(), htmlDocArb)
      .map(
        ([base, at, insert]) =>
          base.slice(0, at % base.length) + insert + base.slice(at % base.length),
      ),
  ),
  tokens: HTML_TOKENS,
  async run(input) {
    const result = await timed("importHtml", BUDGET_MS.input, () => importHtml(input));
    await timed("importHtml (pumped)", BUDGET_MS.htmlImport, () =>
      importHtml(pump(input, 256 * 1024)),
    );
    checkPrototypes(result, "importHtml");
    if (!result.ok) return;
    const valid = validateLayout(result.layout);
    check(valid.ok, `imported HTML fails validation: ${valid.ok ? "" : valid.issues[0]?.message}`);
    await checkRenders(result.layout, "imported HTML");
  },
});

const elementorBases = [
  "atomic-page.json",
  "container-page.json",
  "header-template.json",
  "pro-widgets.json",
  "section-page.json",
].map(
  (file) =>
    JSON.parse(
      readFileSync(join(import.meta.dirname, "../fixtures/elementor", file), "utf8"),
    ) as unknown,
);

const settingKey = fc.constantFrom(
  "title",
  "editor",
  "text",
  "html",
  "link",
  "url",
  "image",
  "icon",
  "selected_icon",
  "_attributes",
  "custom_css",
  "_css_classes",
  "_element_id",
  "background_image",
  "typography_font_family",
  "color",
  "align",
  "__proto__",
);
const elementorWidget = fc
  .tuple(
    fc.constantFrom(...Object.keys(WIDGETS), "unknown-widget"),
    fc.dictionary(
      settingKey,
      fc.oneof(
        anyLeaf,
        fc.record({ url: hostileUrl }),
        fc.record({ value: hostileText, library: fc.constantFrom("svg", "fa-solid") }),
      ),
      { maxKeys: 5 },
    ),
  )
  .map(([widgetType, settings]) => ({ id: "w1", elType: "widget", widgetType, settings }));
const elementorArb = fc.oneof(
  mutatedArb(fc.constantFrom(...elementorBases), 4),
  fc.array(elementorWidget, { minLength: 1, maxLength: 4 }).map((widgets) => ({
    content: [{ id: "c1", elType: "container", settings: {}, elements: widgets }],
  })),
);

const elementorImport = target<unknown>({
  name: "elementor-import",
  kind: "json",
  arb: elementorArb,
  async run(input) {
    const result = await timed("importElementor", BUDGET_MS.input, () => importElementor(input));
    checkPrototypes(result, "importElementor");
    if (!result.ok) {
      check(typeof result.error === "string", "refused without a message");
      return;
    }
    const valid = validateLayout(result.layout);
    check(
      valid.ok,
      `imported Elementor page fails validation: ${valid.ok ? "" : valid.issues[0]?.message}`,
    );
    await checkRenders(result.layout, "imported Elementor page");
  },
});

// --- validate (S-03 class) ---------------------------------------------------------------------

type Amp = {
  kind: "none" | "deep" | "wide" | "bad-items" | "many-bad" | "long-text";
  n: number;
};
const ampArb: fc.Arbitrary<Amp> = fc.oneof(
  { weight: 3, arbitrary: fc.constant<Amp>({ kind: "none", n: 0 }) },
  fc.record({
    kind: fc.constantFrom<Amp["kind"]>("deep", "wide", "bad-items", "many-bad", "long-text"),
    n: fc.integer({ min: 0, max: 3 }),
  }),
);

const AMP_KINDS = new Set<unknown>(["none", "deep", "wide", "bad-items", "many-bad", "long-text"]);
function toAmp(raw: unknown): Amp {
  const { kind, n } = (typeof raw === "object" && raw !== null ? raw : {}) as Partial<Amp>;
  if (!AMP_KINDS.has(kind)) return { kind: "none", n: 0 };
  return {
    kind: kind as Amp["kind"],
    n: Number.isInteger(n) ? Math.min(3, Math.max(0, n as number)) : 0,
  };
}

/**
 * The document blown up to the request limits from a small description, so the corpus stays
 * small: 10,000 levels deep, past MAX_NODES wide, an array of bad items filling 512 KB, a bad
 * item on every element, or text past the byte cap.
 */
function amplify(doc: unknown, amp: Amp): unknown {
  if (amp.kind === "none" || typeof doc !== "object" || doc === null) return doc;
  const out = structuredClone(doc) as {
    root?: { children?: unknown[]; props?: Record<string, unknown> };
  };
  const root =
    typeof out.root === "object" && out.root !== null && !Array.isArray(out.root) ? out.root : {};
  if (amp.kind === "deep") {
    let node: unknown = { id: "deep0000", type: "text", props: { text: "x" } };
    for (let i = 0; i < 10_000; i++)
      node = { id: `d${i}`, type: "container", props: {}, children: [node] };
    root.children = [node];
  } else if (amp.kind === "wide") {
    root.children = Array.from({ length: MAX_NODES + 1 + amp.n }, (_, i) => ({
      id: `w${String(i).padStart(7, "0")}`,
      type: "spacer",
      props: {},
    }));
  } else if (amp.kind === "bad-items") {
    // In-bounds byte size, one issue per item if nothing caps them (S-03).
    const items = Array.from({ length: 100_000 }, () => [0, null, {}, "x"][amp.n] ?? 0);
    root.children = [{ id: "list0001", type: "list", props: { items }, hiddenOn: items }];
  } else if (amp.kind === "many-bad") {
    // Arrays within their limits, full of bad items, on 1,150 elements: the 1.1.0 PoC's 512 KB.
    const bad = [0, null, {}, true][amp.n] ?? 0;
    root.children = Array.from({ length: 1150 }, (_, i) => ({
      id: `b${String(i).padStart(7, "0")}`,
      type: "list",
      props: { items: Array.from({ length: 200 }, () => bad) },
    }));
  } else {
    root.children = [
      { id: "text0001", type: "text", props: { text: "é".repeat(MAX_LAYOUT_BYTES / 2 + amp.n) } },
    ];
  }
  out.root = root;
  return out;
}

const validate = target<{ doc: unknown; amp: Amp }>({
  name: "validate",
  kind: "json",
  arb: fc.record({ doc: mutatedArb(layoutArb({ maxDepth: 3, maxChildren: 3 }), 3), amp: ampArb }),
  async run({ doc, amp: raw }) {
    // The grey-box fuzzer mutates the amplifier too; one it can't read amplifies nothing.
    const amp = toAmp(raw);
    const input = amplify(doc, amp);
    const heapBefore = process.memoryUsage().heapUsed;
    const result = await timed("validateLayout", BUDGET_MS.input, () => validateLayout(input));
    const heap = process.memoryUsage().heapUsed - heapBefore;
    check(
      heap <= HEAP_BUDGET_BYTES,
      `validateLayout held ${Math.round(heap / 2 ** 20)} MB more heap`,
    );
    checkPrototypes(result, "validateLayout");
    if (!result.ok) {
      check(result.issues.length > 0, "refused without an issue");
      check(result.issues.length <= MAX_ISSUES, `${result.issues.length} issues returned`);
      for (const issue of result.issues)
        check(
          typeof issue.code === "string" && typeof issue.message === "string",
          "an untyped issue",
        );
      return;
    }
    check(
      amp.kind === "none" || amp.kind === "long-text",
      `an amplified (${amp.kind}) layout was accepted`,
    );
    const again = validateLayout(structuredClone(result.layout));
    check(again.ok, "a validated layout fails validation again");
    check(
      JSON.stringify(again.layout) === JSON.stringify(result.layout),
      "validating twice changes the layout",
    );
    await checkRenders(result.layout, "validated layout");
  },
});

// --- Extensions --------------------------------------------------------------------------------

const extensionManifest = target<{ ext: unknown; props: unknown }>({
  name: "extension-manifest",
  kind: "json",
  arb: fc.record({
    ext: mutatedArb(extensionArb, 3),
    props: fc.oneof(mutatedArb(fc.dictionary(fc.string({ maxLength: 8 }), anyLeaf), 2), anyLeaf),
  }),
  async run({ ext, props }) {
    const normalized = await timed("normalizeExtension", BUDGET_MS.input, () =>
      normalizeExtension(ext),
    );
    checkPrototypes(normalized?.manifest, "normalizeExtension");
    if (normalized) {
      const { manifest } = normalized;
      check(
        typeof manifest.id === "string" && typeof manifest.label === "string",
        "an extension kept without a text id or label",
      );
      for (const piece of [...manifest.elements, ...manifest.panels, ...manifest.sources])
        check(
          typeof piece.name === "string" && typeof piece.label === "string",
          `${manifest.id}: a piece kept without a text name or label`,
        );
    }
    for (const element of normalized?.manifest.elements ?? []) {
      // oxlint-disable-next-line no-await-in-loop -- one element after the other, each timed
      const checked = await timed("validateExtensionProps", BUDGET_MS.input, () =>
        validateExtensionProps(element.schema, props),
      );
      checkPrototypes(checked.props, "validateExtensionProps");
      // Refused props fall back to the schema's own defaults; only where the author's defaults
      // pass the author's schema must a validation be stable.
      const defaultsValid = validateExtensionProps(
        element.schema,
        schemaDefaults(element.schema),
      ).ok;
      if (!checked.ok || !defaultsValid) continue;
      const again = validateExtensionProps(element.schema, checked.props);
      check(again.ok, `${element.name}: the props validation gave are refused again`);
      check(
        JSON.stringify(again.props) === JSON.stringify(checked.props),
        `${element.name}: props validation is not idempotent`,
      );
    }
  },
});

// --- Bindings ----------------------------------------------------------------------------------

const bindingData = fc.record({
  post: fc.record({
    id: fc.constant("p1"),
    slug: fc.constant("p"),
    title: hostileText,
    excerpt: hostileText,
    content: hostileText,
    permalink: hostileUrl,
    featuredImageUrl: hostileUrl,
    authorUrl: hostileUrl,
    fields: fc.dictionary(
      fc.constantFrom("role", "url", "image", "__proto__", "constructor"),
      fc.oneof(hostileText, hostileUrl),
    ),
  }),
  site: fc.dictionary(
    fc.constantFrom("title", "tagline", "url", "__proto__"),
    fc.oneof(hostileText, hostileUrl),
  ),
  params: fc.dictionary(fc.string({ maxLength: 6 }), fc.oneof(hostileText, hostileUrl)),
  origin: fc.constantFrom("https://site.example", "http://127.0.0.1:4411"),
});

type BindingInput = { layout: Layout; data: BindingData };

const ofTypes = (value: unknown, types: readonly string[]) =>
  Object.fromEntries(
    Object.entries(typeof value === "object" && value !== null ? value : {}).filter(([, v]) =>
      types.includes(typeof v),
    ),
  );
/** Host data as `ThemePostFields` and `BindingData` type it: strings (fields: scalars). */
function hostTyped(raw: BindingData): BindingData {
  const post = raw.post as Record<string, unknown> | undefined;
  return {
    post: {
      // The fields ThemePostFields requires: every EmVB producer sets them (theme-posts.ts).
      id: "p1",
      slug: "p",
      title: "",
      excerpt: "",
      content: "",
      permalink: "/p",
      ...ofTypes(post, ["string"]),
      fields: ofTypes(post?.["fields"], ["string", "number", "boolean"]),
    } as never,
    site: ofTypes(raw.site, ["string"]) as Record<string, string>,
    params: ofTypes(raw.params, ["string"]) as Record<string, string>,
    ...(typeof raw.origin === "string" ? { origin: raw.origin } : {}),
  };
}

const bindings = target<BindingInput>({
  name: "bindings",
  kind: "json",
  arb: fc.record({
    layout: layoutArb({ maxDepth: 3, keysPerObject: 2 }),
    data: bindingData,
  }) as fc.Arbitrary<BindingInput>,
  async run({ layout, data: raw }) {
    // Bindings act on stored pages, which validated, and on host data of the documented types:
    // what the grey-box fuzzer mutates outside those is dropped, not fed in.
    if (!validateLayout(structuredClone(layout)).ok) return;
    const data = hostTyped(raw);
    eachNode(layout, (node: LayoutNode) => {
      const bound = applyBindings(node, data);
      for (const field of bindableFields(node.type)) {
        const binding =
          node.bind && Object.hasOwn(node.bind, field.key) ? node.bind[field.key] : undefined;
        const value = (bound.props as Record<string, unknown>)[field.key];
        const typed = (node.props as Record<string, unknown>)[field.key];
        if (!binding || value === typed || typeof value !== "string") continue;
        check(
          value.length <= MAX_BOUND_LENGTH,
          `${node.type}.${field.key}: bound value over the cap`,
        );
        check(
          // oxlint-disable-next-line no-control-regex -- what cleanBoundText must have removed
          !/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(value),
          `${node.type}.${field.key}: control or bidi character in a bound value`,
        );
        if (field.kind === "url")
          check(
            sanitizeHref(value) !== undefined,
            `${node.type}.${field.key}: unsafe bound link ${value.slice(0, 60)}`,
          );
        if (field.kind === "image")
          check(
            sanitizeMediaUrl(value) !== undefined,
            `${node.type}.${field.key}: unsafe bound image ${value.slice(0, 60)}`,
          );
        if (field.kind !== "text" && binding.source === "param" && !binding.outside)
          check(
            !/^\s*(?:[a-z][a-z0-9+.-]*:|[/\\]{2})/i.test(value) ||
              value.trim().startsWith(data.origin ?? "\u0000"),
            `${node.type}.${field.key}: a URL parameter sends the link off the site: ${value.slice(0, 60)}`,
          );
      }
    });
    // The page binds to the post, the site settings and the request's URL parameters at once.
    const result = await timed("renderPage with bindings", BUDGET_MS.input, () =>
      renderPage(layout, emptyDesign(), {
        scope: "emvb-fuzz",
        dynamic: { ...data, entry: data.post },
      }),
    );
    checkInertHtml(result.html, "bound page");
    checkCss(result.css, "bound page");
  },
});

// --- Share links -------------------------------------------------------------------------------

const shareInput = fc.oneof(
  fc.string({ maxLength: 64 }),
  hostileText,
  fc.uint8Array({ maxLength: 256 }).map((bytes) => `1.${Buffer.from(bytes).toString("base64url")}`),
  layoutArb({ maxDepth: 2 }).map((layout) => ({ layout })),
  // A link packed from a broken page (a hand-made or tampered link): it must not open as valid.
  mutatedArb(layoutArb({ maxDepth: 2 }), 3).map((layout) => ({ layout, broken: true })),
);

const shareLink = target<unknown>({
  name: "share-link",
  kind: "json",
  arb: shareInput,
  async run(input) {
    // A real page round-trips; then its link is cut and flipped, as chat apps do.
    let encoded: string;
    if (typeof input === "string") encoded = input;
    else if (
      (input as { broken?: boolean }).broken ||
      !validateLayout(structuredClone((input as { layout?: unknown }).layout)).ok
    ) {
      const { layout } = input as { layout: Layout };
      encoded = await encodeSharedPage({ title: "Fuzz", layout: cloneValue(layout) });
    } else {
      const { layout } = input as { layout: Layout };
      encoded = await encodeSharedPage({ title: "Fuzz", layout });
      const back = await timed("decodeSharedPage", BUDGET_MS.input, () =>
        decodeSharedPage(encoded),
      );
      check(back.ok, `a shared page doesn't read back: ${back.ok ? "" : back.reason}`);
      const stored = validateLayout(structuredClone(layout));
      check(
        stored.ok && JSON.stringify(back.page.layout) === JSON.stringify(stored.layout),
        "a shared page reads back other than it was saved",
      );
      encoded = encoded.slice(0, Math.max(2, encoded.length - 7)) + "AAAA";
    }
    const read = await timed("decodeSharedPage", BUDGET_MS.input, () => decodeSharedPage(encoded));
    checkPrototypes(read, "decodeSharedPage");
    if (read.ok) {
      check(validateLayout(read.page.layout).ok, "a decoded page fails validation");
      await checkRenders(read.page.layout, "shared page");
    } else
      check(
        ["empty", "too-long", "unreadable", "invalid"].includes(read.reason),
        `reason ${read.reason}`,
      );
  },
});

/** Every target, by corpus folder name. */
export const TARGETS = {
  "svg-sanitize": svgSanitize,
  "svg-upload": svgUpload,
  css,
  "embed-url": embedUrl,
  "html-import": htmlImport,
  "elementor-import": elementorImport,
  validate,
  "extension-manifest": extensionManifest,
  bindings,
  "share-link": shareLink,
} satisfies Record<string, FuzzTarget>;

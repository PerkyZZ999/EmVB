import { beforeEach, describe, expect, spyOn, test } from "bun:test";
import { buildSiteExport } from "../export/site.ts";
import * as scope from "../css/scope.ts";
import { renderPage } from "../render/index.ts";
import { emptyDesign } from "../schema/design.ts";
import { LAYOUT_SCHEMA_VERSION, type Layout } from "../schema/layout.ts";
import {
  RAW_CARD_SIDE_CSS,
  SHIPPED_CARD_SIDE_CSS,
} from "../../../test/fixtures/daisyui-card-side.ts";
import {
  cleanExtensionAssets,
  classPrefixIssue,
  extensionCssIssue,
  extensionRuntimeIssue,
  filterExtensionClasses,
  MAX_CLASSES_PER_NODE,
  normalizeClasses,
} from "./classes.ts";
import { defineExtension } from "./define.ts";
import { normalizeExtension } from "./normalize.ts";
import {
  clearExtensions,
  extensionAssets,
  extensionClassAllowlist,
  extensionStylesheets,
  listedExtensionManifests,
  manifestsFromOptions,
  registerBundledExtensions,
  rememberExtensionAssets,
  rememberExtensionManifests,
  rememberExtensions,
} from "./registry.ts";
import { extensionOutputKey, liveExtensionOutput } from "./render-ext.ts";
import { extensionClassesOf, safeExtensionOutput, withExtensionClasses } from "./safe-nodes.ts";
import type { ExtensionOutputNode } from "./types.ts";

// W-1086: class allowlists, build-time css and runtime, and where they are emitted.

const TYPE = "ext:emvb-ext-kit/promo-tile";
const CSS = ".kit-btn{border:2px solid red}";
const RUNTIME = '(() => { document.body.dataset.kit = "1"; })();';

const kit = (out: (props: Record<string, unknown>) => unknown = () => null) =>
  defineExtension({
    id: "emvb-ext-kit",
    classes: { prefix: "kit-", allow: ["kit-btn", "kit-btn-primary", "kit-card"] },
    elements: [
      {
        name: "promo-tile",
        label: "Button",
        schema: { type: "object", properties: { text: { type: "string", default: "Go" } } },
        fields: [],
        render: (props) =>
          (out(props) ?? {
            id: "btn00001",
            type: "heading",
            props: { text: String(props.text ?? "Go"), level: 2 },
            extClasses: ["kit-btn", "kit-btn-primary"],
          }) as ExtensionOutputNode,
      },
    ],
  });

const page = (...children: Layout["root"]["children"]): Layout => ({
  schemaVersion: LAYOUT_SCHEMA_VERSION,
  root: { id: "root0001", type: "container", props: {}, children },
});
const button = { id: "ext00001", type: TYPE, props: { text: "Buy" } };
const heading = { id: "head0001", type: "heading", props: { text: "Plain", level: 1 } };

beforeEach(() => clearExtensions());

describe("class allowlist at registration (W-1086)", () => {
  test("a prefixed allowlist is kept", () => {
    expect(normalizeClasses({ prefix: "d-", allow: ["d-btn", "d-btn-primary"] })).toEqual({
      prefix: "d-",
      allow: ["d-btn", "d-btn-primary"],
    });
  });

  test("prefixes that could clash or break the pattern are refused", () => {
    for (const prefix of [
      "emvb-",
      "emvbx-",
      "Emvb-",
      "D-",
      "d",
      "-d-",
      "d_",
      "d--",
      "1d-",
      "d -",
      "",
      "a-very-long-prefix-",
      42,
    ]) {
      expect(classPrefixIssue(prefix)).toBeDefined();
      expect(normalizeClasses({ prefix, allow: ["d-btn"] })).toBeUndefined();
    }
    expect(classPrefixIssue("acme-ui-")).toBeUndefined();
  });

  test("names with spaces, quotes, markup, other prefixes or emvb are dropped one by one", () => {
    const allow = [
      "d-btn",
      "d-btn d-evil",
      'd-x"onmouseover="y',
      "d-<script>",
      "x-other",
      "emvb-root",
      "d-",
      `d-${"a".repeat(80)}`,
      "d-ok",
      7,
    ];
    expect(normalizeClasses({ prefix: "d-", allow })?.allow).toEqual(["d-btn", "d-ok"]);
    expect(normalizeClasses({ prefix: "d-", allow: ["x-y"] })).toBeUndefined();
    expect(normalizeClasses({ prefix: "d-", allow: "d-btn" })).toBeUndefined();
  });

  test("exact names with the compiled-kit characters are kept; brackets, spaces and quotes are dropped", () => {
    const allow = [
      "daisy-size-24!",
      "daisy-w-1/2",
      "daisy-w-auto!",
      "daisy-sm:card-side",
      "daisy-[--value:70]",
      "daisy-[url(x)]",
      "daisy-btn d-evil",
      'daisy-x"onmouseover="y',
      "daisy-[--value:a b]",
    ];
    expect(normalizeClasses({ prefix: "daisy-", allow })?.allow).toEqual([
      "daisy-size-24!",
      "daisy-w-1/2",
      "daisy-w-auto!",
      "daisy-sm:card-side",
    ]);
  });
  test("a square-bracket name is refused while its valid neighbours stay", () => {
    const allow = ["daisy-btn", "daisy-size-24!", "daisy-[--value:70]", "daisy-sm:card-side"];
    expect(normalizeClasses({ prefix: "daisy-", allow })?.allow).toEqual([
      "daisy-btn",
      "daisy-size-24!",
      "daisy-sm:card-side",
    ]);
  });
  test("a responsive class is spelled prefix-first in the CSS a kit ships, and that spelling is kept", () => {
    // Real daisyUI 5.8.2 / Tailwind 4.3.5 output: Tailwind builds `sm:daisy-card-side`, and the kit
    // renames the selector to `daisy-sm:card-side` so every class name starts with the prefix.
    const classesIn = (css: string): string[] => [
      ...new Set(
        [...css.matchAll(/\.((?:[\w-]|\\.)+)/g)]
          .map((match) => (match[1] ?? "").replace(/\\(.)/g, "$1"))
          .filter((name) => name.includes("card-side")),
      ),
    ];
    expect(classesIn(RAW_CARD_SIDE_CSS)).toEqual(["sm:daisy-card-side"]);
    expect(classesIn(SHIPPED_CARD_SIDE_CSS)).toEqual(["daisy-sm:card-side"]);
    // The shipped spelling starts with the prefix and is kept exactly; the raw one does not and is dropped.
    expect(
      normalizeClasses({ prefix: "daisy-", allow: classesIn(SHIPPED_CARD_SIDE_CSS) })?.allow,
    ).toEqual(["daisy-sm:card-side"]);
    expect(
      normalizeClasses({ prefix: "daisy-", allow: [...classesIn(RAW_CARD_SIDE_CSS), "daisy-card"] })
        ?.allow,
    ).toEqual(["daisy-card"]);
  });
  test("a name with an uppercase letter is kept when listed, as Spectrum names its classes", () => {
    expect(
      normalizeClasses({ prefix: "spectrum-", allow: ["spectrum-Button", "spectrum-Button--cta"] })
        ?.allow,
    ).toEqual(["spectrum-Button", "spectrum-Button--cta"]);
    // The prefix is matched exactly, so a name with the prefix in another case is not the prefix.
    expect(normalizeClasses({ prefix: "spectrum-", allow: ["Spectrum-Button"] })).toBeUndefined();
  });
  test("a name with @ is kept when listed, as UIkit names its responsive widths", () => {
    expect(
      normalizeClasses({
        prefix: "uk-",
        allow: ["uk-width-1-2@m", "uk-child-width-1-3@s", "uk-hidden@l"],
      })?.allow,
    ).toEqual(["uk-width-1-2@m", "uk-child-width-1-3@s", "uk-hidden@l"]);
  });
  test("a name that is not on the extension's own list is refused, uppercase or @ or not", () => {
    const spectrum = new Set(["spectrum-Button"]);
    expect(
      filterExtensionClasses(
        ["spectrum-Button", "spectrum-button", "spectrum-BUTTON", "spectrum-Button@m"],
        spectrum,
      ),
    ).toEqual(["spectrum-Button"]);
    const uikit = new Set(["uk-width-1-2@m"]);
    expect(
      filterExtensionClasses(
        ["uk-width-1-2@m", "uk-width-1-2@l", "uk-width-1-2", "uk-width-1-2@M"],
        uikit,
      ),
    ).toEqual(["uk-width-1-2@m"]);
  });
  test("brackets, spaces and quotes stay refused beside the new characters", () => {
    const allow = ["uk-width-1-2@m", "uk-width-[1/2]@m", "uk-a b@m", 'uk-"x"@m', "spectrum-Button"];
    expect(normalizeClasses({ prefix: "uk-", allow })?.allow).toEqual(["uk-width-1-2@m"]);
    expect(normalizeClasses({ prefix: "spectrum-", allow })?.allow).toEqual(["spectrum-Button"]);
  });
  test("names are not parsed: any name with the allowed characters and the prefix is kept", () => {
    const allow = [
      "daisy-sm:hidden",
      "daisy-lg:flex",
      "daisy-max-sm:timeline-vertical",
      "daisy-xx:hidden",
      "daisy-!",
      "daisy-.x",
      "daisy-_y",
    ];
    // Nothing is parsed: a name is kept when it has the prefix and only the allowed characters.
    expect(normalizeClasses({ prefix: "daisy-", allow })?.allow).toEqual(allow);
  });
  test("the extension's manifest carries the checked allowlist; a bad one is left out", () => {
    const ok = normalizeExtension(kit());
    expect(ok?.manifest.classes?.allow).toEqual(["kit-btn", "kit-btn-primary", "kit-card"]);
    const bad = normalizeExtension({ ...kit(), classes: { prefix: "emvb-", allow: ["emvb-x"] } });
    expect(bad?.manifest.classes).toBeUndefined();
    // The extension itself still registers (a bad allowlist never takes the plugin down).
    expect(bad?.manifest.elements).toHaveLength(1);
  });
});

describe("classes on extension output (W-1086)", () => {
  const allow = new Set(["kit-btn", "kit-btn-primary", "kit-card"]);

  test("only allowlisted names are kept, deduplicated and capped", () => {
    expect(
      filterExtensionClasses(
        [
          "kit-btn",
          "kit-btn",
          "kit-btn kit-card",
          '"kit-card"',
          "<kit-card>",
          "emvb-root",
          "kit-unlisted",
          { toString: () => "kit-card" },
          "kit-card",
        ],
        allow,
      ),
    ).toEqual(["kit-btn", "kit-card"]);
    expect(filterExtensionClasses("kit-btn", allow)).toEqual([]);
    expect(filterExtensionClasses(["kit-btn"], undefined)).toEqual([]);
    const many = new Set(Array.from({ length: 40 }, (_, i) => `kit-c${i}`));
    expect(filterExtensionClasses([...many], many)).toHaveLength(MAX_CLASSES_PER_NODE);
  });

  test("safe output keeps classes beside nested nodes, never in the layout data", () => {
    const nodes = safeExtensionOutput(
      {
        id: "card0001",
        type: "div-block",
        props: {},
        extClasses: ["kit-card", "kit-nope"],
        children: [
          {
            id: "head0001",
            type: "heading",
            props: { text: "x", level: 2 },
            extClasses: ["kit-btn"],
          },
        ],
      },
      Math.random,
      allow,
    );
    const [card] = nodes;
    expect(card ? extensionClassesOf(card) : undefined).toEqual(["kit-card"]);
    const child = (card as { children?: object[] } | undefined)?.children?.[0];
    expect(child ? extensionClassesOf(child) : undefined).toEqual(["kit-btn"]);
    expect(JSON.stringify(nodes)).not.toContain("kit-");
    // The editor route sends them back as plain JSON.
    expect(JSON.stringify(withExtensionClasses(nodes))).toContain('"extClasses":["kit-card"]');
  });

  test("rendered as extra class names on the built-in element, unlisted names dropped", () => {
    rememberExtensions([
      kit(() => ({
        id: "btn00001",
        type: "heading",
        props: { text: "Buy", level: 2 },
        extClasses: ["kit-btn", 'kit-btn" onclick="x', "emvb-root", "kit-btn-primary", "x y"],
      })),
    ]);
    const { html } = renderPage(page(button), emptyDesign());
    expect(html).toContain('class="emvb-heading kit-btn kit-btn-primary"');
    expect(html).not.toContain("onclick");
    expect(html).not.toContain("x y");
  });

  test("a mixed-case name and a name with @ reach the page as written, and an unlisted spelling does not", () => {
    rememberExtensions([
      defineExtension({
        id: "emvb-ext-kit",
        classes: { prefix: "kit-", allow: ["kit-Button", "kit-width-1-2@m"] },
        elements: [
          {
            name: "promo-tile",
            label: "Tile",
            schema: { type: "object", properties: {} },
            fields: [],
            render: () => ({
              id: "btn00001",
              type: "heading",
              props: { text: "Go", level: 2 },
              extClasses: ["kit-Button", "kit-width-1-2@m", "kit-button", "kit-width-1-2@l"],
            }),
          },
        ],
      }),
    ]);
    const { html } = renderPage(page(button), emptyDesign());
    expect(html).toContain("kit-Button kit-width-1-2@m");
    expect(html).not.toContain("kit-button");
    expect(html).not.toContain("kit-width-1-2@l");
  });
  test("an extension without an allowlist gets no classes", () => {
    rememberExtensions([{ ...kit(), classes: undefined }]);
    const { html } = renderPage(page(button), emptyDesign());
    expect(html).toContain('class="emvb-heading"');
    expect(html).not.toContain("kit-btn");
  });
});

describe("css and runtime text (W-1086)", () => {
  test("text that could leave its element, or a module, is refused", () => {
    expect(extensionCssIssue(".a{}</style><script>x()</script>")).toBeDefined();
    expect(extensionCssIssue(".a{}</STYLE >")).toBeDefined();
    expect(extensionCssIssue("x".repeat(600 * 1024))).toBeDefined();
    expect(extensionCssIssue(CSS)).toBeUndefined();
    expect(extensionRuntimeIssue("x()</script><script>y()")).toBeDefined();
    expect(extensionRuntimeIssue("a = '<!--';")).toBeDefined();
    expect(extensionRuntimeIssue('import x from "y";\nx();')).toBeDefined();
    expect(extensionRuntimeIssue("export const a = 1;")).toBeDefined();
    expect(extensionRuntimeIssue('  import("https://cdn.example/x.js");')).toBeDefined();
    expect(extensionRuntimeIssue("const importantThing = 1;\nexports.a = 1;")).toBeUndefined();
    expect(extensionRuntimeIssue("x".repeat(300 * 1024))).toBeDefined();
    expect(cleanExtensionAssets({ css: CSS, runtime: "x()</script>" })).toEqual({ css: CSS });
    expect(cleanExtensionAssets({ css: 1, runtime: "" })).toBeUndefined();
  });

  test("serialized options hand the build-time text to a server without files", () => {
    manifestsFromOptions([
      {
        extensionApi: 1,
        id: "emvb-ext-kit",
        elements: [],
        panels: [],
        sources: [],
        assets: { css: CSS, runtime: RUNTIME },
      },
    ]);
    expect(extensionAssets("emvb-ext-kit")).toEqual({ css: CSS, runtime: RUNTIME });
    manifestsFromOptions([{ extensionApi: 1, id: "emvb-ext-bad", assets: { css: "</style>" } }]);
    expect(extensionAssets("emvb-ext-bad")).toBeUndefined();
  });

  test("the stylesheet and runtime come only with a page that renders the element", () => {
    rememberExtensions([kit()]);
    rememberExtensionAssets("emvb-ext-kit", { css: CSS, runtime: RUNTIME });
    const plainWithout = renderPage(page(heading), emptyDesign(), { scope: "page0001" });
    const used = renderPage(page(heading, button), emptyDesign(), { scope: "page0001" });
    expect(used.css).toContain(`/* emvb-ext-kit */\n${CSS}`);
    expect(used.css.match(/emvb-ext-kit \*\//g)).toHaveLength(1);
    expect(used.runtimes).toContain("ext:emvb-ext-kit");
    expect(plainWithout.css).not.toContain(CSS);
    expect(plainWithout.runtimes).toEqual([]);
    // Two elements of the extension still write its stylesheet once.
    const twice = renderPage(page(button, { ...button, id: "ext00002" }), emptyDesign());
    expect(twice.css.match(/emvb-ext-kit \*\//g)).toHaveLength(1);
  });

  test("a page whose extension element can't render gets neither", () => {
    rememberExtensionAssets("emvb-ext-kit", { css: CSS, runtime: RUNTIME });
    const missing = renderPage(page(button), emptyDesign());
    expect(missing.css).not.toContain(CSS);
    expect(missing.runtimes).toEqual([]);
  });

  test("a runtime-less extension adds no runtime name", () => {
    rememberExtensions([kit()]);
    rememberExtensionAssets("emvb-ext-kit", { css: CSS });
    expect(renderPage(page(button), emptyDesign()).runtimes).toEqual([]);
  });
});

describe("the admin renders the server's output (W-1086)", () => {
  test("manifests and server outputs give the canvas the classes and stylesheet", () => {
    rememberExtensions([kit()]);
    const server = liveExtensionOutput(button);
    const json = JSON.parse(JSON.stringify(withExtensionClasses(server ?? []))) as unknown;
    const manifest = JSON.parse(
      JSON.stringify(
        listedExtensionManifests().map((m) =>
          Object.assign({}, m, { assets: { css: CSS, runtime: RUNTIME } }),
        ),
      ),
    ) as unknown[];
    clearExtensions();

    rememberExtensionManifests(manifest);
    expect(extensionClassAllowlist("emvb-ext-kit")?.has("kit-btn")).toBe(true);
    const outputs = new Map([[extensionOutputKey({ ...button, mode: "editor" }), json]]);
    const result = renderPage(page(button), emptyDesign(), {
      mode: "editor",
      extensionOutputs: outputs,
    });
    expect(result.html).toContain("kit-btn kit-btn-primary");
    expect(result.css).toContain(CSS);
    // Without the server's answer the canvas shows the placeholder.
    expect(renderPage(page(button), emptyDesign(), { mode: "editor" }).html).toContain(
      "emvb-ext-missing",
    );
  });

  test("two elements with the same props each draw their own output (#59)", () => {
    rememberExtensionManifests([
      { extensionApi: 1, id: "emvb-ext-kit", elements: [], panels: [], sources: [] },
    ]);
    const tile = (id: string) => ({ id, type: TYPE, props: { text: "Buy" } });
    const answer = (text: string) => [
      { id: "head0001", type: "heading", props: { text, level: 2 } },
    ];
    const first = tile("ext00001");
    const second = tile("ext00002");
    const copy = tile("ext00003");
    // Same type and props, three keys.
    expect(new Set([first, second, copy].map(extensionOutputKey)).size).toBe(3);
    const outputs = new Map([
      [extensionOutputKey({ ...first, mode: "editor" }), answer("First")],
      [extensionOutputKey({ ...second, mode: "editor" }), answer("Second")],
    ]);
    const { html } = renderPage(page(first, second, copy), emptyDesign(), {
      mode: "editor",
      extensionOutputs: outputs,
    });
    expect(html).toContain("First");
    expect(html).toContain("Second");
    // A pasted or duplicated element (a new id) has not been answered yet: it shows the
    // placeholder, and does not borrow another element's output.
    expect(html.match(/emvb-ext-missing/g)?.length).toBe(1);
  });
  test("an output forged past the allowlist loses its unlisted classes on the admin too", () => {
    rememberExtensionManifests([
      {
        extensionApi: 1,
        id: "emvb-ext-kit",
        elements: [],
        panels: [],
        sources: [],
        classes: { prefix: "kit-", allow: ["kit-btn"] },
      },
    ]);
    const forged = [
      {
        id: "btn00001",
        type: "heading",
        props: { text: "x", level: 2 },
        extClasses: ["kit-btn", "kit-evil", "a b"],
      },
    ];
    const outputs = new Map([[extensionOutputKey(button), forged]]);
    const { html } = renderPage(page(button), emptyDesign(), { extensionOutputs: outputs });
    expect(html).toContain('class="emvb-heading kit-btn"');
  });
});

describe("bundled registration (W-1086)", () => {
  test("the generated entry registers the module export with the matching id", () => {
    registerBundledExtensions([
      [{ default: kit(), other: { extensionApi: 1, id: "someone-else" } }, "emvb-ext-kit"],
      [null, "emvb-ext-none"],
      [{ default: kit() }, "emvb-ext-wrong-id"],
    ]);
    expect(listedExtensionManifests().map((m) => m.id)).toEqual(["emvb-ext-kit"]);
  });

  test("a Worker keeps the manifest of an extension without module next to a bundled one", () => {
    // astro.config ran in another process: these are the serialized options EmDash passes.
    const serialized = JSON.parse(
      JSON.stringify([
        {
          extensionApi: 1,
          id: "emvb-ext-plain",
          elements: [{ type: "ext:emvb-ext-plain/note", name: "note", label: "Note" }],
          panels: [],
          sources: [],
          classes: { prefix: "plain-", allow: ["plain-note"] },
          assets: { css: ".plain-note{}" },
        },
        { ...normalizeExtension(kit())?.manifest, assets: { css: CSS } },
      ]),
    ) as unknown[];
    // The generated server entry registered only the extension that names its module.
    registerBundledExtensions([[{ default: kit() }, "emvb-ext-kit"]]);
    const manifests = manifestsFromOptions(serialized);
    expect(manifests.map((m) => m.id)).toEqual(["emvb-ext-plain", "emvb-ext-kit"]);
    expect(manifests[0]?.elements.map((e) => e.type)).toEqual(["ext:emvb-ext-plain/note"]);
    expect(manifests[0]?.assets).toEqual({ css: ".plain-note{}" });
    expect(manifests[1]?.assets).toEqual({ css: CSS });
    expect(extensionClassAllowlist("emvb-ext-plain")?.has("plain-note")).toBe(true);
    // The live manifest wins for the bundled extension.
    expect(manifests[1]?.elements.map((e) => e.type)).toEqual([TYPE]);
  });
});

describe("each stylesheet once per document (W-1086)", () => {
  test("renders that share a document leave their extension sheets to the assembler", () => {
    rememberExtensions([kit()]);
    rememberExtensionAssets("emvb-ext-kit", { css: CSS, runtime: RUNTIME });
    const apart = renderPage(page(button), emptyDesign(), {
      scope: "page0001",
      separateExtensionCss: true,
    });
    expect(apart.css).not.toContain(CSS);
    expect(apart.extensions).toEqual(["emvb-ext-kit"]);
    expect(apart.runtimes).toContain("ext:emvb-ext-kit");
    expect(extensionStylesheets(["emvb-ext-kit", "emvb-ext-kit", "emvb-ext-none"])).toBe(
      `/* emvb-ext-kit */\n${CSS}\n`,
    );
    expect(renderPage(page(heading), emptyDesign()).extensions).toEqual([]);
  });

  test("an export page with the element in header, footer and body has the sheet once", () => {
    rememberExtensions([kit()]);
    rememberExtensionAssets("emvb-ext-kit", { css: CSS });
    const entireSite = {
      schemaVersion: 1,
      rules: [{ id: "all", op: "include", group: "general", name: "entire_site", args: {} }],
    };
    const out = buildSiteExport({
      design: emptyDesign(),
      parts: [
        { id: "hdr", title: "H", partType: "header", layout: page(button), conditions: entireSite },
        { id: "ftr", title: "F", partType: "footer", layout: page(button), conditions: entireSite },
      ],
      pages: [{ id: "p1", title: "Shop", slug: "shop", layout: page(heading, button) }],
    });
    const css = out.files.find((f) => f.path === "shop/style.css")?.data;
    const html = out.files.find((f) => f.path === "shop/index.html")?.data;
    expect(typeof html === "string" && html.split("kit-btn-primary").length - 1).toBe(3);
    expect(typeof css === "string" && css.split(CSS).length - 1).toBe(1);
  });
});

describe("HTML export (W-1086)", () => {
  test("copies the runtime once for pages that use the element, and the stylesheet into theirs", () => {
    rememberExtensions([kit()]);
    rememberExtensionAssets("emvb-ext-kit", { css: CSS, runtime: RUNTIME });
    const out = buildSiteExport({
      design: emptyDesign(),
      parts: [],
      pages: [
        { id: "p1", title: "Shop", slug: "shop", layout: page(heading, button) },
        { id: "p2", title: "More", slug: "more", layout: page(button) },
        { id: "p3", title: "About", slug: "about", layout: page(heading) },
      ],
    });
    const files = new Map(out.files.map((f) => [f.path, typeof f.data === "string" ? f.data : ""]));
    expect(files.get("assets/ext/emvb-ext-kit.js")).toBe(RUNTIME);
    expect(out.files.filter((f) => f.path === "assets/ext/emvb-ext-kit.js")).toHaveLength(1);
    expect(files.get("shop/index.html")).toContain(
      '<script src="../assets/ext/emvb-ext-kit.js" defer></script>',
    );
    expect(files.get("shop/style.css")).toContain(CSS);
    expect(files.get("shop/index.html")).toContain("kit-btn kit-btn-primary");
    expect(files.get("about/index.html")).not.toContain("emvb-ext-kit.js");
    expect(files.get("about/style.css")).not.toContain(CSS);
  });
});

describe("HTML export of a missing extension (W-1088, #37)", () => {
  test("an exported page, made for visitors, leaves the element out", () => {
    // No live extension and no server output: the export can't render the element.
    const out = buildSiteExport({
      design: emptyDesign(),
      parts: [],
      pages: [{ id: "p1", title: "Shop", slug: "shop", layout: page(heading, button) }],
    });
    const html = out.files.find((f) => f.path === "shop/index.html")?.data;
    expect(typeof html === "string" && html.includes("emvb-heading")).toBe(true);
    expect(typeof html === "string" && html.includes("emvb-ext")).toBe(false);
    expect(typeof html === "string" && html.includes("not installed")).toBe(false);
  });
});
describe("extension stylesheets are scoped to the extension's wrapper (extensionApi 1.5)", () => {
  const KIT_CSS = "h1{margin:0}body{margin:0}:root{--kit-x:1}.kit-btn{border:2px solid red}";
  const WRAPPER = ":where(.emvb-ext--emvb-ext-kit)";
  const SCOPED = `${WRAPPER} h1{margin:0}${WRAPPER}{margin:0}:where(:root) ${WRAPPER}{--kit-x:1}.kit-btn{border:2px solid red}`;
  test("the page's stylesheet is scoped, and the element's wrapper carries the scope class", () => {
    rememberExtensions([kit()]);
    rememberExtensionAssets("emvb-ext-kit", { css: KIT_CSS });
    const out = renderPage(page(heading, button), emptyDesign());
    expect(out.css).toContain(`/* emvb-ext-kit */\n${SCOPED}`);
    expect(out.css).not.toContain(KIT_CSS);
    expect(out.html).toContain('class="emvb-ext emvb-ext--emvb-ext-kit"');
    // The page's own heading is outside the wrapper, so the kit's `h1` rule cannot reach it.
    expect(out.html).toMatch(/<h1[^>]*class="emvb-heading/);
  });
  test("a class-only stylesheet is written exactly as it was", () => {
    rememberExtensions([kit()]);
    rememberExtensionAssets("emvb-ext-kit", { css: CSS });
    expect(renderPage(page(button), emptyDesign()).css).toContain(`/* emvb-ext-kit */\n${CSS}\n`);
  });
  test("the HTML export scopes it the same way", () => {
    rememberExtensions([kit()]);
    rememberExtensionAssets("emvb-ext-kit", { css: KIT_CSS });
    const out = buildSiteExport({
      design: emptyDesign(),
      parts: [],
      pages: [{ id: "p1", title: "Shop", slug: "shop", layout: page(heading, button) }],
    });
    const files = new Map(out.files.map((f) => [f.path, typeof f.data === "string" ? f.data : ""]));
    expect(files.get("shop/style.css")).toContain(SCOPED);
    expect(files.get("shop/index.html")).toContain("emvb-ext--emvb-ext-kit");
  });
});
describe("the scoped stylesheet is built once per text (extensionApi 1.5)", () => {
  const CSS_A = "h1{margin:0}.kit-btn{x:1}";
  test("renders and the export reuse it, so the rewrite does not repeat on each canvas render", () => {
    rememberExtensions([kit()]);
    rememberExtensionAssets("emvb-ext-kit", { css: CSS_A });
    const spy = spyOn(scope, "scopeExtensionCss");
    try {
      const first = renderPage(page(heading, button), emptyDesign()).css;
      for (let i = 0; i < 5; i++) renderPage(page(heading, button), emptyDesign());
      buildSiteExport({
        design: emptyDesign(),
        parts: [],
        pages: [{ id: "p1", title: "Shop", slug: "shop", layout: page(button) }],
      });
      expect(spy).toHaveBeenCalledTimes(1);
      expect(renderPage(page(heading, button), emptyDesign()).css).toBe(first);
    } finally {
      spy.mockRestore();
    }
  });
  test("a changed stylesheet is scoped again, and the old one is not served", () => {
    rememberExtensions([kit()]);
    rememberExtensionAssets("emvb-ext-kit", { css: CSS_A });
    expect(extensionStylesheets(["emvb-ext-kit"])).toContain("h1{margin:0}");
    rememberExtensionAssets("emvb-ext-kit", { css: "h2{margin:1px}.kit-btn{x:2}" });
    const next = extensionStylesheets(["emvb-ext-kit"]);
    expect(next).toContain(":where(.emvb-ext--emvb-ext-kit) h2{margin:1px}");
    expect(next).not.toContain("h1{margin:0}");
  });
  test("the same text set again still gives the right sheet, and removing the css gives none", () => {
    rememberExtensions([kit()]);
    rememberExtensionAssets("emvb-ext-kit", { css: CSS_A });
    const once = extensionStylesheets(["emvb-ext-kit"]);
    rememberExtensionAssets("emvb-ext-kit", { css: CSS_A });
    expect(extensionStylesheets(["emvb-ext-kit"])).toBe(once);
    rememberExtensionAssets("emvb-ext-kit", {});
    expect(extensionStylesheets(["emvb-ext-kit"])).toBe("");
  });
  test("clearing the extensions serves nothing, and a new stylesheet is scoped fresh", () => {
    rememberExtensions([kit()]);
    rememberExtensionAssets("emvb-ext-kit", { css: CSS_A });
    expect(extensionStylesheets(["emvb-ext-kit"])).not.toBe("");
    clearExtensions();
    expect(extensionStylesheets(["emvb-ext-kit"])).toBe("");
    rememberExtensionAssets("emvb-ext-kit", { css: "h3{x:1}" });
    expect(extensionStylesheets(["emvb-ext-kit"])).toContain("h3{x:1}");
    expect(extensionStylesheets(["emvb-ext-kit"])).not.toContain("h1{margin:0}");
  });
  test("two extensions with the same text keep their own wrapper class", () => {
    rememberExtensionAssets("emvb-ext-one", { css: "h1{x:1}" });
    rememberExtensionAssets("emvb-ext-two", { css: "h1{x:1}" });
    const both = extensionStylesheets(["emvb-ext-one", "emvb-ext-two"]);
    expect(both).toContain(":where(.emvb-ext--emvb-ext-one) h1{x:1}");
    expect(both).toContain(":where(.emvb-ext--emvb-ext-two) h1{x:1}");
  });
});

import { afterAll, beforeAll, expect, test } from "bun:test";
import { auditPage, emptyDesign, type Layout, type LayoutNode } from "../../../core/index.ts";
import { englishLeaks } from "../../../../test/dom/english.ts";
import { editorMessage } from "../editor-language.ts";

// W-1125: every message of the accessibility check reads in French in the French editor.

const node = (id: string, type: string, props: Record<string, unknown> = {}, extra = {}) =>
  ({ id, type, props, children: [], ...extra }) as LayoutNode;
const box = (id: string, children: LayoutNode[], props = {}, extra = {}) =>
  node(id, "container", props, { children, ...extra });
const page = (...children: LayoutNode[]): Layout =>
  ({ schemaVersion: 18, root: box("root0001", children) }) as Layout;
const ariaHidden = { attributes: [{ name: "aria-hidden", value: "true" }] };
const white = { style: { backgroundColor: "#ffffff" } };

/** One element per message wording, including each branch of the interpolated ones. */
const PAGES: Layout[] = [
  page(
    node("head0001", "heading", { text: "", level: 3 }),
    node("head0002", "heading", { text: "Un", level: 1 }),
    node("head0003", "heading", { text: "Deux", level: 1 }),
    node("head0004", "heading", { text: "Trois", level: 4 }),
    node("imag0001", "image", { src: "/a.jpg", href: "/a", decorative: true }),
    node("imag0002", "image", { src: "/a.jpg", alt: "IMG_2041.jpg" }),
    node("imag0003", "image", { src: "/a.jpg", alt: "" }),
    node("imag0004", "image", { src: "/a.jpg", alt: "Le port", sources: [{ src: "/b.jpg" }] }),
    node("imag0005", "image", { src: "/a.jpg", alt: "Le port", href: "/a", newTab: true }),
    node("svgx0001", "svg", { markup: "<svg></svg>" }),
    node("icon0001", "icon", {}, { style: { iconAnimation: { type: "spin", loop: true } } }),
    node(
      "text0001",
      "text",
      { text: "Bouge" },
      { style: { loopMotion: { duration: 6000, loop: true } } },
    ),
    node("inpt0001", "text-input", { placeholder: "Courriel" }),
    node("inpt0002", "text-input", {}),
    node("tabp0001", "tab-panel", { label: "" }),
    node("vide0001", "video", { title: "" }),
    node("acco0001", "accordion-item", { summary: "" }),
    node(
      "menu0001",
      "menu",
      { label: "Principal" },
      { children: [node("mitm0001", "menu-item", { text: "Accueil", href: "/" })] },
    ),
    node(
      "menu0002",
      "menu",
      { label: "Principal" },
      { children: [node("mitm0002", "menu-item", { text: "Accueil", href: "/" })] },
    ),
    node("rate0001", "rating", { label: "Cinq étoiles" }),
    node("ibox0001", "icon-box", { href: "/a", title: "" }),
    node("test0001", "testimonial", { quote: "" }),
    node("soci0001", "social-link", { href: "" }),
    node(
      "socs0001",
      "social-icons",
      { brandColors: true },
      {
        children: [
          node("soci0002", "social-link", { network: "whatsapp", href: "https://wa.me/1" }),
        ],
      },
    ),
    node("caro0001", "carousel", { autoplay: true, interval: 3, label: "Avis" }, { children: [] }),
    node("caro0002", "carousel", { label: "Avis" }, { children: [] }),
    node("aler0001", "alert", {}),
    node("prog0001", "progress", {}),
    node("coun0001", "counter", {}),
    node("flip0001", "flip-box", { buttonText: "Voir" }),
    node("flip0002", "flip-box", { frontTitle: "Recto" }),
    node("cdwn0001", "countdown", {}),
    node(
      "hots0001",
      "hotspots",
      {},
      {
        children: [
          node("hspt0001", "hotspot", { title: "Proue" }),
          node("hspt0002", "hotspot", { title: "Proue" }),
        ],
      },
    ),
    node(
      "form0001",
      "form",
      {},
      {
        children: [
          node("inpt0003", "text-input", { label: "Nom" }),
          node(
            "step0001",
            "form-step",
            {},
            { children: [node("inpt0004", "text-input", { label: "Ville" })] },
          ),
          node("step0002", "form-step", { title: "Fin" }, { children: [] }),
        ],
      },
    ),
    box("cont0001", [], { href: "/a" }),
    node(
      "mitm0003",
      "menu-item",
      { text: "More", panelPartId: "part0001", href: "/" },
      {
        children: [
          node("mitm0004", "menu-item", { text: "Produits", panelPartId: "part0002", href: "/" }),
        ],
      },
    ),
    node("icon0002", "icon", { href: "/a" }),
    node("butn0001", "button", {}),
    node("butn0002", "button", { iconId: "ri:star" }),
    node("link0001", "link", { href: "/a" }),
    node("link0003", "link", { text: "Tarifs", href: "/a", newTab: true }),
    box(
      "cont0002",
      [node("text0002", "text", { text: "Pâle" }, { style: { color: "#aaaaaa" } })],
      {},
      white,
    ),
    box(
      "cont0005",
      [node("text0004", "text", { text: "Sombre" }, { style: { color: "#333333" } })],
      {},
      { style: { backgroundColor: "#000000" } },
    ),
    box(
      "cont0003",
      [node("text0003", "text", { text: "Voilé" }, { style: { color: "#000000", opacity: 0.1 } })],
      {},
      white,
    ),
    node("link0004", "link", { text: "Caché", href: "/a" }, ariaHidden),
    box("cont0004", [node("link0005", "link", { text: "Dedans", href: "/a" })], {}, ariaHidden),
  ),
  page(
    node("head0005", "heading", { text: "Deux", level: 2 }),
    node("head0006", "heading", { text: "Quatre", level: 4 }),
  ),
];

/** Stored data the fixtures put into messages on purpose. */
const DATA = ["More", "aria-hidden", "Step 1", "(opens in a new tab)", "{value}", "{max}"];

const issues = PAGES.flatMap((layout) => auditPage(layout, emptyDesign()).issues);
const english = [
  ...new Set(issues.flatMap((i) => (i.fixLabel ? [i.message, i.fixLabel] : [i.message]))),
];

let lang = "";
beforeAll(() => {
  lang = document.documentElement.lang;
  document.documentElement.lang = "fr";
});
afterAll(() => {
  document.documentElement.lang = lang;
});

test("the fixtures reach every message wording of the check, and each fix", () => {
  // The 52 message wordings in core/a11y/audit.ts and its six fix labels ("Make it H2", "H3"…).
  expect(english.length).toBe(58);
});

test("every accessibility message and fix label reads in French", () => {
  const untranslated = english.filter((text) => editorMessage(text) === text);
  expect(untranslated).toEqual([]);
  const div = document.createElement("div");
  div.textContent = english.map(editorMessage).join("\n");
  const leaks = english
    .map((text) => editorMessage(text))
    .filter((french) => {
      div.textContent = french;
      return englishLeaks(div, DATA).length > 0;
    });
  expect(leaks).toEqual([]);
});

test("slot text is carried over unchanged", () => {
  expect(
    editorMessage(
      'Another menu on this page is also named "<b>Principal</b>"; give each menu its own label.',
    ),
  ).toBe(
    "Un autre menu de cette page s’appelle aussi « <b>Principal</b> ». Donnez à chaque menu son propre libellé.",
  );
  expect(editorMessage("This H4 skips a level after an H2.")).toBe(
    "Ce H4 saute un niveau après un H2.",
  );
});

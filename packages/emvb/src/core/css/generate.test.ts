import { expect, test } from "bun:test";
import type { DesignSystem } from "../schema/design.ts";
import { generateCss } from "./generate.ts";

// Unsafe values and ids reach generateCss unvalidated here on purpose: it must drop them itself.
const design = {
  schemaVersion: 1,
  variables: {
    colors: [
      { id: "brand", name: "Brand", value: "#112233" },
      { id: "Bad Id", name: "Bad", value: "#445566" },
      { id: "evil", name: "Evil", value: "red;}body{x:y" },
    ],
    fonts: [
      { id: "body", name: "Body", value: "Inter, sans-serif" },
      { id: "evil", name: "Evil", value: "x</style>" },
    ],
    fontSizes: [
      { id: "lg", name: "Large", value: { value: 1.5, unit: "rem" } },
      { id: "evil", name: "Evil", value: { value: 1, unit: "px;}" } },
    ],
    spacings: [
      { id: "gap", name: "Gap", value: { value: 16, unit: "px" } },
      { id: "BAD", name: "Bad", value: { value: 4, unit: "px" } },
    ],
  },
  classes: [
    { id: "card", name: "Card", style: { color: "#abcdef" } },
    { id: "Nope", name: "Nope", style: { color: "#000000" } },
    { id: "empty", name: "Empty", style: {} },
  ],
} as unknown as DesignSystem;

test("generateCss emits safe variables, used base CSS, classes and local rules in cascade order", () => {
  const css = generateCss({
    design,
    usedTypes: new Set(["text", "heading"]),
    baseCss: new Map([
      ["heading", ".emvb-heading{margin:0}"],
      ["text", ".emvb-text{margin:0}"],
      ["image", ".emvb-image{display:block}"],
    ]),
    localRules: [
      { id: "abc", declarations: [{ property: "color", value: "red" }] },
      { id: "none", declarations: [] },
    ],
  });
  expect(css).toBe(EXPECTED);
});

test("a font stack with quoted family names is emitted, and a broken or unsafe one is dropped (QA-1)", () => {
  const fonts = [
    { id: "single", name: "Single", value: "'Inter', sans-serif" },
    { id: "double", name: "Double", value: '"Noto Sans", system-ui, -apple-system, sans-serif' },
    { id: "open", name: "Open", value: "'Inter, sans-serif" },
    { id: "break", name: "Break", value: "'x'}body{color:red}" },
    { id: "escape", name: "Escape", value: "'a\\27'" },
    { id: "close", name: "Close", value: "'a</style>'" },
    { id: "semi", name: "Semi", value: "'a';color:red" },
    { id: "empty", name: "Empty", value: "''" },
  ];
  const css = generateCss({
    design: { schemaVersion: 17, variables: { colors: [], fonts } },
    usedTypes: new Set(),
    baseCss: new Map(),
    localRules: [],
  });
  expect(css).toBe(
    `.emvb-root{--emvb-f-single:'Inter', sans-serif;--emvb-f-double:"Noto Sans", system-ui, -apple-system, sans-serif}`,
  );
});

test("an empty design emits no variable block", () => {
  const css = generateCss({
    design: { schemaVersion: 17, variables: { colors: [] } },
    usedTypes: new Set(),
    baseCss: new Map(),
    localRules: [],
  });
  expect(css).toBe("");
});

const EXPECTED =
  ".emvb-root{--emvb-c-brand:#112233;--emvb-f-body:Inter, sans-serif;--emvb-fs-lg:1.5rem;--emvb-s-gap:16px}.emvb-heading{margin:0}.emvb-text{margin:0}.emvb-k-card{color:#abcdef}.emvb-e-abc{color:red}";

test("W-1137: a Site styles Background colour paints the page root, its dark value included", () => {
  const css = (colors: DesignSystem["variables"]["colors"]) =>
    generateCss({
      design: { schemaVersion: 17, variables: { colors } },
      usedTypes: new Set(),
      baseCss: new Map(),
      localRules: [],
    });
  const painted = css([
    { id: "ink", name: "Text", value: "#111111", dark: "#eeeeee" },
    { id: "page", name: "Page background", value: "#ffffff", dark: "#0b0b0b" },
  ]);
  expect(painted).toContain(":where(.emvb-root){background-color:var(--emvb-c-page)}");
  // The dark value redefines the same variable, so the painted background follows it.
  expect(painted).toContain("--emvb-c-page:#0b0b0b");
  expect(css([{ id: "bg", name: "Canvas", value: "#fafafa" }])).toContain(
    "background-color:var(--emvb-c-bg)",
  );
  // A colour that only mentions a background, or no such colour, paints nothing.
  expect(css([{ id: "button-bg", name: "Button background", value: "#ff0000" }])).not.toContain(
    "background-color",
  );
  expect(css([{ id: "ink", name: "Text", value: "#111111" }])).not.toContain("background-color");
});

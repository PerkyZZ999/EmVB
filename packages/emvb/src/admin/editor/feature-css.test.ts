import { describe, expect, test } from "bun:test";
import { FEATURE_CSS } from "./feature-css.ts";

describe("feature CSS colors (W-380)", () => {
  // Focus inside the frame's page (Chromium, Firefox) or on the frame itself (WebKit's Tab).
  test("W-1186: the timeline's previews show keyboard focus (found by the keyboard journey)", () => {
    expect(FEATURE_CSS).toMatch(
      /\.emvb-timeline-frame\[data-emvb-focused\], \.emvb-timeline-frame:focus-visible \{ outline: 2px solid/,
    );
  });
  test("W-1186: no text in Kumo's raw warning orange, 4.2:1 on white (found by the box round)", () => {
    expect(FEATURE_CSS.includes("color: var(--text-color-kumo-warning);")).toBe(false);
  });
  test("status colors are Kumo roles, not hex", () => {
    expect(/#[0-9a-fA-F]{3,8}\b/.test(FEATURE_CSS)).toBe(false);
  });
});

describe("feature CSS typography (UX-001)", () => {
  const rule = (selector: string) => {
    const start = FEATURE_CSS.indexOf(`${selector} {`);
    return start < 0 ? "" : FEATURE_CSS.slice(start, FEATURE_CSS.indexOf("}", start));
  };

  test("palette group headings are sentence case without tracking", () => {
    const css = rule(".emvb-palette-group");
    expect(css).toMatch(/font-size: 12px;/);
    expect(/text-transform|letter-spacing/.test(css)).toBe(false);
  });

  test("panel sub-titles match the 13 px semibold section labels", () => {
    expect(rule(".emvb-bind-title")).toMatch(/font-size: 13px;/);
  });
});

describe("Scales preview layout (UX-003)", () => {
  const rule = (selector: string) => {
    const start = FEATURE_CSS.indexOf(`${selector} {`);
    return start < 0 ? "" : FEATURE_CSS.slice(start, FEATURE_CSS.indexOf("}", start));
  };

  test("rows share one column grid, so names line up and never collapse", () => {
    expect(rule(".emvb-tokens-preview")).toMatch(
      /grid-template-columns: max-content minmax\(0, 1fr\) auto;/,
    );
    expect(rule(".emvb-tokens-preview > li")).toMatch(/grid-template-columns: subgrid;/);
    expect(rule(".emvb-tokens-preview > li > span:nth-child(2)")).toMatch(/white-space: nowrap;/);
  });
});

test("UX-005: a select alone in its row, like Visitors' Show to, spans the row", () => {
  expect(FEATURE_CSS).toMatch(
    /\.emvb-bind-row > \.emvb-panel-select:last-child \{ grid-column: 1 \/ -1; \}/,
  );
});

test("UX-093: the command palette is pinned near the top, so filtering doesn't move it", () => {
  expect(FEATURE_CSS).toContain(
    ".emvb-palette.emvb-palette { top: max(12vh, 32px); translate: -50% 0; }",
  );
});

test("W-810: the command palette has a fixed width, so results don't move it sideways", () => {
  expect(FEATURE_CSS).toContain(
    ".emvb-palette.emvb-palette.emvb-palette { width: min(564px, calc(100vw - 32px)); }",
  );
});

test("W-867: a Visitors row with a single text field spans the full panel width", () => {
  expect(FEATURE_CSS).toMatch(
    /\.emvb-bind-row > \.emvb-bind-label \+ \.emvb-field:last-child \{ grid-column: 1 \/ -1; \}/,
  );
});

test("W-1068: a template tile shows the keyboard focus ring of its insert button, in Kumo colours", () => {
  expect(FEATURE_CSS).toContain(
    ".emvb-template-tile:has(.emvb-template-insert:focus-visible) { outline: 2px solid var(--color-kumo-brand); outline-offset: 1px; }",
  );
  const rules = FEATURE_CSS.split("\n").filter((line) => line.includes("emvb-template"));
  // Scoped to the panel's own classes: nothing styles the admin's global elements.
  expect(rules.every((line) => line.trimStart().startsWith(".emvb-"))).toBe(true);
});

test("W-1084: the Elements/Templates switch's other tab is readable text, not Kumo's subtle grey", () => {
  // Kumo's subtle text on the segmented track is 4.03:1 in the light admin (axe, 1.4.0 box round).
  expect(FEATURE_CSS).toContain(
    '.emvb-add-switch-tabs [role="tab"][aria-selected="false"] { color: var(--text-color-kumo-default); }',
  );
});

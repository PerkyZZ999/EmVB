import { describe, expect, test } from "bun:test";
import {
  affectedScreens,
  fixtureLayouts,
  isScreenApproved,
  readScreenChanges,
  screens,
  shotHash,
} from "./screens.ts";

// W-1174: the parts of the screens look check that don't need a browser.

const ids = (list: { id: string }[]) => list.map((s) => s.id);

describe("W-1174: the screen catalogue", () => {
  test("ids are unique and stable names", () => {
    const all = ids(screens());
    expect(new Set(all).size).toBe(all.length);
    expect(all.filter((id) => !/^[a-z0-9-]+$/.test(id))).toEqual([]);
  });

  test("it covers every device, all five kits light and dark, French and dark editor screens", () => {
    const all = ids(screens());
    for (const device of ["wide-screen", "desktop", "laptop", "tablet", "mobile"])
      expect(all).toContain(`device-${device}`);
    for (const kit of ["bulma", "carbon", "pure", "spectrum", "uikit"])
      for (const scheme of ["light", "dark"]) expect(all).toContain(`kit-${kit}-${scheme}`);
    for (const id of ["editor-dark", "editor-fr", "canvas-rtl", "published-rtl", "dnd-invalid"])
      expect(all).toContain(id);
  });

  test("published pages are seen signed out; editor screens signed in", () => {
    const visitor = screens().filter((s) => s.visitor);
    expect(visitor.every((s) => /^(published|widget|kit)-/.test(s.id))).toBe(true);
    expect(visitor.length).toBe(
      screens().filter((s) => /^(published|widget|kit)-/.test(s.id)).length,
    );
  });

  test("the fixture pages are valid and the same on every call (both sides get the same)", () => {
    expect(JSON.stringify(fixtureLayouts())).toBe(JSON.stringify(fixtureLayouts()));
  });
});

describe("W-1174: a change runs only the screens it can draw", () => {
  const all = screens();
  const hit = (...files: string[]) => ids(affectedScreens(all, files));

  test("a Layers panel file runs the Layers screens and the whole editor, no published page", () => {
    const got = hit("packages/emvb/src/admin/editor/panels/LayersPanel.tsx");
    expect(got).toContain("panel-layers");
    expect(got).toContain("editor");
    expect(got.some((id) => id.startsWith("published-") || id.startsWith("kit-"))).toBe(false);
  });

  test("a kit's stylesheet runs that kit's pages and the canvas, not the editor panels", () => {
    const got = hit("examples/emvb-ext-bulma/src/bulma.css");
    expect(got).toContain("kit-bulma-light");
    expect(got).toContain("kit-bulma-dark");
    expect(got).not.toContain("kit-carbon-light");
    expect(got).not.toContain("panel-layers");
  });

  test("the renderer runs the published pages", () => {
    expect(hit("packages/emvb/src/core/render/index.ts")).toContain("published-gallery-phone-dark");
  });

  test("a dependency change reruns every screen; a doc change runs none", () => {
    expect(hit("bun.lock")).toHaveLength(all.length);
    expect(hit("docs/guides/extensions.md", "CHANGELOG.md")).toEqual([]);
  });
});

describe("W-1174: a deliberate look change names its exact screenshot", () => {
  const image = { width: 2, height: 1, data: Uint8Array.of(1, 2, 3, 255, 4, 5, 6, 255) };
  const entry = { screen: "panel-layers", output: shotHash(image), why: "W-1: fix" };

  test("an entry approves only its screen's exact pixels and size", () => {
    expect(isScreenApproved([entry], "panel-layers", image)).toBe(true);
    expect(isScreenApproved([entry], "panel-add", image)).toBe(false);
    const moved = { ...image, data: Uint8Array.of(1, 2, 3, 255, 4, 5, 7, 255) };
    expect(isScreenApproved([entry], "panel-layers", moved)).toBe(false);
    expect(isScreenApproved([entry], "panel-layers", { ...image, width: 1, height: 2 })).toBe(
      false,
    );
  });

  test("every approval in look-changes.json names a screen and its work item", () => {
    const known = new Set(ids(screens()));
    const bad = readScreenChanges().filter(
      (c) => !known.has(c.screen) || !/^[0-9a-f]{64}$/.test(c.output) || !/W-\d+/.test(c.why),
    );
    expect(bad).toEqual([]);
  });
});

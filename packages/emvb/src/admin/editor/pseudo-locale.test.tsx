import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { act } from "react";
import { emptyDesign, type Layout } from "../../core/index.ts";
import type { Fetcher } from "../api.ts";
import { pseudoLeaks } from "../../../test/dom/english.ts";
import { cleanup, mount, settle } from "../../../test/dom/mount.ts";
import { Editor } from "./Editor.tsx";
import { editorMessage, editorText, pseudoText } from "./editor-language.ts";

// W-1186: the pseudo-locale (lang="en-XA"): accented, 40 % longer, between bidi marks.
let lang = "";
beforeEach(() => {
  lang = document.documentElement.lang;
  document.documentElement.lang = "en-XA";
});
afterEach(async () => {
  await cleanup();
  document.documentElement.lang = lang;
});

/** Stored data the fixture shows on purpose: the page title, slug and text. */
const DATA = ["Tarifs", "tarifs", "Bienvenue", "EmVB", "Ctrl", "Shift", "Enter"];

const layout: Layout = {
  schemaVersion: 18,
  root: {
    id: "root0001",
    type: "container",
    props: {},
    children: [{ id: "head0001", type: "heading", props: { text: "Bienvenue", level: 1 } }],
  },
};

const server: Fetcher = async (path) => {
  if (path.startsWith("/_emdash/api/content/emvb_pages/01PAGE") && !path.includes("/revisions"))
    return Response.json({
      data: {
        item: { id: "01PAGE", slug: "tarifs", status: "draft", data: { title: "Tarifs", layout } },
        _rev: "rev1",
      },
    });
  if (path === "/_emdash/api/plugins/emvb/design/draft")
    return Response.json({ data: { design: emptyDesign(), revision: null, status: "empty" } });
  return Response.json({}, { status: 404 });
};

async function until(done: () => boolean) {
  for (let i = 0; i < 200 && !done(); i++) {
    // oxlint-disable-next-line no-await-in-loop -- loading takes several ticks
    await settle();
  }
  expect(done()).toBe(true);
}

describe("pseudo-locale (W-1186)", () => {
  test("a message is accented, 40 % longer and marked, and its slots are filled as given", () => {
    const text = editorText("Publishes on {when}", { when: "Mon 9:00" });
    expect(text.startsWith("‏[") && text.endsWith("]‏")).toBe(true);
    expect(text).toContain("Mon 9:00");
    expect(/[A-Za-z]{3}/.test(text.replace("Mon 9:00", ""))).toBe(false);
    expect(pseudoText("Save draft").length).toBeGreaterThanOrEqual(Math.ceil(10 * 1.4) + 4);
    expect(editorMessage("Text contrast is 2.1:1; it needs 4.5:1.")).toBe(
      pseudoText("Text contrast is 2.1:1; it needs 4.5:1."),
    );
  });

  test("the editor's chrome has no text that skips the catalog", async () => {
    await mount(<Editor fetcher={server} entryId="01PAGE" />);
    await until(() => !!document.querySelector(".emvb-save-status"));
    const editor = document.querySelector("[data-emvb-editor]");
    if (!editor) throw new Error("no editor");
    const seen = new Set(pseudoLeaks(editor, DATA));
    // Each tab of the left panel, and the Layers tree.
    for (const tab of editor.querySelectorAll<HTMLElement>('[role="tab"]')) {
      // oxlint-disable-next-line no-await-in-loop -- one tab at a time
      await act(async () => tab.click());
      // oxlint-disable-next-line no-await-in-loop -- same
      await settle();
      for (const leak of pseudoLeaks(editor, DATA)) seen.add(leak);
    }
    expect([...seen]).toEqual([]);
  });
});

import { afterAll, beforeAll, expect, test } from "bun:test";
import { editorMessage } from "../editor-language.ts";

// W-1125: agent activity summaries are stored in English by the server; the AI agents page and
// the timeline show them in French. One sample per wording in server/ and mcp/.
const SAMPLES = [
  "Agent settings: access off, publish pages off, publish styles off",
  "Agent settings: access on, publish pages on, publish styles off",
  "Proposed 1 change for review",
  "Proposed 3 changes for review",
  "Withdrew a proposal",
  "Reviewed a proposal: 2 accepted, 1 rejected",
  "Saved 1 change accepted from an agent proposal",
  "Saved 4 changes accepted from an agent proposal",
  "Published page abc123",
  "Published the site styles",
  'Saved hero0001 as the section "Hero"',
  'Added the saved section "Hero" as hero0002',
  "Deleted the saved section. Pages that already use a copy keep it.",
  "Nothing changed (update_element)",
  'Created page "About us"',
  "Added heading head0001",
  "Added heading head0001; removed the page's title heading titl0001 (the new element has the page's H1)",
  "Moved head0001",
  "Updated head0001",
  "Updated head0001; removed the page's title heading titl0001 (this element is now the page's H1)",
  "Removed heading head0001",
  "Added the hero section sect0001",
  "Added the landing template tmpl0001",
  "Restored version rev1",
  "Nothing changed in the site styles draft",
  "Site styles draft: colors",
];

let lang = "";
beforeAll(() => {
  lang = document.documentElement.lang;
  document.documentElement.lang = "fr";
});
afterAll(() => {
  document.documentElement.lang = lang;
});

test("every agent activity summary reads in French", () => {
  expect(SAMPLES.filter((text) => editorMessage(text) === text)).toEqual([]);
  expect(editorMessage("Proposed 1 change for review")).toBe(
    "1 modification proposée pour relecture",
  );
});

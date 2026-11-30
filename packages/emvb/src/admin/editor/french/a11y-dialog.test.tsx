import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import { act } from "react";
import { auditPage, emptyDesign, type Layout } from "../../../core/index.ts";
import { cleanup, mount } from "../../../../test/dom/mount.ts";
import { englishLeaks } from "../../../../test/dom/english.ts";
import { A11yDialog, A11yScoreButton } from "../A11yCopilot.tsx";

// W-1125: the accessibility co-pilot in the French admin: score, issues, fixes and history notes.

const layout = {
  schemaVersion: 18,
  root: {
    id: "root0001",
    type: "container",
    props: {},
    children: [
      { id: "head0001", type: "heading", props: { text: "Accueil", level: 1 } },
      {
        id: "head0002",
        type: "heading",
        props: { text: "Bis", level: 1 },
        editorLabel: "Titre bis",
      },
      { id: "head0003", type: "heading", props: { text: "Bas", level: 5 } },
      { id: "imag0001", type: "image", props: { src: "/a.jpg", alt: "" } },
      { id: "link0001", type: "link", props: { href: "/a" } },
    ],
  },
} as Layout;

let lang = "";
beforeAll(() => {
  lang = document.documentElement.lang;
  document.documentElement.lang = "fr";
});
afterAll(() => {
  document.documentElement.lang = lang;
});
afterEach(cleanup);

test("the score button reads in French and its name starts with the visible text", async () => {
  const report = auditPage(layout, emptyDesign());
  await mount(<A11yScoreButton report={report} onOpen={() => undefined} />);
  const button = document.querySelector("[data-emvb-a11y-open]");
  const name = button?.getAttribute("aria-label") ?? "";
  expect(name).toBe(`A11y ${report.score} : score d’accessibilité sur 100, 4 problèmes`);
  expect(name.startsWith(button?.textContent ?? "-")).toBe(true);
  expect(button?.getAttribute("title")).toBe("Accessibilité : 4 problèmes");
});

test("the dialog, its issues, fixes and the notes they leave in history read in French", async () => {
  const notes: string[] = [];
  await mount(
    <A11yDialog
      open
      onOpenChange={() => undefined}
      report={auditPage(layout, emptyDesign())}
      layout={layout}
      onSelect={() => undefined}
      onApply={(_next, note) => notes.push(note)}
    />,
  );
  const dialog = document.querySelector<HTMLElement>('[data-emvb-dialog="a11y"]');
  expect(englishLeaks(dialog ?? document.body, ["Titre bis"])).toEqual([]);
  expect(dialog?.textContent).toContain("Titre bis : La page a déjà un H1");
  await act(async () => document.querySelector<HTMLElement>("[data-emvb-a11y-fix]")?.click());
  await act(async () => document.querySelector<HTMLElement>("[data-emvb-a11y-fix-all]")?.click());
  expect(notes).toEqual(["Corrigé : Passer en H2", "3 problèmes d’accessibilité corrigés"]);
});

import { describe, expect, test } from "bun:test";
import * as fc from "fast-check";
import { fcParams } from "../../../test/arbitraries/fc.ts";
import { editLayoutArb, holdsKids, nodesOf } from "../../../test/arbitraries/tree.ts";
import { duplicateNode, emptyDesign, wrapNode, type Layout } from "../../core/index.ts";
import {
  emptyHistory,
  historyReducer,
  type EditorHistory,
  type EditorState,
  type HistoryAction,
} from "./store.ts";

/**
 * W-1161: undo and redo over random edit sequences. Undoing every edit gives back each earlier
 * page in turn, redoing gives them again, and one version number always means one page (W-255).
 */

const initial = (layout: Layout): EditorState => ({
  id: "01PAGE",
  page: {
    title: "Home",
    slug: "home",
    canvasMode: "site-layout",
    seoTitle: "",
    seoDescription: "",
    layout,
  },
  status: "draft",
  rev: "rev1",
  design: emptyDesign(),
  designRevision: null,
  selectedId: null,
  version: 0,
  savedVersion: 0,
  lastDeleted: null,
});

const stepArb = fc.record({
  kind: fc.constantFrom(
    "move",
    "delete",
    "restore",
    "duplicate",
    "wrap",
    "label",
    "select",
    "save",
    "undo",
    "redo",
  ),
  a: fc.nat(),
  b: fc.nat(),
  index: fc.integer({ min: 0, max: 5 }),
});

function action(
  history: EditorHistory,
  step: typeof stepArb extends fc.Arbitrary<infer T> ? T : never,
): HistoryAction {
  const layout = history.present.page.layout as Layout;
  const nodes = nodesOf(layout);
  const id = (nodes[step.a % nodes.length] ?? layout.root).id;
  const holders = nodes.filter(holdsKids);
  const parent = (holders[step.b % holders.length] ?? layout.root).id;
  switch (step.kind) {
    case "move":
      return { type: "move-node", id, parentId: parent, index: step.index };
    case "delete":
      return { type: "delete-node", id };
    case "restore":
      return { type: "restore", id: history.present.lastDeleted?.node.id ?? id };
    case "duplicate":
    case "wrap": {
      const done =
        step.kind === "duplicate" ? duplicateNode(layout, id) : wrapNode(layout, id, "div-block");
      return done.ok
        ? { type: "apply-arranged", layout: done.layout, selected: done.selected }
        : { type: "select", id };
    }
    case "label":
      return { type: "update-node", id, update: (n) => ({ ...n, editorLabel: `L${step.b % 9}` }) };
    case "select":
      return { type: "select", id };
    case "save":
      return { type: "saved", rev: `rev${step.b}`, version: history.present.version };
    default:
      return { type: step.kind };
  }
}

describe("undo and redo over random edits (W-1161)", () => {
  test("undo gives back each earlier page, redo the later ones, a version is one page", async () => {
    await fc.assert(
      fc.asyncProperty(
        editLayoutArb,
        fc.array(stepArb, { minLength: 1, maxLength: 12 }),
        (layout, steps) => {
          let history = emptyHistory(initial(layout));
          const pageOf = new Map<number, string>([[0, JSON.stringify(layout)]]);
          const sameVersionSamePage = () => {
            const { version, page } = history.present;
            const json = JSON.stringify(page.layout);
            if (!pageOf.has(version)) pageOf.set(version, json);
            expect(json).toBe(pageOf.get(version) as string);
          };
          for (const step of steps) {
            history = historyReducer(history, action(history, step));
            sameVersionSamePage();
          }
          // Walk back to the start and forward again; each page is the one recorded before.
          const back: string[] = [];
          while (history.past.length > 0) {
            back.push(JSON.stringify(history.present.page.layout));
            history = historyReducer(history, { type: "undo" });
            sameVersionSamePage();
          }
          expect(JSON.stringify(history.present.page.layout)).toBe(JSON.stringify(layout));
          while (back.length > 0) {
            history = historyReducer(history, { type: "redo" });
            expect(JSON.stringify(history.present.page.layout)).toBe(back.pop() as string);
            sameVersionSamePage();
          }
        },
      ),
      fcParams(),
    );
  });
});

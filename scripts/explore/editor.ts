import { always } from "@antithesishq/bombadil";
import {
  actions,
  extract,
  registerCustomAction,
  weighted,
  type ActionTemplate,
} from "@antithesishq/bombadil/browser";
import { clickInCanvas, keyOnCanvas } from "./canvas-input.ts";
import { initialHeadings, rootId, type Heading } from "./fixture.ts";

export { noUncaughtExceptions } from "@antithesishq/bombadil/browser/defaults/properties";

const editorSelector = "[data-emvb-editor]";
const saveSelector = ".emvb-save-button";
const journalKey = "emvb-bombadil-journal";
const maxHeadings = 8;
const maxUndoDepth = 20;
/** A save keeps this many undo and redo steps for the next session (undo-checkpoint.ts). */
const UNDO_CHECKPOINT_STEPS = 12;

type Edit = "insert" | "duplicate" | "delete" | "move-up" | "move-down";
export type Operation = Edit | "undo" | "redo" | "save" | "reopen" | "check-reopened";
export type Step = [Operation, number];
type Property = "editor" | "history" | "dirty" | "draft" | "published" | "reopen";

type Journal = {
  past: Heading[][];
  current: Heading[];
  future: Heading[][];
  saved: Heading[];
  /** The undo history kept with the last save, which a reopened editor restores (undo checkpoints). */
  savedPast?: Heading[][];
  savedFuture?: Heading[][];
  steps: number;
  reopeningFrom?: number;
  failure?: { property: Property; operation: Operation; message: string };
};

function loadJournal(window: Window): Journal {
  const saved = window.sessionStorage.getItem(journalKey);
  return saved
    ? JSON.parse(saved)
    : { past: [], current: initialHeadings, future: [], saved: initialHeadings, steps: 0 };
}

function canvasDocument(document: Document) {
  return document.querySelector<HTMLIFrameElement>("iframe[data-emvb-canvas]")?.contentDocument;
}

function canvasRoot(document: Document) {
  return canvasDocument(document)?.querySelector(`[data-emvb-id="${rootId}"]`);
}

function canvasHeadings(document: Document): Heading[] {
  return Array.from(canvasRoot(document)?.children ?? [], (element) => ({
    id: element.getAttribute("data-emvb-id") ?? "",
    text: element.textContent ?? "",
    level: /^H[1-6]$/.test(element.tagName) ? Number(element.tagName[1]) : 0,
  }));
}

function matches(actual: Heading[], expected: Heading[]) {
  return (
    actual.length === expected.length &&
    actual.every((heading, index) => {
      const want = expected[index];
      if (!want) return false;
      return (
        (!want.id || heading.id === want.id) &&
        heading.text === want.text &&
        heading.level === want.level
      );
    })
  );
}

function assertLayout(actual: Heading[], expected: Heading[], description: string) {
  if (
    !matches(actual, expected) ||
    actual.some((heading) => !heading.id || heading.id === rootId) ||
    new Set(actual.map((heading) => heading.id)).size !== actual.length
  ) {
    throw new Error(
      `${description}. Expected ${JSON.stringify(expected)}, saw ${JSON.stringify(actual)}`,
    );
  }
}

async function waitFor(condition: () => boolean, message: string, timeout = 3000) {
  const deadline = performance.now() + timeout;
  while (!condition()) {
    if (performance.now() >= deadline) throw new Error(message);
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

function click(document: Document, selector: string) {
  const control = document.querySelector<HTMLButtonElement>(`${editorSelector} ${selector}`);
  if (!control || control.disabled || control.getAttribute("aria-disabled") === "true") {
    throw new Error(`Unavailable editor control: ${selector}`);
  }
  control.click();
}

async function selectHeading(document: Document, id: string) {
  const heading = canvasRoot(document)?.querySelector<HTMLElement>(
    `[data-emvb-id="${CSS.escape(id)}"]`,
  );
  if (!heading) throw new Error(`Missing canvas heading ${id}`);
  clickInCanvas(document, heading);
  await waitFor(
    () => document.querySelector("[data-emvb-selected]")?.getAttribute("data-emvb-selected") === id,
    `Canvas selection did not move to ${id}`,
  );
  return heading;
}

function expectedEdit(headings: Heading[], operation: Edit, index: number): Heading[] {
  const expected = headings.slice();
  const target = expected[index];
  if (!target) throw new Error(`No heading ${index} in the model`);
  switch (operation) {
    case "insert":
      expected.splice(index + 1, 0, {
        id: "",
        text: "Heading",
        level: headings.some(({ level }) => level === 1) ? 2 : 1,
      });
      break;
    case "duplicate":
      expected.splice(index + 1, 0, { ...target, id: "" });
      break;
    case "delete":
      expected.splice(index, 1);
      break;
    case "move-up":
    case "move-down":
      expected.splice(index, 1);
      expected.splice(index + (operation === "move-up" ? -1 : 1), 0, target);
      break;
  }
  return expected;
}

async function edit(document: Document, operation: Edit, index: number, journal: Journal) {
  const expected = expectedEdit(journal.current, operation, index);
  await selectHeading(document, journal.current[index]?.id ?? "");
  if (operation === "insert") {
    const tile = '[data-emvb-add-tile="heading"]';
    if (!document.querySelector(tile)) {
      click(document, '[role="tab"][aria-label="Add"]');
      await waitFor(() => !!document.querySelector(tile), "Heading tile did not open");
    }
    click(document, tile);
  } else {
    const key = {
      duplicate: "d",
      delete: "Delete",
      "move-up": "ArrowUp",
      "move-down": "ArrowDown",
    }[operation];
    keyOnCanvas(document, key, {
      ctrlKey: operation === "duplicate",
      altKey: operation === "move-up" || operation === "move-down",
    });
  }
  const next = await observedLayout(document, expected);
  journal.past.push(journal.current);
  journal.current = next;
  journal.future = [];
}

async function observedLayout(document: Document, expected: Heading[]) {
  await waitFor(() => matches(canvasHeadings(document), expected), "Canvas update timed out").catch(
    () =>
      assertLayout(canvasHeadings(document), expected, "Canvas did not reach the expected state"),
  );
  const actual = canvasHeadings(document);
  assertLayout(actual, expected, "Canvas layout");
  return actual;
}

async function applyHistory(document: Document, operation: "undo" | "redo", journal: Journal) {
  const undoing = operation === "undo";
  const source = undoing ? journal.past : journal.future;
  const destination = undoing ? journal.future : journal.past;
  const expected = source.pop();
  if (!expected) throw new Error(`No model state for ${operation}`);
  click(document, `[data-emvb-${operation}]`);
  await observedLayout(document, expected);
  destination.push(journal.current);
  journal.current = expected;
}

type StoredLayout = {
  root: {
    id: string;
    children: { id: string; type: string; props: { text: string; level: number } }[];
  };
};

function storedHeadings(value: unknown): Heading[] {
  const layout = (typeof value === "string" ? JSON.parse(value) : value) as StoredLayout;
  if (layout?.root?.id !== rootId) throw new Error("Saved layout is missing the fixture root");
  return layout.root.children.map(({ id, type, props: { text, level } }) => ({
    id,
    text,
    level: type === "heading" ? level : 0,
  }));
}

async function save(document: Document, window: Window, journal: Journal) {
  click(document, saveSelector);
  await waitFor(
    () =>
      !!document.querySelector('[data-emvb-save="saved"]') &&
      !document.querySelector(".emvb-unsaved-dot"),
    "Save did not finish",
    7000,
  );
  const id = new URL(window.location.href).searchParams.get("entry");
  if (!id) throw new Error("Editor URL has no entry ID");
  const response = await fetch(`/_emdash/api/content/emvb_pages/${encodeURIComponent(id)}`, {
    headers: { "X-EmDash-Request": "1" },
    cache: "no-store",
    signal: AbortSignal.timeout(7000),
  });
  if (!response.ok) throw new Error(`Content API returned HTTP ${response.status}`);
  const {
    data: { item },
  } = await response.json();
  assertLayout(storedHeadings(item.data.layout), journal.current, "Stored draft");
  journal.saved = journal.current;
  journal.savedPast = journal.past.slice(-UNDO_CHECKPOINT_STEPS);
  journal.savedFuture = journal.future.slice(0, UNDO_CHECKPOINT_STEPS);
  return item;
}

const perform = registerCustomAction(
  "editor-step",
  async (document, window, operation: Operation, index: number) => {
    const journal = loadJournal(window);
    let property: Property = "editor";
    try {
      if (operation === "check-reopened") {
        property = "reopen";
        assertLayout(canvasHeadings(document), journal.saved, "Reopened draft");
        journal.current = journal.saved;
        journal.past = journal.savedPast ?? [];
        journal.future = journal.savedFuture ?? [];
        delete journal.reopeningFrom;
      } else {
        assertLayout(canvasHeadings(document), journal.current, "Canvas before action");
        if (operation === "undo" || operation === "redo") {
          property = "history";
          await applyHistory(document, operation, journal);
        } else if (operation === "save") {
          property = "draft";
          const entry = await save(document, window, journal);
          property = "published";
          if (entry.status !== "published") {
            throw new Error(`Draft save changed page status to ${entry.status}`);
          }
          assertLayout(
            storedHeadings(entry.liveData?.layout),
            initialHeadings,
            "Published layout after draft save",
          );
        } else if (operation === "reopen") {
          journal.reopeningFrom = performance.timeOrigin;
        } else {
          await edit(document, operation, index, journal);
        }
      }
      property = "history";
      for (const [control, entries] of [
        ["undo", journal.past],
        ["redo", journal.future],
      ] as const) {
        const button = document.querySelector<HTMLButtonElement>(`[data-emvb-${control}]`);
        if (!button || button.disabled !== (entries.length === 0)) {
          throw new Error(`${control} availability disagrees with history after ${operation}`);
        }
      }
      property = "dirty";
      if (
        !matches(journal.current, journal.saved) &&
        !document.querySelector(".emvb-unsaved-dot")
      ) {
        throw new Error(
          `The editor shows a clean draft with unsaved heading changes. Saved ${JSON.stringify(journal.saved)}, canvas ${JSON.stringify(journal.current)}`,
        );
      }
    } catch (error) {
      journal.failure = {
        property,
        operation,
        message: error instanceof Error ? error.message : String(error),
      };
    }
    journal.steps++;
    window.sessionStorage.setItem(journalKey, JSON.stringify(journal));
  },
);

const state = extract(({ document, window }) => {
  const journal = loadJournal(window);
  const reloaded =
    journal.reopeningFrom !== undefined && journal.reopeningFrom !== performance.timeOrigin;
  const ready =
    !!canvasDocument(document)?.querySelector("[data-emvb-canvas-css]") &&
    !!document.querySelector(saveSelector);
  return {
    ready,
    size: journal.current.length,
    dirty: !!document.querySelector(".emvb-unsaved-dot"),
    undo: journal.past.length,
    redo: journal.future.length,
    steps: journal.steps,
    reopening: journal.reopeningFrom !== undefined,
    reloaded,
    failure:
      journal.failure ??
      (reloaded && !ready && performance.now() > 10000
        ? { property: "reopen", operation: "check-reopened", message: "The canvas did not reopen" }
        : null),
  };
});

export const editorMatchesModel = always(() => state.current.failure?.property !== "editor");
export const historyRestoresLayout = always(() => state.current.failure?.property !== "history");
export const dirtyStateProtectsUnsavedEdits = always(
  () => state.current.failure?.property !== "dirty",
);
export const draftSavePreservesLayout = always(() => state.current.failure?.property !== "draft");
export const draftSaveLeavesPublishedLayout = always(
  () => state.current.failure?.property !== "published",
);
export const reopenRestoresSavedDraft = always(() => state.current.failure?.property !== "reopen");

export function editorActions(replay?: Step[]) {
  const edits = actions(() => {
    const { size } = state.current;
    const available: ActionTemplate[] = [];
    for (let index = 0; index < size; index++) {
      if (size < maxHeadings) {
        available.push(perform("insert", index), perform("duplicate", index));
      }
      if (size > 1) available.push(perform("delete", index));
      if (index > 0) available.push(perform("move-up", index));
      if (index < size - 1) available.push(perform("move-down", index));
    }
    return available;
  });

  const explore = weighted([
    [8, edits],
    [2, actions(() => (state.current.undo ? [perform("undo", 0)] : []))],
    [2, actions(() => (state.current.redo ? [perform("redo", 0)] : []))],
    [2, actions(() => (state.current.dirty ? [perform("save", 0)] : []))],
    [1, actions(() => (!state.current.dirty && state.current.undo ? [perform("reopen", 0)] : []))],
  ]);

  return actions(() => {
    const { ready, dirty, undo, steps, reopening, reloaded, failure } = state.current;
    if (failure || !ready) return ["Wait"];
    if (reopening && !reloaded) return ["Reload"];
    if (replay) {
      const step = replay[steps];
      return step ? [perform(...step)] : ["Wait"];
    }
    if (reopening) return [perform("check-reopened", 0)];
    if (undo >= maxUndoDepth) {
      return [perform(dirty ? "save" : "reopen", 0)];
    }

    return explore.generate();
  });
}

import { always } from "@antithesishq/bombadil";
import {
  actions,
  extract,
  registerCustomAction,
  type ActionTemplate,
} from "@antithesishq/bombadil/browser";
import { clickInCanvas, keyOnCanvas } from "./canvas-input.ts";
import { initialHeadings, rootId } from "./fixture.ts";
import type { Campaign, RecordedStep } from "./campaigns.ts";

export { noUncaughtExceptions } from "@antithesishq/bombadil/browser/defaults/properties";

const key = "emvb-bombadil-churn";
const saveStatus = "[data-emvb-save]";
const saveButton = ".emvb-save-button";
const publishButton = ".emvb-publish-button";

type Journal = {
  steps: number;
  failure?: { property: string; operation: string; message: string };
};

const stateOf = (window: Window): Journal => {
  const saved = window.sessionStorage.getItem(key);
  return saved ? JSON.parse(saved) : { steps: 0 };
};
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
function check(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}

async function until<T>(
  value: () => T | undefined | false,
  message: string,
  ms = 3500,
): Promise<T> {
  const deadline = performance.now() + ms;
  for (;;) {
    const result = value();
    if (result) return result;
    if (performance.now() > deadline) throw new Error(message);
    await pause(15);
  }
}

function canvas(document: Document) {
  return document.querySelector<HTMLIFrameElement>("iframe[data-emvb-canvas]")?.contentDocument;
}

const nodes = (document: Document) =>
  [
    ...(canvas(document)?.querySelector(`[data-emvb-id="${rootId}"]`)?.children ?? []),
  ] as HTMLElement[];
const ids = (document: Document) => nodes(document).map((node) => node.dataset.emvbId ?? "");
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function control(document: Document, selector: string) {
  const button = document.querySelector<HTMLButtonElement>(selector);
  check(
    button && !button.disabled && button.getAttribute("aria-disabled") !== "true",
    `Unavailable control ${selector}`,
  );
  return button;
}

function keyDown(target: EventTarget, name: string, ctrlKey = false) {
  target.dispatchEvent(
    new KeyboardEvent("keydown", { key: name, ctrlKey, bubbles: true, cancelable: true }),
  );
}

async function select(document: Document, index: number) {
  const node = nodes(document)[index];
  check(node, `Heading ${index} did not exist`);
  clickInCanvas(document, node);
  await until(
    () =>
      document.querySelector("[data-emvb-selected]")?.getAttribute("data-emvb-selected") ===
      node.dataset.emvbId,
    `Could not select ${node.dataset.emvbId}`,
  );
  return node;
}

function restores(document: Document) {
  return [...document.querySelectorAll<HTMLButtonElement>("[data-emvb-toasts] button")].filter(
    (button) =>
      button.textContent?.trim() === "Restore" &&
      !button.disabled &&
      button.getClientRects().length,
  );
}

function targetable(document: Document, button: HTMLButtonElement) {
  const rect = button.getBoundingClientRect();
  const target = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
  return button.contains(target);
}

async function remove(document: Document, index: number) {
  const before = restores(document);
  const node = await select(document, index);
  const id = node.dataset.emvbId;
  keyOnCanvas(document, "Delete");
  await until(() => !ids(document).includes(id ?? ""), `Delete did not remove ${id}`);
  return until(
    () => restores(document).find((button) => !before.includes(button)),
    "No newly opened Restore action",
  );
}

async function restoreTrial(document: Document, operation: string, index: number) {
  const original = ids(document);
  if (operation === "restore-after-redo") {
    const toast = await remove(document, index % original.length);
    control(document, "[data-emvb-undo]").click();
    await until(() => same(ids(document), original), "Undo did not restore heading");
    control(document, "[data-emvb-redo]").click();
    await until(() => ids(document).length === original.length - 1, "Redo did not delete heading");
    if (restores(document).includes(toast)) {
      toast.click();
      await until(
        () => same(ids(document), original),
        "Active Restore after redo did not restore its heading",
      );
    } else {
      // A dismissed toast can be valid too. Undo is then the supported recovery.
      control(document, "[data-emvb-undo]").click();
      await until(() => same(ids(document), original), "Undo after redo did not restore heading");
    }
    return;
  }

  const firstIndex = index % original.length;
  await remove(document, firstIndex);
  const afterFirst = ids(document);
  const second = await remove(document, firstIndex % afterFirst.length);
  await until(() => targetable(document, second), "Second Restore action never became clickable");
  control(document, "[data-emvb-undo]").click();
  await until(() => same(ids(document), afterFirst), "Undo did not restore the second heading");

  if (restores(document).includes(second) && targetable(document, second)) {
    second.click();
    await pause(120);
    check(
      same(ids(document), afterFirst),
      `The second deletion was already undone. Its Restore action changed headings from ${afterFirst.join(", ")} to ${ids(document).join(", ")}`,
    );
  }
  // Return to the original layout for the next scheduled trial.
  control(document, "[data-emvb-undo]").click();
  await until(() => same(ids(document), original), "Could not reset after Restore trial");
}

type Stored = { id: string; type: string; props: { text: string }; children?: Stored[] };
function storedIds(value: unknown): string[] {
  const layout = (typeof value === "string" ? JSON.parse(value) : value) as { root: Stored };
  return layout.root.children?.map(({ id }) => id) ?? [];
}

async function readEntry(window: Window) {
  const entry = new URL(window.location.href).searchParams.get("entry");
  check(entry, "Editor fixture is missing the entry ID");
  const response = await fetch(`/_emdash/api/content/emvb_pages/${encodeURIComponent(entry)}`, {
    headers: { "X-EmDash-Request": "1" },
    cache: "no-store",
    signal: AbortSignal.timeout(6000),
  });
  check(response.ok, `Content read returned HTTP ${response.status}`);
  const {
    data: { item },
  } = await response.json();
  return {
    draft: storedIds(item.data.layout),
    live: storedIds(item.liveData?.layout ?? item.data.layout),
  };
}

async function idle(document: Document) {
  await until(
    () => {
      const save = document.querySelector(saveButton);
      const publish = document.querySelector(publishButton);
      return (
        save?.getAttribute("aria-disabled") === "false" &&
        publish?.getAttribute("aria-disabled") === "false"
      );
    },
    "Save/publish controls stayed busy",
    7500,
  );
  const error = document.querySelector('[data-emvb-save="error"], [data-emvb-dialog="conflict"]');
  check(!error, `Overlapping writes failed: ${error?.textContent?.trim()}`);
}

async function saveTrial(document: Document, window: Window, operation: string, index: number) {
  if (nodes(document).length >= 7) {
    await remove(document, nodes(document).length - 1);
  }
  const before = await readEntry(window);
  await select(document, index % nodes(document).length);
  const count = nodes(document).length;
  keyOnCanvas(document, "d", { ctrlKey: true });
  await until(() => nodes(document).length === count + 1, "First edit did not produce a duplicate");
  const first = ids(document);
  const begin = operation === "publish-overlap" ? publishButton : saveButton;
  const button = control(document, begin);
  performance.clearResourceTimings();
  const startedAt = performance.now();
  button.click();
  // React commits the saving state before the request can complete on a browser task.
  await Promise.resolve();
  check(
    document.querySelector(saveStatus)?.getAttribute("data-emvb-save") === "saving",
    "The first write completed before the overlap could be exercised",
  );
  control(document, "[data-emvb-undo]").click();
  await Promise.resolve();
  const final = ids(document);
  check(final.length === first.length - 1, "Undo was not applied during the write");
  if (operation !== "save-while-undoing") keyDown(document.body, "s", true);

  if (operation === "publish-overlap") {
    const conflict = '[data-emvb-dialog="conflict"]';
    const publication = await until(
      () =>
        performance
          .getEntriesByType("resource")
          .find(
            (entry): entry is PerformanceResourceTiming =>
              entry.startTime >= startedAt && new URL(entry.name).pathname.endsWith("/publish"),
          ) ?? (document.querySelector(conflict) ? "conflict" : undefined),
      "The overlapping publish did not settle during the trial",
    );
    check(
      publication !== "conflict",
      "Publish opened a revision conflict after Undo and Ctrl+S in the same editor session",
    );
    check(
      publication.responseStatus === 200,
      `Publish returned HTTP ${publication.responseStatus} after Undo and Ctrl+S in the same editor session`,
    );
  }
  await idle(document);
  const saved = await readEntry(window);
  const expectedDraft = operation === "save-while-undoing" ? first : final;
  check(
    same(saved.draft, expectedDraft),
    `Stored draft ${saved.draft} did not match expected ${expectedDraft}`,
  );
  if (operation === "publish-overlap") {
    check(
      same(saved.live, first) || same(saved.live, final),
      `Published tree did not match either requested revision: ${saved.live}`,
    );
  } else {
    check(
      same(saved.live, before.live),
      `Draft save changed live layout from ${before.live} to ${saved.live}`,
    );
  }
  const dirty = !!document.querySelector(".emvb-unsaved-dot");
  check(
    dirty === !same(saved.draft, final),
    `Dirty indicator ${dirty} disagrees with the stored draft`,
  );
}

const perform = registerCustomAction(
  "probe-step",
  async (document, window, operation: string, index: number) => {
    const state = stateOf(window);
    try {
      if (operation.startsWith("restore-")) await restoreTrial(document, operation, index);
      else await saveTrial(document, window, operation, index);
    } catch (error) {
      state.failure = {
        property: operation,
        operation,
        message: error instanceof Error ? error.message : String(error),
      };
    }
    state.steps++;
    window.sessionStorage.setItem(key, JSON.stringify(state));
  },
);

const observed = extract(({ document, window }) => {
  const state = stateOf(window);
  return {
    steps: state.steps,
    failure: state.failure ?? null,
    ready:
      !!canvas(document)?.querySelector("[data-emvb-canvas-css]") &&
      ids(document).length >= initialHeadings.length,
  };
});
export const churnBehavior = always(() => !observed.current.failure);
export function churnActions(campaign: Campaign, replay?: RecordedStep[]) {
  return actions((): ActionTemplate[] => {
    const { ready, failure, steps } = observed.current;
    if (!ready || failure) return ["Wait"];
    if (replay) return replay[steps] ? [perform(...replay[steps])] : ["Wait"];
    if (campaign === "editor-churn") {
      return Array.from({ length: 3 }, (_, index) => [
        perform("restore-after-undo", index),
        perform("restore-after-redo", index),
      ]).flat();
    }
    return Array.from({ length: 3 }, (_, index) => [
      perform("save-overlap", index),
      perform("save-while-undoing", index),
      perform("publish-overlap", index),
    ]).flat();
  });
}

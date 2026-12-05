/**
 * W-1164 / W-1168: the editor under test (the real store, save queue, design queue, node and
 * clipboard actions, undo checkpoints), a fake EmDash site that enforces `_rev` the way EmDash 1.6
 * does, and the independent reference model the model tests compare them with.
 *
 * The fake site follows EmDash's rules (`emdash/dist/rev-*.mjs`, `hook-result-*.mjs`): every
 * successful content write (save, publish, schedule, unschedule) moves the entry to a new `_rev`;
 * a write that sends a `_rev` other than the current one gets 409 CONFLICT; a write without `_rev`
 * is not checked. Plugin storage (`design/save`, `design/publish`, `editor/undo/write`) is
 * compare-and-set, as in `server/design-routes.ts` and `server/undo-checkpoints.ts`: an expected
 * revision of null only matches a key that doesn't exist yet. Every 409 is recorded: in one editor
 * session with no other writer, any 409 is the editor conflicting with itself.
 */
import * as React from "react";
import { act } from "react";
import { mount, unmount } from "../dom/mount.ts";
import { PAGES_COLLECTION, PLUGIN_ID } from "../../src/constants.ts";
import {
  emptyDesign,
  validateLayout,
  type DesignSystem,
  type Layout,
  type LayoutNode,
} from "../../src/core/index.ts";
import type { Fetcher } from "../../src/admin/api.ts";
import { initialState } from "../../src/admin/editor/editor-chrome.tsx";
import { historyReducer, isDirty, type EditorHistory } from "../../src/admin/editor/store.ts";
import {
  encodeUndoCheckpoint,
  loadUndoCheckpoint,
  restoreUndoCheckpoint,
  writeUndoCheckpoint,
} from "../../src/admin/editor/undo-checkpoint.ts";
import { useClipboardActions } from "../../src/admin/editor/useClipboardActions.ts";
import { useEditorCommands } from "../../src/admin/editor/useEditorCommands.ts";
import { loadDesign, loadEntry } from "../../src/admin/editor/useEditorData.ts";
import { useNodeActions } from "../../src/admin/editor/useNodeActions.ts";
import { useSave } from "../../src/admin/editor/useSave.ts";

const PAGE_ID = "P1";
export const ROOT_ID = "root0001";
const CONTENT = `/_emdash/api/content/${PAGES_COLLECTION}/${PAGE_ID}`;
const PLUGIN = `/_emdash/api/plugins/${PLUGIN_ID}`;

type Json = Record<string, unknown>;
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const reply = (status: number, body: unknown) => Response.json(body, { status });
const conflict = (message: string) => reply(409, { error: { code: "CONFLICT", message } });

export const startLayout = (): Layout => ({
  schemaVersion: 18,
  root: {
    id: ROOT_ID,
    type: "container",
    props: {},
    children: [
      { id: "head0001", type: "heading", props: { text: "One", level: 3 } },
      { id: "head0002", type: "heading", props: { text: "Two", level: 3 } },
    ],
  },
});

/** One request as the fake site saw it, and what it answered. */
export type Exchange = { method: string; path: string; body: Json | undefined; status: number };

/** A fake EmDash site with one EmVB page and the Site styles stores. */
export class FakeSite {
  version = 1;
  draft: Json = { title: "Home", layout: startLayout(), canvas_mode: "site-layout" };
  live: Json | null = null;
  /** EmDash's `draftRevisionId`: a draft saved after the last publish. */
  draftSinceLive = false;
  scheduledAt: string | null = null;
  undo: { revision: string; checkpoint: string } | null = null;
  designDraft: { value: DesignSystem; revision: string } | null = null;
  designLive: { value: DesignSystem; revision: string } | null = null;
  private casCounter = 0;
  readonly log: Exchange[] = [];
  /** Every 409 the site answered, as "METHOD path: message". */
  readonly conflicts: string[] = [];
  /** Extra writes made by someone else (W-1168 409 handling), counted so tests can expect them. */
  foreignWrites = 0;

  get rev() {
    return `rev-${this.version}`;
  }

  get status() {
    if (this.scheduledAt) return "scheduled";
    return this.live ? "published" : "draft";
  }

  item() {
    return {
      id: PAGE_ID,
      slug: "home",
      status: this.status,
      draftRevisionId: this.live && this.draftSinceLive ? `d${this.version}` : null,
      scheduledAt: this.scheduledAt,
      data: clone(this.draft),
      seo: {},
    };
  }

  private nextCas() {
    this.casCounter += 1;
    return `cas-${this.casCounter}`;
  }

  /** Someone else saves the page (another tab, an agent): the editor's `_rev` goes stale. */
  foreignSave(layout: Layout) {
    this.draft = { ...this.draft, layout: clone(layout) };
    this.version += 1;
    this.draftSinceLive = true;
    this.foreignWrites += 1;
  }

  /** The `_rev` check EmDash makes: none without `_rev`, else it must be the current one. */
  private stale(body: Json | undefined) {
    const rev = body?.["_rev"];
    return typeof rev === "string" && rev !== this.rev;
  }

  readonly fetcher: Fetcher = async (input, init) => {
    const method = init?.method ?? "GET";
    const path = String(input);
    const body = init?.body ? (JSON.parse(String(init.body)) as Json) : undefined;
    const response = this.answer(method, path, body);
    this.log.push({ method, path, body, status: response.status });
    if (response.status === 409) {
      const copy = (await response.clone().json()) as { error?: { message?: string } };
      this.conflicts.push(`${method} ${path}: ${copy.error?.message ?? ""}`);
    }
    return response;
  };

  private answer(method: string, path: string, body: Json | undefined): Response {
    if (method === "GET" && path === CONTENT)
      return reply(200, { data: { item: this.item(), _rev: this.rev } });
    if (method === "PUT" && path === CONTENT) {
      if (this.stale(body)) return conflict("Content has been modified since last read");
      const data = (body?.["data"] ?? {}) as Json;
      this.draft = { ...this.draft, ...clone(data) };
      this.version += 1;
      if (this.live) this.draftSinceLive = true;
      return reply(200, { data: { item: this.item(), _rev: this.rev } });
    }
    if (method === "POST" && path === `${CONTENT}/publish`) {
      if (this.stale(body)) return conflict("Content has been modified since last read");
      this.live = clone(this.draft);
      this.draftSinceLive = false;
      this.scheduledAt = null;
      this.version += 1;
      return reply(200, { data: { item: this.item(), _rev: this.rev } });
    }
    if (path === `${CONTENT}/schedule`) {
      if (method === "POST") {
        if (this.stale(body)) return conflict("Content has been modified since last read");
        this.scheduledAt = String(body?.["scheduledAt"]);
      } else this.scheduledAt = null;
      this.version += 1;
      return reply(200, { data: { item: this.item(), _rev: this.rev } });
    }
    if (method === "POST" && path === `${PLUGIN}/editor/undo/read`) {
      const revision = body?.["revision"];
      const hit = revision === this.rev && this.undo?.revision === revision;
      return reply(200, { data: { checkpoint: hit ? this.undo?.checkpoint : null } });
    }
    if (method === "POST" && path === `${PLUGIN}/editor/undo/write`) {
      const revision = String(body?.["revision"]);
      if (revision !== this.rev) return conflict("The saved page has moved to another revision.");
      this.undo = { revision, checkpoint: String(body?.["checkpoint"]) };
      return reply(200, { data: { saved: true } });
    }
    if (method === "GET" && path === `${PLUGIN}/design/draft`) {
      const published = this.designLive?.value ?? emptyDesign();
      const design = this.designDraft?.value ?? published;
      return reply(200, {
        data: {
          design,
          published,
          revision: this.designDraft?.revision ?? null,
          publishedRevision: this.designLive?.revision ?? null,
          unpublished: JSON.stringify(design) !== JSON.stringify(published),
        },
      });
    }
    if (method === "POST" && path === `${PLUGIN}/design/save`) {
      if ((this.designDraft?.revision ?? null) !== body?.["revision"])
        return conflict("The design system was changed somewhere else. Reload it and try again.");
      this.designDraft = {
        value: clone(body?.["design"]) as DesignSystem,
        revision: this.nextCas(),
      };
      return reply(200, { data: { revision: this.designDraft.revision } });
    }
    if (method === "POST" && path === `${PLUGIN}/design/publish`) {
      if (!this.designDraft)
        return reply(409, { error: { code: "NO_STYLE_DRAFT", message: "No style changes." } });
      if ((this.designLive?.revision ?? null) !== body?.["publishedRevision"])
        return conflict("Site styles were published somewhere else.");
      this.designLive = { value: clone(this.designDraft.value), revision: this.nextCas() };
      return reply(200, { data: { revision: this.designLive.revision } });
    }
    return reply(404, { error: { code: "NOT_FOUND", message: `${method} ${path}` } });
  }
}

/** A toast manager that keeps the open toasts, so a test can click a toast's action. */
function fakeToasts() {
  let next = 0;
  const open = new Map<
    string,
    { title?: unknown; actions?: { children?: unknown; onClick?: () => void }[] }
  >();
  const manager = {
    add: (toast: { title?: unknown; actions?: { children?: unknown; onClick?: () => void }[] }) => {
      next += 1;
      const id = `toast-${next}`;
      open.set(id, toast);
      return id;
    },
    close: (id: string) => void open.delete(id),
  };
  /** The open toasts that offer Restore (one per deletion, D-025). */
  const restores = () =>
    [...open.values()].filter((toast) =>
      (toast.actions ?? []).some((action) => action.children === "Restore"),
    );
  return { manager, open, restores };
}

type Live = {
  history: EditorHistory;
  saver: ReturnType<typeof useSave>;
  commands: ReturnType<typeof useEditorCommands>;
  nodes: ReturnType<typeof useNodeActions>;
  clipboard: ReturnType<typeof useClipboardActions>;
  dispatch: React.Dispatch<Parameters<typeof historyReducer>[1]>;
};

/**
 * The editor's state and persistence wiring, as `EditorApp` (Editor.tsx) sets it up: the history
 * reducer restored from the undo checkpoint, `useSave` with the checkpoint capture and write, the
 * commands (save, publish, Site styles queue), node actions (delete with Restore toast, duplicate,
 * wrap) and clipboard actions. The chrome, canvas and panels are left out.
 */
function EditorProbe(props: {
  fetcher: Fetcher;
  entry: Awaited<ReturnType<typeof loadEntry>>;
  design: Awaited<ReturnType<typeof loadDesign>>;
  checkpoint: string | null;
  toasts: ReturnType<typeof fakeToasts>["manager"];
  out: { current?: Live; undoWriteFailures: number };
}) {
  const { fetcher, entry, out } = props;
  const [history, dispatch] = React.useReducer(historyReducer, undefined, () =>
    restoreUndoCheckpoint(initialState(entry, props.design), props.checkpoint),
  );
  const state = history.present;
  const latestHistory = React.useRef(history);
  latestHistory.current = history;
  const toasts = props.toasts as never;
  const captureUndo = React.useCallback((version: number) => {
    const current = latestHistory.current;
    if (current.present.version !== version) return null;
    return encodeUndoCheckpoint(current);
  }, []);
  const persistUndo = React.useCallback(
    async (revision: string, snapshot: string) => {
      try {
        await writeUndoCheckpoint(fetcher, PAGES_COLLECTION, entry.id, revision, snapshot);
      } catch {
        out.undoWriteFailures += 1;
      }
    },
    [fetcher, entry.id, out],
  );
  const saver = useSave(fetcher, state, dispatch, PAGES_COLLECTION, {
    initial: props.checkpoint,
    capture: captureUndo,
    persist: persistUndo,
  });
  const latest = React.useRef(state);
  latest.current = state;
  const commands = useEditorCommands({
    fetcher,
    collection: PAGES_COLLECTION,
    latest,
    dispatch,
    saver,
    toasts,
  });
  const nodes = useNodeActions({ state, latest, dispatch, announce: () => undefined, toasts });
  const clipboard = useClipboardActions({
    latest,
    dispatch,
    announce: () => undefined,
    toasts,
    onRefuse: () => undefined,
  });
  out.current = { history, saver, commands, nodes, clipboard, dispatch };
  return null;
}

/** The editor open on the fake site's page; `reopen` loads it again as a new session would. */
export class EditorHarness {
  readonly out: { current?: Live; undoWriteFailures: number } = { undoWriteFailures: 0 };
  toasts = fakeToasts();

  constructor(
    readonly site: FakeSite,
    /** The fetcher the editor uses (the site's own, or one wrapped by a scheduler). */
    readonly fetcher: Fetcher = site.fetcher,
  ) {}

  get live(): Live {
    if (!this.out.current) throw new Error("The editor is not open");
    return this.out.current;
  }

  get state() {
    return this.live.history.present;
  }

  /** Loads the page, the Site styles and the undo checkpoint the way `useEditorData` does. */
  async open() {
    const entry = await loadEntry(this.fetcher, PAGE_ID, PAGES_COLLECTION);
    const [checkpoint, design] = await Promise.all([
      loadUndoCheckpoint(this.fetcher, PAGES_COLLECTION, entry.id, entry.rev),
      loadDesign(this.fetcher),
    ]);
    this.toasts = fakeToasts();
    this.out.current = undefined;
    await mount(
      React.createElement(EditorProbe, {
        fetcher: this.fetcher,
        entry,
        design,
        checkpoint,
        toasts: this.toasts.manager,
        out: this.out,
      }),
    );
  }

  async close() {
    await unmount();
    this.out.current = undefined;
  }

  /** Runs `fn` inside act and returns its result. */
  async act<T>(fn: (live: Live) => T | Promise<T>): Promise<T> {
    let result: T | undefined;
    await act(async () => {
      result = await fn(this.live);
    });
    return result as T;
  }

  dirty() {
    return isDirty(this.state);
  }
}

// ---------------------------------------------------------------------------------------------
// The reference model: the page as a flat list of top-level items (a heading, or a box holding
// items), plus undo/redo stacks of whole snapshots. Nothing here calls the store's code.

export type MItem =
  | { id: string | null; kind: "heading"; text: string; color: string | null }
  | { id: string | null; kind: "box"; children: MItem[] };

/** An item as the page shows it: ids, kinds, text and colour, nothing else. */
function itemOf(node: LayoutNode): MItem {
  if (node.type === "heading") {
    const props = node.props as { text?: unknown };
    const style = (node as { style?: { color?: unknown } }).style;
    return {
      id: node.id,
      kind: "heading",
      text: String(props.text ?? ""),
      color: typeof style?.color === "string" ? style.color : null,
    };
  }
  const children = "children" in node && Array.isArray(node.children) ? node.children : [];
  return { id: node.id, kind: "box", children: (children as LayoutNode[]).map(itemOf) };
}

export const itemsOf = (layout: Layout | null | undefined): MItem[] =>
  layout ? layout.root.children.map((child) => itemOf(child as LayoutNode)) : [];

/** Item ids, depth first. */
export function idsOf(items: readonly MItem[]): (string | null)[] {
  return items.flatMap((item) => [item.id, ...(item.kind === "box" ? idsOf(item.children) : [])]);
}

/** A copy with every id forgotten (a duplicate or a paste gets new ones). */
export const withoutIds = (item: MItem): MItem =>
  item.kind === "heading"
    ? { ...item, id: null }
    : { id: null, kind: "box", children: item.children.map(withoutIds) };

/**
 * Whether the page shows `expected`: same kinds, text and colours in the same places, and the
 * same ids wherever the model knows them. Returns a description of the first difference, or null.
 */
export function differs(
  expected: readonly MItem[],
  actual: readonly MItem[],
  at = "root",
): string | null {
  if (expected.length !== actual.length)
    return `${at}: expected ${expected.length} items, saw ${actual.length}`;
  for (const [index, want] of expected.entries()) {
    const got = actual[index] as MItem;
    const here = `${at}[${index}]`;
    if (want.kind !== got.kind) return `${here}: expected a ${want.kind}, saw a ${got.kind}`;
    if (want.id !== null && want.id !== got.id)
      return `${here}: expected id ${want.id}, saw ${got.id}`;
    if (want.kind === "heading" && got.kind === "heading") {
      if (want.text !== got.text) return `${here}: expected text ${want.text}, saw ${got.text}`;
      if (want.color !== got.color)
        return `${here}: expected colour ${want.color}, saw ${got.color}`;
    }
    if (want.kind === "box" && got.kind === "box") {
      const inner = differs(want.children, got.children, here);
      if (inner) return inner;
    }
  }
  return null;
}

/** Fills the ids the model doesn't know yet (new copies) from the page, in place. */
export function learnIds(expected: MItem[], actual: readonly MItem[]) {
  for (const [index, want] of expected.entries()) {
    const got = actual[index] as MItem;
    if (want.id === null) want.id = got.id;
    if (want.kind === "box" && got.kind === "box") learnIds(want.children, got.children);
  }
}

export const layoutIsValid = (layout: Layout | null) =>
  layout === null || validateLayout(layout).ok;

/** The layout the site holds in its draft or live copy, as items. */
export const siteItems = (data: Json | null): MItem[] | null =>
  data ? itemsOf(data["layout"] as Layout) : null;

/** A colour variable list of a design, as `[id, value]` pairs. */
export const colorsOf = (design: DesignSystem | null | undefined) =>
  (design?.variables.colors ?? []).map((color) => [color.id, color.value] as const);

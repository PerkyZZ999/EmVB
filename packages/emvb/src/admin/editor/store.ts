import {
  addNode,
  findNode,
  insertNode,
  moveNode,
  selectionAfterDelete,
  newNodeId,
  removeNode,
  updateNode,
  type Arranged,
  type DesignSystem,
  type Layout,
  type LayoutNode,
  type Removed,
  LAYOUT_SCHEMA_VERSION,
  withShiftedMarks,
} from "../../core/index.ts";
import { withLoopPostTitleLevel, withPageHeadingLevel } from "./dnd/new-element.ts";
import type { PageDraft } from "../content-api.ts";

/** Editor state (A-07): a pure reducer, so every edit is testable without a browser. */
export type EditorState = {
  id: string;
  page: PageDraft;
  status: string;
  /** W-1027: when EmDash will publish the saved draft by itself (ISO), or null. */
  scheduledAt?: string | null;
  rev: string | null;
  design: DesignSystem;
  designRevision: string | null;
  /** CAS token for the published design. Absent until the editor has loaded a draft (W-100). */
  publishedRevision?: string | null;
  /** True after a style edit that has not been published. */
  designUnpublished?: boolean;
  /** Published design, so Publish styles can list what will change (W-340). */
  publishedDesign?: DesignSystem;
  selectedId: string | null;
  /** Bumped on every page edit. A save only clears `dirty` if nothing changed while it ran. */
  version: number;
  savedVersion: number;
  /**
   * The highest version handed out so far. Undo restores an older `version`, so the next edit
   * numbers from here; reusing a number could match `savedVersion` with unsaved content (W-255).
   */
  lastVersion?: number;
  /** The most recent delete, for the one-step Restore toast (D-025). */
  lastDeleted: Removed | null;
};

export type PagePatch = Partial<Omit<PageDraft, "layout">>;

export type EditorAction =
  | { type: "set-page"; patch: PagePatch }
  | { type: "select"; id: string | null }
  | { type: "update-node"; id: string; update: (node: LayoutNode) => LayoutNode }
  | { type: "delete-node"; id: string }
  /** Restores the deletion of `id`, only while it is still the last one (W-1053). */
  | { type: "restore"; id: string }
  | { type: "add-root-container" }
  | { type: "add-node"; node: LayoutNode; parentId: string; index: number }
  | { type: "move-node"; id: string; parentId: string; index: number }
  | { type: "apply-arranged"; layout: Layout; selected: string }
  | { type: "saved"; rev: string; version: number }
  | { type: "published"; rev: string }
  | { type: "scheduled"; rev: string; status: string; at: string | null }
  | { type: "set-design"; design: DesignSystem; revision: string | null }
  /**
   * W-536: a site styles edit shown before its save lands, so the next edit builds on it. The
   * save's `set-design` (or a refusal) follows.
   */
  | { type: "preview-design"; design: DesignSystem }
  | { type: "publish-design"; revision: string }
  /** The site styles as saved elsewhere, after a refused save (W-212). */
  | {
      type: "load-design";
      design: DesignSystem;
      revision: string | null;
      publishedRevision: string | null;
      unpublished: boolean;
      published?: DesignSystem;
    }
  | { type: "reset"; state: EditorState };

export const isDirty = (state: EditorState) => state.version !== state.savedVersion;

const edited = (state: EditorState, page: PageDraft): EditorState => {
  const version = Math.max(state.version, state.lastVersion ?? 0) + 1;
  return { ...state, page, version, lastVersion: version };
};

/** A layout edit that also moves the selection. */
const withLayout = (
  state: EditorState,
  layout: Layout,
  selectedId: string | null,
  lastDeleted = state.lastDeleted,
): EditorState => ({ ...edited(state, { ...state.page, layout }), selectedId, lastDeleted });

/** Applies an arrange result; a refused one leaves the state unchanged. */
const arranged = (state: EditorState, result: Arranged): EditorState => {
  if (!result.ok) return state;
  // W-521: an unchanged layout (a drop on its own spot) only selects: no undo step, not unsaved.
  if (result.layout === state.page.layout) return { ...state, selectedId: result.selected };
  return withLayout(state, result.layout, result.selected);
};

/** Page edits kept for undo. Save, publish and design stay on the live state (D-035, proposed). */
const PAGE_HISTORY_LIMIT = 100;

export type PageSnapshot = {
  page: PageDraft;
  selectedId: string | null;
  lastDeleted: Removed | null;
  version: number;
};

export type EditorHistory = {
  present: EditorState;
  past: readonly PageSnapshot[];
  future: readonly PageSnapshot[];
};

export type HistoryAction = EditorAction | { type: "undo" } | { type: "redo" };

const snapshotOf = (state: EditorState): PageSnapshot => ({
  page: state.page,
  selectedId: state.selectedId,
  lastDeleted: state.lastDeleted,
  version: state.version,
});

const withSnapshot = (state: EditorState, snap: PageSnapshot): EditorState => ({
  ...state,
  page: snap.page,
  selectedId: snap.selectedId,
  lastDeleted: snap.lastDeleted,
  version: snap.version,
});

export const emptyHistory = (present: EditorState): EditorHistory => ({
  present,
  past: [],
  future: [],
});

/**
 * Wraps `editorReducer`. A page edit (version bump) pushes the previous page onto `past` and
 * clears `redo`. Selection, save, publish and design updates replace `present` only. `reset`
 * drops both stacks. Undo restores the page and leaves the current revision and saved version.
 */
export function historyReducer(history: EditorHistory, action: HistoryAction): EditorHistory {
  if (action.type === "undo") {
    const snap = history.past.at(-1);
    if (!snap) return history;
    return {
      present: withSnapshot(history.present, snap),
      past: history.past.slice(0, -1),
      future: [snapshotOf(history.present), ...history.future],
    };
  }
  if (action.type === "redo") {
    const snap = history.future.at(0);
    if (!snap) return history;
    return {
      present: withSnapshot(history.present, snap),
      past: [...history.past, snapshotOf(history.present)],
      future: history.future.slice(1),
    };
  }
  if (action.type === "reset") return emptyHistory(action.state);
  const next = editorReducer(history.present, action);
  if (next === history.present) return history;
  if (next.version === history.present.version) return { ...history, present: next };
  const past = [...history.past, snapshotOf(history.present)];
  return {
    present: next,
    past: past.length > PAGE_HISTORY_LIMIT ? past.slice(-PAGE_HISTORY_LIMIT) : past,
    future: [],
  };
}

export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case "set-page":
      return edited(state, { ...state.page, ...action.patch });
    case "select":
      return { ...state, selectedId: action.id };
    case "update-node":
      if (!state.page.layout || !findNode(state.page.layout, action.id)) return state;
      return edited(state, {
        ...state.page,
        // W-950: formatted words follow an edit of the text, wherever it was made.
        layout: updateNode(state.page.layout, action.id, (node) =>
          withShiftedMarks(node, action.update(node)),
        ),
      });
    case "delete-node": {
      if (!state.page.layout) return state;
      const nextSelected =
        state.selectedId === action.id
          ? selectionAfterDelete(state.page.layout, action.id)
          : state.selectedId;
      const { layout, removed } = removeNode(state.page.layout, action.id);
      if (!removed) return state;
      return withLayout(state, layout, nextSelected, removed);
    }
    case "restore": {
      const removed = state.lastDeleted;
      // W-1053: a Restore left over from a deletion that Undo already took back does nothing.
      if (!removed || removed.node.id !== action.id || !state.page.layout) return state;
      const layout = insertNode(state.page.layout, removed.parentId, removed.index, removed.node);
      return withLayout(state, layout, removed.node.id, null);
    }
    case "add-root-container": {
      if (state.page.layout) return state;
      const id = newNodeId();
      const root = { id, type: "container" as const, props: {}, children: [] };
      return withLayout(state, { schemaVersion: LAYOUT_SCHEMA_VERSION, root }, id);
    }
    case "add-node": {
      if (!state.page.layout) return state;
      const place = { parentId: action.parentId, index: action.index };
      const node = withPageHeadingLevel(action.node, state.page.layout, state.page.partType);
      const added = addNode(state.page.layout, node, place);
      return arranged(
        state,
        added.ok
          ? { ...added, layout: withLoopPostTitleLevel(added.layout, node.id, state.page.partType) }
          : added,
      );
    }
    case "move-node":
      if (!state.page.layout) return state;
      return arranged(state, moveNode(state.page.layout, action.id, action.parentId, action.index));
    case "apply-arranged":
      return arranged(state, { ok: true, layout: action.layout, selected: action.selected });
    case "saved":
      // A saved draft on a published entry is not live until Publish (W-190).
      return {
        ...state,
        rev: action.rev,
        savedVersion: action.version,
        status: state.status === "published" ? "changed" : state.status,
      };
    case "published":
      return { ...state, rev: action.rev, status: "published", scheduledAt: null };
    case "scheduled":
      // W-1027: scheduling (or cancelling it) keeps the draft; EmDash publishes it at `at`.
      return { ...state, rev: action.rev, status: action.status, scheduledAt: action.at };
    case "preview-design":
      return { ...state, design: action.design };
    case "set-design":
      return {
        ...state,
        design: action.design,
        designRevision: action.revision,
        designUnpublished: true,
      };
    case "publish-design":
      return {
        ...state,
        designUnpublished: false,
        publishedRevision: action.revision,
        publishedDesign: state.design,
      };
    case "load-design":
      return {
        ...state,
        design: action.design,
        designRevision: action.revision,
        publishedRevision: action.publishedRevision,
        designUnpublished: action.unpublished,
        ...(action.published ? { publishedDesign: action.published } : {}),
      };
    case "reset":
      return action.state;
  }
}

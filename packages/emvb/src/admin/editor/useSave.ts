import { editorText } from "./editor-language.ts";
import * as React from "react";
import { byteLength, MAX_LAYOUT_BYTES, nodeIdAtPath, type Layout } from "../../core/index.ts";
import { PAGES_COLLECTION, THEME_PARTS_COLLECTION } from "../../constants.ts";
import { ApiError, type Fetcher } from "../api.ts";
import { publishPage, savePage, scheduleEntry } from "../content-api.ts";
import { publishThemePart, saveThemePart } from "../theme-api.ts";
import type { EditorAction, EditorState } from "./store.ts";
import { loadEntry } from "./useEditorData.ts";

export type SaveStatus =
  | { kind: "idle" | "saving" | "saved" }
  | { kind: "error"; message: string; retry: boolean };

const FIX_AND_SAVE = "Couldn't save. Fix the highlighted setting and save again.";
const OFFLINE = "Couldn't save. Check your connection and try again.";
const couldntSave = (reason: string) => editorText("Couldn't save. {reason}", { reason });

export const tooLargeMessage = (bytes: number) =>
  editorText(
    "Couldn't save. This page is {size} KB and the limit is {limit} KB. Remove some content and save again.",
    { size: Math.ceil(bytes / 1024), limit: MAX_LAYOUT_BYTES / 1024 },
  );

export const slugTakenMessage = (slug: string) =>
  editorText('A page with the slug "{slug}" already exists. Choose a different slug.', { slug });

/** What the editor shows and does after a failed save. */
export type SaveFailure = {
  status: SaveStatus;
  /** The inline error for the Slug field. */
  slugError?: string;
  /** Open the "changed somewhere else" dialog. */
  conflict?: true;
  /** Move the selection: to the rejected element, or `null` to show page settings. */
  select?: string | null;
  /** The server's rejection, shown in the element panel. */
  rejection?: string;
};

const fixAndSave = (): SaveStatus => ({
  kind: "error",
  message: editorText(FIX_AND_SAVE),
  retry: false,
});
const offline = (): SaveStatus => ({ kind: "error", message: editorText(OFFLINE), retry: true });

export function saveFailure(
  error: unknown,
  page: { slug: string; layout: Layout | null },
): SaveFailure {
  if (!(error instanceof ApiError) || error.status >= 500) return { status: offline() };
  if (error.status === 401) {
    // W-205: the session ran out. The edits stay here; signing in again in another tab and
    // retrying saves them.
    const message = editorText(
      "Couldn't save. You're signed out: sign in again in another tab, then Retry.",
    );
    return { status: { kind: "error", message, retry: true } };
  }
  if (error.status === 404) {
    // W-206: deleted (moved to Trash) while open. Restoring it keeps these edits savable.
    const message = editorText(
      "Couldn't save. This was moved to Trash or deleted: restore it from the Trash, then Retry.",
    );
    return { status: { kind: "error", message, retry: true } };
  }
  if (error.status === 409 && error.code === "SLUG_CONFLICT") {
    return { status: fixAndSave(), slugError: slugTakenMessage(page.slug), select: null };
  }
  if (error.status === 409) {
    const message = editorText("Couldn't save. This page was changed somewhere else.");
    return { status: { kind: "error", message, retry: false }, conflict: true };
  }
  if (error.status === 400 || error.status === 422) {
    const path = /\broot(?:\.children\[\d+\])*/.exec(error.message)?.[0];
    const id = path && page.layout ? nodeIdAtPath(page.layout, path) : null;
    // UX-095: with no element to highlight, "fix the highlighted setting" pointed at nothing.
    if (!id) {
      const message = couldntSave(error.message);
      return { status: { kind: "error", message, retry: false }, rejection: error.message };
    }
    return { status: fixAndSave(), rejection: error.message, select: id };
  }
  return { status: { kind: "error", message: couldntSave(error.message), retry: false } };
}

export function publishFailureMessage(error: unknown): string {
  if (error instanceof ApiError && error.status === 401) {
    return editorText(
      "Couldn't publish. You're signed out: sign in again in another tab, then publish.",
    );
  }
  // W-298: a 404 means the page is gone (moved to Trash while open), not a dropped connection.
  if (error instanceof ApiError && error.status === 404) {
    return editorText(
      "Couldn't publish. This was moved to Trash or deleted: restore it from the Trash, then publish.",
    );
  }
  if (error instanceof ApiError && error.status === 403) {
    return editorText("Couldn't publish. Your role can't publish pages.");
  }
  if (error instanceof ApiError && error.status === 409) {
    return editorText("Couldn't publish. This page was changed somewhere else.");
  }
  return editorText("Couldn't publish. Check your connection and try again.");
}

/**
 * Save, publish and their failure modes (R-006, IA "Save and publish"). Saves send `_rev`, so a
 * concurrent change surfaces as a conflict instead of being overwritten.
 */
export function useSave(
  fetcher: Fetcher,
  state: EditorState,
  dispatch: React.Dispatch<EditorAction>,
  collection: string = PAGES_COLLECTION,
  undo?: {
    initial: string | null;
    capture: (version: number) => string | null;
    persist: (revision: string, checkpoint: string) => Promise<void>;
  },
) {
  const latest = React.useRef(state);
  latest.current = state;
  const [status, setStatus] = React.useState<SaveStatus>({ kind: "idle" });
  const [conflict, setConflict] = React.useState(false);
  const [slugError, setSlugError] = React.useState<string | null>(null);
  const [rejection, setRejection] = React.useState<string | null>(null);

  // The last write's revision and version, known before the re-render puts them in `state`.
  const savedNow = React.useRef<{ rev: string; version: number } | null>(null);
  const captureUndo = undo?.capture;
  const persistUndo = undo?.persist;
  const undoNow = React.useRef({ rev: state.rev, checkpoint: undo?.initial ?? null });
  const recordUndo = React.useCallback(
    async (rev: string, checkpoint: string | null) => {
      undoNow.current = { rev, checkpoint };
      if (checkpoint) await persistUndo?.(rev, checkpoint);
    },
    [persistUndo],
  );
  // Publish and schedule can replace the revision while saving the same draft.
  const carryUndo = React.useCallback(
    async (from: string | null, to: string) => {
      if (from !== to && undoNow.current.rev === from)
        await recordUndo(to, undoNow.current.checkpoint);
    },
    [recordUndo],
  );
  // W-1052: the revision the editor's last write (save, publish, schedule) left, and the one
  // `state` held then. Until a re-render (or a reload) changes `state.rev`, this one is current:
  // `await save()` then `publish()` in one event sent the old revision and conflicted with itself.
  const lastRev = React.useRef<{ from: string | null; to: string } | null>(null);
  const revNow = React.useCallback((): string | null => {
    const last = lastRev.current;
    const stateRev = latest.current.rev;
    return last && last.from === stateRev ? last.to : stateRev;
  }, []);
  const wrote = React.useCallback((rev: string) => {
    lastRev.current = { from: latest.current.rev, to: rev };
  }, []);
  // W-1164: publish and schedule keep the draft the last save stored, under a new revision. A
  // write after them in the same event (no re-render) saved that draft again otherwise.
  const keptSaved = React.useCallback((from: string, to: string) => {
    const last = savedNow.current;
    if (last && last.rev === from) savedNow.current = { rev: to, version: last.version };
  }, []);
  const write = React.useCallback(
    async (rev: string | null): Promise<string | null> => {
      const current = latest.current;
      const bytes = current.page.layout ? byteLength(current.page.layout) : 0;
      if (bytes > MAX_LAYOUT_BYTES) {
        setStatus({ kind: "error", message: tooLargeMessage(bytes), retry: false });
        return null;
      }
      const checkpoint = captureUndo?.(current.version) ?? null;
      setStatus({ kind: "saving" });
      setSlugError(null);
      setRejection(null);
      try {
        const next =
          collection === THEME_PARTS_COLLECTION
            ? await saveThemePart(
                fetcher,
                current.id,
                {
                  title: current.page.title,
                  slug: current.page.slug,
                  partType: current.page.partType ?? "header",
                  conditions: current.page.conditions ?? {
                    schemaVersion: 1,
                    rules: [],
                  },
                  triggers: current.page.triggers ?? {
                    schemaVersion: 1,
                    open: [{ type: "page_load" }],
                    advanced: {},
                  },
                  float: current.page.float ?? {
                    schemaVersion: 1,
                    edge: "top",
                    dismiss: false,
                  },
                  layout: current.page.layout,
                },
                rev,
              )
            : await savePage(fetcher, current.id, current.page, rev);
        dispatch({ type: "saved", rev: next, version: current.version });
        savedNow.current = { rev: next, version: current.version };
        wrote(next);
        await recordUndo(next, checkpoint);
        setStatus({ kind: "saved" });
        return next;
      } catch (error) {
        const failure = saveFailure(error, current.page);
        if (failure.slugError) setSlugError(failure.slugError);
        if (failure.select !== undefined) dispatch({ type: "select", id: failure.select });
        if (failure.conflict) setConflict(true);
        if (failure.rejection !== undefined) setRejection(failure.rejection);
        setStatus(failure.status);
        return null;
      }
    },
    [fetcher, dispatch, collection, wrote, captureUndo, recordUndo],
  );

  // W-199, W-836, W-1052: the editor's own writes (save, overwrite, publish, schedule) run one at
  // a time, each with the revision the write before it left, so none races another with a stale
  // `_rev` and reports a conflict with itself. A save asked for while one waits joins that one.
  const tail = React.useRef<Promise<string | null> | null>(null);
  const queued = React.useRef<Promise<string | null> | null>(null);
  /**
   * Runs `step` after every write already asked for. `prev` is the revision that write left, null
   * when its save failed, or undefined when nothing ran before. The step resolves to the
   * revision it leaves (null when its save failed).
   */
  const serial = React.useCallback(
    (step: (prev: string | null | undefined) => Promise<string | null>): Promise<string | null> => {
      const before = tail.current;
      const run = before ? before.then(step) : step(undefined);
      // A step that throws by mistake still lets the writes after it run.
      const link: Promise<string | null> = run
        .catch(() => null)
        .finally(() => {
          if (tail.current === link) tail.current = null;
        });
      tail.current = link;
      return run;
    },
    [],
  );
  const save = React.useCallback((): Promise<string | null> => {
    if (queued.current) return queued.current;
    if (!tail.current) return serial(() => write(revNow()));
    // The state may not have re-rendered yet, so take the new revision from the write before.
    const after = serial((prev) => {
      queued.current = null;
      return write(prev ?? revNow());
    });
    queued.current = after;
    return after;
  }, [serial, write, revNow]);

  /** Conflict → Overwrite: take the stored revision and save over it. */
  const overwrite = React.useCallback(async () => {
    setConflict(false);
    await serial(async () => {
      try {
        const stored = await loadEntry(fetcher, latest.current.id, collection);
        return await write(stored.rev);
      } catch {
        setStatus(offline());
        return null;
      }
    });
  }, [fetcher, serial, write, collection]);

  /** Inside a step: the revision to publish or schedule, with unsaved edits saved first. */
  const settle = React.useCallback(
    async (prev: string | null | undefined): Promise<string | null | false> => {
      // W-199: the save before this one failed, so its edits aren't stored; don't publish.
      if (prev === null) return false;
      const rev = prev ?? revNow();
      const { version, savedVersion } = latest.current;
      const last = savedNow.current;
      const justSaved = last !== null && last.rev === rev && last.version === version;
      if (version === savedVersion || justSaved) return rev;
      return (await write(rev)) ?? false;
    },
    [write, revNow],
  );

  const publish = React.useCallback(async (): Promise<boolean> => {
    let published = false;
    await serial(async (prev) => {
      const rev = await settle(prev);
      if (rev === false) return null;
      try {
        const result =
          collection === THEME_PARTS_COLLECTION
            ? await publishThemePart(fetcher, latest.current.id, rev)
            : await publishPage(fetcher, latest.current.id, rev);
        dispatch({ type: "published", rev: result.rev });
        wrote(result.rev);
        if (rev) keptSaved(rev, result.rev);
        await carryUndo(rev, result.rev);
        setStatus({ kind: "saved" });
        published = true;
        return result.rev;
      } catch (error) {
        if (error instanceof ApiError && error.status === 409) setConflict(true);
        setStatus({ kind: "error", message: publishFailureMessage(error), retry: false });
        return rev;
      }
    });
    return published;
  }, [fetcher, dispatch, serial, settle, collection, wrote, keptSaved, carryUndo]);

  /**
   * W-1027: has EmDash publish the saved draft at `at` (unsaved edits are saved first), or with
   * `at` null cancels the schedule. Returns the error message, or null when it worked.
   */
  const schedule = React.useCallback(
    async (at: Date | null): Promise<string | null> => {
      let message: string | null = null;
      await serial(async (prev) => {
        const rev = at ? await settle(prev) : (prev ?? revNow());
        if (rev === false) {
          message = editorText("Your changes couldn't be saved, so nothing was scheduled.");
          return null;
        }
        try {
          const result = await scheduleEntry(
            fetcher,
            `/_emdash/api/content/${collection}`,
            latest.current.id,
            at,
            rev,
          );
          dispatch({
            type: "scheduled",
            rev: result.rev,
            status: result.status,
            at: result.scheduledAt,
          });
          wrote(result.rev);
          if (rev) keptSaved(rev, result.rev);
          await carryUndo(rev, result.rev);
          setStatus({ kind: "saved" });
          return result.rev;
        } catch (error) {
          if (error instanceof ApiError && error.status === 409) {
            setConflict(true);
            message = editorText(
              "This page was changed somewhere else. Reload or overwrite it, then schedule again.",
            );
          } else if (error instanceof ApiError && error.status === 400) message = error.message;
          else message = publishFailureMessage(error);
          return rev;
        }
      });
      return message;
    },
    [fetcher, dispatch, serial, settle, collection, revNow, wrote, keptSaved, carryUndo],
  );

  return {
    status,
    save,
    publish,
    schedule,
    overwrite,
    conflict,
    closeConflict: () => setConflict(false),
    markIdle: () => setStatus({ kind: "idle" }),
    slugError,
    clearSlugError: () => setSlugError(null),
    rejection,
  };
}

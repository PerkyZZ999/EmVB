import { afterEach, describe, test } from "bun:test";
import * as fc from "fast-check";
import { fcParams } from "../../../test/arbitraries/fc.ts";
import { cleanup } from "../../../test/dom/mount.ts";
import {
  colorsOf,
  differs,
  EditorHarness,
  FakeSite,
  idsOf,
  itemsOf,
  layoutIsValid,
  learnIds,
  ROOT_ID,
  siteItems,
  withoutIds,
  type MItem,
} from "../../../test/models/editor.ts";
import type { DesignSystem, LayoutNode } from "../../core/index.ts";

/**
 * W-1164: model-based test of the editor's state and persistence. Random sequences of what a
 * person does (insert, duplicate, delete, move, wrap, copy and paste, Restore, undo, redo, edit
 * text and colour, save, publish, schedule, Site styles edits and publish, reopen the editor) run
 * against the real store, save queue, design queue and undo checkpoints on a fake EmDash site that
 * enforces `_rev` (test/models/editor.ts). After every step the editor must match an independent
 * model: the page as a list of items with undo/redo stacks of whole snapshots.
 *
 * Invariants: the page matches the model and stays valid with unique ids; the unsaved flag is set
 * exactly when the page isn't the saved one; a save stores exactly the page shown, publish
 * publishes it, and drafts never touch the published copy; no request ever conflicts (409) in a
 * session with no other writer; undo and redo restore whole pages and the step count; Restore
 * only brings back its own deletion, and its toast goes once the element is back; Site styles on
 * screen are the ones saved; a reopened editor shows the saved page and the undo steps saved
 * with it.
 *
 * `EMVB_FC_RUNS` sets the number of sequences (PR 100, nightly 1,000).
 */

afterEach(cleanup);

type Deleted = { item: MItem; index: number };
type Snap = { items: MItem[]; token: number; lastDeleted: Deleted | null };

/** The undo steps the editor keeps (store.ts) and the ones a checkpoint carries (undo-checkpoint.ts). */
const HISTORY_LIMIT = 100;
const CHECKPOINT_STEPS = 12;
const MAX_ITEMS = 8;
const MAX_NESTING = 3;

type Model = {
  cur: Snap;
  past: Snap[];
  future: Snap[];
  /** The page each edit leaves gets a new token; undo and redo bring back the old one. */
  tokens: number;
  savedToken: number;
  saved: MItem[];
  live: MItem[] | null;
  draftSinceLive: boolean;
  scheduled: boolean;
  status: string;
  /** The undo steps stored with the site's current revision, or null when none are. */
  checkpoint: { past: Snap[]; future: Snap[] } | null;
  /** The element whose Restore toast is open. */
  toast: string | null;
  deleted: string[];
  clip: MItem | null;
  colors: (readonly [string, string])[];
  designSaved: boolean;
  publishedColors: (readonly [string, string])[] | null;
  ids: number;
};

type Real = { site: FakeSite; editor: EditorHarness };
type Cmd = fc.AsyncCommand<Model, Real>;

const initialItems = (): MItem[] => [
  { id: "head0001", kind: "heading", text: "One", color: null },
  { id: "head0002", kind: "heading", text: "Two", color: null },
];

function newModel(): Model {
  const items = initialItems();
  return {
    cur: { items, token: 0, lastDeleted: null },
    past: [],
    future: [],
    tokens: 0,
    savedToken: 0,
    saved: items,
    live: null,
    draftSinceLive: false,
    scheduled: false,
    status: "draft",
    checkpoint: null,
    toast: null,
    deleted: [],
    clip: null,
    colors: [],
    designSaved: false,
    publishedColors: null,
    ids: 0,
  };
}

// --- model operations -------------------------------------------------------------------------

/** A page edit: the old page goes on the undo stack, redo is cleared. */
function edit(m: Model, items: MItem[], lastDeleted: Deleted | null = m.cur.lastDeleted) {
  m.past.push(m.cur);
  if (m.past.length > HISTORY_LIMIT) m.past.shift();
  m.future = [];
  m.tokens += 1;
  m.cur = { items, token: m.tokens, lastDeleted };
}

const depth = (item: MItem): number =>
  item.kind === "heading" ? 0 : 1 + Math.max(0, ...item.children.map(depth));
const count = (items: readonly MItem[]): number => idsOf(items).length;

/** The first heading in `item`, depth first. */
function firstHeading(item: MItem): (MItem & { kind: "heading" }) | null {
  if (item.kind === "heading") return item;
  for (const child of item.children) {
    const found = firstHeading(child);
    if (found) return found;
  }
  return null;
}

/** `items` with the heading `id` replaced by `change(heading)`. */
function replaceHeading(
  items: readonly MItem[],
  id: string,
  change: (heading: MItem & { kind: "heading" }) => MItem,
): MItem[] {
  return items.map((item) => {
    if (item.kind === "heading") return item.id === id ? change(item) : item;
    return { ...item, children: replaceHeading(item.children, id, change) };
  });
}

const pick = (m: Model, n: number) => m.cur.items[n % m.cur.items.length] as MItem;
const pickIndex = (m: Model, n: number) => n % m.cur.items.length;
const dirty = (m: Model) => m.cur.token !== m.savedToken;

function modelSave(m: Model) {
  m.saved = m.cur.items;
  m.savedToken = m.cur.token;
  if (m.live) m.draftSinceLive = true;
  if (m.status === "published") m.status = "changed";
  // The editor stores its undo steps with the save, nearest first, when it has any.
  m.checkpoint =
    m.past.length > 0 || m.future.length > 0
      ? { past: m.past.slice(-CHECKPOINT_STEPS), future: m.future.slice(0, CHECKPOINT_STEPS) }
      : null;
}

function modelPublish(m: Model) {
  if (dirty(m)) modelSave(m);
  m.live = m.saved;
  m.draftSinceLive = false;
  m.scheduled = false;
  m.status = "published";
}

function modelSchedule(m: Model) {
  if (dirty(m)) modelSave(m);
  m.scheduled = true;
  m.status = "scheduled";
}

function modelUnschedule(m: Model) {
  m.scheduled = false;
  m.status = m.live ? (m.draftSinceLive ? "changed" : "published") : "draft";
}

function modelRestore(m: Model, id: string) {
  const removed = m.cur.lastDeleted;
  // Restore brings back its own deletion only, and only while it is the last one (W-1053).
  if (!removed || removed.item.id !== id) return;
  const items = [...m.cur.items];
  items.splice(Math.min(removed.index, items.length), 0, removed.item);
  edit(m, items, null);
}

// --- the check after every step ---------------------------------------------------------------

function verify(m: Model, { site, editor }: Real, what: string) {
  const fail = (message: string) => {
    throw new Error(`after ${what}: ${message}`);
  };
  const state = editor.state;
  const layout = state.page.layout;
  if (!layoutIsValid(layout)) fail("the page layout is invalid");
  const shown = itemsOf(layout);
  const difference = differs(m.cur.items, shown);
  if (difference) fail(`the page isn't the model's: ${difference}`);
  learnIds(m.cur.items, shown);
  const ids = [ROOT_ID, ...idsOf(shown)];
  if (new Set(ids).size !== ids.length) fail(`duplicate element ids: ${ids.join(", ")}`);
  if (editor.dirty() !== dirty(m))
    fail(`the unsaved flag is ${editor.dirty()}, the model says ${dirty(m)}`);
  const { past, future } = editor.live.history;
  if (past.length !== m.past.length || future.length !== m.future.length)
    fail(
      `undo/redo steps ${past.length}/${future.length}, the model has ${m.past.length}/${m.future.length}`,
    );
  if (site.conflicts.length > 0) fail(`the editor conflicted with itself: ${site.conflicts[0]}`);
  if (editor.out.undoWriteFailures > 0) fail("an undo checkpoint write failed");
  if (editor.live.saver.status.kind === "error")
    fail(`save status: ${JSON.stringify(editor.live.saver.status)}`);
  if (editor.live.saver.conflict) fail("the conflict dialog is open");
  const draft = siteItems(site.draft) ?? [];
  const savedDiff = differs(m.saved, draft);
  if (savedDiff) fail(`the saved draft isn't the model's: ${savedDiff}`);
  const live = siteItems(site.live);
  if ((live === null) !== (m.live === null)) fail(`published copy: ${JSON.stringify(live)}`);
  const liveDiff = live && m.live ? differs(m.live, live) : null;
  if (liveDiff) fail(`the published page isn't the model's: ${liveDiff}`);
  if (state.status !== m.status) fail(`status ${state.status}, the model says ${m.status}`);
  if (state.rev !== site.rev) fail(`the editor holds ${state.rev}, the site is at ${site.rev}`);
  const toasts = editor.toasts.restores().length;
  if (toasts !== (m.toast ? 1 : 0)) fail(`${toasts} Restore toasts open, the model has ${m.toast}`);
  const colors = JSON.stringify(m.colors);
  if (JSON.stringify(colorsOf(state.design)) !== colors)
    fail(`Site styles shown ${JSON.stringify(colorsOf(state.design))}, the model has ${colors}`);
  if (m.designSaved && JSON.stringify(colorsOf(site.designDraft?.value)) !== colors)
    fail(`Site styles saved ${JSON.stringify(colorsOf(site.designDraft?.value))}`);
  if ((state.designRevision ?? null) !== (site.designDraft?.revision ?? null))
    fail(`design revision ${state.designRevision}, the site has ${site.designDraft?.revision}`);
  if (
    JSON.stringify(m.publishedColors) !==
    JSON.stringify(site.designLive ? colorsOf(site.designLive.value) : null)
  )
    fail("published Site styles aren't the model's");
}

/** The Restore toast's id after a step: it goes once its element is back on the page. */
function settleToast(m: Model) {
  if (m.toast && idsOf(m.cur.items).includes(m.toast)) m.toast = null;
}

/** A command whose model change is `apply` and whose editor action is `act`. */
function command(
  name: string,
  check: (m: Readonly<Model>) => boolean,
  apply: (m: Model) => void,
  act: (real: Real, m: Readonly<Model>) => Promise<unknown>,
): Cmd {
  return {
    check,
    async run(m, real) {
      // The action reads the model before it changes (ids, the clipboard).
      await act(real, m);
      apply(m);
      settleToast(m);
      verify(m, real, name);
    },
    toString: () => name,
  };
}

const heading = (id: string, text: string): LayoutNode =>
  ({ id, type: "heading", props: { text, level: 3 } }) as LayoutNode;

const textArb = fc.constantFrom("A", "B", "C", "Hello", "Été");
const colorArb = fc.constantFrom("#112233", "#aabbcc", "#ff0000");
const n = fc.nat(50);

// --- commands ---------------------------------------------------------------------------------

const insert = fc.tuple(n, textArb).map(([at, text]) => {
  let id = "";
  return command(
    `insert(${at}, ${text})`,
    (m) => count(m.cur.items) < MAX_ITEMS * 2 && m.cur.items.length < MAX_ITEMS,
    (m) => {
      const items = [...m.cur.items];
      items.splice(at % (items.length + 1), 0, { id, kind: "heading", text, color: null });
      edit(m, items);
    },
    async ({ editor }, m) => {
      id = `ins${String(m.ids + 1).padStart(5, "0")}`;
      (m as Model).ids += 1;
      const index = at % (m.cur.items.length + 1);
      await editor.act((l) =>
        l.dispatch({ type: "add-node", node: heading(id, text), parentId: ROOT_ID, index }),
      );
    },
  );
});

const duplicate = n.map((at) =>
  command(
    `duplicate(${at})`,
    (m) => m.cur.items.length > 0 && m.cur.items.length < MAX_ITEMS && count(m.cur.items) < 16,
    (m) => {
      const i = pickIndex(m, at);
      const items = [...m.cur.items];
      items.splice(i + 1, 0, withoutIds(pick(m, at)));
      edit(m, items);
    },
    ({ editor }, m) => editor.act((l) => l.nodes.duplicate(pick(m as Model, at).id as string)),
  ),
);

const remove = n.map((at) =>
  command(
    `delete(${at})`,
    (m) => m.cur.items.length > 0,
    (m) => {
      const index = pickIndex(m, at);
      const item = pick(m, at);
      const items = m.cur.items.filter((_, i) => i !== index);
      edit(m, items, { item, index });
      m.toast = item.id;
      m.deleted.push(item.id as string);
    },
    ({ editor }, m) => editor.act((l) => l.nodes.finishDelete(pick(m as Model, at).id as string)),
  ),
);

const move = fc.tuple(n, n).map(([from, to]) =>
  command(
    `move(${from} -> ${to})`,
    (m) => m.cur.items.length > 0,
    (m) => {
      const i = pickIndex(m, from);
      const j = to % (m.cur.items.length + 1);
      // A drop on its own spot changes nothing: no undo step, nothing unsaved (W-521).
      if (j === i || j === i + 1) return;
      const items = [...m.cur.items];
      const [item] = items.splice(i, 1);
      items.splice(j > i ? j - 1 : j, 0, item as MItem);
      edit(m, items);
    },
    ({ editor }, m) =>
      editor.act((l) =>
        l.dispatch({
          type: "move-node",
          id: pick(m as Model, from).id as string,
          parentId: ROOT_ID,
          index: to % (m.cur.items.length + 1),
        }),
      ),
  ),
);

const wrap = n.map((at) =>
  command(
    `wrap(${at})`,
    (m) => m.cur.items.length > 0 && depth(pick(m as Model, at)) < MAX_NESTING,
    (m) => {
      const items = [...m.cur.items];
      items[pickIndex(m, at)] = { id: null, kind: "box", children: [pick(m, at)] };
      edit(m, items);
    },
    ({ editor }, m) =>
      editor.act((l) => l.nodes.wrap(pick(m as Model, at).id as string, "container")),
  ),
);

const copy = n.map((at) =>
  command(
    `copy(${at})`,
    (m) => m.cur.items.length > 0,
    (m) => {
      m.clip = structuredClone(pick(m, at));
    },
    ({ editor }, m) => editor.act((l) => l.clipboard.copy(pick(m as Model, at).id as string)),
  ),
);

const paste = fc.option(n, { nil: null }).map((at) =>
  command(
    `paste(${at})`,
    (m) =>
      m.clip !== null &&
      m.cur.items.length < MAX_ITEMS &&
      count(m.cur.items) + count([m.clip]) <= 16 &&
      (at === null || m.cur.items.length > 0),
    (m) => {
      const items = [...m.cur.items];
      // With an element selected the copy goes right after it, else at the end (W-093).
      const index = at === null ? items.length : pickIndex(m, at) + 1;
      items.splice(index, 0, withoutIds(m.clip as MItem));
      edit(m, items);
    },
    ({ editor }, m) =>
      editor.act((l) =>
        l.clipboard.paste(at === null ? null : (pick(m as Model, at).id as string)),
      ),
  ),
);

const editText = fc.tuple(n, textArb).map(([at, text]) =>
  command(
    `text(${at}, ${text})`,
    (m) => {
      if (m.cur.items.length === 0) return false;
      const target = firstHeading(pick(m as Model, at));
      return target !== null && target.text !== text;
    },
    (m) => {
      const target = firstHeading(pick(m, at)) as MItem;
      edit(
        m,
        replaceHeading(m.cur.items, target.id as string, (h) => ({ ...h, text })),
      );
    },
    ({ editor }, m) =>
      editor.act((l) =>
        l.dispatch({
          type: "update-node",
          id: firstHeading(pick(m as Model, at))?.id as string,
          update: (node) => ({ ...node, props: { ...node.props, text } }) as LayoutNode,
        }),
      ),
  ),
);

const editColor = fc.tuple(n, colorArb).map(([at, color]) =>
  command(
    `colour(${at}, ${color})`,
    (m) => {
      if (m.cur.items.length === 0) return false;
      const target = firstHeading(pick(m as Model, at));
      return target !== null && target.color !== color;
    },
    (m) => {
      const target = firstHeading(pick(m, at)) as MItem;
      edit(
        m,
        replaceHeading(m.cur.items, target.id as string, (h) => ({ ...h, color })),
      );
    },
    ({ editor }, m) =>
      editor.act((l) =>
        l.dispatch({
          type: "update-node",
          id: firstHeading(pick(m as Model, at))?.id as string,
          update: (node) =>
            ({ ...node, style: { ...(node as { style?: object }).style, color } }) as LayoutNode,
        }),
      ),
  ),
);

const undo = fc.constant(
  command(
    "undo",
    () => true,
    (m) => {
      const snap = m.past.pop();
      if (!snap) return;
      m.future.unshift(m.cur);
      m.cur = snap;
    },
    ({ editor }) => editor.act((l) => l.dispatch({ type: "undo" })),
  ),
);

const redo = fc.constant(
  command(
    "redo",
    () => true,
    (m) => {
      const snap = m.future.shift();
      if (!snap) return;
      m.past.push(m.cur);
      m.cur = snap;
    },
    ({ editor }) => editor.act((l) => l.dispatch({ type: "redo" })),
  ),
);

/** Clicks Restore on the open toast (D-025). */
const restoreToast = fc.constant(
  command(
    "restore toast",
    (m) => m.toast !== null,
    (m) => {
      modelRestore(m, m.toast as string);
      m.toast = null;
    },
    ({ editor }) =>
      editor.act(() => {
        const toast = editor.toasts.restores()[0];
        const action = toast?.actions?.find((a) => a.children === "Restore");
        if (!action?.onClick) throw new Error("no Restore toast is open");
        action.onClick();
      }),
  ),
);

/** A Restore click that lands late, after Undo, Redo or another delete (W-1053). */
const restoreLate = n.map((at) =>
  command(
    `restore late(${at})`,
    (m) => m.deleted.length > 0,
    (m) => modelRestore(m, m.deleted[at % m.deleted.length] as string),
    ({ editor }, m) =>
      editor.act((l) =>
        l.dispatch({ type: "restore", id: m.deleted[at % m.deleted.length] as string }),
      ),
  ),
);

const save = fc.constant(
  command(
    "save",
    () => true,
    modelSave,
    ({ editor }) => editor.act((l) => l.commands.save()),
  ),
);

const publish = fc.constant(
  command(
    "publish",
    () => true,
    modelPublish,
    async ({ editor }) => {
      const ok = await editor.act((l) => l.saver.publish());
      if (!ok) throw new Error("publish failed");
    },
  ),
);

const AT = new Date("2027-01-01T09:00:00.000Z");

const schedule = fc.constant(
  command(
    "schedule",
    () => true,
    modelSchedule,
    async ({ editor }) => {
      const message = await editor.act((l) => l.saver.schedule(AT));
      if (message !== null) throw new Error(`schedule failed: ${message}`);
    },
  ),
);

const unschedule = fc.constant(
  command(
    "unschedule",
    (m) => m.scheduled,
    modelUnschedule,
    async ({ editor }) => {
      const message = await editor.act((l) => l.saver.schedule(null));
      if (message !== null) throw new Error(`unschedule failed: ${message}`);
    },
  ),
);

/**
 * Several writes from one event, with no render between them (W-1052): `await save()` then
 * `publish()`, publish then save, save then schedule.
 */
type Write = "save" | "publish" | "schedule";
const burst = fc
  .array(fc.constantFrom<Write>("save", "publish", "schedule"), {
    minLength: 2,
    maxLength: 3,
  })
  .map((writes) =>
    command(
      `burst(${writes.join(", ")})`,
      () => true,
      (m) => {
        for (const write of writes)
          (write === "save" ? modelSave : write === "publish" ? modelPublish : modelSchedule)(m);
      },
      async ({ editor }) => {
        const results = await editor.act(async (l) => {
          const out: unknown[] = [];
          for (const write of writes) {
            // oxlint-disable-next-line no-await-in-loop -- one write after the other, as one handler does
            if (write === "save") out.push(await l.saver.save());
            // oxlint-disable-next-line no-await-in-loop -- one write after the other, as one handler does
            else if (write === "publish") out.push(await l.saver.publish());
            // oxlint-disable-next-line no-await-in-loop -- one write after the other, as one handler does
            else out.push(await l.saver.schedule(AT));
          }
          return out;
        });
        // save resolves to the new revision (null failed), publish to true, schedule to null.
        const failed = results.findIndex((r, i) =>
          writes[i] === "save" ? r === null : writes[i] === "publish" ? r !== true : r !== null,
        );
        if (failed !== -1)
          throw new Error(`${writes[failed]} in the burst failed: ${String(results[failed])}`);
      },
    ),
  );

/** Closes the editor and opens it again from what the site has saved. */
const reopen = fc.constant(
  command(
    "reopen",
    () => true,
    (m) => {
      const fresh = (snap: Snap): Snap => ({ ...snap, lastDeleted: null });
      m.cur = { items: m.saved, token: m.savedToken, lastDeleted: null };
      m.past = (m.checkpoint?.past ?? []).map(fresh);
      m.future = (m.checkpoint?.future ?? []).map(fresh);
      m.toast = null;
    },
    async ({ editor }) => {
      await editor.close();
      await editor.open();
    },
  ),
);

/** A Site styles edit, built from the styles on screen as the panels build it. */
const designEdit = (
  label: string,
  check: (m: Readonly<Model>) => boolean,
  change: (colors: (readonly [string, string])[], m: Model) => (readonly [string, string])[],
) =>
  command(
    label,
    check,
    (m) => {
      m.colors = change(m.colors, m);
      m.designSaved = true;
    },
    async ({ editor }, m) => {
      const colors = change(m.colors, structuredClone(m) as Model);
      const design = editor.state.design;
      const next: DesignSystem = {
        ...design,
        variables: {
          ...design.variables,
          colors: colors.map(([id, value]) => ({ id, name: `Colour ${id}`, value })),
        },
      };
      await editor.act((l) => l.commands.changeDesign(next));
    },
  );

const addColor = colorArb.map((value) =>
  designEdit(
    `add colour ${value}`,
    (m) => m.colors.length < 4,
    (colors) =>
      [...colors, [`c${colors.length}-${value.slice(1)}`, value] as const].filter(
        (c, i, all) => all.findIndex((d) => d[0] === c[0]) === i,
      ),
  ),
);

const changeColor = fc.tuple(n, colorArb).map(([at, value]) =>
  designEdit(
    `change colour ${at} to ${value}`,
    (m) => m.colors.length > 0,
    (colors) => colors.map((c, i) => (i === at % colors.length ? ([c[0], value] as const) : c)),
  ),
);

const deleteColor = n.map((at) =>
  designEdit(
    `delete colour ${at}`,
    (m) => m.colors.length > 0,
    (colors) => colors.filter((_, i) => i !== at % colors.length),
  ),
);

const publishStyles = fc.constant(
  command(
    "publish styles",
    (m) => m.designSaved,
    (m) => {
      m.publishedColors = m.colors;
    },
    ({ editor }) => editor.act((l) => l.commands.publishStyles()),
  ),
);

const commands = [
  insert,
  duplicate,
  remove,
  move,
  wrap,
  copy,
  paste,
  editText,
  editColor,
  undo,
  redo,
  restoreToast,
  restoreLate,
  save,
  publish,
  schedule,
  unschedule,
  burst,
  reopen,
  addColor,
  changeColor,
  deleteColor,
  publishStyles,
];

describe("editor model (W-1164)", () => {
  test("random editing sessions keep the editor, the site and the model in step", async () => {
    await fc.assert(
      fc.asyncProperty(fc.commands(commands, { maxCommands: 60, size: "large" }), async (cmds) => {
        localStorage.clear();
        const site = new FakeSite();
        const editor = new EditorHarness(site);
        await editor.open();
        const model = newModel();
        try {
          verify(model, { site, editor }, "opening");
          await fc.asyncModelRun(() => ({ model, real: { site, editor } }), cmds);
        } finally {
          await editor.close();
        }
      }),
      fcParams(),
    );
  }, 120_000);
});

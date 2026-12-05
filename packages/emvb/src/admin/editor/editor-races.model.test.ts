import { afterEach, describe, test } from "bun:test";
import * as fc from "fast-check";
import { fcParams } from "../../../test/arbitraries/fc.ts";
import { cleanup } from "../../../test/dom/mount.ts";
import {
  colorsOf,
  EditorHarness,
  FakeSite,
  itemsOf,
  ROOT_ID,
  siteItems,
  startLayout,
} from "../../../test/models/editor.ts";
import type { Fetcher } from "../api.ts";
import type { DesignSystem, LayoutNode } from "../../core/index.ts";

/**
 * W-1168 (unit): races between the editor's writes. `fc.scheduler` decides when each request
 * reaches the fake site and when its answer comes back, while the person keeps editing, saving,
 * publishing, scheduling, undoing and changing Site styles without waiting. Page writes (save,
 * publish, schedule and the undo checkpoint after each) and Site styles saves run on two queues
 * against two revision counters, so answers from one overtake the other.
 *
 * Invariants once everything has landed: no write conflicted with another one of this editor
 * (409), every save, publish, schedule and Site styles save succeeded, the editor holds the
 * revisions the site has, the published page is one the editor showed at or after the last
 * Publish, the Site styles shown and saved are the last edit, and one more save leaves nothing
 * unsaved and the site holding exactly the page shown. With another writer (a second tab) or
 * answers lost on the way back, conflicts are allowed but nothing typed is ever lost and
 * Overwrite brings the site back to the page shown.
 */

afterEach(cleanup);

type Action =
  | { kind: "edit"; at: number; text: string }
  | { kind: "insert"; at: number }
  | { kind: "undo" }
  | { kind: "save" }
  | { kind: "publish" }
  | { kind: "schedule" }
  | { kind: "design"; value: string }
  | { kind: "tick"; steps: number }
  | { kind: "foreign" };

const AT = new Date("2027-01-01T09:00:00.000Z");
const FOREIGN = "Written in another tab";

const actionArb = (foreign: boolean): fc.Arbitrary<Action> =>
  fc.oneof(
    {
      weight: 3,
      arbitrary: fc.record({
        kind: fc.constant("edit" as const),
        at: fc.nat(9),
        text: fc.constantFrom("A", "B", "C", "D"),
      }),
    },
    { weight: 1, arbitrary: fc.record({ kind: fc.constant("insert" as const), at: fc.nat(9) }) },
    { weight: 1, arbitrary: fc.constant({ kind: "undo" as const }) },
    { weight: 3, arbitrary: fc.constant({ kind: "save" as const }) },
    { weight: 2, arbitrary: fc.constant({ kind: "publish" as const }) },
    { weight: 1, arbitrary: fc.constant({ kind: "schedule" as const }) },
    {
      weight: 2,
      arbitrary: fc.record({
        kind: fc.constant("design" as const),
        value: fc.constantFrom("#111111", "#222222", "#333333"),
      }),
    },
    {
      weight: 3,
      arbitrary: fc.record({
        kind: fc.constant("tick" as const),
        steps: fc.integer({ min: 1, max: 4 }),
      }),
    },
    ...(foreign ? [{ weight: 1, arbitrary: fc.constant({ kind: "foreign" as const }) }] : []),
  );

/** What the network does to each write: deliver it, lose the answer, send it twice, or fail it. */
type Fault = "ok" | "lost" | "twice" | "down";
type Faults = { plan: Fault[] };

/**
 * The site's fetcher with the scheduler deciding when a request arrives and when its answer is
 * delivered. With `faults`, a write's answer can be lost after the site applied it (a dropped
 * connection), the write can reach the site twice (a retrying proxy; the editor sees the second
 * answer), or a gateway can refuse it with 502 before it reaches the site.
 */
function scheduledFetcher(site: FakeSite, s: fc.Scheduler, faults?: Faults): Fetcher {
  let n = 0;
  return async (input, init) => {
    const method = init?.method ?? "GET";
    const what = `${method} ${String(input).replace(/^\/_emdash\/api\/(content\/emvb_pages|plugins\/emvb)\//, "")}`;
    const fault: Fault =
      faults && method !== "GET" ? (faults.plan[n++ % faults.plan.length] ?? "ok") : "ok";
    await s.schedule(Promise.resolve(), `→ ${what}`);
    if (fault === "down") return new Response("<h1>Bad gateway</h1>", { status: 502 });
    let response = await site.fetcher(input, init);
    if (fault === "twice") response = await site.fetcher(input, init);
    await s.schedule(Promise.resolve(), `← ${what} ${response.status} (${fault})`);
    if (fault === "lost") throw new TypeError("Failed to fetch");
    return response;
  };
}

type Run = {
  site: FakeSite;
  editor: EditorHarness;
  s: fc.Scheduler;
  /** Every page the editor showed, in order, as JSON. */
  shown: string[];
  fired: { kind: string; at: number; result: Promise<unknown> }[];
  designs: string[];
};

const pageNow = (editor: EditorHarness) => JSON.stringify(itemsOf(editor.state.page.layout));

async function drain(run: Run) {
  let done = false;
  void Promise.allSettled(run.fired.map((f) => f.result)).then(() => {
    done = true;
  });
  // Every request waits on the scheduler; release them (and the ones they start) until all the
  // writes asked for have finished and nothing is waiting.
  for (let i = 0; i < 1000; i += 1) {
    if (run.s.count() === 0) {
      // oxlint-disable-next-line no-await-in-loop -- let promise chains reach their next request
      await run.editor.act(() => new Promise((resolve) => setTimeout(resolve, 0)));
      if (done && run.s.count() === 0) return;
      continue;
    }
    // oxlint-disable-next-line no-await-in-loop -- one scheduled step at a time, inside act
    await run.editor.act(() => run.s.waitOne());
    run.shown.push(pageNow(run.editor));
  }
  throw new Error("the requests never settled");
}

async function perform(run: Run, action: Action) {
  const { editor } = run;
  const headings = () =>
    (editor.state.page.layout?.root.children ?? []).filter((n) => n.type === "heading");
  const fire = (kind: string, result: Promise<unknown>) =>
    run.fired.push({ kind, at: run.shown.length - 1, result });
  switch (action.kind) {
    case "edit": {
      const list = headings();
      const target = list[action.at % Math.max(1, list.length)];
      if (!target) return;
      await editor.act((l) =>
        l.dispatch({
          type: "update-node",
          id: target.id,
          update: (node) =>
            ({
              ...node,
              props: { ...node.props, text: `${action.text}${run.shown.length}` },
            }) as LayoutNode,
        }),
      );
      break;
    }
    case "insert": {
      const index = action.at % ((editor.state.page.layout?.root.children.length ?? 0) + 1);
      const node = {
        id: `race${String(run.shown.length).padStart(4, "0")}`,
        type: "heading",
        props: { text: "New", level: 3 },
      } as LayoutNode;
      await editor.act((l) => l.dispatch({ type: "add-node", node, parentId: ROOT_ID, index }));
      break;
    }
    case "undo":
      await editor.act((l) => l.dispatch({ type: "undo" }));
      break;
    case "save":
      await editor.act((l) => fire("save", l.commands.save()));
      break;
    case "publish":
      await editor.act((l) => fire("publish", l.saver.publish()));
      break;
    case "schedule":
      await editor.act((l) => fire("schedule", l.saver.schedule(AT)));
      break;
    case "design": {
      const design = editor.state.design;
      const next: DesignSystem = {
        ...design,
        variables: {
          ...design.variables,
          colors: [{ id: "c0", name: "Brand", value: action.value }],
        },
      };
      run.designs.push(action.value);
      // A failed Site styles save throws; it is checked with the other results.
      await editor.act((l) => fire("design", l.commands.changeDesign(next)));
      break;
    }
    case "tick":
      for (let i = 0; i < action.steps && run.s.count() > 0; i += 1)
        // oxlint-disable-next-line no-await-in-loop -- one scheduled step at a time, inside act
        await editor.act(() => run.s.waitOne());
      break;
    case "foreign":
      run.site.foreignSave({
        ...startLayout(),
        root: {
          ...startLayout().root,
          children: [{ id: "frgn0001", type: "heading", props: { text: FOREIGN, level: 3 } }],
        },
      } as never);
      break;
  }
  run.shown.push(pageNow(editor));
}

async function settled(run: Run) {
  return Promise.all(
    run.fired.map(async (f) => ({
      kind: f.kind,
      at: f.at,
      outcome: await f.result.then(
        (value) => ({ ok: true as const, value }),
        (error: unknown) => ({ ok: false as const, value: String(error) }),
      ),
    })),
  );
}

function succeeded(kind: string, outcome: { ok: boolean; value: unknown }) {
  if (!outcome.ok) return false;
  if (kind === "save") return typeof outcome.value === "string";
  if (kind === "publish") return outcome.value === true;
  if (kind === "schedule") return outcome.value === null;
  return true;
}

const fail = (message: string, run: Run): never => {
  throw new Error(
    `${message}\nrequests: ${run.site.log.map((e) => `${e.method} ${e.path.split("/").slice(-2).join("/")} ${e.status}`).join("; ")}`,
  );
};

/** The published page is one the editor showed at or after the last Publish was asked for. */
function checkPublished(run: Run, results: Awaited<ReturnType<typeof settled>>) {
  const publishes = results.filter((r) => r.kind === "publish" && succeeded(r.kind, r.outcome));
  const last = publishes.at(-1);
  if (!last) return;
  const live = JSON.stringify(siteItems(run.site.live));
  if (!run.shown.slice(last.at).includes(live))
    fail(`the site published a page the editor never showed after Publish: ${live}`, run);
}

async function finalSave(run: Run) {
  const { editor } = run;
  let saving: Promise<string | null> = Promise.resolve(null);
  await editor.act((l) => {
    saving = l.commands.save();
  });
  run.fired.push({ kind: "save", at: run.shown.length - 1, result: saving });
  await drain(run);
  if ((await saving) === null && editor.live.saver.conflict) {
    // Changed somewhere else: Overwrite stores the page shown over it (W-212).
    let overwriting: Promise<void> = Promise.resolve();
    await editor.act((l) => {
      overwriting = l.saver.overwrite();
    });
    run.fired.push({ kind: "overwrite", at: run.shown.length - 1, result: overwriting });
    await drain(run);
  }
  const draft = JSON.stringify(siteItems(run.site.draft));
  if (draft !== pageNow(editor))
    fail(`the site holds ${draft}, the editor shows ${pageNow(editor)}`, run);
  if (editor.dirty()) fail("the page still reads as unsaved after a save that worked", run);
  if (editor.state.rev !== run.site.rev)
    fail(`the editor holds ${editor.state.rev}, the site is at ${run.site.rev}`, run);
}

function checkDesign(run: Run) {
  const last = run.designs.at(-1);
  if (!last) return;
  const shown = JSON.stringify(colorsOf(run.editor.state.design));
  const saved = JSON.stringify(colorsOf(run.site.designDraft?.value));
  const want = JSON.stringify([["c0", last]]);
  if (shown !== want || saved !== want)
    fail(`Site styles: last edit ${want}, shown ${shown}, saved ${saved}`, run);
  if (run.editor.state.designRevision !== (run.site.designDraft?.revision ?? null))
    fail("the editor's Site styles revision isn't the site's", run);
}

async function session(s: fc.Scheduler, actions: Action[], faults?: Faults): Promise<Run> {
  localStorage.clear();
  const site = new FakeSite();
  const editor = new EditorHarness(site, scheduledFetcher(site, s, faults));
  const run: Run = { site, editor, s, shown: [], fired: [], designs: [] };
  // Loading waits on the scheduler too.
  await s.waitFor(editor.open());
  run.shown.push(pageNow(editor));
  for (const action of actions)
    // oxlint-disable-next-line no-await-in-loop -- the person acts one step after the other
    await perform(run, action);
  await drain(run);
  return run;
}

const scheduler = fc.scheduler();

describe("races between the editor's writes (W-1168)", () => {
  test("saves, publishes, schedules and Site styles saves in any order never conflict or lose an edit", async () => {
    await fc.assert(
      fc.asyncProperty(
        scheduler,
        fc.array(actionArb(false), { minLength: 2, maxLength: 16 }),
        async (s, actions) => {
          const run = await session(s, actions);
          try {
            const results = await settled(run);
            if (run.site.conflicts.length > 0)
              fail(`the editor conflicted with itself: ${run.site.conflicts[0]}`, run);
            if (run.editor.out.undoWriteFailures > 0) fail("an undo checkpoint write failed", run);
            const bad = results.find((r) => !succeeded(r.kind, r.outcome));
            if (bad) fail(`${bad.kind} failed: ${String(bad.outcome.value)}`, run);
            if (run.editor.state.rev !== run.site.rev)
              fail(`the editor holds ${run.editor.state.rev}, the site is at ${run.site.rev}`, run);
            checkPublished(run, results);
            checkDesign(run);
            await finalSave(run);
            if (run.site.conflicts.length > 0)
              fail(`the last save conflicted: ${run.site.conflicts[0]}`, run);
          } finally {
            await run.editor.close();
          }
        },
      ),
      fcParams(),
    );
  }, 120_000);

  test("with another writer, conflicts surface, the editor keeps every edit and Overwrite saves them", async () => {
    await fc.assert(
      fc.asyncProperty(
        scheduler,
        fc.array(actionArb(true), { minLength: 2, maxLength: 16 }),
        async (s, actions) => {
          const run = await session(s, actions);
          try {
            const results = await settled(run);
            if (run.site.conflicts.length > 0 && run.site.foreignWrites === 0)
              fail(`a conflict with no other writer: ${run.site.conflicts[0]}`, run);
            // Edits typed here never go away because of a conflict.
            if (pageNow(run.editor) !== run.shown.at(-1))
              fail("the page changed after the last action", run);
            checkPublished(run, results);
            if (JSON.stringify(siteItems(run.site.live)).includes(FOREIGN))
              fail("Publish put the other tab's page live without the editor showing it", run);
            checkDesign(run);
            await finalSave(run);
          } finally {
            await run.editor.close();
          }
        },
      ),
      fcParams(),
    );
  }, 120_000);

  test("with lost, doubled or refused writes, Retry and Overwrite still store every edit", async () => {
    await fc.assert(
      fc.asyncProperty(
        scheduler,
        fc.array(actionArb(false), { minLength: 2, maxLength: 12 }),
        fc.array(fc.constantFrom<Fault>("ok", "ok", "lost", "twice", "down"), {
          minLength: 1,
          maxLength: 8,
        }),
        async (s, actions, plan) => {
          const faults: Faults = { plan: [...plan] };
          const run = await session(s, actions, faults);
          try {
            const results = await settled(run);
            checkPublished(run, results);
            // The connection is back: Retry (save) and, if it reports a conflict, Overwrite.
            faults.plan.fill("ok");
            await finalSave(run);
            const shown = JSON.stringify(colorsOf(run.editor.state.design));
            const saved = JSON.stringify(colorsOf(run.site.designDraft?.value ?? null));
            if (run.site.designDraft && shown !== saved)
              fail(
                `Site styles shown ${shown} but the site has ${saved} after the connection came back`,
                run,
              );
          } finally {
            await run.editor.close();
          }
        },
      ),
      fcParams(),
    );
  }, 120_000);
});

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import * as fc from "fast-check";
import { PAGES_COLLECTION } from "../../src/constants.ts";
import { stableJson } from "../../src/core/stable-json.ts";
import type { Layout } from "../../src/core/index.ts";
import { fcParams } from "../arbitraries/fc.ts";
import { heading, s1Page } from "../fixtures/layouts.ts";
import { PEOPLE, createSite, modelRuns, type Site } from "../models/server.ts";
import { dataOf, next, type Json } from "./callers.ts";

// W-1168 (server): concurrent, duplicate, retried and out-of-order requests on one runtime.
// `fc.scheduler` picks which pending database access runs next (`gateQueries`), so each run is
// one interleaving, replayable from its seed.

let site: Site;
beforeAll(async () => {
  site = await createSite();
});
afterAll(async () => {
  await site.t.dispose();
});

type Result = { success: boolean; data?: { _rev?: string; item?: Json }; error?: { code: string } };
const runtime = () =>
  site.t.runtime as unknown as {
    handleContentUpdate(c: string, id: string, b: Json): Promise<Result>;
    handleContentPublish(c: string, id: string, o: Json): Promise<Result>;
    handleContentSchedule(c: string, id: string, at: string, o: Json): Promise<Result>;
    handleContentGet(c: string, id: string): Promise<Result>;
    runScheduledTasks(): Promise<unknown>;
  };
const asEditor = (who: "editorA" | "editorB" = "editorA") => ({
  id: PEOPLE[who].id,
  role: PEOPLE[who].role,
});

async function newPage(layout: Layout = s1Page()) {
  const created = (await site.t.runtime.handleContentCreate(PAGES_COLLECTION, {
    data: { title: `Race ${next()}`, layout },
    actor: asEditor(),
  })) as { data: { item: { id: string }; _rev: string } };
  return { id: created.data.item.id, rev: created.data["_rev"] };
}

const withChild = (id: string): Layout => {
  const layout = s1Page();
  layout.root.children?.push(heading(id, id, 2));
  return layout;
};

async function stored(id: string) {
  const got = await runtime().handleContentGet(PAGES_COLLECTION, id);
  return (got.data?.item as { data: { layout: unknown } } | undefined)?.data.layout;
}

async function liveRow(id: string) {
  const db = site.t.runtime.db as unknown as {
    selectFrom(t: string): {
      selectAll(): {
        where(c: string, o: string, v: string): { executeTakeFirstOrThrow(): Promise<Json> };
      };
    };
  };
  return db
    .selectFrom(`ec_${PAGES_COLLECTION}`)
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirstOrThrow();
}

/**
 * Known EmDash 1.6 deviation (upstream, reported with W-1168): a save prunes older revisions of its
 * entry, and can delete the revision a concurrent save of the same entry has just inserted; that
 * save then throws "Failed to create revision" where it would have answered CONFLICT. Its write
 * never happened and nothing stored is lost (checked below), so it counts as a refusal here.
 */
const EMDASH_PRUNE_RACE = "EMDASH_PRUNE_RACE";
const save = (id: string, body: Json) =>
  runtime()
    .handleContentUpdate(PAGES_COLLECTION, id, body)
    .catch((error: unknown): Result => {
      if (!/Failed to create revision/.test(String(error))) throw error;
      return { success: false, error: { code: EMDASH_PRUNE_RACE } };
    });
const REFUSED = ["CONFLICT", EMDASH_PRUNE_RACE];

/** Runs `tasks` at once, `fc.scheduler` choosing each next database access. */
async function race<T extends readonly unknown[]>(
  s: fc.Scheduler,
  tasks: { [K in keyof T]: () => Promise<T[K]> },
): Promise<T> {
  site.t.gateQueries(() => s.schedule(Promise.resolve(), "db"));
  try {
    return (await s.waitFor(Promise.all(tasks.map((task) => task())))) as unknown as T;
  } finally {
    site.t.gateQueries(null);
  }
}

describe("page saves (W-1168)", () => {
  test("two editors save with the same _rev: one wins, the other gets a conflict, nothing else is lost", async () => {
    await fc.assert(
      fc.asyncProperty(fc.scheduler(), async (s) => {
        const page = await newPage();
        const [a, b] = await race<[Result, Result]>(s, [
          () =>
            save(page.id, {
              data: { layout: withChild("headaaaa") },
              _rev: page.rev,
              actor: asEditor("editorA"),
            }),
          () =>
            save(page.id, {
              data: { layout: withChild("headbbbb") },
              _rev: page.rev,
              actor: asEditor("editorB"),
            }),
        ]);
        expect([a.success, b.success].filter(Boolean)).toHaveLength(1);
        const loser = a.success ? b : a;
        expect(REFUSED).toContain(String(loser.error?.code));
        expect(stableJson(await stored(page.id))).toBe(
          stableJson(withChild(a.success ? "headaaaa" : "headbbbb")),
        );
      }),
      fcParams({ numRuns: modelRuns() }),
    );
  }, 30_000); // generated schedules: over 5 s when every core is busy

  test("a retried save (same body, same _rev, out of order) gets a conflict and keeps the first", async () => {
    const page = await newPage();
    const body = { data: { layout: withChild("headretr") }, _rev: page.rev, actor: asEditor() };
    const first = await runtime().handleContentUpdate(PAGES_COLLECTION, page.id, body);
    expect(first.success).toBe(true);
    const later = await runtime().handleContentUpdate(PAGES_COLLECTION, page.id, {
      data: { layout: withChild("headnewr") },
      _rev: first.data?.["_rev"],
      actor: asEditor(),
    });
    expect(later.success).toBe(true);
    const retried = await runtime().handleContentUpdate(PAGES_COLLECTION, page.id, body);
    expect(retried.error?.code).toBe("CONFLICT");
    expect(stableJson(await stored(page.id))).toBe(stableJson(withChild("headnewr")));
  });

  test("two agents edit one page at once without expectedRev: both changes are kept and logged", async () => {
    await fc.assert(
      fc.asyncProperty(fc.scheduler(), async (s) => {
        const page = await newPage(withChild("head0002"));
        const edit = (nodeId: string, text: string) => () =>
          site.call.tool(
            "update_element",
            { pageId: page.id, nodeId, set: { props: { text } } },
            PEOPLE.editorA,
          );
        const [a, b] = await race(s, [edit("head0001", "First"), edit("head0002", "Second")]);
        expect([a.success, b.success]).toEqual([true, true]);
        const layout = (await stored(page.id)) as Layout;
        expect(layout.root.children?.map((c) => (c.props as { text?: string }).text)).toEqual([
          "First",
          "Second",
        ]);
        expect((await agentPageLog(page.id)).map((e) => e["tool"])).toEqual([
          "update_element",
          "update_element",
        ]);
      }),
      fcParams({ numRuns: Math.min(40, modelRuns()) }),
    );
  });

  test("an agent's retried update_element changes nothing the second time and logs once", async () => {
    const page = await newPage();
    const input = { pageId: page.id, nodeId: "head0001", set: { props: { text: "Once" } } };
    const [a, b] = await Promise.all([
      site.call.tool("update_element", input, PEOPLE.editorA),
      site.call.tool("update_element", input, PEOPLE.editorA),
    ]);
    expect([a.success, b.success]).toEqual([true, true]);
    const changed = [a, b].map((r) => (r.data as { changed: string[] }).changed.length);
    expect(changed.toSorted()).toEqual([0, 1]);
    expect((await agentPageLog(page.id)).map((e) => e["tool"])).toEqual(["update_element"]);
  });
});

async function agentPageLog(pageId: string): Promise<Json[]> {
  const activity = dataOf(await site.call.http("agents", { user: PEOPLE.admin }))[
    "activity"
  ] as Json[];
  return activity.filter((e) => e["pageId"] === pageId);
}

// ------------------------------------------------------------------ site styles

async function styles() {
  return dataOf(await site.call.http("design/draft", { user: PEOPLE.admin }));
}
const styleWith = (base: Json, id: string) => {
  const design = structuredClone(base) as { variables: { colors: Json[] } };
  design.variables.colors = [{ id, name: id, value: "#abcdef" }];
  return design;
};

describe("site styles (W-1168)", () => {
  test("two editors save the styles from the same revision: one wins, the other gets 409", async () => {
    await fc.assert(
      fc.asyncProperty(fc.scheduler(), async (s) => {
        const start = await styles();
        const saveStyles = (who: "editorA" | "editorB", id: string) => () =>
          site.call.http("design/save", {
            user: PEOPLE[who],
            body: { design: styleWith(start["design"] as Json, id), revision: start["revision"] },
          });
        const [ida, idb] = [`ra${next()}`, `rb${next()}`];
        const [a, b] = await race(s, [saveStyles("editorA", ida), saveStyles("editorB", idb)]);
        expect([a.status, b.status].toSorted()).toEqual([200, 409]);
        const winner = a.status === 200 ? ida : idb;
        const after = await styles();
        expect(stableJson(after["design"])).toBe(
          stableJson(styleWith(start["design"] as Json, winner)),
        );
        // The history's newest entry is the winning draft.
        const [newest] = dataOf(await site.call.http("design/history", { user: PEOPLE.admin }))[
          "items"
        ] as { id: string }[];
        const got = await site.call.http("design/history/get", {
          user: PEOPLE.admin,
          body: { id: newest?.id },
        });
        expect(JSON.stringify(dataOf(got)["design"])).toContain(`"${winner}"`);
      }),
      fcParams({ numRuns: modelRuns() }),
    );
  });

  test("a publish sent twice at once publishes once; the retry gets 409", async () => {
    await fc.assert(
      fc.asyncProperty(fc.scheduler(), async (s) => {
        const start = await styles();
        const id = `rp${next()}`;
        const saved = await site.call.http("design/save", {
          user: PEOPLE.editorA,
          body: { design: styleWith(start["design"] as Json, id), revision: start["revision"] },
        });
        expect(saved.status).toBe(200);
        const body = { publishedRevision: start["publishedRevision"] ?? null };
        const publish = () => site.call.http("design/publish", { user: PEOPLE.editorA, body });
        const historyBefore = await historyLength();
        const [a, b] = await race(s, [publish, publish]);
        expect([a.status, b.status].toSorted()).toEqual([200, 409]);
        expect(JSON.stringify(dataOf(await site.call.http("design", {})))).toContain(`"${id}"`);
        expect((await historyLength()) - historyBefore).toBe(historyBefore >= 50 ? 0 : 1);
      }),
      fcParams({ numRuns: Math.min(30, modelRuns()) }),
    );
  });
});

async function historyLength() {
  return (dataOf(await site.call.http("design/history", { user: PEOPLE.admin }))["items"] as Json[])
    .length;
}

// ------------------------------------------------------------------ proposals

describe("proposals (W-1168)", () => {
  test("a proposal accepted by two editors at once is saved and closed once", async () => {
    await fc.assert(
      fc.asyncProperty(fc.scheduler(), async (s) => {
        const page = await newPage();
        const outline = await site.call.direct(
          "list_page_outline",
          { pageId: page.id },
          PEOPLE.editorA,
        );
        const made = await site.call.direct(
          "propose_changes",
          {
            pageId: page.id,
            baseRevision: outline["baseRevision"],
            baseDesignRevision: outline["baseDesignRevision"] ?? null,
            ops: [{ kind: "update", id: "head0001", set: { props: { text: "Accepted" } } }],
          },
          PEOPLE.editorA,
        );
        const id = String(made["proposalId"]);
        const target = { collection: PAGES_COLLECTION, id: page.id };
        const before = (await agentPageLog(page.id)).length;
        // What the editor does on Accept: save the draft with its _rev, label it, close it.
        const accept = (who: "editorA" | "editorB") => async () => {
          const layout = s1Page();
          const first = layout.root.children?.[0];
          if (first) first.props = { ...first.props, text: "Accepted" };
          const saved = await save(page.id, {
            data: { layout },
            _rev: page.rev,
            actor: asEditor(who),
          });
          if (!saved.success) return { saved: false, closed: false };
          await site.call.http("proposals/accepted", {
            user: PEOPLE[who],
            body: { target, accepted: 1 },
          });
          const closed = await site.call.http("proposals/withdraw", {
            user: PEOPLE[who],
            body: { id, decision: { accepted: 1, rejected: 0 } },
          });
          return { saved: true, closed: closed.status === 200 };
        };
        const results = await race(s, [accept("editorA"), accept("editorB")]);
        expect(results.filter((r) => r.saved)).toHaveLength(1);
        expect(results.filter((r) => r.closed)).toHaveLength(1);
        expect(
          (await site.call.http("proposals/get", { user: PEOPLE.admin, body: { id } })).status,
        ).toBe(404);
        const all = await agentPageLog(page.id);
        const log = all.slice(0, all.length - before);
        expect(log.map((e) => e["tool"]).toSorted()).toEqual([
          "accept_proposal",
          "review_proposal",
        ]);
      }),
      fcParams({ numRuns: Math.min(30, modelRuns()) }),
    );
  });
});

// ------------------------------------------------------------------ scheduled vs manual publish

describe("scheduled publishing (W-1168)", () => {
  async function scheduled() {
    const page = await newPage(withChild("headsch1"));
    const at = new Date(site.clock.now + 60_000).toISOString();
    const done = await runtime().handleContentSchedule(PAGES_COLLECTION, page.id, at, {
      actor: asEditor(),
    });
    expect(done.success).toBe(true);
    site.clock.now += 60_000;
    return { id: page.id, rev: done.data?.["_rev"] as string };
  }

  test("the scheduler and a manual publish at once: published once, with the draft", async () => {
    await fc.assert(
      fc.asyncProperty(fc.scheduler(), async (s) => {
        const page = await scheduled();
        const [, manual] = await race<[unknown, Result]>(s, [
          () => runtime().runScheduledTasks(),
          () => runtime().handleContentPublish(PAGES_COLLECTION, page.id, { actor: asEditor() }),
        ]);
        void manual;
        const row = await liveRow(page.id);
        expect({ status: row["status"], scheduled: row["scheduled_at"] }).toEqual({
          status: "published",
          scheduled: null,
        });
        expect(stableJson(JSON.parse(String(row["layout"])))).toBe(
          stableJson(withChild("headsch1")),
        );
      }),
      fcParams({ numRuns: Math.min(40, modelRuns()) }),
    );
  });

  test("the scheduler and an editor's save at once: live is one whole version, the save is kept", async () => {
    await fc.assert(
      fc.asyncProperty(fc.scheduler(), async (s) => {
        const page = await scheduled();
        const [, saved] = await race<[unknown, Result]>(s, [
          () => runtime().runScheduledTasks(),
          () =>
            save(page.id, {
              data: { layout: withChild("headsch2") },
              _rev: page.rev,
              actor: asEditor(),
            }),
        ]);
        let row = await liveRow(page.id);
        // A save that lands during the sweep makes it skip the page (EmDash's fence); the next
        // sweep publishes it, with the newer draft.
        if (row["status"] === "scheduled") {
          await runtime().runScheduledTasks();
          row = await liveRow(page.id);
        }
        const live = stableJson(JSON.parse(String(row["layout"])));
        expect(row["status"]).toBe("published");
        // Never a mix: the live page is the scheduled draft or the newer save, whole.
        expect([stableJson(withChild("headsch1")), stableJson(withChild("headsch2"))]).toContain(
          live,
        );
        // An accepted save is never lost: it is the draft (or already live).
        if (saved.success)
          expect(stableJson(await stored(page.id))).toBe(stableJson(withChild("headsch2")));
        else expect(REFUSED).toContain(String(saved.error?.code));
      }),
      fcParams({ numRuns: Math.min(40, modelRuns()) }),
    );
  });
});

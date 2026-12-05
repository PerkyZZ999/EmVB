import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { PAGES_COLLECTION } from "../../src/constants.ts";
import { stableJson } from "../../src/core/stable-json.ts";
import { validateLayout, type Layout } from "../../src/core/index.ts";
import { heading, s1Page } from "../fixtures/layouts.ts";
import {
  createTestRuntime,
  readFault,
  ROLES,
  userWithRole,
  writeFault,
  type QueryFault,
} from "./runtime.ts";

// W-1169: database faults under the server's writes: SQLite busy, read-only, and writes that stop
// half way (every write of a request, in turn, is the one that fails). What must hold: a request
// that answers success stored everything; one that fails left what was there (or, where EmDash
// itself writes in steps, something whole), and once the fault clears the editor's own recovery
// (Retry, Overwrite, Publish again) gets the change stored.

type Json = Record<string, unknown>;
type Result = { success: boolean; data?: { _rev?: string; item?: Json } };
let t: Awaited<ReturnType<typeof createTestRuntime>>;
beforeAll(async () => {
  t = await createTestRuntime();
});
afterAll(async () => {
  await t.dispose();
});
const editor = userWithRole(ROLES.editor);
const actor = { id: editor.id, role: editor.role };
const content = () =>
  t.runtime as unknown as {
    handleContentCreate(c: string, b: Json): Promise<Result>;
    handleContentUpdate(c: string, id: string, b: Json): Promise<Result>;
    handleContentPublish(c: string, id: string, o: Json): Promise<Result>;
    handleContentGet(c: string, id: string): Promise<Result>;
  };

let n = 0;
const withHeading = (text: string): Layout => {
  const layout = s1Page();
  layout.root.children?.push(heading(`fault${String(++n).padStart(3, "0")}`, text, 2));
  return layout;
};

/**
 * Runs `request` once per write it makes, the k-th write failing with `code` (k = 0, 1, …) until
 * a run hits no fault, and hands `check` whether the request reported success. `fresh` sets up the
 * state each run starts from.
 */
async function eachPartialWrite<S>(
  { code, table }: { code: string; table?: string },
  fresh: () => Promise<S>,
  request: (state: S) => Promise<boolean>,
  check: (state: S, ok: boolean, skip: number) => Promise<void>,
) {
  for (let skip = 0; skip < 50; skip++) {
    // oxlint-disable-next-line no-await-in-loop -- each run starts from the state the last one left
    const state = await fresh();
    let hit = false;
    const fault = writeFault({ code, table, skip });
    t.failQueries((sql) => {
      const error = fault(sql);
      if (error) hit = true;
      return error;
    });
    // oxlint-disable-next-line no-await-in-loop -- one request at a time, k-th write failing
    const ok = await request(state).then(
      (done) => done,
      () => false,
    );
    t.failQueries(null);
    // oxlint-disable-next-line no-await-in-loop -- checked before the next run changes it
    await check(state, ok, skip);
    if (!hit) return skip;
  }
  throw new Error("more than 50 writes in one request");
}

const failingWith = (code: string): QueryFault => writeFault({ code });

async function getEntry(id: string) {
  const got = await content().handleContentGet(PAGES_COLLECTION, id);
  const item = got.data?.item as { status: string; data: Json } | undefined;
  return { item, rev: got.data?.["_rev"] as string };
}
const layoutOf = (data: Json | undefined) =>
  stableJson(typeof data?.["layout"] === "string" ? JSON.parse(data["layout"]) : data?.["layout"]);

async function newPage() {
  const before = withHeading("Before");
  const created = await content().handleContentCreate(PAGES_COLLECTION, {
    data: { title: "Faults", layout: before },
    actor,
  });
  const id = created.data?.item?.["id"] as string;
  return { id, rev: created.data?.["_rev"] as string, before, after: withHeading("After") };
}

describe("page saves (W-1169)", () => {
  test("a save that fails at any of its writes isn't reported saved, leaves a whole layout, and Overwrite stores it", async () => {
    const writes = await eachPartialWrite(
      { code: "SQLITE_BUSY" },
      newPage,
      async (page) =>
        (
          await content().handleContentUpdate(PAGES_COLLECTION, page.id, {
            data: { layout: page.after },
            _rev: page.rev,
            actor,
          })
        ).success,
      async (page, ok) => {
        const { item, rev } = await getEntry(page.id);
        const stored = layoutOf(item?.data);
        if (ok) expect(stored).toBe(stableJson(page.after));
        else expect([stableJson(page.before), stableJson(page.after)]).toContain(stored);
        expect(validateLayout(JSON.parse(stored)).ok).toBe(true);
        // Overwrite: take the stored revision and save over it.
        const again = await content().handleContentUpdate(PAGES_COLLECTION, page.id, {
          data: { layout: page.after },
          _rev: rev,
          actor,
        });
        expect(again.success).toBe(true);
        expect(layoutOf((await getEntry(page.id)).item?.data)).toBe(stableJson(page.after));
      },
    );
    expect(writes).toBeGreaterThan(0);
  });

  test("a read-only database refuses the save and the publish and changes nothing", async () => {
    const page = await newPage();
    t.failQueries(failingWith("SQLITE_READONLY"));
    try {
      const saved = await content()
        .handleContentUpdate(PAGES_COLLECTION, page.id, {
          data: { layout: page.after },
          _rev: page.rev,
          actor,
        })
        .catch(() => ({ success: false }));
      const published = await content()
        .handleContentPublish(PAGES_COLLECTION, page.id, { _rev: page.rev, actor })
        .catch(() => ({ success: false }));
      expect([saved.success, published.success]).toEqual([false, false]);
    } finally {
      t.failQueries(null);
    }
    const { item, rev } = await getEntry(page.id);
    expect(rev).toBe(page.rev);
    expect(item?.status).toBe("draft");
    expect(layoutOf(item?.data)).toBe(stableJson(page.before));
  });

  test("a publish that fails at any of its writes isn't reported published; Publish again works", async () => {
    await eachPartialWrite(
      { code: "SQLITE_FULL" },
      newPage,
      async (page) =>
        (await content().handleContentPublish(PAGES_COLLECTION, page.id, { _rev: page.rev, actor }))
          .success,
      async (page, ok) => {
        const { item, rev } = await getEntry(page.id);
        if (ok) expect(item?.status).toBe("published");
        if (item?.status === "published")
          expect(await liveLayout(page.id)).toBe(stableJson(page.before));
        const again = await content().handleContentPublish(PAGES_COLLECTION, page.id, {
          _rev: rev,
          actor,
        });
        expect(again.success).toBe(true);
        const after = (await getEntry(page.id)).item;
        expect(after?.status).toBe("published");
        expect(await liveLayout(page.id)).toBe(stableJson(page.before));
      },
    );
  });

  test("an import (a new page) that fails at any of its writes leaves no half page; the next try creates it", async () => {
    await eachPartialWrite(
      { code: "SQLITE_IOERR" },
      async () => `Imported ${++n}`,
      async (title) =>
        (
          await content().handleContentCreate(PAGES_COLLECTION, {
            data: { title, layout: withHeading(title) },
            actor,
          })
        ).success,
      async (title, ok) => {
        const found = await pagesTitled(title);
        if (ok) expect(found).toHaveLength(1);
        for (const row of found) expect(validateLayout(JSON.parse(row.layout)).ok).toBe(true);
        if (found.length === 0) {
          const again = await content().handleContentCreate(PAGES_COLLECTION, {
            data: { title, layout: withHeading(title) },
            actor,
          });
          expect(again.success).toBe(true);
        }
      },
    );
  });
});

/** Rows of the pages table: what is live (a draft lives in its revision). */
async function rows(column: "title" | "id", value: string) {
  const db = t.runtime.db as unknown as {
    selectFrom(t: string): {
      select(c: string[]): {
        where(
          c: string,
          o: string,
          v: string,
        ): { execute(): Promise<{ title: string; layout: string }[]> };
      };
    };
  };
  return db
    .selectFrom(`ec_${PAGES_COLLECTION}`)
    .select(["title", "layout"])
    .where(column, "=", value)
    .execute();
}
const pagesTitled = (title: string) => rows("title", title);
const liveLayout = async (id: string) =>
  stableJson(JSON.parse((await rows("id", id))[0]?.layout ?? "null"));

const design = (value: string) => ({
  schemaVersion: 17,
  variables: {
    colors: [{ id: "brand", name: "Brand", value }],
    fonts: [],
    fontSizes: [],
    spacings: [],
  },
});
const draftOf = async () => {
  const got = await t.route("design/draft", { user: editor });
  return got.body["data"] as {
    design: Json;
    revision: string | null;
    publishedRevision: string | null;
  };
};
const colorIn = (doc: Json) =>
  ((doc["variables"] as { colors: { value: string }[] }).colors[0] ?? { value: null }).value;

describe("Site styles (W-1169)", () => {
  test("a design save that fails at any of its writes changes the draft only when it answers success", async () => {
    let value = 0;
    await eachPartialWrite(
      { code: "SQLITE_BUSY", table: "_plugin_storage" },
      async () => {
        const before = await draftOf();
        return {
          revision: before.revision,
          before: colorIn(before.design),
          next: `#0000${(++value).toString(16).padStart(2, "0")}`,
        };
      },
      async (s) =>
        (
          await t.route("design/save", {
            user: editor,
            body: { design: design(s.next), revision: s.revision },
          })
        ).status === 200,
      async (s, ok) => {
        expect(colorIn((await draftOf()).design)).toBe(ok ? s.next : s.before);
      },
    );
  });

  test("a design publish that fails at any of its writes changes the published styles only when it answers success", async () => {
    let value = 0;
    await eachPartialWrite(
      { code: "SQLITE_FULL", table: "_plugin_storage" },
      async () => {
        const before = await draftOf();
        const next = `#00${(++value).toString(16).padStart(2, "0")}00`;
        const saved = await t.route("design/save", {
          user: editor,
          body: { design: design(next), revision: before.revision },
        });
        expect(saved.status).toBe(200);
        const published = await t.route("design");
        return {
          next,
          publishedRevision: before.publishedRevision,
          live: (published.body["data"] as { design: Json }).design,
        };
      },
      async (s) =>
        (
          await t.route("design/publish", {
            user: editor,
            body: { publishedRevision: s.publishedRevision },
          })
        ).status === 200,
      async (s, ok) => {
        const live = (await t.route("design")).body["data"] as { design: Json };
        expect(colorIn(live.design)).toBe(ok ? s.next : colorIn(s.live));
      },
    );
  });

  test("a failed read of the styles is an error, never an empty design the public site would render unstyled", async () => {
    const before = await draftOf();
    expect(
      (
        await t.route("design/save", {
          user: editor,
          body: { design: design("#123456"), revision: before.revision },
        })
      ).status,
    ).toBe(200);
    t.failQueries(readFault({ code: "SQLITE_BUSY", table: "_plugin_storage" }));
    try {
      const pub = await t.route("design");
      const draft = await t.route("design/draft", { user: editor });
      expect([pub.status, draft.status].every((s) => s >= 500)).toBe(true);
    } finally {
      t.failQueries(null);
    }
  });
});

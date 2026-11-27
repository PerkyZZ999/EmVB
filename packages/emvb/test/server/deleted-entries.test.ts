import { afterEach, beforeEach, expect, test } from "bun:test";
import { s1Page } from "../fixtures/layouts.ts";
import { PAGES_COLLECTION, PLUGIN_ID } from "../../src/constants.ts";
import { createTestRuntime, ROLES, userWithRole } from "./runtime.ts";

let t: Awaited<ReturnType<typeof createTestRuntime>>;
beforeEach(async () => {
  t = await createTestRuntime();
  await t.agentSettings();
});
afterEach(async () => {
  await t.dispose();
});

const editor = userWithRole(ROLES.editor);
const db = () =>
  t.runtime.db as unknown as {
    selectFrom(table: string): {
      select(columns: string[]): {
        where(
          column: string,
          op: string,
          value: string,
        ): {
          execute(): Promise<{ collection: string; id: string }[]>;
        };
      };
    };
  };
/** Rows in EmVB's version-name and undo storage, as `collection id`. */
const stored = async () =>
  (
    await db()
      .selectFrom("_plugin_storage")
      .select(["collection", "id"])
      .where("plugin_id", "=", PLUGIN_ID)
      .execute()
  )
    .filter((row) => row.collection === "versionnames" || row.collection === "undo")
    .map((row) => `${row.collection} ${row.id}`);

async function namedAndUndone() {
  const created = (await t.savePage({ title: "Doomed", layout: s1Page() })) as {
    data: { item: { id: string }; _rev: string };
  };
  const id = created.data.item.id;
  await t.mcp("update_element", {
    pageId: id,
    nodeId: "head0001",
    set: { props: { text: "Two" } },
  });
  const target = { collection: PAGES_COLLECTION, id };
  const versions = (await t.mcp("list_versions", { pageId: id })) as {
    data: { versions: { revisionId: string }[] };
  };
  const revisionId = versions.data.versions[0]?.revisionId ?? "";
  const named = await t.route("editor/version-name", {
    user: editor,
    body: { target, revisionId, name: "Keep me" },
  });
  expect(named.status).toBe(200);
  const current = (await t.mcp("list_page_outline", { pageId: id })) as {
    data: { baseRevision: string };
  };
  const undone = await t.route("editor/undo/write", {
    user: editor,
    body: { target, revision: current.data.baseRevision, checkpoint: '{"version":1}' },
  });
  expect(undone.status).toBe(200);
  return id;
}

test("W-1128: deleting a page for good removes its version names and undo steps", async () => {
  const other = await namedAndUndone();
  const id = await namedAndUndone();
  expect((await stored()).length).toBe(4);

  // Trash can be undone, so the page keeps them.
  expect((await t.runtime.handleContentDelete(PAGES_COLLECTION, id)).success).toBe(true);
  await Bun.sleep(100);
  expect((await stored()).length).toBe(4);

  expect((await t.runtime.handleContentPermanentDelete(PAGES_COLLECTION, id)).success).toBe(true);
  // EmDash runs afterDelete hooks after the response (`after()`).
  let left = await stored();
  for (let tries = 0; left.length > 2 && tries < 40; tries += 1) {
    // oxlint-disable-next-line no-await-in-loop -- polling for the deferred hook
    await Bun.sleep(25);
    // oxlint-disable-next-line no-await-in-loop -- polling for the deferred hook
    left = await stored();
  }
  expect(left.length).toBe(2);
  expect(left.every((row) => row.includes(other))).toBe(true);
});

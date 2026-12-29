import { afterEach, beforeEach, expect, test } from "bun:test";
import { designHistoryRoute } from "../../src/server/design-routes.ts";
import { createTestRuntime, ROLES, userWithRole } from "./runtime.ts";

let t: Awaited<ReturnType<typeof createTestRuntime>>;
beforeEach(async () => {
  t = await createTestRuntime();
});
afterEach(async () => {
  await t.dispose();
});

const design = (value: string) => ({
  schemaVersion: 1,
  variables: {
    colors: [{ id: "brand", name: "Brand", value }],
    fonts: [],
    fontSizes: [],
    spacings: [],
  },
});

type Item = { id: string; at: string; kind: string; by: string; userName: string | null };

test("W-1147: editors list the recorded drafts and publishes, newest first, and read one back", async () => {
  const editor = userWithRole(ROLES.editor);
  const first = await t.route("design/save", {
    user: editor,
    body: { design: design("#111111"), revision: null },
  });
  const revision = (first.body["data"] as { revision: string }).revision;
  // Entries are ordered by their millisecond time; saves in the same millisecond tie.
  await Bun.sleep(5);
  await t.route("design/publish", { user: editor, body: { publishedRevision: null } });
  await Bun.sleep(5);
  await t.route("design/save", { user: editor, body: { design: design("#222222"), revision } });

  const list = await t.route("design/history", { user: editor });
  expect(list.status).toBe(200);
  const items = (list.body["data"] as { items: Item[] }).items;
  expect(items.map((item) => item.kind)).toEqual(["draft", "publish", "draft"]);
  expect(JSON.stringify(items)).not.toContain("#111111");

  const oldest = items[2];
  const read = await t.route("design/history/get", { user: editor, body: { id: oldest?.id } });
  expect(read.status).toBe(200);
  expect(JSON.stringify(read.body)).toContain("#111111");

  const missing = await t.route("design/history/get", { user: editor, body: { id: "gone" } });
  expect(missing.status).toBe(404);
});

test("W-1147: the Site styles history needs the same permission as editing Site styles", async () => {
  const author = userWithRole(ROLES.author);
  expect((await t.route("design/history", { user: author })).status).toBe(403);
  expect((await t.route("design/history")).status).toBe(401);
  expect((await t.route("design/history/get", { user: author, body: { id: "x" } })).status).toBe(
    403,
  );
});

test("W-1147: each entry names who saved it, and an unknown user stays unnamed", async () => {
  const rows = [
    { id: "b", data: { at: "2026-11-30T10:00:00Z", kind: "publish", by: "editor", userId: "u1" } },
    { id: "a", data: { at: "2026-11-30T09:00:00Z", kind: "draft", by: "agent", userId: "u2" } },
  ];
  const lookups: string[] = [];
  const result = (await designHistoryRoute.handler({
    storage: { designhistory: { query: async () => ({ items: rows }) } },
    users: {
      get: async (id: string) => {
        lookups.push(id);
        return id === "u1" ? { id, name: "Ada", email: "ada@example.test" } : null;
      },
    },
  } as never)) as { items: Item[] };
  expect(result.items).toEqual([
    { id: "b", at: "2026-11-30T10:00:00Z", kind: "publish", by: "editor", userName: "Ada" },
    { id: "a", at: "2026-11-30T09:00:00Z", kind: "draft", by: "agent", userName: null },
  ]);
  expect(lookups.toSorted()).toEqual(["u1", "u2"]);
});

test("W-1195: a user without a name stays unnamed: editors don't get their email", async () => {
  const data = { at: "2026-11-30T10:00:00Z", kind: "publish", by: "editor", userId: "u1" };
  const result = (await designHistoryRoute.handler({
    storage: { designhistory: { query: async () => ({ items: [{ id: "a", data }] }) } },
    users: { get: async (id: string) => ({ id, name: null, email: "ada@example.test" }) },
  } as never)) as { items: Item[] };
  expect(result.items[0]?.userName).toBeNull();
  expect(JSON.stringify(result)).not.toContain("ada@example.test");
});

import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { PluginContext } from "emdash";
import { POST as mcpEndpoint } from "emdash/internal/routes/api/mcp";
import { PAGES_COLLECTION } from "../../src/constants.ts";
import { beforeDelete } from "../../src/server/agent-settings.ts";
import { heading, s1Page } from "../fixtures/layouts.ts";
import { EMDASH_DELETE_HOOK_HAS_ACTOR } from "./emdash-version.ts";
import { createTestRuntime, ROLES, userWithRole } from "./runtime.ts";

// W-1175: EmDash's own MCP content tools follow EmVB's agent settings. With "Let AI agents edit
// EmVB pages" off they can't write an EmVB layout (PM-2, "off means off"); unpublishing and
// deleting need agent access and "Agents may publish pages", as publishing does.
let t: Awaited<ReturnType<typeof createTestRuntime>>;
beforeEach(async () => {
  t = await createTestRuntime();
  await t.createHostPages();
});
afterEach(async () => {
  await t.dispose();
});

type Json = Record<string, unknown>;
type Item = { success: boolean; data: { item: { id: string; data: Json }; _rev: string } };
let token = 0;

/** EmDash's real MCP endpoint, as an editor's agent with a content token. */
async function emdashTool(name: string, args: Json): Promise<{ ok: boolean; text: string }> {
  const request = new Request("http://localhost/_emdash/api/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      authorization: `Bearer ec_pat_gates${(token += 1)}`,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name, arguments: args },
    }),
  });
  const locals = {
    emdash: t.runtime,
    user: userWithRole(ROLES.editor),
    tokenScopes: ["content:read", "content:write"],
  };
  const response = await mcpEndpoint({ request, locals } as never);
  const line = (await response.text()).split("\n").find((l) => l.startsWith("data: "));
  const result = (JSON.parse(line?.slice(6) ?? "{}") as { result?: Json }).result ?? {};
  const text = (result["content"] as { text: string }[] | undefined)?.[0]?.text ?? "";
  return { ok: response.status === 200 && !result["isError"], text };
}

const person = { actor: { id: "user-40", role: ROLES.editor } };
const read = async (collection: string, id: string) =>
  ((await t.runtime.handleContentGet(collection, id)) as Item).data;
const make = async (collection: string, data: Json) => {
  const made = (await t.runtime.handleContentCreate(collection, { data, ...person })) as Item;
  return made.data.item.id;
};
const twoHeadings = () => {
  const layout = s1Page();
  layout.root.children.push(heading("head0002", "Second"));
  return layout;
};
const settings = (mcpEnabled: boolean, publishPages = false) =>
  t.agentSettings({ mcpEnabled, publishPages });

// What `beforeSave` sees from an agent: EmDash's actor with `source: "mcp"`, as EmDash passes it to
// its policy hooks. EmDash 1.4–1.8's MCP `content_create`/`content_update` don't set it on saves
// yet (see "through EmDash's real MCP endpoint" below).
const agent = { actor: { ...person.actor, source: "mcp" } };

describe("an agent's save of an EmVB layout with agent access off (PM-2)", () => {
  test("is refused on an EmVB page, saying where to turn access on", async () => {
    await settings(false);
    const id = await make(PAGES_COLLECTION, { title: "Home", layout: s1Page() });
    const update = () =>
      t.runtime.handleContentUpdate(PAGES_COLLECTION, id, {
        data: { layout: twoHeadings() },
        ...agent,
      } as never) as Promise<{ success: boolean; error?: { message: string } }>;
    const refused = await update();
    expect(refused.success).toBe(false);
    expect(refused.error?.message ?? "").toContain("Pages VisualBuilder → AI agents");
    expect(JSON.stringify((await read(PAGES_COLLECTION, id)).item)).not.toContain("head0002");
    await settings(true);
    expect(await update()).toMatchObject({ success: true });
  });

  test("is refused when creating an EmVB page", async () => {
    await settings(false);
    const made = await t.runtime.handleContentCreate(PAGES_COLLECTION, {
      data: { title: "Agent page", layout: s1Page() },
      ...agent,
    } as never);
    expect(made).toMatchObject({ success: false });
  });

  test("leaves a host entry's other fields editable, not its layout", async () => {
    await settings(false);
    const id = await make("pages", { title: "Post", canvas: s1Page() });
    const save = (data: Json) =>
      t.runtime.handleContentUpdate("pages", id, { data, ...agent } as never);
    expect(await save({ title: "Renamed", canvas: s1Page() })).toMatchObject({ success: true });
    expect(await save({ canvas: twoHeadings() })).toMatchObject({ success: false });
  });

  test("never holds back people in the admin", async () => {
    await settings(false);
    const id = await make(PAGES_COLLECTION, { title: "Home", layout: s1Page() });
    const saved = await t.runtime.handleContentUpdate(PAGES_COLLECTION, id, {
      data: { layout: twoHeadings() },
      ...person,
    } as never);
    expect(saved).toMatchObject({ success: true });
  });
});

// These pin what EmDash 1.4–1.8 actually send. Its MCP `content_create`/`content_update` pass the
// actor as `{ id, role }` (no source, no origin), exactly as the admin's REST save does, so EmVB
// can't tell an agent's save from a person's and it still goes through with agent access off.
// `content:beforeDelete` gets the actor from EmDash 1.8 (W-1191) and `{ id, collection, permanent }`
// only before. When EmDash passes the save's source, the save test fails: flip it, and
// EMDASH_SAVE_HOOK_KNOWS_AGENT in test/models/server.ts.
describe("through EmDash's real MCP endpoint", () => {
  test("content_update of an EmVB page still saves with agent access off (EmDash gives no source)", async () => {
    await settings(false);
    const id = await make(PAGES_COLLECTION, { title: "Home", layout: s1Page() });
    const { _rev } = await read(PAGES_COLLECTION, id);
    const out = await emdashTool("content_update", {
      collection: PAGES_COLLECTION,
      id,
      _rev,
      data: { layout: twoHeadings() },
    });
    expect(out).toMatchObject({ ok: true });
  });

  // W-1191: EmDash 1.8 gives the delete hook the actor; 1.4–1.7 give none.
  test(`content_delete of an EmVB page with agent access off ${EMDASH_DELETE_HOOK_HAS_ACTOR ? "is refused" : "still goes through (EmDash gives no actor)"}`, async () => {
    await settings(false);
    const id = await make(PAGES_COLLECTION, { title: "Home", layout: s1Page() });
    const out = await emdashTool("content_delete", { collection: PAGES_COLLECTION, id });
    expect(out).toMatchObject({ ok: !EMDASH_DELETE_HOOK_HAS_ACTOR });
    if (EMDASH_DELETE_HOOK_HAS_ACTOR) expect((await read(PAGES_COLLECTION, id)).item.id).toBe(id);
  });
});

describe("EmDash's content_unpublish of an EmVB page", () => {
  const published = async () => {
    const id = await make(PAGES_COLLECTION, { title: "Home", layout: s1Page() });
    const runtime = t.runtime as unknown as {
      handleContentPublish(c: string, id: string, o: Json): Promise<{ success: boolean }>;
    };
    expect(await runtime.handleContentPublish(PAGES_COLLECTION, id, person)).toMatchObject({
      success: true,
    });
    const { _rev: rev } = await read(PAGES_COLLECTION, id);
    return { id, _rev: rev };
  };

  test("is refused while agents may not publish pages", async () => {
    await settings(true, false);
    const page = await published();
    const out = await emdashTool("content_unpublish", { collection: PAGES_COLLECTION, ...page });
    expect(out.ok).toBe(false);
    expect(out.text).toContain("Agents may not unpublish EmVB pages");
  });

  test("is allowed once agents may publish pages", async () => {
    await settings(true, true);
    const page = await published();
    const out = await emdashTool("content_unpublish", { collection: PAGES_COLLECTION, ...page });
    expect(out).toMatchObject({ ok: true });
  });
});

describe("an agent's delete of an EmVB layout", () => {
  // The hook itself, given the actor EmDash passes its other hooks.
  const ctx = (mcpEnabled: boolean, publishPages: boolean, stored: Json | null) =>
    ({
      kv: {
        getVersioned: async () => ({
          value: { mcpEnabled, publishPages, publishStyles: false },
          revision: "1",
        }),
      },
      content: { get: async () => (stored ? { id: "e1", data: stored } : null) },
      schema: {
        getCollection: async () => ({ fields: [{ slug: "canvas", widget: "emvb:canvas" }] }),
      },
      log: { warn: () => {} },
    }) as unknown as PluginContext;
  const mcp = { actor: { id: "agent-user", role: ROLES.editor, source: "mcp" as const } };
  const page = { id: "e1", collection: PAGES_COLLECTION, permanent: false };
  const post = { id: "e1", collection: "pages", permanent: false };

  test("is refused unless agents may publish pages", async () => {
    expect(await beforeDelete({ ...page, ...mcp }, ctx(false, false, null))).toBe(false);
    expect(await beforeDelete({ ...page, ...mcp }, ctx(true, false, null))).toBe(false);
    expect(await beforeDelete({ ...page, ...mcp }, ctx(true, true, null))).toBe(true);
    expect(await beforeDelete({ ...post, ...mcp }, ctx(true, false, { canvas: s1Page() }))).toBe(
      false,
    );
  });

  test("leaves people, and entries without an EmVB layout, alone", async () => {
    expect(await beforeDelete(page, ctx(false, false, null))).toBe(true);
    expect(await beforeDelete({ ...post, ...mcp }, ctx(false, false, { canvas: null }))).toBe(true);
    expect(await beforeDelete({ ...post, ...mcp }, ctx(false, false, null))).toBe(true);
  });
});

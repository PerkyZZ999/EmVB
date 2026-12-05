/* oxlint-disable no-await-in-loop -- calls run one at a time: refusals are checked against database snapshots */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { dirname } from "node:path";
import { SchemaRegistry } from "emdash";
import { dispatchPluginApiRequest, type UserInfo } from "emdash/internal/plugin-test-runtime";
import { PUT as approvePluginTools } from "emdash/internal/routes/api/admin/plugins/_id_/mcp";
import { POST as mcpEndpoint } from "emdash/internal/routes/api/mcp";
import {
  PAGES_COLLECTION,
  PLUGIN_ID,
  PLUGIN_VERSION,
  THEME_PARTS_COLLECTION,
} from "../../src/constants.ts";
import { bytesToBase64 } from "../../src/core/fonts/files.ts";
import { fakeWoff2 } from "../../src/core/fonts/test-font.ts";
import { TOOLS } from "../../src/mcp/tools.ts";
import { createPlugin } from "../../src/server/plugin.ts";
import { heading, s1Page } from "../fixtures/layouts.ts";
import {
  HTTP_ACTORS,
  MCP_ACTORS,
  MCP_SAVES,
  OWNED,
  PUBLISHES,
  ROLE,
  ROUTE_ACCESS,
  SAVES,
  TOOL_GATE,
  toolOutcome,
  type AgentSettings,
  type Outcome,
  type Refusal,
  type Owned,
  type RoleName,
  type SaveCase,
} from "./permission-matrix.expected.ts";
import { createTestRuntime } from "./runtime.ts";

// W-1176: every EmVB route and MCP tool, called by every kind of caller, against the expected
// table in permission-matrix.expected.ts. Allowed writes must change what they say; refused calls
// must answer the designed status and leave the whole database as it was.

type Json = Record<string, unknown>;
type Res = { status: number; body: Json | null; headers: Headers };

let t: Awaited<ReturnType<typeof createTestRuntime>>;
let tables: string[] = [];
let n = 0;
const next = () => ++n;

const user = (role: RoleName, tag = `${role}-${next()}`): UserInfo => ({
  id: `pm-${tag}`,
  email: `${tag}@example.test`,
  name: tag,
  role: ROLE[role],
  createdAt: "2026-12-04T00:00:00.000Z",
});
const SETUP = user("editor", "setup-editor");
const SETUP_ADMIN = user("admin", "setup-admin");

// ------------------------------------------------------------------ calling the site

async function http(
  path: string,
  o: { user?: UserInfo | null; body?: unknown; csrf?: boolean; scopes?: string[]; query?: string },
): Promise<Res> {
  const request = new Request(
    `http://localhost/_emdash/api/plugins/${PLUGIN_ID}/${path}${o.query ?? ""}`,
    {
      method: o.body === undefined ? "GET" : "POST",
      headers: {
        ...(o.body === undefined ? {} : { "content-type": "application/json" }),
        ...(o.csrf === false ? {} : { "X-EmDash-Request": "1" }),
        ...(o.scopes ? { authorization: `Bearer ec_pat_pm${next()}` } : {}),
      },
      body: o.body === undefined ? undefined : JSON.stringify(o.body),
    },
  );
  const response = await dispatchPluginApiRequest({
    runtime: t.runtime,
    pluginId: PLUGIN_ID,
    path: `/${path}`,
    request,
    user: o.user ?? null,
    ...(o.scopes ? { tokenScopes: o.scopes } : {}),
  } as Parameters<typeof dispatchPluginApiRequest>[0]);
  const json = (response.headers.get("content-type") ?? "").includes("json");
  return {
    status: response.status,
    body: json ? ((await response.json()) as Json) : null,
    headers: response.headers,
  };
}
const dataOf = (res: Res) => (res.body?.["data"] ?? {}) as Json;
const admin = (path: string, body?: unknown) => http(path, { user: SETUP_ADMIN, body });

type ToolResult = { data?: Json; code?: string; message?: string; http?: number };

/** A tool called in-process the way EmDash does after its checks; for setting cases up. */
async function direct(name: string, input: unknown, as: UserInfo = SETUP): Promise<Json> {
  const request = new Request("http://localhost/_emdash/api/plugins/emvb/setup", {
    method: "POST",
    headers: { authorization: `Bearer ec_pat_setup${next()}` },
  });
  const run = t.runtime as unknown as {
    handlePluginMcpTool(
      ...a: unknown[]
    ): Promise<{ success: boolean; data?: Json; error?: unknown }>;
  };
  const result = await run.handlePluginMcpTool(
    PLUGIN_ID,
    name,
    `mcp/${name}`,
    input,
    as.id,
    request,
    as,
  );
  if (!result.success) throw new Error(`setup ${name}: ${JSON.stringify(result.error)}`);
  return result.data as Json;
}

/** EmDash's real MCP endpoint (`/_emdash/api/mcp`): its scope and permission checks, then EmVB. */
async function viaMcp(
  name: string,
  args: unknown,
  caller: { user: UserInfo | null; scopes?: string[] },
): Promise<ToolResult> {
  const request = new Request("http://localhost/_emdash/api/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      // Rate limits count per token; a fresh one per call keeps the matrix under them.
      ...(caller.scopes ? { authorization: `Bearer ec_pat_mcp${next()}` } : {}),
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: `${PLUGIN_ID}__${name}`, arguments: args },
    }),
  });
  const locals = {
    emdash: t.runtime,
    user: caller.user,
    ...(caller.scopes ? { tokenScopes: caller.scopes } : {}),
  };
  const response = await mcpEndpoint({ request, locals } as never);
  if (response.status !== 200) return { http: response.status };
  const line = (await response.text()).split("\n").find((l) => l.startsWith("data: "));
  const message = JSON.parse(line?.slice(6) ?? "{}") as {
    result?: {
      isError?: boolean;
      [meta: string]: unknown;
      structuredContent?: Json;
      content?: { text: string }[];
    };
    error?: { code: number; message: string };
  };
  if (message.error)
    return { code: `JSONRPC_${message.error.code}`, message: message.error.message };
  const result = message.result ?? {};
  if (result.isError)
    return {
      code: (result["_meta"] as { code?: string } | undefined)?.code ?? "UNKNOWN",
      message: result.content?.[0]?.text,
    };
  return { data: result.structuredContent ?? {} };
}

// ------------------------------------------------------------------ the database, before and after

type Snapshot = Map<string, string[]>;
type Ignore = (table: string, row: Json) => boolean;

/** Every row of every table, as sorted JSON per table. */
async function snapshot(ignore?: Ignore): Promise<Snapshot> {
  const db = t.runtime.db as unknown as {
    selectFrom(t: string): { selectAll(): { execute(): Promise<Json[]> } };
  };
  const snap: Snapshot = new Map();
  for (const name of tables) {
    const rows = await db.selectFrom(name).selectAll().execute();
    snap.set(
      name,
      rows
        .filter((row) => !ignore?.(name, row))
        .map((row) => JSON.stringify(row))
        .toSorted(),
    );
  }
  return snap;
}
const changedTables = (a: Snapshot, b: Snapshot) =>
  [...a.keys()].filter((k) => JSON.stringify(a.get(k)) !== JSON.stringify(b.get(k)));

/**
 * EmDash's MCP endpoint audits every tool call and EmVB counts it against the caller's rate limit
 * and notes the tool list was served (W-932). That bookkeeping is the only write a refused agent
 * call may leave; refused plugin-route calls may leave none.
 */
const MCP_BOOKKEEPING: Ignore = (table, row) =>
  table === "audit_logs" ||
  (table === "options" && /ratelimit:|mcp:served/.test(String(row["name"] ?? "")));

// ------------------------------------------------------------------ fixtures

const twoHeadings = () => {
  const layout = s1Page();
  layout.root.children.push(heading("head0002", "Second", 2));
  return layout;
};

async function newPage(layout: unknown = twoHeadings(), collection = PAGES_COLLECTION) {
  const made = (await t.runtime.handleContentCreate(collection, {
    data: { title: `Page ${next()}`, layout },
    actor: { id: SETUP.id, role: ROLE.editor },
  })) as { success: boolean; data?: { item: { id: string } }; error?: unknown };
  if (!made.success) throw new Error(`setup page: ${JSON.stringify(made.error)}`);
  return made.data?.item.id as string;
}
const layoutOf = async (pageId: string) =>
  (await direct("get_layout", { pageId })) as {
    rev: string;
    title: string;
    layout: { root: { children: { id: string; props: { text?: string } }[] } };
  };
const childIds = async (pageId: string) =>
  (await layoutOf(pageId)).layout.root.children.map((c) => c.id);
const textOf = async (pageId: string, id: string) =>
  (await layoutOf(pageId)).layout.root.children.find((c) => c.id === id)?.props.text;

/** A page with an older saved version whose heading reads "Old". */
async function pageWithHistory() {
  const old = s1Page();
  old.root.children[0] = { ...old.root.children[0], props: { text: "Old", level: 1 } } as never;
  const pageId = await newPage(old);
  const updated = (await t.runtime.handleContentUpdate(PAGES_COLLECTION, pageId, {
    data: { layout: twoHeadings() },
    actor: { id: SETUP.id, role: ROLE.editor },
  } as never)) as { success: boolean };
  if (!updated.success) throw new Error("setup update");
  const { versions } = (await direct("list_versions", { pageId })) as {
    versions: { revisionId: string }[];
  };
  return {
    pageId,
    oldest: versions.at(-1)?.revisionId as string,
    newest: versions[0]?.revisionId as string,
  };
}

const color = () => `#${next().toString(16).padStart(6, "0")}`;
/** Adds a uniquely named colour to the style draft; returns its id. */
async function styleDraft() {
  const id = `pm${next()}`;
  await direct("update_site_styles", { variables: { colors: [{ id, name: id, value: color() }] } });
  return id;
}
const publishedHas = async (id: string) =>
  JSON.stringify(dataOf(await http("design", {}))).includes(`"${id}"`);
const draftHas = async (id: string) =>
  JSON.stringify(dataOf(await admin("design/draft"))["design"]).includes(`"${id}"`);

async function outline(pageId: string) {
  const o = await direct("list_page_outline", { pageId });
  return {
    baseRevision: o["baseRevision"] as string,
    baseDesignRevision: (o["baseDesignRevision"] ?? null) as string | null,
  };
}
async function proposal(pageId: string) {
  const o = await outline(pageId);
  return {
    version: 1,
    target: { collection: PAGES_COLLECTION, id: pageId },
    baseRevision: o.baseRevision,
    baseDesignRevision: o.baseDesignRevision,
    ops: [{ kind: "update", id: "head0001", set: { props: { text: "Proposed" } } }],
  };
}
async function proposeAs(as: UserInfo) {
  const pageId = await newPage();
  const o = await outline(pageId);
  const made = await direct(
    "propose_changes",
    { pageId, ...o, ops: [{ kind: "update", id: "head0001", set: { props: { text: "P" } } }] },
    as,
  );
  return { pageId, proposalId: made["proposalId"] as string };
}
const proposalGone = async (proposalId: string) => {
  const got = await http("proposals/get", { user: SETUP, body: { id: proposalId } });
  return got.status === 404;
};
const target = (id: string) => ({ collection: PAGES_COLLECTION, id });
async function requestAs(as: UserInfo, pageId?: string) {
  const id = pageId ?? (await newPage());
  const made = await http("requests/create", {
    user: as,
    body: { target: target(id), prompt: "Make it blue" },
  });
  if (made.status !== 200) throw new Error(`setup request: ${JSON.stringify(made.body)}`);
  return { pageId: id, requestId: (dataOf(made)["request"] as { id: string }).id };
}
async function savedSection() {
  const pageId = await newPage();
  const made = await direct("save_section", { pageId, elementId: "head0002", name: `S${next()}` });
  return made["id"] as string;
}
const sectionIds = async () =>
  ((await direct("list_saved_sections", {}))["sections"] as { id: string }[]).map((s) => s.id);
async function icon() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="${(next() % 11) + 1}.${next()}"/></svg>`;
  const up = await http("icons/upload", { user: SETUP, body: { name: "dot.svg", svg } });
  if (up.status !== 200) throw new Error(`setup icon: ${JSON.stringify(up.body)}`);
  return (dataOf(up)["item"] as { id: string }).id;
}
const iconIds = async () =>
  ((dataOf(await http("icons", { user: SETUP }))["items"] as { id: string }[]) ?? []).map(
    (i) => i.id,
  );
async function font() {
  const up = await http("fonts/upload", {
    user: SETUP,
    body: { name: "Brand.woff2", data: bytesToBase64(fakeWoff2(400, next() % 250)) },
  });
  if (up.status !== 200) throw new Error(`setup font: ${JSON.stringify(up.body)}`);
  return (dataOf(up)["file"] as { id: string }).id;
}
const fontIds = async () =>
  ((dataOf(await http("fonts", { user: SETUP }))["files"] as { id: string }[]) ?? []).map(
    (f) => f.id,
  );
async function setAgents(settings: AgentSettings) {
  const revision = dataOf(await admin("agents"))["revision"] ?? null;
  const saved = await admin("agents/save", { settings, revision });
  if (saved.status !== 200) throw new Error(`setup settings: ${JSON.stringify(saved.body)}`);
}
const ALL_ON: AgentSettings = { mcpEnabled: true, publishPages: true, publishStyles: true };

// ------------------------------------------------------------------ one case per tool

type ToolCase = { input: Json; verify(out: Json, as: UserInfo): Promise<void> };

/** A read: the answer matches the tool's declared output. */
const readCase =
  (tool: string, input: (pageId: string) => Json = () => ({})) =>
  async (): Promise<ToolCase> => {
    const pageId = await newPage();
    return {
      input: input(pageId),
      verify: async (out) => {
        expect(TOOLS.find((d) => d.name === tool)?.output.safeParse(out).success).toBe(true);
      },
    };
  };

const TOOL_CASES: Record<string, (as: UserInfo) => Promise<ToolCase>> = {
  list_pages: readCase("list_pages"),
  get_layout: readCase("get_layout", (pageId) => ({ pageId })),
  list_element_types: readCase("list_element_types"),
  get_site_styles: readCase("get_site_styles"),
  list_section_recipes: readCase("list_section_recipes"),
  list_templates: readCase("list_templates"),
  describe_page: readCase("describe_page", (pageId) => ({ pageId })),
  get_accessibility_findings: readCase("get_accessibility_findings", (pageId) => ({ pageId })),
  list_versions: readCase("list_versions", (pageId) => ({ pageId })),
  list_saved_sections: readCase("list_saved_sections"),
  list_page_outline: readCase("list_page_outline", (pageId) => ({ pageId })),
  get_requests: readCase("get_requests"),
  get_page_brief: readCase("get_page_brief", (pageId) => ({ purpose: "A page", pageId })),
  get_proposal: async () => {
    const { proposalId } = await proposeAs(SETUP);
    return {
      input: { proposalId },
      verify: async (out) => expect(out["proposalId"]).toBe(proposalId),
    };
  },
  create_page: async () => {
    const title = `Created ${next()}`;
    return {
      input: { title },
      verify: async (out) => expect((await layoutOf(String(out["pageId"]))).title).toBe(title),
    };
  },
  add_element: async () => {
    const pageId = await newPage();
    return {
      input: {
        pageId,
        parentId: "root0001",
        element: { type: "heading", props: { text: "Added", level: 2 } },
      },
      verify: async () => expect(await childIds(pageId)).toHaveLength(3),
    };
  },
  move_element: async () => {
    const pageId = await newPage();
    return {
      input: { pageId, nodeId: "head0002", parentId: "root0001", index: 0 },
      verify: async () => expect(await childIds(pageId)).toEqual(["head0002", "head0001"]),
    };
  },
  update_element: async () => {
    const pageId = await newPage();
    return {
      input: { pageId, nodeId: "head0002", set: { props: { text: "Updated" } } },
      verify: async () => expect(await textOf(pageId, "head0002")).toBe("Updated"),
    };
  },
  remove_element: async () => {
    const pageId = await newPage();
    return {
      input: { pageId, nodeId: "head0002" },
      verify: async () => expect(await childIds(pageId)).toEqual(["head0001"]),
    };
  },
  apply_section_recipe: async () => {
    const pageId = await newPage();
    return {
      input: { pageId, recipeId: "hero" },
      verify: async () => expect(await childIds(pageId)).toHaveLength(3),
    };
  },
  insert_template: async () => {
    const pageId = await newPage();
    return {
      input: { pageId, templateId: "hero" },
      verify: async () => expect(await childIds(pageId)).toHaveLength(3),
    };
  },
  update_site_styles: async () => {
    const id = `pm${next()}`;
    return {
      input: { variables: { colors: [{ id, name: id, value: color() }] } },
      verify: async () => expect(await draftHas(id)).toBe(true),
    };
  },
  restore_version: async () => {
    const { pageId, oldest } = await pageWithHistory();
    return {
      input: { pageId, revisionId: oldest },
      verify: async () => expect(await textOf(pageId, "head0001")).toBe("Old"),
    };
  },
  save_section: async () => {
    const pageId = await newPage();
    return {
      input: { pageId, elementId: "head0002", name: `Saved ${next()}` },
      verify: async (out) => expect(await sectionIds()).toContain(String(out["id"])),
    };
  },
  insert_saved_section: async () => {
    const sectionId = await savedSection();
    const pageId = await newPage();
    return {
      input: { pageId, sectionId },
      verify: async () => expect(await childIds(pageId)).toHaveLength(3),
    };
  },
  delete_saved_section: async () => {
    const sectionId = await savedSection();
    return {
      input: { sectionId },
      verify: async () => expect(await sectionIds()).not.toContain(sectionId),
    };
  },
  publish_page: async () => {
    const pageId = await newPage();
    const { rev } = await layoutOf(pageId);
    return {
      input: { pageId, expectedRev: rev, confirm: true },
      verify: async () => {
        const { pages } = (await direct("list_pages", { limit: 50 })) as {
          pages: { id: string; status: string }[];
        };
        expect(pages.find((p) => p.id === pageId)?.status).toBe("published");
      },
    };
  },
  publish_site_styles: async () => {
    const id = await styleDraft();
    const { publishedRevision } = (await direct("get_site_styles", {})) as {
      publishedRevision: string | null;
    };
    return {
      input: { expectedPublishedRevision: publishedRevision, confirm: true },
      verify: async () => expect(await publishedHas(id)).toBe(true),
    };
  },
  propose_changes: async () => {
    const pageId = await newPage();
    const o = await outline(pageId);
    return {
      input: {
        pageId,
        ...o,
        ops: [{ kind: "update", id: "head0001", set: { props: { text: "P" } } }],
      },
      verify: async (out) => expect(await proposalGone(String(out["proposalId"]))).toBe(false),
    };
  },
  // S-09: an agent withdraws its own person's proposals (an admin's, any).
  withdraw_proposal: async (as) => {
    const { proposalId } = await proposeAs(as);
    return {
      input: { proposalId },
      verify: async () => expect(await proposalGone(proposalId)).toBe(true),
    };
  },
};

// ------------------------------------------------------------------ one case per plugin route

type RouteCase = { body?: unknown; query?: string; verify(res: Res, as: UserInfo): Promise<void> };

const read =
  (body?: (pageId: string) => unknown, check?: (data: Json) => void) =>
  async (): Promise<RouteCase> => {
    const pageId = await newPage();
    return {
      body: body?.(pageId),
      verify: async (res) => {
        expect(res.status).toBe(200);
        check?.(dataOf(res));
      },
    };
  };

const ROUTE_CASES: Record<string, (as: UserInfo) => Promise<RouteCase>> = {
  health: read(undefined, (d) => expect(d).toEqual({ ok: true, plugin: PLUGIN_ID })),
  version: read(undefined, (d) => expect(d["version"]).toBe(PLUGIN_VERSION)),
  "editor/config": read(undefined, (d) => expect(d).toHaveProperty("canvasStyles")),
  "editor/extensions/render": read(
    () => ({ nodes: [] }),
    (d) => expect(d["outputs"]).toEqual([]),
  ),
  "editor/extensions/sources": read(undefined, (d) => expect(d["sources"]).toEqual([])),
  "editor/version-names": async () => {
    const { pageId, newest } = await pageWithHistory();
    await admin("editor/version-name", {
      target: target(pageId),
      revisionId: newest,
      name: "Named",
    });
    return {
      body: { target: target(pageId), revisionIds: [newest] },
      verify: async (res) =>
        expect(dataOf(res)["names"]).toEqual([{ revisionId: newest, name: "Named" }]),
    };
  },
  "editor/version-name": async () => {
    const { pageId, newest } = await pageWithHistory();
    const name = `Version ${next()}`;
    return {
      body: { target: target(pageId), revisionId: newest, name },
      verify: async () => {
        const names = await admin("editor/version-names", {
          target: target(pageId),
          revisionIds: [newest],
        });
        expect(dataOf(names)["names"]).toEqual([{ revisionId: newest, name }]);
      },
    };
  },
  "editor/undo/read": async (as) => {
    const pageId = await newPage();
    const { rev } = await layoutOf(pageId);
    const body = { target: target(pageId), revision: rev };
    await http("editor/undo/write", { user: as, body: { ...body, checkpoint: "mine" } });
    return { body, verify: async (res) => expect(dataOf(res)["checkpoint"]).toBe("mine") };
  },
  "editor/undo/write": async () => {
    const pageId = await newPage();
    const { rev } = await layoutOf(pageId);
    const body = { target: target(pageId), revision: rev };
    const checkpoint = `cp${next()}`;
    return {
      body: { ...body, checkpoint },
      verify: async (_res, as) => {
        const back = await http("editor/undo/read", { user: as, body });
        expect(dataOf(back)["checkpoint"]).toBe(checkpoint);
      },
    };
  },
  design: read(undefined, (d) => expect(d).toHaveProperty("design")),
  "design/draft": read(undefined, (d) => expect(d).toHaveProperty("revision")),
  "design/save": async () => {
    const draft = dataOf(await admin("design/draft"));
    const design = structuredClone(draft["design"]) as { variables: { colors: Json[] } };
    const id = `pm${next()}`;
    design.variables.colors.push({ id, name: id, value: color() });
    return {
      body: { design, revision: draft["revision"] ?? null },
      verify: async () => expect(await draftHas(id)).toBe(true),
    };
  },
  "design/publish": async () => {
    const id = await styleDraft();
    const publishedRevision = dataOf(await admin("design/draft"))["publishedRevision"] ?? null;
    return {
      body: { publishedRevision },
      verify: async () => expect(await publishedHas(id)).toBe(true),
    };
  },
  "design/history": read(undefined, (d) => expect(Array.isArray(d["items"])).toBe(true)),
  "design/history/get": async () => {
    await styleDraft();
    const [first] = dataOf(await admin("design/history"))["items"] as { id: string }[];
    return {
      body: { id: first?.id },
      verify: async (res) => expect(dataOf(res)).toHaveProperty("design"),
    };
  },
  icons: read(undefined, (d) => expect(Array.isArray(d["items"])).toBe(true)),
  "icons/upload": async () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="${next()}" height="1"/></svg>`;
    return {
      body: { name: "Box.svg", svg },
      verify: async (res) =>
        expect(await iconIds()).toContain((dataOf(res)["item"] as { id: string }).id),
    };
  },
  "icons/rename": async () => {
    const id = await icon();
    const name = `Renamed ${next()}`;
    return {
      body: { id, name },
      verify: async () => {
        const items = dataOf(await http("icons", { user: SETUP }))["items"] as Json[];
        expect(items.find((i) => i["id"] === id)?.["name"]).toBe(name);
      },
    };
  },
  "icons/delete": async () => {
    const id = await icon();
    return { body: { id }, verify: async () => expect(await iconIds()).not.toContain(id) };
  },
  "saved-sections": read(undefined, (d) => expect(Array.isArray(d["items"])).toBe(true)),
  "saved-sections/get": async () => {
    const id = await savedSection();
    return { body: { id }, verify: async (res) => expect(dataOf(res)).toHaveProperty("section") };
  },
  "saved-sections/save": async () => {
    const name = `Section ${next()}`;
    const record = {
      version: 1,
      name,
      layout: {
        schemaVersion: 18,
        root: {
          id: "savedsection",
          type: "container",
          props: {},
          children: [heading("hd000001", "Hi", 2)],
        },
      },
      designSchemaVersion: 17,
      classes: [],
    };
    return {
      body: { record },
      verify: async (res) => expect(await sectionIds()).toContain(String(dataOf(res)["id"])),
    };
  },
  "saved-sections/rename": async () => {
    const id = await savedSection();
    const name = `Renamed ${next()}`;
    return {
      body: { id, name },
      verify: async () => {
        const { sections } = (await direct("list_saved_sections", {})) as { sections: Json[] };
        expect(sections.find((s) => s["id"] === id)?.["name"]).toBe(name);
      },
    };
  },
  "saved-sections/delete": async () => {
    const id = await savedSection();
    return { body: { id }, verify: async () => expect(await sectionIds()).not.toContain(id) };
  },
  proposals: async () => {
    const { pageId, proposalId } = await proposeAs(SETUP);
    return {
      body: target(pageId),
      verify: async (res) =>
        expect((dataOf(res)["items"] as { id: string }[]).map((i) => i.id)).toEqual([proposalId]),
    };
  },
  "proposals/get": async () => {
    const { proposalId } = await proposeAs(SETUP);
    return {
      body: { id: proposalId },
      verify: async (res) => expect(dataOf(res)["id"]).toBe(proposalId),
    };
  },
  "proposals/create": async () => ({
    body: { proposal: await proposal(await newPage()) },
    verify: async (res) => expect(await proposalGone(String(dataOf(res)["id"]))).toBe(false),
  }),
  "proposals/withdraw": async () => {
    const { proposalId } = await proposeAs(SETUP);
    return {
      body: { id: proposalId },
      verify: async () => expect(await proposalGone(proposalId)).toBe(true),
    };
  },
  "proposals/accepted": async () => {
    const { pageId } = await pageWithHistory();
    return {
      body: { target: target(pageId), accepted: 2 },
      verify: async () => {
        const versions = dataOf(await http("agents/page", { user: SETUP, body: { pageId } }))[
          "versions"
        ];
        expect(versions).toEqual([expect.objectContaining({ tool: "accept_proposal" })]);
      },
    };
  },
  presence: async () => {
    const pageId = await newPage();
    return {
      body: { target: target(pageId), open: true },
      // A page open in the editor refuses direct agent writes (PAGE_OPEN).
      verify: async () => {
        await expect(
          direct("update_element", { pageId, nodeId: "head0002", set: { props: { text: "x" } } }),
        ).rejects.toThrow("PAGE_OPEN");
      },
    };
  },
  requests: async (as) => {
    const { pageId, requestId } = await requestAs(as.role >= ROLE.editor ? as : SETUP);
    return {
      body: target(pageId),
      verify: async (res) =>
        expect((dataOf(res)["items"] as { id: string }[]).map((i) => i.id)).toEqual([requestId]),
    };
  },
  "requests/create": async () => {
    const pageId = await newPage();
    return {
      body: { target: target(pageId), prompt: "Add a FAQ" },
      verify: async (res, as) => {
        const list = await http("requests", { user: as, body: target(pageId) });
        expect(dataOf(list)["items"]).toEqual([
          expect.objectContaining({ id: (dataOf(res)["request"] as { id: string }).id }),
        ]);
      },
    };
  },
  "requests/cancel": async (as) => {
    const owner = as.role >= ROLE.editor ? as : SETUP;
    const { pageId, requestId } = await requestAs(owner);
    return {
      body: { id: requestId },
      verify: async () => {
        const list = await http("requests", { user: owner, body: target(pageId) });
        expect(dataOf(list)["items"]).toEqual([]);
      },
    };
  },
  font: async () => {
    const id = await font();
    return {
      query: `?id=${id}`,
      verify: async (res) => expect(res.headers.get("content-type")).toBe("font/woff2"),
    };
  },
  fonts: read(undefined, (d) => expect(Array.isArray(d["files"])).toBe(true)),
  "fonts/upload": async () => ({
    body: { name: "Up.woff2", data: bytesToBase64(fakeWoff2(500, next() % 250)) },
    verify: async (res) =>
      expect(await fontIds()).toContain((dataOf(res)["file"] as { id: string }).id),
  }),
  "fonts/google": async () => ({
    body: { family: "Open Sans", weight: 400, style: "normal" },
    verify: async (res) => {
      const faces = dataOf(res)["faces"] as { src: string }[];
      expect(faces.length).toBeGreaterThan(0);
      for (const face of faces) expect(await fontIds()).toContain(String(face.src.split("id=")[1]));
    },
  }),
  "fonts/delete": async () => {
    const id = await font();
    return { body: { id }, verify: async () => expect(await fontIds()).not.toContain(id) };
  },
  agents: read(undefined, (d) => expect(d["settings"]).toEqual(ALL_ON)),
  "agents/save": async () => {
    const revision = dataOf(await admin("agents"))["revision"];
    return {
      body: { settings: ALL_ON, revision },
      verify: async (res) => {
        expect(dataOf(res)["revision"]).not.toBe(revision);
        expect(dataOf(await admin("agents"))["revision"]).toBe(dataOf(res)["revision"]);
      },
    };
  },
  "agents/page": read(
    (pageId) => ({ pageId }),
    (d) => expect(d["versions"]).toEqual([]),
  ),
};

/** `mcp/<tool>` routes use the tool's case; the answer is the tool's output. */
function caseFor(path: string): (as: UserInfo) => Promise<RouteCase> {
  const own = ROUTE_CASES[path];
  if (own) return own;
  const tool = TOOL_CASES[path.replace(/^mcp\//, "")];
  if (!tool) throw new Error(`No case for route ${path}: add one to permission-matrix.test.ts`);
  return async (as) => {
    const c = await tool(as);
    return {
      body: c.input,
      verify: async (res, who) => {
        expect(res.status).toBe(200);
        await c.verify(dataOf(res), who);
      },
    };
  };
}

// ------------------------------------------------------------------ setup

const realFetch = globalThis.fetch;
const RealRequest = globalThis.Request;

beforeAll(async () => {
  t = await createTestRuntime({ canvasCollections: ["pages"] });
  await t.createHostPages();
  const schema = new SchemaRegistry(t.runtime.db);
  // S-08: a collection with an emvb:canvas field that `canvasCollections` doesn't list.
  await schema.createCollection({ slug: "posts", label: "Posts", supports: ["drafts"] });
  await schema.createField("posts", { slug: "title", label: "Title", type: "string" });
  await schema.createField("posts", {
    slug: "canvas",
    label: "Design",
    type: "json",
    widget: "emvb:canvas",
  });
  await schema.createCollection({
    slug: THEME_PARTS_COLLECTION,
    label: "Theme parts",
    hidden: true,
    supports: ["drafts", "revisions"],
  });
  await schema.createField(THEME_PARTS_COLLECTION, {
    slug: "title",
    label: "Title",
    type: "string",
  });
  await schema.createField(THEME_PARTS_COLLECTION, {
    slug: "layout",
    label: "Layout",
    type: "json",
  });
  // S-04: co-editors EmVB looks up by id.
  const db = t.runtime.db as unknown as {
    insertInto(t: string): { values(v: Json[]): { execute(): Promise<unknown> } };
  };
  await db
    .insertInto("users")
    .values(
      (["editor-2", "contributor-2"] as const).map((tag) => ({
        id: `pm-${tag}`,
        email: `${tag}@example.test`,
        name: tag,
        role: tag === "editor-2" ? ROLE.editor : ROLE.contributor,
        email_verified: 1,
        disabled: 0,
      })),
    )
    .execute();
  tables = (
    await (
      t.runtime.db as unknown as { introspection: { getTables(): Promise<{ name: string }[]> } }
    ).introspection.getTables()
  ).map((table) => table.name);
  // The admin approves EmVB's tools on EmDash's Plugins screen (W-932).
  const approved = await approvePluginTools({
    params: { id: PLUGIN_ID },
    request: new Request("http://localhost/", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ enabled: true }),
    }),
    locals: { emdash: t.runtime, user: SETUP_ADMIN },
  } as never);
  if (approved.status !== 200) throw new Error(await approved.text());
  // shortcut: EmDash rebuilds its consent snapshot of the tool list on every MCP request (~30 ms);
  // the list and its approval can't change during this file, so the real answer is computed once.
  const runtime = t.runtime as unknown as { getEnabledPluginMcpTools(): Promise<unknown> };
  const enabled = await runtime.getEnabledPluginMcpTools();
  runtime.getEnabledPluginMcpTools = async () => enabled;
  // A fake Google Fonts; describe_page's form lookup finds no forms plugin.
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    if (url.hostname === "fonts.googleapis.com")
      return new Response(
        `/* latin */\n@font-face {\n  font-family: 'Open Sans';\n  font-style: normal;\n  font-weight: 400;\n  src: url(https://fonts.gstatic.com/s/opensans/${next()}.woff2) format('woff2');\n  unicode-range: U+0000-00FF;\n}`,
        { headers: { "content-type": "text/css" } },
      );
    if (url.hostname === "fonts.gstatic.com")
      return new Response(new Uint8Array(fakeWoff2(300, next() % 250)), {
        headers: { "content-type": "font/woff2" },
      });
    return new Response("not here", { status: 404 });
  }) as typeof fetch;
  // happy-dom's Request (the test preload) keeps the source request's body over `init.body`;
  // EmDash re-wraps the MCP request with the tool input that way. Browsers and Node use init.body.
  globalThis.Request = class extends RealRequest {
    constructor(input: RequestInfo | URL, init?: RequestInit) {
      if (input instanceof RealRequest && init && "body" in init)
        super(input.url, { method: input.method, headers: input.headers, ...init });
      else super(input, init);
    }
  } as typeof Request;
  await setAgents(ALL_ON);
});

afterAll(async () => {
  globalThis.fetch = realFetch;
  globalThis.Request = RealRequest;
  await t.dispose();
});

const refusalOf = (outcome: Outcome) => (outcome === "ok" ? null : outcome);

// ------------------------------------------------------------------ the table is complete

describe("the expected table covers everything (W-1176)", () => {
  test("every declared route has a row, and every row a declared route", () => {
    const routes = Object.keys((createPlugin() as unknown as { routes: Json }).routes).toSorted();
    expect(routes).toEqual(Object.keys(ROUTE_ACCESS).toSorted());
    expect(routes).toHaveLength(71);
  });

  test("every tool EmDash serves has a gate row, and every route a case", async () => {
    const served = await (
      t.runtime as unknown as { getPluginMcpTools(id: string): Promise<{ name: string }[]> }
    ).getPluginMcpTools(PLUGIN_ID);
    expect(served.map((s) => s.name).toSorted()).toEqual(Object.keys(TOOL_GATE).toSorted());
    expect(TOOLS.map((d) => d.name).toSorted()).toEqual(Object.keys(TOOL_GATE).toSorted());
    for (const path of Object.keys(ROUTE_ACCESS)) expect(() => caseFor(path)).not.toThrow();
  });

  test("every EmDash API token scope has a caller row", async () => {
    const emdash = dirname(Bun.resolveSync("emdash", import.meta.dir));
    const auth = (await import(Bun.resolveSync("@emdash-cms/auth", emdash))) as {
      VALID_SCOPES: string[];
    };
    const rows = Object.values(HTTP_ACTORS).flatMap((a) => (a.token ? [a.token] : []));
    expect([...new Set(rows)].toSorted()).toEqual(
      [...auth.VALID_SCOPES, "mcp:tools:emvb"].toSorted(),
    );
  });
});

// ------------------------------------------------------------------ plugin routes × callers

const actorUser = (role: RoleName | null, name: string) =>
  role ? user(role, `${name.replaceAll(/\W+/g, "-")}-${next()}`) : null;

describe("plugin routes × callers (W-1176)", () => {
  for (const [path, access] of Object.entries(ROUTE_ACCESS)) {
    test(`${path} (${access})`, async () => {
      const make = caseFor(path);
      const actors = Object.entries(HTTP_ACTORS);
      const call = (c: RouteCase, a: (typeof actors)[number][1], who: UserInfo | null) =>
        http(path, {
          user: who,
          body: c.body,
          query: c.query,
          csrf: a.csrf,
          ...(a.token ? { scopes: [a.token] } : {}),
        });

      // Refused callers: the designed status and code, and not one row changed anywhere.
      const refused = actors.filter(([, a]) => refusalOf(a.expect[access]));
      if (refused.length > 0) {
        const c = await make(SETUP);
        const before = await snapshot();
        const answers: string[] = [];
        for (const [name, a] of refused) {
          const res = await call(c, a, actorUser(a.role, name));
          const want = a.expect[access] as Refusal;
          answers.push(`${name}: ${res.status} ${String((res.body?.["error"] as Json)?.["code"])}`);
          expect({
            name,
            status: res.status,
            code: (res.body?.["error"] as Json)?.["code"],
          }).toEqual({
            name,
            status: want.status,
            code: want.code,
          });
        }
        expect({ changed: changedTables(before, await snapshot()), answers }).toEqual({
          changed: [],
          answers,
        });
      }

      // Allowed callers: success, and the state change the route promises.
      for (const [name, a] of actors.filter(([, actor]) => actor.expect[access] === "ok")) {
        const who = actorUser(a.role, name);
        const c = await make(who ?? SETUP);
        const res = await call(c, a, who);
        expect({ name, status: res.status, error: res.body?.["error"] }).toEqual({
          name,
          status: 200,
          error: undefined,
        });
        await c.verify(res, who ?? SETUP);
      }
    });
  }
});

// ------------------------------------------------------------------ EmDash's MCP endpoint × callers

const mcpCaller = (name: string) => {
  const a = MCP_ACTORS[name] as (typeof MCP_ACTORS)[string];
  return { user: actorUser(a.role, name), ...(a.scopes ? { scopes: a.scopes } : {}) };
};
const wantOf = (want: (typeof MCP_ACTORS)[string]["expect"]) =>
  want === "ok" ? "ok" : "http" in want ? { http: want.http } : { code: want.code };
const gotOf = (r: ToolResult) => (r.data ? "ok" : r.http ? { http: r.http } : { code: r.code });

describe("EmDash's MCP endpoint × callers, agents fully allowed (W-1176)", () => {
  beforeAll(() => setAgents(ALL_ON));
  for (const tool of Object.keys(TOOL_GATE)) {
    test(tool, async () => {
      const make = TOOL_CASES[tool] as (as: UserInfo) => Promise<ToolCase>;
      const actors = Object.entries(MCP_ACTORS);
      const refused = actors.filter(([, a]) => a.expect !== "ok");
      const c = await make(SETUP);
      const before = await snapshot(MCP_BOOKKEEPING);
      for (const [name, a] of refused) {
        const got = gotOf(await viaMcp(tool, c.input, mcpCaller(name)));
        expect({ name, got }).toEqual({ name, got: wantOf(a.expect) });
      }
      expect(changedTables(before, await snapshot(MCP_BOOKKEEPING))).toEqual([]);
      for (const [name] of actors.filter(([, a]) => a.expect === "ok")) {
        const caller = mcpCaller(name);
        const mine = await make(caller.user ?? SETUP);
        const r = await viaMcp(tool, mine.input, caller);
        expect({ name, error: r.code ?? r.http, message: r.message }).toEqual({
          name,
          error: undefined,
          message: undefined,
        });
        await mine.verify(r.data as Json, caller.user ?? SETUP);
      }
    });
  }
});

// ------------------------------------------------------------------ agent settings × tools

const COMBOS: AgentSettings[] = [false, true].flatMap((mcpEnabled) =>
  [false, true].flatMap((publishPages) =>
    [false, true].map((publishStyles) => ({ mcpEnabled, publishPages, publishStyles })),
  ),
);
const label = (s: AgentSettings) =>
  `access ${s.mcpEnabled ? "on" : "off"}, publish pages ${s.publishPages ? "on" : "off"}, publish styles ${s.publishStyles ? "on" : "off"}`;

describe("an editor's agent through EmDash's MCP endpoint × agent settings (D-055, W-1176)", () => {
  for (const settings of COMBOS) {
    test(label(settings), async () => {
      const agent = { user: user("editor"), scopes: ["mcp:tools:emvb"] };
      await setAgents(ALL_ON);
      const cases = new Map<string, ToolCase>();
      for (const tool of Object.keys(TOOL_GATE))
        cases.set(
          tool,
          await (TOOL_CASES[tool] as (as: UserInfo) => Promise<ToolCase>)(agent.user),
        );
      await setAgents(settings);
      const tools = Object.entries(TOOL_GATE);
      const refused = tools.filter(([, gate]) => toolOutcome(gate, settings) !== "ok");
      const before = await snapshot(MCP_BOOKKEEPING);
      for (const [tool, gate] of refused) {
        const r = await viaMcp(tool, cases.get(tool)?.input, agent);
        expect({ tool, got: gotOf(r) }).toEqual({ tool, got: toolOutcome(gate, settings) });
      }
      expect(changedTables(before, await snapshot(MCP_BOOKKEEPING))).toEqual([]);
      const done: [string, Json][] = [];
      for (const [tool] of tools.filter(([, gate]) => toolOutcome(gate, settings) === "ok")) {
        const r = await viaMcp(tool, cases.get(tool)?.input, agent);
        expect({ tool, error: r.code, message: r.message }).toEqual({
          tool,
          error: undefined,
          message: undefined,
        });
        done.push([tool, r.data as Json]);
      }
      await setAgents(ALL_ON);
      for (const [tool, out] of done) await cases.get(tool)?.verify(out, agent.user);
    });
  }
});

// ------------------------------------------------------------------ one person's things

describe("one person's requests, proposals and undo history (S-01, S-09, W-1176)", () => {
  beforeAll(() => setAgents(ALL_ON));
  const agentOf = (u: UserInfo) => ({ user: u, scopes: ["mcp:tools:emvb"] });

  /** Runs `attempt` as the other person; returns what they got, checking a refusal changed nothing. */
  async function as(
    who: UserInfo,
    attempt: (u: UserInfo) => Promise<{ got: Owned; ignore?: Ignore }>,
  ): Promise<Owned> {
    const before = await snapshot(MCP_BOOKKEEPING);
    const { got } = await attempt(who);
    if (typeof got === "object")
      expect(changedTables(before, await snapshot(MCP_BOOKKEEPING))).toEqual([]);
    return got;
  }

  const ATTEMPTS: Record<
    string,
    (owner: UserInfo) => Promise<(u: UserInfo) => Promise<{ got: Owned }>>
  > = {
    "requests/cancel": async (owner) => {
      const { requestId } = await requestAs(owner);
      return async (u) => {
        const res = await http("requests/cancel", { user: u, body: { id: requestId } });
        return {
          got:
            res.status === 200 ? "ok" : { code: String((res.body?.["error"] as Json)?.["code"]) },
        };
      };
    },
    requests: async (owner) => {
      const { pageId, requestId } = await requestAs(owner);
      return async (u) => {
        const res = await http("requests", { user: u, body: target(pageId) });
        expect(res.status).toBe(200);
        const ids = (dataOf(res)["items"] as { id: string }[]).map((i) => i.id);
        return { got: ids.includes(requestId) ? "ok" : "hidden" };
      };
    },
    "mcp get_requests": async (owner) => {
      const { requestId } = await requestAs(owner);
      return async (u) => {
        const r = await viaMcp("get_requests", {}, agentOf(u));
        const ids = ((r.data?.["requests"] as { requestId: string }[]) ?? []).map(
          (x) => x.requestId,
        );
        return { got: r.data && !ids.includes(requestId) ? "hidden" : "ok" };
      };
    },
    "mcp propose_changes with someone else's requestId": async (owner) => {
      const { pageId, requestId } = await requestAs(owner);
      const o = await outline(pageId);
      return async (u) => {
        const r = await viaMcp(
          "propose_changes",
          { pageId, ...o, requestId, ops: [{ kind: "delete", id: "head0002" }] },
          agentOf(u),
        );
        return { got: r.data ? "ok" : { code: String(r.code) } };
      };
    },
    "mcp withdraw_proposal": async (owner) => {
      const { proposalId } = await proposeAs(owner);
      return async (u) => {
        const r = await viaMcp("withdraw_proposal", { proposalId }, agentOf(u));
        return { got: r.data ? "ok" : { code: String(r.code) } };
      };
    },
    "editor/undo/read": async (owner) => {
      const pageId = await newPage();
      const body = { target: target(pageId), revision: (await layoutOf(pageId)).rev };
      await http("editor/undo/write", { user: owner, body: { ...body, checkpoint: "owner's" } });
      return async (u) => {
        const res = await http("editor/undo/read", { user: u, body });
        expect(res.status).toBe(200);
        return { got: dataOf(res)["checkpoint"] === "owner's" ? "ok" : "hidden" };
      };
    },
  };

  for (const [thing, expected] of Object.entries(OWNED)) {
    test(thing, async () => {
      const attempt = ATTEMPTS[thing];
      if (!attempt) throw new Error(`No attempt for ${thing}`);
      for (const [who, role] of [
        ["another editor", "editor"],
        ["admin", "admin"],
      ] as const) {
        const owner = user("editor");
        const run = await attempt(owner);
        // The owner's own access works, so a refusal below is about ownership.
        if (
          thing !== "requests/cancel" &&
          thing !== "mcp withdraw_proposal" &&
          !thing.includes("requestId")
        )
          expect({ who: "owner", got: await run(owner).then((x) => x.got) }).toEqual({
            who: "owner",
            got: "ok",
          });
        expect({ who, got: await as(user(role), run) }).toEqual({ who, got: expected[who] });
      }
    });
  }
});

// ------------------------------------------------------------------ content saves and publishes

const COLLECTION = {
  emvb_pages: PAGES_COLLECTION,
  emvb_theme_parts: THEME_PARTS_COLLECTION,
  listed: "pages",
  unlisted: "posts",
};
const FIELD = {
  emvb_pages: "layout",
  emvb_theme_parts: "layout",
  listed: "canvas",
  unlisted: "canvas",
};

async function entry(kind: SaveCase["collection"]) {
  const made = (await t.runtime.handleContentCreate(COLLECTION[kind], {
    data: { title: `Entry ${next()}`, [FIELD[kind]]: s1Page() },
    actor: { id: SETUP.id, role: ROLE.editor },
  })) as { success: boolean; data?: { item: { id: string } }; error?: unknown };
  if (!made.success) throw new Error(`setup entry: ${JSON.stringify(made.error)}`);
  return made.data?.item.id as string;
}
const stored = async (kind: SaveCase["collection"], id: string) =>
  JSON.stringify(
    ((await t.runtime.handleContentGet(COLLECTION[kind], id)) as { data?: { item: unknown } }).data
      ?.item,
  );

describe("content saves through EmDash × roles and co-editors (D-020, D-061, S-04, S-08, W-1176)", () => {
  for (const row of SAVES) {
    const by = `${row.role}${row.editedBy ? ` with ${row.editedBy.join(", ")} in the room` : ""}`;
    test(`${row.collection}: ${by} changes the ${row.changes} → ${row.expect}`, async () => {
      const kind = row.collection;
      const id = await entry(kind);
      const actor = user(row.role);
      const data =
        row.changes === "layout"
          ? { [FIELD[kind]]: twoHeadings() }
          : { title: `Renamed ${next()}`, [FIELD[kind]]: s1Page() };
      const before = await snapshot();
      const result = (await t.runtime.handleContentUpdate(COLLECTION[kind], id, {
        data,
        actor: { id: actor.id, role: actor.role },
        ...(row.editedBy
          ? { editedBy: [actor.id, ...row.editedBy.map((tag) => `pm-${tag}`)] }
          : {}),
      } as never)) as { success: boolean; error?: { code: string } };
      if (row.expect === "rejected") {
        expect(result).toMatchObject({ success: false, error: { code: "SAVE_REJECTED" } });
        expect(changedTables(before, await snapshot())).toEqual([]);
      } else {
        expect(result).toMatchObject({ success: true });
        const after = await stored(kind, id);
        if (row.changes === "layout") expect(after).toContain("head0002");
        else expect(after).toContain(String(data["title"]));
      }
    });
  }
});

describe("publishing an EmVB layout through EmDash × agent settings (D-055, W-1176)", () => {
  for (const row of PUBLISHES) {
    test(`${row.collection} via ${row.via}${row.knownDeviation ? ` (known deviation ${row.knownDeviation})` : ""}`, async () => {
      for (const settings of COMBOS) {
        await setAgents(settings);
        const id = await entry(row.collection);
        const allowed =
          row.allowedWhen === "always" || (settings.mcpEnabled && settings.publishPages);
        const before = await snapshot();
        const result = (await (
          t.runtime as unknown as {
            handleContentPublish(
              c: string,
              id: string,
              o: Json,
            ): Promise<{ success: boolean; error?: { code: string } }>;
          }
        ).handleContentPublish(COLLECTION[row.collection], id, {
          ...(row.via === "mcp" ? { origin: { source: "mcp" } } : {}),
          actor: {
            id: SETUP.id,
            role: ROLE.editor,
            ...(row.via === "mcp" ? { source: "mcp" } : {}),
          },
        })) as { success: boolean; error?: { code: string } };
        expect({ settings: label(settings), success: result.success }).toEqual({
          settings: label(settings),
          success: allowed,
        });
        if (!allowed) expect(changedTables(before, await snapshot())).toEqual([]);
      }
      await setAgents(ALL_ON);
    });
  }
});

describe("layout writes through EmDash's own MCP content tools × agent settings (W-1176)", () => {
  for (const row of MCP_SAVES) {
    test(`${row.collection}${row.knownDeviation ? ` (known deviation ${row.knownDeviation})` : ""}`, async () => {
      for (const settings of COMBOS) {
        await setAgents(settings);
        const id = await entry(row.collection);
        const allowed = row.allowedWhen === "always" || settings.mcpEnabled;
        const before = await snapshot();
        const result = (await t.runtime.handleContentUpdate(COLLECTION[row.collection], id, {
          data: { [FIELD[row.collection]]: twoHeadings() },
          actor: { id: SETUP.id, role: ROLE.editor, source: "mcp" },
          origin: { source: "mcp" },
        } as never)) as { success: boolean };
        expect({ settings: label(settings), success: result.success }).toEqual({
          settings: label(settings),
          success: allowed,
        });
        if (!allowed) expect(changedTables(before, await snapshot())).toEqual([]);
      }
      await setAgents(ALL_ON);
    });
  }
});

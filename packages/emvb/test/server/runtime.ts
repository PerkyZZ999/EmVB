import { SchemaRegistry } from "emdash";
import { createDialect } from "emdash/db/sqlite";
// EmDash 1.0 moved the test runtime under `emdash/internal/` (upgrade guide). `@emdash-cms/plugin-test`
// is the public harness but is workerd-backed for sandboxed plugins; EmVB is a native plugin and needs
// the in-process runtime that package is built on.
import {
  EmDashRuntime,
  dispatchPluginApiRequest,
  type UserInfo,
} from "emdash/internal/plugin-test-runtime";
import { PAGES_COLLECTION, PLUGIN_ID } from "../../src/constants.ts";
import { createPlugin } from "../../src/server/plugin.ts";

export const ROLES = {
  subscriber: 10,
  contributor: 20,
  author: 30,
  editor: 40,
  admin: 50,
} as const;

export const userWithRole = (role: number): UserInfo => ({
  id: `user-${role}`,
  email: `role${role}@example.test`,
  name: `Role ${role}`,
  role,
  createdAt: "2026-09-26T00:00:00.000Z",
});

type Dialect = ReturnType<typeof createDialect>;
type Driver = ReturnType<Dialect["createDriver"]>;

/** Kysely's classes keep private fields: methods must run on the real object, not a proxy. */
const bound = <T extends object>(target: T, key: PropertyKey) => {
  const value = Reflect.get(target, key) as unknown;
  return typeof value === "function" ? value.bind(target) : value;
};

/** W-1169: a database fault: for a query's SQL, the error it fails with, or null to run it. */
export type QueryFault = (sql: string) => Error | null;

/**
 * WeakMap tracking which SQLite tables received non-SELECT queries on a runtime's `db`, so
 * `callers.ts` `snapshot()` only re-queries tables that could have changed (expanded transitively
 * via sqlite_master triggers and CASCADE foreign keys). Any DDL or unrecognized SQL marks `"*"`.
 */
export const DB_DIRTY_TABLES = new WeakMap<object, Set<string>>();

function recordSqlWrite(dirty: Set<string>, sql: string): void {
  const trimmed = sql.trimStart();
  if (/^select\b/i.test(trimmed)) return;
  const table = trimmed.match(
    /^(?:insert(?:\s+or\s+\w+)?\s+into|replace\s+into|update(?:\s+or\s+\w+)?|delete\s+from)\s+["`]?(\w+)["`]?\b/i,
  )?.[1];
  if (table) dirty.add(table);
  else dirty.add("*");
}

/**
 * W-1169: makes database writes fail as SQLite does, with `code` (`SQLITE_BUSY`, `SQLITE_READONLY`,
 * `SQLITE_FULL`, `SQLITE_IOERR`…): only writes to `table` when given, and only after `skip` of them
 * went through, so a request that writes several times stops half way (a partial write).
 */
export function writeFault({
  code,
  table,
  skip = 0,
}: {
  code: string;
  table?: string;
  skip?: number;
}): QueryFault {
  let seen = 0;
  return (sql) => {
    if (!/^\s*(insert|update|delete|replace)\b/i.test(sql)) return null;
    if (table && !sql.includes(`"${table}"`)) return null;
    if (seen++ < skip) return null;
    return Object.assign(new Error(`${code}: injected fault`), { code });
  };
}

/** W-1169: makes reads of `table` fail with `code`, as a locked or damaged database does. */
export const readFault =
  ({ code, table }: { code: string; table: string }): QueryFault =>
  (sql) =>
    /^\s*select\b/i.test(sql) && sql.includes(`"${table}"`)
      ? Object.assign(new Error(`${code}: injected fault`), { code })
      : null;

/**
 * The dialect, with `before()` awaited ahead of every connection its driver hands out: each query
 * outside a transaction, and each transaction once. Kysely holds SQLite's one connection under a
 * lock taken before the driver is asked; this driver takes that lock itself, after `before()`, so
 * a gate can run another request's queries first without deadlocking.
 */
function gated(
  dialect: Dialect,
  before: () => Promise<void> | undefined,
  fault: () => QueryFault | null,
  onQuery?: (sql: string) => void,
): Dialect {
  // One holder at a time; holders release in the order they acquired.
  let held: Promise<void> = Promise.resolve();
  const releases: (() => void)[] = [];
  const faulted = new WeakSet<object>();
  const wrapDriver = (driver: Driver): Driver =>
    new Proxy(driver, {
      get: (target, key) => {
        if (key === "acquireConnection")
          return async () => {
            await before();
            const previous = held;
            held = new Promise((resolve) => releases.push(resolve));
            await previous;
            const connection = await target.acquireConnection();
            // Patched in place, once: Kysely wraps this same method on the connection it gets.
            if (!faulted.has(connection)) {
              faulted.add(connection);
              const run = connection.executeQuery.bind(connection);
              connection.executeQuery = (query) => {
                const error = fault()?.(query.sql);
                if (error) return Promise.reject(error);
                onQuery?.(query.sql);
                return run(query);
              };
            }
            return connection;
          };
        if (key === "releaseConnection")
          return async (connection: Parameters<Driver["releaseConnection"]>[0]) => {
            await target.releaseConnection(connection);
            releases.shift()?.();
          };
        return bound(target, key);
      },
    });
  return new Proxy(dialect, {
    get: (target, key) => {
      if (key === "createDriver") return () => wrapDriver(target.createDriver());
      if (key === "createAdapter")
        return () =>
          new Proxy(target.createAdapter(), {
            get: (adapter, k) => (k === "supportsMultipleConnections" ? true : bound(adapter, k)),
          });
      return bound(target, key);
    },
  });
}

/** The pages collection "Set up EmVB" creates. */
async function createPagesCollection(schema: SchemaRegistry) {
  await schema.createCollection({
    slug: PAGES_COLLECTION,
    label: "Visual pages",
    hidden: true,
    supports: ["drafts", "revisions"],
  });
  await schema.createField(PAGES_COLLECTION, { slug: "title", label: "Title", type: "string" });
  await schema.createField(PAGES_COLLECTION, { slug: "layout", label: "Layout", type: "json" });
}

/** A real EmDash runtime on in-memory SQLite with EmVB installed and the pages collection created. */
export async function createTestRuntime({
  setUp = true,
  canvasCollections,
  now,
}: {
  setUp?: boolean;
  canvasCollections?: string[];
  /** W-1165: the clock EmDash's scheduler publishes by. */
  now?: () => Date;
} = {}) {
  // W-1168: races let `fc.scheduler` decide which pending database query runs next.
  let gate: (() => Promise<void>) | null = null;
  let fault: QueryFault | null = null;
  const dirty = new Set<string>(["*"]);
  const runtime = await EmDashRuntime.create({
    // The runtime caches its database per entrypoint, so each test runtime gets its own.
    config: {
      database: { entrypoint: `emvb-test-${crypto.randomUUID()}`, config: {}, type: "sqlite" },
    },
    plugins: [createPlugin(canvasCollections ? { canvasCollections } : {})],
    createDialect: () =>
      gated(
        createDialect({ url: ":memory:" }),
        () => gate?.(),
        () => fault,
        (sql) => recordSqlWrite(dirty, sql),
      ),
    createStorage: null,
    sandboxEnabled: false,
    sandboxedPluginEntries: [],
    createSandboxRunner: null,
    // S-05 (W-995): the site URL from configuration; EmVB never builds URLs from the Host header.
    siteInfo: { url: "http://site.test" },
    ...(now ? { now } : {}),
  } as unknown as Parameters<typeof EmDashRuntime.create>[0]);
  DB_DIRTY_TABLES.set(runtime.db as object, dirty);
  const schema = new SchemaRegistry(runtime.db);
  // W-497: `setUp: false` is a site before "Set up EmVB" (no pages collection).
  if (setUp) await createPagesCollection(schema);

  const route = async (
    path: string,
    init: { user?: UserInfo; body?: unknown; csrf?: boolean } = {},
  ) => {
    const request = new Request(`http://localhost/_emdash/api/plugins/${PLUGIN_ID}/${path}`, {
      method: init.body === undefined ? "GET" : "POST",
      headers: {
        ...(init.body === undefined ? {} : { "content-type": "application/json" }),
        // The admin client sends this on every private request (CSRF guard).
        ...(init.csrf === false ? {} : { "X-EmDash-Request": "1" }),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    const response = await dispatchPluginApiRequest({
      runtime,
      pluginId: PLUGIN_ID,
      path: `/${path}`,
      request,
      user: init.user ?? null,
    });
    return { status: response.status, body: (await response.json()) as Record<string, unknown> };
  };

  const savePage = (data: Record<string, unknown>, role: number | undefined = ROLES.editor) =>
    runtime.handleContentCreate(PAGES_COLLECTION, {
      data,
      ...(role === undefined ? {} : { actor: { id: `user-${role}`, role } }),
    });

  /** Calls an EmVB MCP tool as EmDash's /_emdash/api/mcp does after its scope and role checks. */
  const mcp = async (
    tool: string,
    input: unknown,
    user: UserInfo = userWithRole(ROLES.editor),
    token = "ec_pat_test",
  ) => {
    const request = new Request("http://localhost/_emdash/api/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    });
    const run = runtime as unknown as {
      handlePluginMcpTool(
        pluginId: string,
        name: string,
        route: string,
        input: unknown,
        userId: string,
        request: Request,
        user: UserInfo,
      ): Promise<{
        success: boolean;
        data?: unknown;
        error?: { code: string; message: string };
        status?: number;
      }>;
    };
    return run.handlePluginMcpTool(PLUGIN_ID, tool, `mcp/${tool}`, input, user.id, request, user);
  };

  /** Sets the admin's agent settings (D-055) through the admin-only route. */
  let settingsRevision: string | null = null;
  const agentSettings = async (
    settings: Partial<{ mcpEnabled: boolean; publishPages: boolean; publishStyles: boolean }> = {},
  ) => {
    const saved = await route("agents/save", {
      user: userWithRole(ROLES.admin),
      body: {
        settings: { mcpEnabled: true, publishPages: false, publishStyles: false, ...settings },
        revision: settingsRevision,
      },
    });
    if (saved.status !== 200) throw new Error(JSON.stringify(saved.body));
    settingsRevision = (saved.body["data"] as { revision: string }).revision;
  };

  /** W-898: a host `pages` collection whose `canvas` field uses the emvb:canvas widget. */
  const createHostPages = async () => {
    await schema.createCollection({ slug: "pages", label: "Pages", supports: ["drafts"] });
    await schema.createField("pages", { slug: "title", label: "Title", type: "string" });
    await schema.createField("pages", {
      slug: "canvas",
      label: "Design",
      type: "json",
      widget: "emvb:canvas",
    });
    await schema.createField("pages", { slug: "notes", label: "Notes", type: "json" });
  };

  return {
    runtime,
    route,
    savePage,
    createHostPages,
    mcp,
    agentSettings,
    /** Every database connection hand-out first awaits `next` (null: none). */
    gateQueries: (next: (() => Promise<void>) | null) => {
      gate = next;
    },
    /** W-1169: from now on, database queries fail as `next` says (null: none fail). */
    failQueries: (next: QueryFault | null) => {
      fault = next;
    },
    dispose: () => runtime.shutdown(),
  };
}

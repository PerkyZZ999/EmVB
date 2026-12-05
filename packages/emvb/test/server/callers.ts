import { dispatchPluginApiRequest, type UserInfo } from "emdash/internal/plugin-test-runtime";
import { PLUGIN_ID } from "../../src/constants.ts";
import type { createTestRuntime } from "./runtime.ts";

/**
 * How tests call a test runtime the way the site does (W-1176, W-1165): EmVB's plugin routes
 * through EmDash's route policy, EmVB's MCP tools as EmDash runs them after its own checks, and
 * the whole database as a snapshot, to prove a refused call changed nothing.
 */

export type Json = Record<string, unknown>;
export type Res = { status: number; body: Json | null; headers: Headers };
type Runtime = Awaited<ReturnType<typeof createTestRuntime>>["runtime"];

let n = 0;
/** A fresh number per call: unique names and API tokens (rate limits count per token). */
export const next = () => ++n;

export const dataOf = (res: Res) => (res.body?.["data"] ?? {}) as Json;

export type Snapshot = Map<string, string[]>;
export type Ignore = (table: string, row: Json) => boolean;

export const changedTables = (a: Snapshot, b: Snapshot) =>
  [...a.keys()].filter((k) => JSON.stringify(a.get(k)) !== JSON.stringify(b.get(k)));

/**
 * EmDash's MCP endpoint audits every tool call and EmVB counts it against the caller's rate limit
 * and notes the tool list was served (W-932). That bookkeeping is the only write a refused agent
 * call may leave; refused plugin-route calls may leave none.
 */
export const MCP_BOOKKEEPING: Ignore = (table, row) =>
  table === "audit_logs" ||
  (table === "options" && /ratelimit:|mcp:served/.test(String(row["name"] ?? "")));

export type ToolCall = { success: boolean; data?: Json; error?: { code: string; message: string } };

/** `runtime` is a getter so a file can build the callers before its runtime exists. */
export function callers(runtime: () => Runtime) {
  async function http(
    path: string,
    o: {
      user?: UserInfo | null;
      body?: unknown;
      csrf?: boolean;
      scopes?: string[];
      query?: string;
    },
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
      runtime: runtime(),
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

  /** An EmVB tool called in-process the way EmDash does after its scope and role checks. */
  async function tool(name: string, input: unknown, as: UserInfo): Promise<ToolCall> {
    const request = new Request(`http://localhost/_emdash/api/plugins/${PLUGIN_ID}/mcp/${name}`, {
      method: "POST",
      // A fresh token per call keeps a long run under the per-token rate limits.
      headers: { authorization: `Bearer ec_pat_call${next()}` },
    });
    const run = runtime() as unknown as {
      handlePluginMcpTool(...a: unknown[]): Promise<ToolCall>;
    };
    return run.handlePluginMcpTool(PLUGIN_ID, name, `mcp/${name}`, input, as.id, request, as);
  }

  /** `tool` for setting cases up: throws unless it succeeds. */
  async function direct(name: string, input: unknown, as: UserInfo): Promise<Json> {
    const result = await tool(name, input, as);
    if (!result.success) throw new Error(`setup ${name}: ${JSON.stringify(result.error)}`);
    return result.data as Json;
  }

  let tables: string[] | undefined;
  /** Every row of every table, as sorted JSON per table. */
  async function snapshot(ignore?: Ignore): Promise<Snapshot> {
    const db = runtime().db as unknown as {
      selectFrom(t: string): { selectAll(): { execute(): Promise<Json[]> } };
      introspection: { getTables(): Promise<{ name: string }[]> };
    };
    tables ??= (await db.introspection.getTables()).map((table) => table.name);
    const snap: Snapshot = new Map();
    for (const name of tables) {
      // oxlint-disable-next-line no-await-in-loop -- one table at a time on one connection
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

  return { http, tool, direct, snapshot };
}

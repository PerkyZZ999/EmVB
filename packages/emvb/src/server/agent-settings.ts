import { trustedOrigin } from "./site-origin.ts";
import {
  PluginRouteError,
  type ContentDeleteEvent,
  type ContentPolicyDecision,
  type ContentPolicyEvent,
  type PluginContext,
  type PluginRoute,
} from "emdash";
import { z } from "zod";
import { PAGES_COLLECTION, THEME_PARTS_COLLECTION } from "../constants.ts";
import { canvasFieldSlugs } from "./hooks.ts";
import { StoredRevision } from "./design-routes.ts";
import { AGENT_SETTINGS_KEY, AgentSettings, readAgentSettings } from "../mcp/settings.ts";
import { TOOLS } from "../mcp/tools.ts";
import { servedCurrent, toolListFingerprint } from "./tools-served.ts";

type LogQuery = {
  query(o: {
    where?: Record<string, unknown>;
    orderBy: Record<string, "asc" | "desc">;
    limit: number;
  }): Promise<{
    items: { id: string; data: unknown }[];
  }>;
  put(id: string, data: unknown): Promise<void>;
  deleteMany?(ids: string[]): Promise<number>;
};

/** Agent activity is kept this many days (W-522). */
const AGENT_LOG_DAYS = 90;

/**
 * Adds one agent activity entry and drops up to 100 entries older than AGENT_LOG_DAYS. The log
 * had no limit, so a busy agent token (60 changes a minute) grew it without end (W-522).
 */
export async function appendAgentLog(
  store: LogQuery,
  entry: Record<string, unknown>,
  now: Date = new Date(),
): Promise<void> {
  const at = now.toISOString();
  await store.put(`${at}-${crypto.randomUUID().slice(0, 8)}`, { ...entry, at });
  if (!store.deleteMany) return;
  const cutoff = new Date(now.getTime() - AGENT_LOG_DAYS * 86_400_000).toISOString();
  const old = await store.query({
    where: { at: { lt: cutoff } },
    orderBy: { at: "asc" },
    limit: 100,
  });
  const ids = old.items.map((item) => item.id);
  if (ids.length > 0) await store.deleteMany(ids);
}

export const agentLog = (ctx: PluginContext) => ctx.storage["agentlog"] as unknown as LogQuery;

const MCP_PATH = "/_emdash/api/mcp";

/** EmDash's MCP endpoint on the configured site origin, or its path when none is set. */
export function endpointFor(siteUrl: unknown): string {
  const origin = trustedOrigin(siteUrl);
  return origin ? new URL(MCP_PATH, origin).toString() : MCP_PATH;
}

/** Agents tab: the settings, the MCP endpoint and the last 50 agent changes. Admins only. */
export const agentsRoute: PluginRoute = {
  permission: "plugins:manage",
  handler: async (ctx) => {
    const { settings, revision } = await readAgentSettings(ctx);
    const log = await agentLog(ctx).query({ orderBy: { at: "desc" }, limit: 50 });
    return {
      settings,
      revision,
      // S-05 (W-995): from the configured site URL, not the request's Host; the path alone when
      // none is set, and the admin page resolves it against its own address.
      endpoint: endpointFor(ctx.site?.url),
      // W-932: EmDash has run one of this version's EmVB tools, so it approved this tool list.
      toolsServed: await servedCurrent(ctx.kv as never, toolListFingerprint(TOOLS)),
      activity: log.items.map((item) => Object.assign({ id: item.id }, item.data as object)),
    };
  },
};

const PageAgentsInput = z.object({ pageId: z.string().min(1).max(128) });

/**
 * W-460: the page's versions an agent saved, for the Timeline's Agent badge and filter. Editors
 * can read this (it carries no settings); the full activity list stays admin-only.
 */
export const pageAgentVersionsRoute: PluginRoute<z.infer<typeof PageAgentsInput>> = {
  permission: "content:edit_any",
  input: PageAgentsInput,
  handler: async (ctx) => {
    const log = await agentLog(ctx).query({
      where: { pageId: ctx.input.pageId },
      orderBy: { at: "desc" },
      limit: 100,
    });
    const versions = log.items
      .map(
        (item) => item.data as { revisionId?: string; tool: string; summary: string; at: string },
      )
      .filter((entry) => entry.revisionId)
      .map((entry) => ({
        revisionId: entry.revisionId as string,
        tool: entry.tool,
        summary: entry.summary,
        at: entry.at,
      }));
    return { versions };
  },
};

const SaveInput = z.object({ settings: AgentSettings, revision: StoredRevision });

/** Saves the agent settings (compare-and-set). Admins only; no MCP tool can reach this. */
export const agentsSaveRoute: PluginRoute<z.infer<typeof SaveInput>> = {
  permission: "plugins:manage",
  input: SaveInput,
  handler: async (ctx) => {
    const write = await ctx.kv.compareAndSet(
      AGENT_SETTINGS_KEY,
      ctx.input.revision,
      ctx.input.settings,
    );
    if (!write.applied) {
      throw PluginRouteError.conflict("The agent settings changed somewhere else.");
    }
    const s = ctx.input.settings;
    await appendAgentLog(agentLog(ctx), {
      target: "settings",
      tool: "settings",
      userId: ctx.user?.id ?? null,
      summary: `Agent settings: access ${s.mcpEnabled ? "on" : "off"}, publish pages ${s.publishPages ? "on" : "off"}, publish styles ${s.publishStyles ? "on" : "off"}`,
    });
    return { revision: write.revision };
  },
};

const OWNED = new Set([PAGES_COLLECTION, THEME_PARTS_COLLECTION]);

/**
 * D-055: refuse publishing EmVB content through EmDash's own MCP tools (e.g. `content_publish`)
 * unless the admin let agents publish pages. Our `publish_page` tool publishes with a plugin
 * origin after its own settings check. W-1175: unpublishing (`content:beforeUnpublish`) follows
 * the same rule.
 */
export async function beforePublish(
  event: ContentPolicyEvent,
  ctx: PluginContext,
  action: "publish" | "unpublish" = "publish",
): Promise<ContentPolicyDecision> {
  const source = event.origin.source === "mcp" || event.actor?.source === "mcp";
  if (!source) return undefined;
  // W-899: a host entry falls under the EmVB rule only while it holds an EmVB layout. S17-03:
  // listed in `canvasCollections` or not, as the save check does since S-08.
  if (!OWNED.has(event.collection) && !(await holdsCanvasLayout(event, ctx))) return undefined;
  if (await agentsMayPublish(ctx)) return undefined;
  return {
    cancel: true,
    reason: `Agents may not ${action} EmVB pages on this site. An admin can allow it in Pages VisualBuilder → AI agents.`,
  };
}

async function agentsMayPublish(ctx: PluginContext): Promise<boolean> {
  const { settings } = await readAgentSettings(ctx);
  return settings.mcpEnabled && settings.publishPages;
}

/**
 * W-1175: an agent's delete (`content_delete`) of an EmVB page, theme part or entry holding an
 * EmVB layout needs what publishing needs. EmDash 1.4–1.7 send this hook only `{ id, collection,
 * permanent }`, no actor or origin, so it can't tell an agent from a person and lets every delete
 * through; it refuses an agent's delete once EmDash passes the actor, as on its other hooks.
 */
export async function beforeDelete(
  event: ContentDeleteEvent & { actor?: { source?: string }; origin?: { source?: string } },
  ctx: PluginContext,
): Promise<boolean> {
  if (event.actor?.source !== "mcp" && event.origin?.source !== "mcp") return true;
  if (!OWNED.has(event.collection)) {
    const entry = await ctx.content?.get(event.collection, event.id);
    const slugs = entry ? await canvasFieldSlugs(ctx, event.collection) : [];
    if (!slugs.some((slug) => !isEmptyLayout(entry?.data[slug]))) return true;
  }
  if (await agentsMayPublish(ctx)) return true;
  ctx.log.warn("emvb: agent delete refused", { pageId: event.id, code: "agents" });
  return false;
}

const isEmptyLayout = (value: unknown) => value === null || value === undefined || value === "";

async function holdsCanvasLayout(event: ContentPolicyEvent, ctx: PluginContext): Promise<boolean> {
  const record = event.content;
  const data =
    record["data"] && typeof record["data"] === "object"
      ? (record["data"] as Record<string, unknown>)
      : record;
  const slugs = await canvasFieldSlugs(ctx, event.collection);
  return slugs.some((slug) => !isEmptyLayout(data[slug]));
}

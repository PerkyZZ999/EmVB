import { z } from "zod";
import type { ToolDef } from "../mcp/tools.ts";

/**
 * W-932: EmDash approves a plugin's MCP tools as a snapshot of the tool list and hides them again
 * when the list changes (an EmVB update), without saying so to the plugin. EmVB notes which tool
 * list EmDash last actually served, so the AI agents page can tell "working on this version" from
 * "approved, but maybe for an older list".
 */

const KEY = "mcp:served";
type Kv = {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<void>;
};

/** The route and permission `mcpRoutes` gives every tool; EmDash's consent covers both. */
export const toolRoute = (name: string) => `mcp/${name}`;
export const TOOL_PERMISSION = "content:edit_any";

/**
 * FNV-1a over what EmDash's consent snapshot covers (`serializePluginMcpConsent`): name,
 * description, route, permission, destructive flag and the input and output JSON schemas
 * (W-1130).
 */
export function toolListFingerprint(tools: readonly ToolDef[]): string {
  let hash = 0x811c9dc5;
  const text = JSON.stringify(
    tools.map((t) => [
      t.name,
      t.description,
      toolRoute(t.name),
      TOOL_PERMISSION,
      t.destructive,
      z.toJSONSchema(t.input, { target: "draft-7" }),
      z.toJSONSchema(t.output, { target: "draft-7" }),
    ]),
  );
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `${tools.length}-${hash.toString(16)}`;
}

/** Called when EmDash's own MCP endpoint ran an EmVB tool; writes only when the list changed. */
export async function noteServed(kv: Kv, fingerprint: string): Promise<void> {
  if ((await kv.get<string>(KEY)) !== fingerprint) await kv.set(KEY, fingerprint);
}

export async function servedCurrent(kv: Kv, fingerprint: string): Promise<boolean> {
  return (await kv.get<string>(KEY)) === fingerprint;
}

/** EmDash's MCP endpoint, as opposed to calling the plugin route `mcp/<tool>` directly. */
export const viaEmDashMcp = (request: Request): boolean => {
  try {
    return new URL(request.url).pathname === "/_emdash/api/mcp";
  } catch {
    return false;
  }
};

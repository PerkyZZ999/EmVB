import type { PluginContext } from "emdash";
import { z } from "zod";

/** Site-owner settings for AI agents (plan § 4, D-055). Only admins change them; no tool does. */
export const AgentSettings = z.object({
  /** Master switch "Let AI agents edit EmVB pages" (off by default). */
  mcpEnabled: z.boolean(),
  /** Agents may publish pages (`publish_page`). */
  publishPages: z.boolean(),
  /** Agents may publish the site styles (`publish_site_styles`). */
  publishStyles: z.boolean(),
});
export type AgentSettings = z.infer<typeof AgentSettings>;

const DEFAULT_AGENT_SETTINGS: AgentSettings = {
  mcpEnabled: false,
  publishPages: false,
  publishStyles: false,
};

/** Plugin KV key of the agent settings (plan § 4, D-055). */
export const AGENT_SETTINGS_KEY = "agent-settings";

/** The agent settings and their revision. Missing or damaged settings read as the safe defaults. */
export async function readAgentSettings(
  ctx: Pick<PluginContext, "kv">,
): Promise<{ settings: AgentSettings; revision: string | null }> {
  const stored = await ctx.kv.getVersioned<unknown>(AGENT_SETTINGS_KEY);
  if (!stored) return { settings: DEFAULT_AGENT_SETTINGS, revision: null };
  const parsed = AgentSettings.safeParse(stored.value);
  return {
    settings: parsed.success ? parsed.data : DEFAULT_AGENT_SETTINGS,
    revision: stored.revision,
  };
}

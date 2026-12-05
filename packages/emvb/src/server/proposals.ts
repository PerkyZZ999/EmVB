import { PluginRouteError, type PluginRoute, type RouteContext } from "emdash";
import { z } from "zod";
import { DESIGN_DRAFT_KEY, DESIGN_KEY } from "../constants.ts";
import { MAX_PENDING_PER_PAGE, MAX_PROPOSAL_OPS, MAX_PROPOSALS } from "../core/limits.ts";
import {
  applyProposal,
  ProposalTarget,
  readProposal,
  type Proposal,
  type ProposalBase,
  type ProposalRecord,
  type ProposalRefusal,
} from "../core/proposals.ts";
import { isRecord } from "../core/record.ts";
import type { ProposalsPort } from "../mcp/ports.ts";
import { queued } from "../mcp/queue.ts";
import { agentLog, appendAgentLog } from "./agent-settings.ts";
import { readDesign } from "./design-routes.ts";
import { isEmvbTarget } from "./targets.ts";

const COLLECTION = "emvb_proposals";
const ID = /^[0-9a-f]{16}$/;
type ProposalStore = {
  get(id: string): Promise<unknown>;
  put(id: string, data: ProposalRecord): Promise<void>;
  delete(id: string): Promise<boolean>;
  query(options: { orderBy: Record<string, "asc" | "desc">; limit: number }): Promise<{
    items: { id: string; data: unknown }[];
    hasMore: boolean;
  }>;
};

export function readRecord(raw: unknown): { ok: true; record: ProposalRecord } | ProposalRefusal {
  if (
    !isRecord(raw) ||
    typeof raw.createdAt !== "string" ||
    !Number.isFinite(Date.parse(raw.createdAt))
  ) {
    return { ok: false, code: "INVALID_PROPOSAL", reason: "Damaged proposal record." };
  }
  const read = readProposal(raw.proposal);
  return read.ok
    ? {
        ok: true,
        record: {
          proposal: read.proposal,
          createdAt: raw.createdAt,
          ...(typeof raw.createdBy === "string" ? { createdBy: raw.createdBy } : {}),
        },
      }
    : read;
}

/** Same per-isolate write queue as saved sections. Content/design are read-only dependencies. */
export function proposalsPort(
  store: ProposalStore,
  readBase: (target: Proposal["target"]) => Promise<ProposalBase | null>,
): ProposalsPort {
  const all = () => store.query({ orderBy: { createdAt: "desc" }, limit: MAX_PROPOSALS });
  const get: ProposalsPort["get"] = async (id) => {
    if (!ID.test(id)) return null;
    const raw = await store.get(id);
    if (raw === undefined || raw === null) return null;
    const read = readRecord(raw);
    return read.ok ? { ...read, id } : read;
  };
  return {
    get,
    async list(target) {
      const items: { id: string; record: ProposalRecord }[] = [];
      for (const row of (await all()).items) {
        const read = readRecord(row.data);
        if (
          read.ok &&
          read.record.proposal.target.collection === target.collection &&
          read.record.proposal.target.id === target.id
        )
          items.push({ id: row.id, record: read.record });
      }
      return items;
    },
    create: (raw, createdBy) =>
      queued("proposals", async () => {
        const read = readProposal(raw);
        if (!read.ok) return read;
        const base = await readBase(read.proposal.target);
        if (!base)
          return { ok: false, code: "NOT_FOUND", reason: "No target page with a readable layout." };
        const applied = applyProposal(base, read.proposal);
        if (!applied.ok) return applied;
        const page = await all();
        const forPage = page.items.filter((row) => {
          const target =
            isRecord(row.data) && isRecord(row.data.proposal)
              ? row.data.proposal.target
              : undefined;
          return (
            isRecord(target) &&
            target.collection === read.proposal.target.collection &&
            target.id === read.proposal.target.id
          );
        }).length;
        if (forPage >= MAX_PENDING_PER_PAGE)
          return {
            ok: false,
            code: "PROPOSALS_FULL",
            reason: `This page already has ${MAX_PENDING_PER_PAGE} proposals waiting for review. Withdraw one, or wait until the person editing reviews them.`,
          };
        if (page.hasMore || page.items.length >= MAX_PROPOSALS)
          return {
            ok: false,
            code: "PROPOSALS_FULL",
            reason: `At most ${MAX_PROPOSALS} proposals are kept. Withdraw an old one and try again.`,
          };
        const latest = await readBase(read.proposal.target);
        if (!latest)
          return {
            ok: false,
            code: "NOT_FOUND",
            reason: "The target page is no longer available.",
          };
        const rechecked = applyProposal(latest, read.proposal);
        if (!rechecked.ok) return rechecked;
        const id = crypto.randomUUID().replaceAll("-", "").slice(0, 16);
        const record: ProposalRecord = {
          proposal: read.proposal,
          createdAt: new Date().toISOString(),
          ...(createdBy ? { createdBy } : {}),
        };
        await store.put(id, record);
        return { ok: true, id, record };
      }),
    withdraw: (id) => queued("proposals", async () => ID.test(id) && (await store.delete(id))),
    async base(target) {
      const found = await readBase(target);
      return found ? { revision: found.revision, designRevision: found.designRevision } : null;
    },
    async prepare(id, selected) {
      const read = await get(id);
      if (!read || !read.ok) return read;
      const base = await readBase(read.record.proposal.target);
      if (!base)
        return { ok: false, code: "NOT_FOUND", reason: "The target page is no longer available." };
      return applyProposal(base, read.record.proposal, selected);
    },
  };
}

export function proposalPortOf(ctx: RouteContext<unknown>): ProposalsPort {
  return proposalsPort(ctx.storage[COLLECTION] as unknown as ProposalStore, async (target) => {
    const found = await ctx.content?.getVersioned?.(target.collection, target.id);
    if (!found) return null;
    let layout: unknown = found.item.data["layout"];
    if (typeof layout === "string") {
      try {
        layout = JSON.parse(layout);
      } catch {
        return null;
      }
    }
    const draft = await readDesign(ctx, DESIGN_DRAFT_KEY);
    const published = await readDesign(ctx, DESIGN_KEY);
    const styles = draft.status === "empty" ? published : draft;
    return {
      revision: found["_rev"],
      layout,
      design: styles.status === "unreadable" ? null : styles.design,
      designRevision: styles.revision,
    };
  });
}

function unwrap<T extends { ok: boolean }>(result: T | null): Extract<T, { ok: true }> {
  if (!result) throw new PluginRouteError("NOT_FOUND", "No such proposal.", 404);
  if (!result.ok) {
    const refusal = result as unknown as ProposalRefusal;
    throw new PluginRouteError(
      refusal.code,
      refusal.reason,
      refusal.code === "STALE_BASE" || refusal.code === "PROPOSALS_FULL"
        ? 409
        : refusal.code === "NOT_FOUND"
          ? 404
          : 422,
    );
  }
  return result as Extract<T, { ok: true }>;
}

// Plugin-local editor transport, not a public API. Agents use the MCP tools (W-929).
export const proposalsRoute: PluginRoute<z.infer<typeof ProposalTarget>> = {
  permission: "content:edit_any",
  input: ProposalTarget,
  handler: async (ctx) => ({ items: await proposalPortOf(ctx).list(ctx.input) }),
};
const IdInput = z.strictObject({ id: z.string().regex(ID) });
export const proposalGetRoute: PluginRoute<z.infer<typeof IdInput>> = {
  permission: "content:edit_any",
  input: IdInput,
  handler: async (ctx) => unwrap(await proposalPortOf(ctx).get(ctx.input.id)),
};
const CreateInput = z.strictObject({ proposal: z.unknown() });
export const proposalCreateRoute: PluginRoute<z.infer<typeof CreateInput>> = {
  permission: "content:edit_any",
  input: CreateInput,
  handler: async (ctx) =>
    unwrap(await proposalPortOf(ctx).create(ctx.input.proposal, ctx.user?.id ?? null)),
};
const WithdrawInput = IdInput.extend({
  /** W-933: the person's review, when the editor closes a proposal it decided. */
  decision: z
    .strictObject({
      accepted: z.number().int().min(0).max(MAX_PROPOSAL_OPS),
      rejected: z.number().int().min(0).max(MAX_PROPOSAL_OPS),
    })
    .optional(),
});
export const proposalWithdrawRoute: PluginRoute<z.infer<typeof WithdrawInput>> = {
  permission: "content:edit_any",
  input: WithdrawInput,
  handler: async (ctx) => {
    const port = proposalPortOf(ctx);
    const found = await port.get(ctx.input.id);
    if (!(await port.withdraw(ctx.input.id)))
      throw new PluginRouteError("NOT_FOUND", "No such proposal.", 404);
    const decision = ctx.input.decision;
    if (decision && found?.ok) {
      await appendAgentLog(agentLog(ctx as never), {
        target: "page",
        tool: "review_proposal",
        pageId: found.record.proposal.target.id,
        proposalId: ctx.input.id,
        changes: found.record.proposal.ops.length,
        summary: `Reviewed a proposal: ${decision.accepted} accepted, ${decision.rejected} rejected`,
        userId: ctx.user?.id ?? null,
      });
    }
    return { id: ctx.input.id };
  },
};

const AcceptedInput = z.strictObject({
  target: ProposalTarget,
  accepted: z.number().int().min(1).max(MAX_PROPOSAL_OPS),
});

/**
 * W-930: after Save draft, the editor notes that the new version holds changes accepted from an
 * agent proposal. The version itself is a normal save by the person; the log entry only labels it
 * "Via agent" in the timeline. The newest revision is read here, never taken from the browser.
 */
export const proposalAcceptedRoute: PluginRoute<z.infer<typeof AcceptedInput>> = {
  permission: "content:edit_any",
  input: AcceptedInput,
  handler: async (ctx) => {
    const { target, accepted } = ctx.input;
    // W-1178: only EmVB entries carry proposals; another collection's lookup threw (a 500).
    if (!(await isEmvbTarget(ctx, target)))
      throw new PluginRouteError("NOT_FOUND", "No saved version to label.", 404);
    const content = ctx.content as unknown as {
      listRevisions?(c: string, id: string, o: { limit?: number }): Promise<{ id: string }[]>;
    };
    const [latest] = content.listRevisions
      ? await content.listRevisions(target.collection, target.id, { limit: 1 })
      : [];
    if (!latest) throw new PluginRouteError("NOT_FOUND", "No saved version to label.", 404);
    await appendAgentLog(agentLog(ctx as never), {
      target: "page",
      tool: "accept_proposal",
      pageId: target.id,
      revisionId: latest.id,
      summary: `Saved ${accepted} ${accepted === 1 ? "change" : "changes"} accepted from an agent proposal`,
      userId: ctx.user?.id ?? null,
    });
    return { revisionId: latest.id };
  },
};

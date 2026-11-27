import { PluginRouteError, type PluginRoute, type RouteContext } from "emdash";
import { z } from "zod";
import {
  MAX_UNDO_CHECKPOINT_BYTES,
  PAGES_COLLECTION,
  THEME_PARTS_COLLECTION,
} from "../constants.ts";
import { ProposalTarget } from "../core/proposals.ts";
import { isRecord } from "../core/record.ts";
import { entryOf } from "./deleted-entries.ts";

const Target = ProposalTarget.extend({
  collection: z.enum([PAGES_COLLECTION, THEME_PARTS_COLLECTION]),
});
const Read = z.strictObject({ target: Target, revision: z.string().min(1).max(256) });
const Write = Read.extend({ checkpoint: z.string().min(1).max(MAX_UNDO_CHECKPOINT_BYTES) });

function checkpointStore(ctx: RouteContext<unknown>) {
  const store = ctx.storage["undo"];
  if (!store) throw new PluginRouteError("UNAVAILABLE", "Undo history is unavailable.", 503);
  return store;
}

function checkpointKey(ctx: RouteContext<unknown>, target: z.infer<typeof Target>) {
  if (!ctx.user?.id)
    throw new PluginRouteError("UNAUTHORIZED", "Sign in to access undo history.", 401);
  return JSON.stringify([ctx.user.id, target.collection, target.id]);
}

async function currentRevision(ctx: RouteContext<unknown>, target: z.infer<typeof Target>) {
  const current = await ctx.content?.getVersioned?.(target.collection, target.id);
  return current?.["_rev"] ?? null;
}

export const undoCheckpointReadRoute: PluginRoute<z.infer<typeof Read>> = {
  permission: "content:edit_any",
  input: Read,
  handler: async (ctx) => {
    const { revision, target } = ctx.input;
    const key = checkpointKey(ctx, target);
    if ((await currentRevision(ctx, target)) !== revision) return { checkpoint: null };
    const row = await checkpointStore(ctx).get(key);
    return {
      checkpoint:
        isRecord(row) && row["revision"] === revision && typeof row["checkpoint"] === "string"
          ? row["checkpoint"]
          : null,
    };
  },
};

export const undoCheckpointWriteRoute: PluginRoute<z.infer<typeof Write>> = {
  permission: "content:edit_any",
  input: Write,
  handler: async (ctx) => {
    const { revision, checkpoint, target } = ctx.input;
    const key = checkpointKey(ctx, target);
    if (new TextEncoder().encode(checkpoint).byteLength > MAX_UNDO_CHECKPOINT_BYTES)
      throw new PluginRouteError("TOO_LARGE", "This undo history exceeds the storage limit.", 413);
    const store = checkpointStore(ctx);
    const existing = await store.getVersioned(key);
    if ((await currentRevision(ctx, target)) !== revision)
      throw PluginRouteError.conflict("The saved page has moved to another revision.");
    const result = await store.compareAndSet(key, existing?.revision ?? null, {
      revision,
      checkpoint,
      entry: entryOf(target),
    });
    if (!result.applied) throw PluginRouteError.conflict("Another tab saved undo history.");
    return { saved: true };
  },
};

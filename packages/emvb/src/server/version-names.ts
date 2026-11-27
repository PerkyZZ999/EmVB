import {
  PluginRouteError,
  type PluginRoute,
  type RouteContext,
  type StorageCollection,
} from "emdash";
import { z } from "zod";
import { MAX_VERSION_NAME_LENGTH } from "../constants.ts";
import { boundedArray } from "../core/bounded-array.ts";
import { cleanBoundText } from "../core/data/bindings.ts";
import { ProposalTarget } from "../core/proposals.ts";
import { entryOf } from "./deleted-entries.ts";
import { isEmvbTarget } from "./targets.ts";
import { isRecord } from "../core/record.ts";

const RevisionId = ProposalTarget.shape.id;
const Name = z.string().max(MAX_VERSION_NAME_LENGTH);
const NameTarget = z.strictObject({ target: ProposalTarget });
const NameInput = NameTarget.extend({ revisionId: RevisionId, name: Name });
const ListInput = NameTarget.extend({ revisionIds: boundedArray(RevisionId, 50) });

const keyOf = ({ collection, id }: z.infer<typeof ProposalTarget>, revisionId: string) =>
  `${collection}:${id}:${revisionId}`;

function nameStore(ctx: Pick<RouteContext<unknown>, "storage">) {
  const store = ctx.storage["versionnames"];
  if (!store) throw new PluginRouteError("UNAVAILABLE", "Version names are unavailable.", 503);
  return store;
}

export const versionNamesRoute: PluginRoute<z.infer<typeof ListInput>> = {
  permission: "content:edit_any",
  input: ListInput,
  handler: async (ctx) => {
    const { target, revisionIds } = ctx.input;
    if (!(await isEmvbTarget(ctx, target)))
      throw new PluginRouteError("NOT_FOUND", "No such EmVB entry.", 404);
    const names = await readVersionNames(nameStore(ctx), target, revisionIds);
    return { names: [...names].map(([revisionId, name]) => ({ revisionId, name })) };
  },
};

/** The names of these saved versions of an entry that have one, by revision id. */
export async function readVersionNames(
  store: Pick<StorageCollection, "getMany">,
  target: z.infer<typeof ProposalTarget>,
  revisionIds: readonly string[],
): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  if (revisionIds.length === 0) return names;
  const stored = await store.getMany(revisionIds.map((id) => keyOf(target, id)));
  for (const revisionId of revisionIds) {
    const value = stored.get(keyOf(target, revisionId));
    const name = Name.safeParse(isRecord(value) ? value["name"] : value);
    if (name.success && name.data) names.set(revisionId, name.data);
  }
  return names;
}

async function saveName(ctx: RouteContext<z.infer<typeof NameInput>>) {
  const { target, revisionId, name: raw } = ctx.input;
  if (!(await isEmvbTarget(ctx, target)))
    throw new PluginRouteError("NOT_FOUND", "No such EmVB entry.", 404);
  const saved = await ctx.content?.getRevision?.(target.collection, target.id, revisionId);
  if (!saved) throw new PluginRouteError("NOT_FOUND", "No such saved version of this entry.", 404);
  const name = cleanBoundText(raw, MAX_VERSION_NAME_LENGTH).replaceAll("\n", " ");
  const key = keyOf(target, revisionId);
  const store = nameStore(ctx);
  const stored = await store.getVersioned(key);
  const write = name
    ? await store.compareAndSet(key, stored?.revision ?? null, { name, entry: entryOf(target) })
    : stored && (await store.compareAndDelete(key, stored.revision));
  if (write && !write.applied)
    throw PluginRouteError.conflict("Version names changed elsewhere. Try again.");
  return { name };
}

export const versionNameRoute: PluginRoute<z.infer<typeof NameInput>> = {
  permission: "content:edit_any",
  input: NameInput,
  handler: saveName,
};

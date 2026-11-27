import type { StorageCollection } from "emdash";

/** W-1128: the `entry` field (indexed) that ties version names and undo steps to their entry. */
export const entryOf = ({ collection, id }: { collection: string; id: string }) =>
  `${collection}:${id}`;

/**
 * W-1128: an entry deleted for good takes its version names and saved undo steps with it. A
 * trashed entry keeps them, since restoring it brings its versions back.
 */
export async function forgetDeletedEntry(
  event: { id: string; collection: string; permanent?: boolean },
  ctx: { storage: Record<string, StorageCollection | undefined> },
): Promise<void> {
  if (!event.permanent) return;
  const entry = entryOf(event);
  for (const store of [ctx.storage["versionnames"], ctx.storage["undo"]]) {
    if (!store) continue;
    for (;;) {
      // oxlint-disable-next-line no-await-in-loop -- delete one page of matches at a time
      const { items } = await store.query({ where: { entry }, limit: 100 });
      // oxlint-disable-next-line no-await-in-loop -- the next query sees what this deleted
      if (items.length === 0 || (await store.deleteMany(items.map((item) => item.id))) === 0) break;
    }
  }
}

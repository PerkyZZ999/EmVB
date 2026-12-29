import { PluginRouteError, type PluginRoute, type RouteContext } from "emdash";
import { z } from "zod";
import {
  byteLength,
  emptyDesign,
  MAX_DESIGN_BYTES,
  summarizeIssues,
  validateDesign,
  type DesignSystem,
} from "../core/index.ts";
import { DESIGN_DRAFT_KEY, DESIGN_KEY } from "../constants.ts";

type DesignStore = {
  getVersioned(id: string): Promise<{ value: unknown; revision: string } | null>;
  compareAndSet(
    id: string,
    expectedRevision: string | null,
    data: unknown,
  ): Promise<{ applied: true; revision: string } | { applied: false }>;
};

const store = (ctx: RouteContext<unknown>) => ctx.storage["design"] as unknown as DesignStore;

type DesignResponse = {
  design: DesignSystem;
  revision: string | null;
  status: "ok" | "empty" | "unreadable";
};

export const readDesign = async (
  ctx: RouteContext<unknown>,
  key: string,
): Promise<DesignResponse> => {
  const current = await store(ctx).getVersioned(key);
  if (!current) return { design: emptyDesign(), revision: null, status: "empty" };
  const result = validateDesign(current.value);
  if (result.ok) return { design: result.design, revision: current.revision, status: "ok" };
  ctx.log.error("emvb: stored design is unreadable", { code: result.issues[0]?.code });
  return { design: emptyDesign(), revision: current.revision, status: "unreadable" };
};

/** Public: the published design only. Drafts stay on `design/draft` (W-100). */
export const designRoute: PluginRoute = {
  public: true,
  handler: (ctx) => readDesign(ctx, DESIGN_KEY),
};

/** Editors and above. The working copy, or the published design when no draft exists yet. */
export const designDraftRoute: PluginRoute = {
  permission: "content:edit_any",
  handler: async (ctx) => {
    const published = await readDesign(ctx, DESIGN_KEY);
    const draft = await readDesign(ctx, DESIGN_DRAFT_KEY);
    if (draft.status !== "ok") {
      const revision = draft.revision;
      return {
        design: published.design,
        published: published.design,
        revision,
        publishedRevision: published.revision,
        unpublished: false,
      };
    }
    return {
      design: draft.design,
      published: published.design,
      revision: draft.revision,
      publishedRevision: published.revision,
      unpublished: JSON.stringify(draft.design) !== JSON.stringify(published.design),
    };
  },
};

/** W-1178: EmDash's storage throws (a 500) on a revision outside 1 to 128 characters. */
export const StoredRevision = z.string().min(1).max(128).nullable();

const SaveInput = z.object({ design: z.unknown(), revision: StoredRevision });

/** Editors and above (D-020). Size is checked before CAS, which fails with a generic 500 above 1 MiB (S0-9). */
export const designSaveRoute: PluginRoute<z.infer<typeof SaveInput>> = {
  permission: "content:edit_any",
  input: SaveInput,
  handler: async (ctx) => {
    const bytes = byteLength(ctx.input.design);
    if (bytes > MAX_DESIGN_BYTES) {
      throw new PluginRouteError(
        "DESIGN_TOO_LARGE",
        `The design system is ${bytes} bytes; the limit is ${MAX_DESIGN_BYTES}.`,
        413,
      );
    }
    const result = validateDesign(ctx.input.design);
    if (!result.ok) {
      const summary = summarizeIssues(result.issues);
      throw new PluginRouteError("INVALID_DESIGN", `The design system is invalid. ${summary}`, 422);
    }
    const write = await writeDesignDraft(ctx, result.design, ctx.input.revision, "editor");
    if (!write) {
      throw PluginRouteError.conflict(
        "The design system was changed somewhere else. Reload it and try again.",
      );
    }
    return { revision: write };
  },
};

/** Keep the last 50 style drafts and publishes (D-057), newest first by key. */
const DESIGN_HISTORY_LIMIT = 50;

type HistoryStore = {
  get(id: string): Promise<unknown>;
  put(id: string, data: unknown): Promise<void>;
  query(o: { orderBy: Record<string, "asc" | "desc">; limit: number; cursor?: string }): Promise<{
    items: { id: string; data: unknown }[];
  }>;
  deleteMany(ids: string[]): Promise<number>;
};

/** Records a style draft or publish in the design history, then trims it to the limit. */
async function recordDesign(
  ctx: RouteContext<unknown>,
  design: DesignSystem,
  kind: "draft" | "publish",
  by: "editor" | "agent",
) {
  const history = ctx.storage["designhistory"] as unknown as HistoryStore | undefined;
  if (!history) return;
  const at = new Date().toISOString();
  // W-1169: the change is already stored; failing here answered "not saved" for a saved change.
  try {
    await history.put(`${at}-${crypto.randomUUID().slice(0, 8)}`, {
      at,
      kind,
      by,
      userId: ctx.user?.id ?? null,
      design,
    });
    const old = await history.query({ orderBy: { at: "desc" }, limit: 100 });
    const extra = old.items.slice(DESIGN_HISTORY_LIMIT).map((item) => item.id);
    if (extra.length > 0) await history.deleteMany(extra);
  } catch (error) {
    ctx.log.warn("emvb: Site styles history not recorded", {
      code: (error as { code?: unknown }).code ?? "unknown",
    });
  }
}

type HistoryRecord = {
  at: string;
  kind: "draft" | "publish";
  by: "editor" | "agent";
  userId: string | null;
  design: unknown;
};

/** W-1147: editors and above. The recorded style drafts and publishes, newest first, without designs. */
export const designHistoryRoute: PluginRoute = {
  permission: "content:edit_any",
  handler: async (ctx) => {
    const history = ctx.storage["designhistory"] as unknown as HistoryStore | undefined;
    if (!history) return { items: [] };
    const { items } = await history.query({ orderBy: { at: "desc" }, limit: DESIGN_HISTORY_LIMIT });
    const records = items.map(({ id, data }) => Object.assign({ id }, data as HistoryRecord));
    const names = new Map<string, string | null>();
    await Promise.all(
      [...new Set(records.map((r) => r.userId).filter((id): id is string => Boolean(id)))].map(
        async (id) => {
          const user = await ctx.users?.get(id).catch(() => null);
          // W-1195: never the email: EmDash lets only admins read users, and editors read this.
          names.set(id, user?.name || null);
        },
      ),
    );
    return {
      items: records.map(({ id, at, kind, by, userId }) => ({
        id,
        at,
        kind,
        by,
        userName: userId ? (names.get(userId) ?? null) : null,
      })),
    };
  },
};

const HistoryGetInput = z.object({ id: z.string().min(1).max(200) });

/** W-1147: editors and above. One recorded design, validated like a stored one. */
export const designHistoryGetRoute: PluginRoute<z.infer<typeof HistoryGetInput>> = {
  permission: "content:edit_any",
  input: HistoryGetInput,
  handler: async (ctx) => {
    const history = ctx.storage["designhistory"] as unknown as HistoryStore | undefined;
    const record = (await history?.get(ctx.input.id)) as HistoryRecord | null | undefined;
    if (!record) {
      throw new PluginRouteError("NOT_FOUND", "That Site styles version is no longer kept.", 404);
    }
    const result = validateDesign(record.design);
    if (!result.ok) {
      throw new PluginRouteError("INVALID_DESIGN", "That Site styles version can't be read.", 422);
    }
    return { design: result.design };
  },
};

/** Compare-and-set of the style draft, recorded in the history. The new revision, or null on conflict. */
export async function writeDesignDraft(
  ctx: RouteContext<unknown>,
  design: DesignSystem,
  expectedRevision: string | null,
  by: "editor" | "agent",
): Promise<string | null> {
  const write = await store(ctx).compareAndSet(DESIGN_DRAFT_KEY, expectedRevision, design);
  if (!write.applied) return null;
  await recordDesign(ctx, design, "draft", by);
  return write.revision;
}

const PublishInput = z.object({ publishedRevision: StoredRevision });

/** Copies the style draft onto the published design. Pages are not republished (W-100). */
export const designPublishRoute: PluginRoute<z.infer<typeof PublishInput>> = {
  permission: "content:edit_any",
  input: PublishInput,
  handler: async (ctx) => {
    const result = await publishDesignDraft(ctx, ctx.input.publishedRevision, "editor");
    if (result === "no-draft") {
      throw new PluginRouteError("NO_STYLE_DRAFT", "There are no style changes to publish.", 409);
    }
    if (result === "conflict") {
      throw PluginRouteError.conflict(
        "Site styles were published somewhere else. Reload the editor and try again.",
      );
    }
    return { revision: result.revision };
  },
};

/** Copies the style draft onto the published design (compare-and-set) and records it. */
export async function publishDesignDraft(
  ctx: RouteContext<unknown>,
  expectedPublishedRevision: string | null,
  by: "editor" | "agent",
): Promise<"no-draft" | "conflict" | { revision: string }> {
  const draft = await readDesign(ctx, DESIGN_DRAFT_KEY);
  if (draft.status !== "ok") return "no-draft";
  const write = await store(ctx).compareAndSet(DESIGN_KEY, expectedPublishedRevision, draft.design);
  if (!write.applied) return "conflict";
  await recordDesign(ctx, draft.design, "publish", by);
  return { revision: write.revision };
}

import { z } from "zod";
import {
  MAX_UNDO_CHECKPOINT_BYTES,
  PAGES_COLLECTION,
  PLUGIN_ID,
  THEME_PARTS_COLLECTION,
} from "../../constants.ts";
import {
  parseThemePartType,
  validateConditions,
  validateFloatSettings,
  validateLayout,
  validateTriggers,
} from "../../core/index.ts";
import { requestJson, type Fetcher } from "../api.ts";
import type { PageDraft } from "../content-api.ts";
import { emptyHistory, type EditorHistory, type EditorState, type PageSnapshot } from "./store.ts";

const MAX_STEPS = 12;
const CHECKPOINT_TIMEOUT_MS = 4000;
const bytes = (value: string) => new TextEncoder().encode(value).byteLength;
const versionSchema = z
  .number()
  .int()
  .nonnegative()
  .max(2 ** 31 - 1);
const pageSchema = z.strictObject({
  title: z.string(),
  slug: z.string(),
  canvasMode: z.string(),
  seoTitle: z.string(),
  seoDescription: z.string(),
  seoCanonical: z.string().optional(),
  seoNoIndex: z.boolean().optional(),
  seoImage: z.string().optional(),
  layout: z.unknown(),
  partType: z.string().optional(),
  conditions: z.unknown().optional(),
  triggers: z.unknown().optional(),
  float: z.unknown().optional(),
});
const stepSchema = z.strictObject({ page: pageSchema, version: versionSchema });
const checkpointSchema = z.strictObject({
  version: versionSchema,
  past: z.array(stepSchema).max(MAX_STEPS),
  future: z.array(stepSchema).max(MAX_STEPS),
});

type WireStep = z.infer<typeof stepSchema>;

function restoreStep({ page: raw, version }: WireStep): PageSnapshot | null {
  const { layout, partType, conditions, triggers, float, ...fields } = raw;
  const restoredLayout = layout === null ? null : validateLayout(layout);
  if (restoredLayout && !restoredLayout.ok) return null;
  const page: PageDraft = { ...fields, layout: restoredLayout?.ok ? restoredLayout.layout : null };
  if (partType !== undefined) {
    const parsed = parseThemePartType(partType);
    if (!parsed) return null;
    page.partType = parsed;
  }
  if (conditions !== undefined) {
    const parsed = validateConditions(conditions);
    if (!parsed.ok) return null;
    page.conditions = parsed.conditions;
  }
  if (triggers !== undefined) {
    const parsed = validateTriggers(triggers);
    if (!parsed.ok) return null;
    page.triggers = parsed.triggers;
  }
  if (float !== undefined) {
    const parsed = validateFloatSettings(float);
    if (!parsed.ok) return null;
    page.float = parsed.settings;
  }
  return { page, version, selectedId: null, lastDeleted: null };
}

export function restoreUndoCheckpoint(present: EditorState, raw: string | null): EditorHistory {
  const fresh = emptyHistory(present);
  if (!raw || raw.length > MAX_UNDO_CHECKPOINT_BYTES || bytes(raw) > MAX_UNDO_CHECKPOINT_BYTES)
    return fresh;
  try {
    const parsed = checkpointSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return fresh;
    const { version, past, future } = parsed.data;
    const restoredPast = past.map(restoreStep);
    const restoredFuture = future.map(restoreStep);
    if (restoredPast.some((step) => step === null) || restoredFuture.some((step) => step === null))
      return fresh;
    const lastVersion = Math.max(
      version,
      ...past.map((step) => step.version),
      ...future.map((step) => step.version),
    );
    return {
      present: { ...present, version, savedVersion: version, lastVersion },
      past: restoredPast.filter((step) => step !== null),
      future: restoredFuture.filter((step) => step !== null),
    };
  } catch {
    return fresh;
  }
}

/** Keep the nearest steps first under the shared storage budget. */
export function encodeUndoCheckpoint(history: EditorHistory): string | null {
  const version = history.present.version;
  let budget = MAX_UNDO_CHECKPOINT_BYTES - 64;
  const take = (steps: readonly PageSnapshot[]) => {
    const encoded: string[] = [];
    for (const { page, version: stepVersion } of steps) {
      const text = JSON.stringify({ page, version: stepVersion });
      const size = bytes(text) + 1;
      if (size > budget) break;
      budget -= size;
      encoded.push(text);
    }
    return encoded;
  };
  const past = take(history.past.slice(-MAX_STEPS).toReversed()).toReversed();
  const future = take(history.future.slice(0, MAX_STEPS));
  if (past.length === 0 && future.length === 0) return null;
  return `{"version":${version},"past":[${past.join(",")}],"future":[${future.join(",")}]}`;
}

const storedUndo = (collection: string) =>
  collection === PAGES_COLLECTION || collection === THEME_PARTS_COLLECTION;

export async function loadUndoCheckpoint(
  fetcher: Fetcher,
  collection: string,
  id: string,
  revision: string | null,
): Promise<string | null> {
  if (!revision || !storedUndo(collection)) return null;
  try {
    const result = await requestJson<{ checkpoint: string | null }>(
      fetcher,
      `/_emdash/api/plugins/${PLUGIN_ID}/editor/undo/read`,
      {
        method: "POST",
        body: { target: { collection, id }, revision },
        signal: AbortSignal.timeout(CHECKPOINT_TIMEOUT_MS),
      },
    );
    return typeof result.checkpoint === "string" ? result.checkpoint : null;
  } catch {
    // Checkpoints are optional. The saved draft can still open if storage is unavailable.
    return null;
  }
}

export async function writeUndoCheckpoint(
  fetcher: Fetcher,
  collection: string,
  id: string,
  revision: string,
  checkpoint: string,
) {
  if (!storedUndo(collection)) return;
  await requestJson(fetcher, `/_emdash/api/plugins/${PLUGIN_ID}/editor/undo/write`, {
    method: "POST",
    body: { target: { collection, id }, revision, checkpoint },
    signal: AbortSignal.timeout(CHECKPOINT_TIMEOUT_MS),
  });
}

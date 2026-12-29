import {
  PluginRouteError,
  type PluginRoute,
  type RouteContext,
  type StorageCollection,
} from "emdash";
import { z } from "zod";
import {
  DESIGN_DRAFT_KEY,
  DESIGN_KEY,
  MAX_UNDO_CHECKPOINT_BYTES,
  MAX_VERSION_NAME_LENGTH,
  PAGES_COLLECTION,
  THEME_PARTS_COLLECTION,
} from "../constants.ts";
import {
  base64ToBytes,
  byteLength,
  FONT_FILE_LIMIT,
  FONT_ID,
  fontFileId,
  fontFileProblem,
  MAX_DESIGN_BYTES,
  MAX_SAVED_SECTIONS,
  readSavedSection,
  savedSectionRecord,
  UPLOAD_SVG_MAX_BYTES,
  validateDesign,
} from "../core/index.ts";
import { cleanBoundText } from "../core/data/bindings.ts";
import {
  EMVB_DATA_STORES,
  MAX_EMVB_DATA_ID,
  type EmvbDataRow,
  type EmvbDataStore,
} from "../core/emvb-data.ts";
import { MAX_PROPOSALS, MAX_REQUEST_PROMPT } from "../core/limits.ts";
import { isRecord } from "../core/record.ts";
import { entryOf } from "./deleted-entries.ts";
import { fileLabel } from "./font-routes.ts";
import { publicUploadedIcon, UPLOAD_LIST_LIMIT } from "./icon-routes.ts";
import { readRecord } from "./proposals.ts";
import { readRequest } from "./requests.ts";

/**
 * Export / import EmVB data (QA_1.7 D-1). EmDash's site export doesn't carry plugin storage, so an
 * admin downloads EmVB's here and imports it into the other site. Import is a trust boundary: each
 * row goes through the same check its own route or reader uses, every collection keeps its cap,
 * and a row the site already holds is replaced only when the admin asked for it.
 */

type Checked = { ok: true; data: unknown } | { ok: false; reason: string };
type Spec = {
  /** Rows per export page; font and undo rows are large. */
  page: number;
  /** The most rows the site keeps; new rows past it are refused. */
  cap: number;
  check: (id: string, data: unknown) => Promise<Checked> | Checked;
};

const HEX16 = /^[0-9a-f]{16}$/;
const ENTRY_ID = /^[A-Za-z0-9_-]{1,128}$/;
const VERSION_KEY = /^([a-z][a-z0-9_-]{0,127}):([A-Za-z0-9_-]{1,128}):([A-Za-z0-9_-]{1,128})$/;
const HISTORY_ID = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z-[0-9a-f]{8}$/;
const DESIGN_HISTORY_LIMIT = 50;
const MAX_REQUESTS = 200;
const MAX_ROWS = 5000;

const ok = (data: unknown): Checked => ({ ok: true, data });
const no = (reason: string): Checked => ({ ok: false, reason });
const isTime = (value: unknown): value is string =>
  typeof value === "string" && value.length <= 40 && Number.isFinite(Date.parse(value));

function checkDesign(design: unknown): Checked {
  if (byteLength(design) > MAX_DESIGN_BYTES) return no("Site styles too large");
  const result = validateDesign(design);
  return result.ok ? ok(result.design) : no("Site styles invalid");
}

const SPECS: Record<EmvbDataStore, Spec> = {
  design: {
    page: 10,
    cap: 2,
    check: (id, data) =>
      id === DESIGN_KEY || id === DESIGN_DRAFT_KEY ? checkDesign(data) : no("Unknown row"),
  },
  designhistory: {
    page: 50,
    cap: DESIGN_HISTORY_LIMIT,
    check: (id, data) => {
      if (!HISTORY_ID.test(id) || !isRecord(data) || !isTime(data["at"])) return no("Unknown row");
      if (data["kind"] !== "draft" && data["kind"] !== "publish") return no("Unknown row");
      // Rows from before a field existed read as "nobody", as their readers do.
      const userId = data["userId"] ?? null;
      if (userId !== null && !(typeof userId === "string" && userId.length <= 128))
        return no("Unknown row");
      const design = checkDesign(data["design"]);
      if (!design.ok) return design;
      return ok({
        at: data["at"],
        kind: data["kind"],
        by: data["by"] === "agent" ? "agent" : "editor",
        userId,
        design: design.data,
      });
    },
  },
  icons: {
    page: 100,
    cap: UPLOAD_LIST_LIMIT,
    check: (id, data) => {
      const uploadedAt = isRecord(data) ? data["uploadedAt"] : undefined;
      if (!HEX16.test(id) || !isRecord(data) || !isTime(uploadedAt)) return no("Unknown row");
      const { name, svg } = data;
      if (
        typeof svg !== "string" ||
        new TextEncoder().encode(svg).byteLength > UPLOAD_SVG_MAX_BYTES
      )
        return no("Icon invalid");
      // The picker's own reader: the SVG allowlist and the label rules.
      const item = publicUploadedIcon(id, {
        name: typeof name === "string" ? name : "",
        svg,
        uploadedAt,
      });
      return item
        ? ok({ name: item.name, svg: item.svg, uploadedAt: item.uploadedAt })
        : no("Icon invalid");
    },
  },
  fonts: {
    page: 10,
    cap: FONT_FILE_LIMIT,
    check: async (id, data) => {
      if (!FONT_ID.test(id) || !isRecord(data) || !isTime(data["uploadedAt"]))
        return no("Unknown row");
      const bytes = typeof data["data"] === "string" ? base64ToBytes(data["data"]) : undefined;
      if (!bytes || fontFileProblem(bytes)) return no("Font invalid");
      // The public font route serves a file by this id with a year-long immutable cache.
      if ((await fontFileId(bytes)) !== id) return no("Font invalid");
      return ok({
        name: fileLabel(typeof data["name"] === "string" ? data["name"] : ""),
        size: bytes.byteLength,
        data: data["data"],
        uploadedAt: data["uploadedAt"],
        source: data["source"] === "google" ? "google" : "upload",
      });
    },
  },
  emvb_saved_sections: {
    page: 50,
    cap: MAX_SAVED_SECTIONS,
    check: (id, data) => {
      if (!HEX16.test(id)) return no("Unknown row");
      const read = readSavedSection(data);
      return read.ok ? ok(savedSectionRecord(read.section)) : no("Section invalid");
    },
  },
  versionnames: {
    page: 100,
    cap: MAX_ROWS,
    check: (id, data) => {
      const key = VERSION_KEY.exec(id);
      if (!key) return no("Unknown row");
      const raw = isRecord(data) ? data["name"] : data;
      if (typeof raw !== "string" || raw.length > MAX_VERSION_NAME_LENGTH) return no("Unknown row");
      const name = cleanBoundText(raw, MAX_VERSION_NAME_LENGTH).replaceAll("\n", " ");
      if (!name) return no("Unknown row");
      return ok({ name, entry: entryOf({ collection: key[1] ?? "", id: key[2] ?? "" }) });
    },
  },
  undo: {
    page: 5,
    cap: MAX_ROWS,
    check: (id, data) => {
      let key: unknown;
      try {
        key = JSON.parse(id);
      } catch {
        return no("Unknown row");
      }
      if (
        !Array.isArray(key) ||
        key.length !== 3 ||
        typeof key[0] !== "string" ||
        key[0].length === 0 ||
        key[0].length > 128 ||
        (key[1] !== PAGES_COLLECTION && key[1] !== THEME_PARTS_COLLECTION) ||
        typeof key[2] !== "string" ||
        !ENTRY_ID.test(key[2]) ||
        JSON.stringify(key) !== id ||
        !isRecord(data)
      )
        return no("Unknown row");
      const { revision, checkpoint } = data;
      if (typeof revision !== "string" || revision.length === 0 || revision.length > 256)
        return no("Unknown row");
      if (
        typeof checkpoint !== "string" ||
        checkpoint.length === 0 ||
        new TextEncoder().encode(checkpoint).byteLength > MAX_UNDO_CHECKPOINT_BYTES
      )
        return no("Unknown row");
      return ok({ revision, checkpoint, entry: entryOf({ collection: key[1], id: key[2] }) });
    },
  },
  emvb_proposals: {
    page: 50,
    cap: MAX_PROPOSALS,
    check: (id, data) => {
      if (!HEX16.test(id)) return no("Unknown row");
      const read = readRecord(data);
      return read.ok ? ok(read.record) : no("Proposal invalid");
    },
  },
  emvb_requests: {
    page: 100,
    cap: MAX_REQUESTS,
    check: (id, data) => {
      const stored = HEX16.test(id) ? readRequest(data) : null;
      if (
        !stored ||
        stored.prompt.length > MAX_REQUEST_PROMPT ||
        !isTime(stored.createdAt) ||
        !(
          stored.userId === null ||
          stored.userId === undefined ||
          (typeof stored.userId === "string" && stored.userId.length <= 128)
        )
      )
        return no("Unknown row");
      // W-1195: a person's own agent acts on their waiting requests, and a file can name anyone.
      if (stored.status === "open") return no("Waiting requests aren't imported");
      return ok({
        target: stored.target,
        prompt: stored.prompt,
        createdAt: stored.createdAt,
        userId: stored.userId ?? null,
        status: stored.status,
        ...(typeof stored.proposalId === "string" && HEX16.test(stored.proposalId)
          ? { proposalId: stored.proposalId }
          : {}),
        ...(isTime(stored.answeredAt) ? { answeredAt: stored.answeredAt } : {}),
      });
    },
  },
};

/** Key order doesn't make a row different. */
const canonical = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(canonical)
    : isRecord(value)
      ? Object.fromEntries(
          Object.keys(value)
            .toSorted()
            .map((key) => [key, canonical(value[key])]),
        )
      : value;

const Store = z.enum(EMVB_DATA_STORES);
const storeOf = (ctx: RouteContext<unknown>, name: EmvbDataStore) => {
  const store = ctx.storage[name] as StorageCollection | undefined;
  if (!store) throw new PluginRouteError("UNAVAILABLE", "EmVB data is unavailable.", 503);
  return store;
};

const ExportInput = z.object({ store: Store, cursor: z.string().max(1000).optional() });

/** Admins only: one page of a collection's rows, as stored. */
export const dataExportRoute: PluginRoute<z.infer<typeof ExportInput>> = {
  permission: "plugins:manage",
  input: ExportInput,
  handler: async (ctx) => {
    const { store, cursor } = ctx.input;
    const page = await storeOf(ctx, store)
      .query({ limit: SPECS[store].page, ...(cursor ? { cursor } : {}) })
      .catch((error: unknown) => {
        // ZAP-3: a cursor EmDash can't decode threw a 500. By name: older EmDash doesn't export the class.
        if (error instanceof Error && error.name === "InvalidCursorError")
          throw new PluginRouteError("INVALID_CURSOR", "This export cursor isn't valid.", 400);
        throw error;
      });
    return {
      rows: page.items
        // W-1195: waiting requests last a day and are private to their author; imports refuse them.
        .filter(({ data }) => store !== "emvb_requests" || readRequest(data)?.status !== "open")
        .map(({ id, data }) => ({ id, data })),
      ...(page.hasMore && page.cursor ? { cursor: page.cursor } : {}),
    };
  },
};

const ImportInput = z.object({
  store: Store,
  rows: z
    .array(z.object({ id: z.string().min(1).max(MAX_EMVB_DATA_ID), data: z.unknown() }))
    .max(100),
  /** False: only say what would change. */
  write: z.boolean(),
  /** Rows the site already holds with other content are replaced only when true. */
  replace: z.boolean(),
});

export type ImportStatus = "new" | "same" | "changed" | "refused";
export type ImportResult = { id: string; status: ImportStatus; written: boolean; reason?: string };

/** Checks, then (when `write`) stores, one batch of a collection's rows. */
async function importRows(
  store: StorageCollection,
  name: EmvbDataStore,
  rows: EmvbDataRow[],
  { write, replace }: { write: boolean; replace: boolean },
): Promise<ImportResult[]> {
  const spec = SPECS[name];
  const out: ImportResult[] = [];
  for (const row of rows) {
    // oxlint-disable-next-line no-await-in-loop -- rows are checked and written one at a time
    const checked = await spec.check(row.id, row.data);
    if (!checked.ok) {
      out.push({ id: row.id, status: "refused", written: false, reason: checked.reason });
      continue;
    }
    // oxlint-disable-next-line no-await-in-loop
    const current = await store.getVersioned(row.id);
    const status: ImportStatus = !current
      ? "new"
      : JSON.stringify(canonical(current.value)) === JSON.stringify(canonical(checked.data))
        ? "same"
        : "changed";
    if (!write || status === "same" || (status === "changed" && !replace)) {
      out.push({ id: row.id, status, written: false });
      continue;
    }
    // oxlint-disable-next-line no-await-in-loop
    if (status === "new" && (await store.count()) >= spec.cap) {
      out.push({ id: row.id, status: "refused", written: false, reason: "Full" });
      continue;
    }
    // oxlint-disable-next-line no-await-in-loop -- compare-and-set: a row changed meanwhile stays
    const done = await store.compareAndSet(row.id, current?.revision ?? null, checked.data);
    out.push(
      done.applied
        ? { id: row.id, status, written: true }
        : { id: row.id, status: "refused", written: false, reason: "Changed meanwhile" },
    );
  }
  return out;
}

/** Admins only: checks a batch of rows and, when asked, writes them. Fonts are up to 1.4 MB each. */
export const dataImportRoute: PluginRoute<z.infer<typeof ImportInput>> = {
  permission: "plugins:manage",
  input: ImportInput,
  request: { body: "json", maxBytes: 2_000_000 },
  handler: async (ctx) => {
    const { store, rows, write, replace } = ctx.input;
    return { results: await importRows(storeOf(ctx, store), store, rows, { write, replace }) };
  },
};

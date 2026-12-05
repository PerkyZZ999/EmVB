import { PLUGIN_ID, PLUGIN_VERSION } from "../constants.ts";
import {
  EMVB_DATA_FORMAT,
  EMVB_DATA_STORES,
  EMVB_DATA_VERSION,
  type EmvbData,
  type EmvbDataRow,
  type EmvbDataStore,
} from "../core/emvb-data.ts";
import { requestJson, type Fetcher } from "./api.ts";

/** QA_1.7 D-1: the admin's side of Export / import EmVB data (server/emvb-data.ts). */
const base = `/_emdash/api/plugins/${PLUGIN_ID}/data`;
/** Stops a cursor that never ends: 5000 rows at 5 a page. */
const MAX_PAGES = 1000;
/** Under the import route's 2 MB body limit; a font row alone is up to 1.4 MB. */
const BATCH_BYTES = 1_500_000;
const BATCH_ROWS = 50;

/** Every collection, page by page, as one versioned file. */
export async function exportEmvbData(fetcher: Fetcher, now = new Date()): Promise<EmvbData> {
  const stores = {} as Record<EmvbDataStore, EmvbDataRow[]>;
  for (const store of EMVB_DATA_STORES) {
    const rows: EmvbDataRow[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < MAX_PAGES; page += 1) {
      // oxlint-disable-next-line no-await-in-loop -- each page needs the previous page's cursor
      const got = await requestJson<{ rows: EmvbDataRow[]; cursor?: string }>(
        fetcher,
        `${base}/export`,
        { method: "POST", body: { store, ...(cursor ? { cursor } : {}) } },
      );
      rows.push(...got.rows);
      cursor = got.cursor;
      if (!cursor) break;
    }
    stores[store] = rows;
  }
  return {
    format: EMVB_DATA_FORMAT,
    version: EMVB_DATA_VERSION,
    emvbVersion: PLUGIN_VERSION,
    exportedAt: now.toISOString(),
    stores,
  };
}

export type ImportCounts = {
  /** Not on this site yet. */
  new: number;
  /** On this site with the same content. */
  same: number;
  /** On this site with other content: replaced only when asked. */
  changed: number;
  /** Failed the server's checks, or past a collection's limit. */
  refused: number;
  written: number;
};

const bytes = (row: EmvbDataRow) => new TextEncoder().encode(JSON.stringify(row)).byteLength;

/** Rows in request-sized batches. */
function batches(rows: EmvbDataRow[]): EmvbDataRow[][] {
  const out: EmvbDataRow[][] = [];
  let batch: EmvbDataRow[] = [];
  let size = 0;
  for (const row of rows) {
    const n = bytes(row);
    if (batch.length > 0 && (batch.length >= BATCH_ROWS || size + n > BATCH_BYTES)) {
      out.push(batch);
      batch = [];
      size = 0;
    }
    batch.push(row);
    size += n;
  }
  if (batch.length > 0) out.push(batch);
  return out;
}

/**
 * Sends the file's rows to the server, which checks each one. With `write: false` nothing is
 * stored: the counts say what an import would do.
 */
export async function importEmvbData(
  fetcher: Fetcher,
  data: EmvbData,
  options: { write: boolean; replace: boolean },
): Promise<Record<EmvbDataStore, ImportCounts>> {
  const counts = {} as Record<EmvbDataStore, ImportCounts>;
  for (const store of EMVB_DATA_STORES) {
    const c: ImportCounts = { new: 0, same: 0, changed: 0, refused: 0, written: 0 };
    for (const rows of batches(data.stores[store])) {
      // oxlint-disable-next-line no-await-in-loop -- one batch at a time keeps the server's memory low
      const { results } = await requestJson<{
        results: { status: "new" | "same" | "changed" | "refused"; written: boolean }[];
      }>(fetcher, `${base}/import`, { method: "POST", body: { store, rows, ...options } });
      for (const r of results) {
        c[r.status] += 1;
        if (r.written) c.written += 1;
      }
    }
    counts[store] = c;
  }
  return counts;
}

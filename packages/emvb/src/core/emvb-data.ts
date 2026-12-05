import { isRecord } from "./record.ts";

/**
 * EmVB data (QA_1.7 D-1): EmDash's `site export` / `site import` leave out plugin storage, so a
 * site moved that way lost its Site styles, saved sections, uploaded icons and fonts and the rest.
 * EmVB exports those collections as one JSON file (fonts are base64 in storage already) and imports
 * them back through the server, which checks every row again.
 */
export const EMVB_DATA_FORMAT = "emvb-data";
export const EMVB_DATA_VERSION = 1;

/** The plugin storage collections the file carries. The agent log stays: activity, not content. */
export const EMVB_DATA_STORES = [
  "design",
  "designhistory",
  "icons",
  "fonts",
  "emvb_saved_sections",
  "versionnames",
  "undo",
  "emvb_proposals",
  "emvb_requests",
] as const;
export type EmvbDataStore = (typeof EMVB_DATA_STORES)[number];
export type EmvbDataRow = { id: string; data: unknown };

export type EmvbData = {
  format: typeof EMVB_DATA_FORMAT;
  version: number;
  emvbVersion: string;
  exportedAt: string;
  stores: Record<EmvbDataStore, EmvbDataRow[]>;
};

/** 300 font files of 1 MiB as base64, plus everything else, with room. */
export const MAX_EMVB_DATA_BYTES = 512 * 1024 * 1024;
/** Rows of one collection a file may hold; the server's own caps are lower for most. */
export const MAX_EMVB_DATA_ROWS = 5000;
export const MAX_EMVB_DATA_ID = 600;

const isStore = (key: string): key is EmvbDataStore =>
  (EMVB_DATA_STORES as readonly string[]).includes(key);

const refuse = (reason: string) => ({ ok: false as const, reason });

/** The file's shape only; the server checks every row's content when it is imported. */
export function readEmvbData(
  text: string,
): { ok: true; data: EmvbData } | { ok: false; reason: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return refuse("This file isn't an EmVB data export.");
  }
  if (!isRecord(raw) || raw["format"] !== EMVB_DATA_FORMAT || !isRecord(raw["stores"]))
    return refuse("This file isn't an EmVB data export.");
  const version = raw["version"];
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1)
    return refuse("This file isn't an EmVB data export.");
  if (version > EMVB_DATA_VERSION)
    return refuse("This file comes from a newer EmVB. Update EmVB on this site, then import it.");
  const stores = {} as Record<EmvbDataStore, EmvbDataRow[]>;
  for (const store of EMVB_DATA_STORES) stores[store] = [];
  for (const [key, rows] of Object.entries(raw["stores"])) {
    if (!isStore(key) || !Array.isArray(rows) || rows.length > MAX_EMVB_DATA_ROWS)
      return refuse("This file isn't an EmVB data export.");
    for (const row of rows) {
      if (
        !isRecord(row) ||
        typeof row["id"] !== "string" ||
        row["id"].length === 0 ||
        row["id"].length > MAX_EMVB_DATA_ID ||
        !("data" in row)
      )
        return refuse("This file isn't an EmVB data export.");
      stores[key].push({ id: row["id"], data: row["data"] });
    }
  }
  return {
    ok: true,
    data: {
      format: EMVB_DATA_FORMAT,
      version,
      emvbVersion: typeof raw["emvbVersion"] === "string" ? raw["emvbVersion"].slice(0, 40) : "",
      exportedAt: typeof raw["exportedAt"] === "string" ? raw["exportedAt"].slice(0, 40) : "",
      stores,
    },
  };
}

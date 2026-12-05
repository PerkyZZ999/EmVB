/**
 * W-1170: everything EmVB keeps in a site's SQLite database (and the files it points at), read
 * straight from the database as normalized rows: EmVB's pages and theme parts with their
 * revisions, the posts its Loops show, EmVB's plugin storage (Site styles and their history,
 * saved sections, icons, fonts, version names, requests, proposals, agent log), its options (agent
 * settings) and the media library. JSON columns are parsed so a reformatted document compares
 * equal; nothing is dropped or summarized.
 */
import { Database } from "bun:sqlite";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

export type Row = Record<string, unknown>;
export type Snapshot = {
  /** table → primary key → row */
  tables: Record<string, Record<string, Row>>;
  /** uploads/<path> → sha256 */
  files: Record<string, string>;
};

const EMVB_COLLECTIONS = new Set(["emvb_pages", "emvb_theme_parts"]);
const parseJson = (value: unknown): unknown => {
  if (typeof value !== "string" || !/^\s*[[{]/.test(value)) return value;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return value;
  }
};
const normalize = (row: Row): Row =>
  Object.fromEntries(Object.entries(row).map(([key, value]) => [key, parseJson(value)]));

/** [table, key columns, where] read into a snapshot. */
const SOURCES: [string, string[], string][] = [
  ["ec_emvb_pages", ["id"], "1"],
  ["ec_emvb_theme_parts", ["id"], "1"],
  ["ec_posts", ["id"], "1"],
  ["revisions", ["id"], `collection in ('emvb_pages', 'emvb_theme_parts', 'posts')`],
  ["_plugin_storage", ["collection", "id"], `plugin_id = 'emvb'`],
  ["options", ["name"], `name like '%emvb%'`],
  ["media", ["id"], "1"],
  ["_emdash_collections", ["slug"], `slug in ('emvb_pages', 'emvb_theme_parts')`],
  [
    "_emdash_fields",
    ["collection", "slug"],
    `collection_id in (select id from _emdash_collections where slug in ('emvb_pages', 'emvb_theme_parts'))`,
  ],
  ["_plugin_state", ["plugin_id"], `plugin_id = 'emvb'`],
];

function files(dir: string, root = dir): Record<string, string> {
  if (!existsSync(dir)) return {};
  const out: Record<string, string> = {};
  for (const name of readdirSync(dir).toSorted()) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) Object.assign(out, files(path, root));
    else
      out[relative(root, path)] = new Bun.CryptoHasher("sha256")
        .update(readFileSync(path))
        .digest("hex");
  }
  return out;
}

/** Reads the snapshot of a stopped (or idle) site's `data.db` and `uploads/`. */
export function readSnapshot(dbPath: string, uploads?: string): Snapshot {
  const db = new Database(dbPath, { readonly: true });
  try {
    const tables: Snapshot["tables"] = {};
    const existing = new Set(
      db
        .query<{ name: string }, []>("select name from sqlite_master where type = 'table'")
        .all()
        .map((r) => r.name),
    );
    for (const [table, keys, where] of SOURCES) {
      if (!existing.has(table)) continue;
      // _emdash_fields is keyed by the collection's slug, not its id, so ids may differ.
      const sql =
        table === "_emdash_fields"
          ? `select f.*, c.slug as collection from _emdash_fields f join _emdash_collections c on c.id = f.collection_id where ${where}`
          : `select * from "${table}" where ${where}`;
      const rows: Record<string, Row> = {};
      for (const row of db.query<Row, []>(sql).all()) {
        rows[keys.map((k) => String(row[k])).join("/")] = normalize(row);
      }
      tables[table] = rows;
    }
    return { tables, files: uploads ? files(uploads) : {} };
  } finally {
    db.close();
  }
}

/** Every layout-like document in a snapshot, named by where it lives. */
export function documents(
  snapshot: Snapshot,
): { where: string; kind: "layout" | "design"; doc: unknown }[] {
  const out: { where: string; kind: "layout" | "design"; doc: unknown }[] = [];
  for (const table of ["ec_emvb_pages", "ec_emvb_theme_parts"]) {
    for (const [id, row] of Object.entries(snapshot.tables[table] ?? {})) {
      if (row["deleted_at"]) continue;
      if (row["layout"] !== null && row["layout"] !== undefined)
        out.push({ where: `${table}/${id}`, kind: "layout", doc: row["layout"] });
    }
  }
  for (const [id, row] of Object.entries(snapshot.tables["revisions"] ?? {})) {
    if (!EMVB_COLLECTIONS.has(String(row["collection"]))) continue;
    const data = row["data"] as Row | undefined;
    const layout = parseJson(data?.["layout"]);
    if (layout !== null && layout !== undefined)
      out.push({ where: `revisions/${id}`, kind: "layout", doc: layout });
  }
  for (const [key, row] of Object.entries(snapshot.tables["_plugin_storage"] ?? {})) {
    const data = row["data"] as Row | undefined;
    if (!data) continue;
    if (key.startsWith("design/"))
      out.push({ where: `storage/${key}`, kind: "design", doc: data["design"] ?? data });
    if (key.startsWith("designhistory/") && data["design"])
      out.push({ where: `storage/${key}`, kind: "design", doc: data["design"] });
    if (key.startsWith("emvb_saved_sections/") && data["layout"])
      out.push({ where: `storage/${key}`, kind: "layout", doc: data["layout"] });
  }
  return out;
}

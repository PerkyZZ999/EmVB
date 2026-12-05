/**
 * W-1170: the oracles of the upgrade check, pure so they are unit-tested. A finding is anything
 * that differs between the site before and after the upgrade and isn't a documented migration
 * (DOCUMENTED below): a row gone, a value changed, a stored document the new EmVB can no longer
 * read, a text, link or picture gone from a page's content or its rendered HTML.
 */
import { isDeepStrictEqual } from "node:util";
import type { Row, Snapshot } from "./snapshot.ts";
import { documents } from "./snapshot.ts";

export type Finding = { check: string; where: string; detail: string };

/**
 * Values that may change across an upgrade, each with the reason. Everything else in a snapshot
 * must come through unchanged.
 */
const DOCUMENTED: { table: string; column: string; why: string }[] = [
  { table: "_plugin_state", column: "version", why: "EmDash records the installed plugin version" },
  {
    table: "_plugin_state",
    column: "activated_at",
    why: "EmDash re-activates the plugin on start",
  },
  { table: "_plugin_state", column: "updated_at", why: "set with the version" },
  {
    table: "_emdash_collections",
    column: "updated_at",
    why: "Upgrade EmVB correcting a collection's settings (setup/plan.ts) stamps it",
  },
];
const documented = (table: string, column: string) =>
  DOCUMENTED.some((d) => d.table === table && d.column === column);

/** Rows and values of `before` missing or changed in `after` (new rows and columns are fine). */
export function compareRows(before: Snapshot, after: Snapshot): Finding[] {
  const findings: Finding[] = [];
  for (const [table, rows] of Object.entries(before.tables)) {
    const next = after.tables[table];
    if (!next) {
      if (Object.keys(rows).length > 0)
        findings.push({ check: "rows", where: table, detail: "table gone" });
      continue;
    }
    for (const [key, row] of Object.entries(rows)) {
      const now = next[key];
      if (!now) {
        findings.push({ check: "rows", where: `${table}/${key}`, detail: "row gone" });
        continue;
      }
      for (const [column, value] of Object.entries(row)) {
        if (documented(table, column)) continue;
        if (!(column in now)) {
          findings.push({
            check: "rows",
            where: `${table}/${key}.${column}`,
            detail: "column gone",
          });
        } else if (!isDeepStrictEqual(value, now[column])) {
          findings.push({
            check: "rows",
            where: `${table}/${key}.${column}`,
            detail: `${short(value)} → ${short(now[column])}`,
          });
        }
      }
    }
  }
  for (const [file, hash] of Object.entries(before.files)) {
    if (after.files[file] !== hash)
      findings.push({
        check: "files",
        where: `uploads/${file}`,
        detail: after.files[file] ? "changed" : "gone",
      });
  }
  return findings;
}

const short = (value: unknown) => {
  const text = JSON.stringify(value) ?? String(value);
  return text.length > 120 ? `${text.slice(0, 117)}…` : text;
};

type Issue = { path: string; message: string };
type Validators = {
  validateLayout: (doc: unknown) => {
    ok: boolean;
    layout?: unknown;
    issues?: { path: string; message: string }[];
  };
  validateDesign: (doc: unknown) => {
    ok: boolean;
    design?: unknown;
    issues?: { path: string; message: string }[];
  };
};

/**
 * A document's content: one entry per text, number, flag, link or media value under a node's
 * `props` (with the node type and the prop's path, not the node id), per style value, and per
 * node type, so a dropped prop, child or style shows up even when ids change.
 */
export function contentOf(doc: unknown): string[] {
  const out: string[] = [];
  const leaves = (value: unknown, path: string) => {
    if (value === null || value === undefined) return;
    if (typeof value !== "object") {
      out.push(`${path}=${String(value)}`);
      return;
    }
    if (Array.isArray(value)) value.forEach((v, i) => leaves(v, `${path}[${i}]`));
    else for (const [k, v] of Object.entries(value)) leaves(v, `${path}.${k}`);
  };
  const walk = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    const n = node as Row;
    const type = String(n["type"]);
    out.push(`node:${type}`);
    for (const [key, value] of Object.entries(n)) {
      if (key === "id" || key === "children" || key === "type") continue;
      // W-925 (documented): a node's 0.x `label` is its `editorLabel` in schema 18.
      const name = key === "label" && !("editorLabel" in n) ? "editorLabel" : key;
      leaves(value, `${type}.${name}`);
    }
    if (Array.isArray(n["children"])) n["children"].forEach(walk);
  };
  const root = (doc as Row | null)?.["root"];
  if (root) walk(root);
  else leaves(doc, "design");
  return out.toSorted();
}

/** Entries of `before` not in `after`, as a multiset difference. */
export function missing(before: readonly string[], after: readonly string[]): string[] {
  const left = new Map<string, number>();
  for (const item of after) left.set(item, (left.get(item) ?? 0) + 1);
  const gone: string[] = [];
  for (const item of before) {
    const n = left.get(item) ?? 0;
    if (n > 0) left.set(item, n - 1);
    else gone.push(item);
  }
  return gone;
}

/**
 * Every stored document of `before` (pages, theme parts, revisions, saved sections, Site styles
 * and their history) must still be readable by the new EmVB, and must read the same after the
 * upgrade: the same content, through the new EmVB's own validator and migrations.
 */
export function compareDocuments(before: Snapshot, after: Snapshot, core: Validators): Finding[] {
  const findings: Finding[] = [];
  const read = (kind: "layout" | "design", doc: unknown) => {
    const result: { ok: boolean; layout?: unknown; design?: unknown; issues?: Issue[] } =
      kind === "layout" ? core.validateLayout(doc) : core.validateDesign(doc);
    return result.ok
      ? { ok: true as const, doc: kind === "layout" ? result.layout : result.design }
      : {
          ok: false as const,
          why: result.issues?.[0]
            ? `${result.issues[0].path}: ${result.issues[0].message}`
            : "invalid",
        };
  };
  const afterDocs = new Map(documents(after).map((d) => [d.where, d]));
  for (const doc of documents(before)) {
    const old = read(doc.kind, doc.doc);
    if (!old.ok) {
      findings.push({
        check: "readable",
        where: doc.where,
        detail: `the new EmVB refuses it: ${old.why}`,
      });
      continue;
    }
    const now = afterDocs.get(doc.where);
    if (!now) {
      findings.push({ check: "documents", where: doc.where, detail: "document gone" });
      continue;
    }
    const next = read(now.kind, now.doc);
    if (!next.ok) {
      findings.push({
        check: "readable",
        where: doc.where,
        detail: `unreadable after: ${next.why}`,
      });
      continue;
    }
    const gone = missing(contentOf(old.doc), contentOf(next.doc));
    if (gone.length > 0)
      findings.push({
        check: "content",
        where: doc.where,
        detail: `lost ${gone.slice(0, 5).join(", ")}${gone.length > 5 ? ` (+${gone.length - 5})` : ""}`,
      });
  }
  return findings;
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  "#39": "'",
  apos: "'",
  nbsp: " ",
};
const decode = (text: string) =>
  text.replace(
    /&(#?\w+);/g,
    (all, name: string) =>
      ENTITIES[name] ??
      (name.startsWith("#")
        ? String.fromCodePoint(Number(name.replace(/^#x?/, name[1] === "x" ? "0x" : "")))
        : all),
  );

/**
 * What a visitor gets from a rendered page, independent of markup and CSS changes: its words,
 * its link targets, its media sources and their text alternatives, in order of appearance
 * within each kind. Scripts, styles and Astro/Vite dev noise are left out.
 */
export function renderFacts(html: string): string[] {
  // The site's own origin (its dev server port differs between runs), plain or URL-encoded.
  const body = html
    .replace(/127\.0\.0\.1(:|%3A)\d+/gi, "SITE")
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<template\b[\s\S]*?<\/template>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");
  const facts: string[] = [];
  const status = html.match(/^<!-- status (\d+) -->/)?.[1];
  if (status) facts.push(`status:${status}`);
  for (const m of body.matchAll(/<(a|img|source|video|iframe|form)\b([^>]*)>/gi)) {
    const attrs = m[2] ?? "";
    for (const name of ["href", "src", "alt", "action", "poster"]) {
      const value = attrs.match(new RegExp(`\\s${name}="([^"]*)"`, "i"))?.[1];
      if (value !== undefined) facts.push(`${name}:${normalizeUrl(decode(value))}`);
    }
  }
  const words = decode(body.replace(/<[^>]+>/g, " "))
    .split(/\s+/)
    .filter(Boolean);
  for (const word of words) facts.push(`text:${word}`);
  return facts;
}

/** Media URLs carry Astro image-service hashes and sizes that change with the build. */
const normalizeUrl = (url: string) =>
  url.replace(/\/_image\?href=([^&]+).*$/, (_all, href: string) => decodeURIComponent(href));

export function compareRenders(
  before: Record<string, string>,
  after: Record<string, string>,
): Finding[] {
  const findings: Finding[] = [];
  for (const [slug, html] of Object.entries(before)) {
    const now = after[slug];
    if (now === undefined) {
      findings.push({ check: "render", where: slug, detail: "page gone" });
      continue;
    }
    const gone = missing(renderFacts(html), renderFacts(now));
    if (gone.length > 0)
      findings.push({
        check: "render",
        where: slug,
        detail: `lost ${gone.slice(0, 8).join(" | ")}${gone.length > 8 ? ` (+${gone.length - 8})` : ""}`,
      });
  }
  return findings;
}

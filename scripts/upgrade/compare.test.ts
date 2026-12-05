import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { LAYOUT_MIGRATIONS } from "../../packages/emvb/src/core/migrate/index.ts";
import * as core from "../../packages/emvb/src/core/index.ts";
import {
  compareDocuments,
  compareRenders,
  compareRows,
  contentOf,
  missing,
  renderFacts,
} from "./compare.ts";
import { kitchenSink, pruneFor, withoutNodeAt, type Layout, type ReleaseCore } from "./corpus.ts";
import type { Snapshot } from "./snapshot.ts";

const landing = JSON.parse(
  readFileSync(
    join(
      import.meta.dir,
      "../../packages/emvb/test/compat/cases/v18-1.6.0-playground-landing.json",
    ),
    "utf8",
  ),
) as { layout: Layout; design: unknown };

const snapshot = (layout: unknown, extra: Record<string, unknown> = {}): Snapshot => ({
  tables: {
    ec_emvb_pages: { p1: { id: "p1", slug: "home", layout, ...extra } },
    _plugin_storage: {
      "design/system": { collection: "design", id: "system", data: landing.design },
    },
  },
  files: { "a.png": "hash-a" },
});

test("W-1170: an unchanged site has no findings", () => {
  const before = snapshot(landing.layout);
  const after = structuredClone(before);
  expect(compareRows(before, after)).toEqual([]);
  expect(compareDocuments(before, after, core)).toEqual([]);
});

test("W-1170: a gone row, a changed value, a gone upload and a gone table are findings", () => {
  const before = snapshot(landing.layout, { title: "Home" });
  const after = snapshot(landing.layout, { title: "Home!" });
  after.files = {};
  delete after.tables["_plugin_storage"];
  expect(compareRows(before, after).map((f) => `${f.check} ${f.where}`)).toEqual([
    "rows ec_emvb_pages/p1.title",
    "rows _plugin_storage",
    "files uploads/a.png",
  ]);
  const noRow = snapshot(landing.layout);
  noRow.tables["ec_emvb_pages"] = {};
  expect(compareRows(before, noRow)[0]?.detail).toBe("row gone");
});

test("W-1170: documented migrations and new columns are not findings", () => {
  const before: Snapshot = {
    tables: { _plugin_state: { emvb: { plugin_id: "emvb", version: "1.0.0" } } },
    files: {},
  };
  const after: Snapshot = {
    tables: { _plugin_state: { emvb: { plugin_id: "emvb", version: "1.7.0", source: "config" } } },
    files: {},
  };
  expect(compareRows(before, after)).toEqual([]);
});

test("W-1170: content is every prop, style and node type, ids left out", () => {
  const content = contentOf({
    root: {
      id: "a",
      type: "container",
      props: {},
      children: [
        { id: "b", type: "heading", props: { text: "Hi", level: 2 }, style: { color: "#fff" } },
      ],
    },
  });
  expect(content).toEqual([
    "heading.props.level=2",
    "heading.props.text=Hi",
    "heading.style.color=#fff",
    "node:container",
    "node:heading",
  ]);
  expect(missing(["a", "a", "b"], ["a", "b", "c"])).toEqual(["a"]);
});

test("W-1170: a document the new EmVB reads with less content is a finding", () => {
  const before = snapshot(landing.layout);
  const dropped = structuredClone(landing.layout);
  const strip = (node: Layout["root"]) => {
    if (node.type === "button") node.props = { ...node.props, text: "Changed" };
    node.children?.forEach(strip);
  };
  strip(dropped.root);
  const findings = compareDocuments(before, snapshot(dropped), core);
  expect(findings.map((f) => f.check)).toEqual(["content"]);
  expect(findings[0]?.detail).toContain("button.props.text=");
  expect(findings[0]?.detail).not.toContain("Changed");
});

test("W-1170: a migration that drops a node type's props shows in the documents it reads", () => {
  // The seed's shape: layout 17 → 18 loses one node type's props. A 0.x layout read through it.
  const legacy = JSON.parse(
    readFileSync(
      join(import.meta.dir, "../../packages/emvb/test/compat/cases/v17-synthetic-coverage.json"),
      "utf8",
    ),
  ) as { layout: unknown };
  const lossy = {
    ...LAYOUT_MIGRATIONS,
    17: (doc: Record<string, unknown>) => {
      const out = LAYOUT_MIGRATIONS[17]?.(doc) as { root: Layout["root"] };
      const strip = (node: Layout["root"]): Layout["root"] => ({
        ...node,
        ...(node.type === "submit" ? { props: { label: "x" } } : {}),
        ...(node.children ? { children: node.children.map(strip) } : {}),
      });
      return { ...out, root: strip(out.root) };
    },
  };
  const lossyCore = { ...core, validateLayout: (doc: unknown) => core.validateLayout(doc, lossy) };
  const before = snapshot(legacy.layout);
  expect(compareDocuments(before, structuredClone(before), core)).toEqual([]);
  // Read through the lossy chain on one side only, as an old and a new EmVB would.
  const after = snapshot((lossyCore.validateLayout(legacy.layout) as { layout: unknown }).layout);
  expect(compareDocuments(before, after, core).map((f) => f.check)).toEqual(["content"]);
});

test("W-1170: a document the new EmVB refuses is a finding", () => {
  const before = snapshot({ schemaVersion: 99, root: { id: "r", type: "container", props: {} } });
  expect(compareDocuments(before, before, core)[0]?.check).toBe("readable");
});

test("W-1170: rendered facts are words, links, media and the status, not markup", () => {
  const html = `<!-- status 200 -->\n<html><head><style>.a{}</style><script>x()</script></head><body><h1 class="x">Hello&amp;bye</h1><a href="/a">Go</a><img src="/i.png" alt="Pic"></body></html>`;
  expect(renderFacts(html)).toEqual([
    "status:200",
    "href:/a",
    "src:/i.png",
    "alt:Pic",
    "text:Hello&bye",
    "text:Go",
  ]);
  const restyled = html.replace('class="x"', 'class="y" style="color:red"');
  expect(compareRenders({ p: html }, { p: restyled })).toEqual([]);
  const lost = html.replace('<a href="/a">Go</a>', "");
  expect(compareRenders({ p: html }, { p: lost })[0]?.detail).toContain("href:/a");
  expect(compareRenders({ p: html }, { p: html.replace("status 200", "status 404") })).toHaveLength(
    1,
  );
  const share = (port: number) =>
    `<a href="https://x.test/share?u=http%3A%2F%2F127.0.0.1%3A${port}%2Fv%2Fp">Share</a>`;
  expect(compareRenders({ p: share(7811) }, { p: share(7913) })).toEqual([]);
});

test("W-1170: the kitchen sink nests child-only elements and prunes what a release refuses", () => {
  const sink = kitchenSink(core as unknown as ReleaseCore);
  const dropped: { page: string; path: string; message: string }[] = [];
  const pruned = pruneFor(core as unknown as ReleaseCore, sink, "sink", dropped);
  expect(dropped).toEqual([]);
  expect(contentOf(pruned).filter((c) => c.startsWith("node:")).length).toBeGreaterThan(40);
  const refusing = {
    ...core,
    validateLayout: (doc: unknown) => {
      const layout = doc as Layout;
      const at = layout.root.children?.findIndex((c) => c.type === "divider") ?? -1;
      return at >= 0
        ? {
            ok: false as const,
            issues: [{ path: `root.children[${at}]`, code: "x", message: "Unknown (divider x)" }],
          }
        : core.validateLayout(doc);
    },
  } as unknown as ReleaseCore;
  const out = pruneFor(refusing, sink, "sink", dropped);
  expect(dropped.map((d) => d.message)).toEqual(["Unknown (divider x)"]);
  expect(contentOf(out)).not.toContain("node:divider");
  expect(withoutNodeAt(sink, "root.props.x")).toBeNull();
});

test("W-1170: release tarballs are found from the main checkout and from a worktree", async () => {
  const { dogfoodDir } = await import("./fixtures.ts");
  const { mkdtempSync, mkdirSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const root = mkdtempSync(join(tmpdir(), "emvb-dogfood-"));
  mkdirSync(join(root, "dogfood"));
  const main = join(root, "EmVB", "scripts", "upgrade");
  const worktree = join(root, "worktrees", "lane", "scripts", "upgrade");
  mkdirSync(main, { recursive: true });
  mkdirSync(worktree, { recursive: true });
  expect(dogfoodDir(main)).toBe(join(root, "dogfood"));
  expect(dogfoodDir(worktree)).toBe(join(root, "dogfood"));
});

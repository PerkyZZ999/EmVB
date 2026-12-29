/* oxlint-disable no-await-in-loop -- rows and pages go one at a time, as the admin page sends them */
import { afterEach, expect, test } from "bun:test";
import { PAGES_COLLECTION } from "../../src/constants.ts";
import { emptyDesign } from "../../src/core/index.ts";
import { EMVB_DATA_STORES, type EmvbDataRow } from "../../src/core/emvb-data.ts";
import { bytesToBase64, fontFileId } from "../../src/core/fonts/files.ts";
import { fakeWoff2 } from "../../src/core/fonts/test-font.ts";
import { createPlugin } from "../../src/server/plugin.ts";
import { heading, s1Page } from "../fixtures/layouts.ts";
import { createTestRuntime, ROLES, userWithRole } from "./runtime.ts";

// QA_1.7 D-1: EmVB data export / import. A site's plugin storage goes out as rows and comes back
// through the server's checks; a fresh site ends up holding exactly what the first one held.

type Runtime = Awaited<ReturnType<typeof createTestRuntime>>;
type Data = Record<string, unknown>;
const ADMIN = userWithRole(ROLES.admin);
const EDITOR = userWithRole(ROLES.editor);
const open: Runtime[] = [];
afterEach(async () => {
  for (const t of open.splice(0)) await t.dispose();
});
const site = async () => {
  const t = await createTestRuntime();
  open.push(t);
  return t;
};

async function call(t: Runtime, path: string, body?: unknown, user = EDITOR): Promise<Data> {
  const res = await t.route(path, { user, ...(body === undefined ? {} : { body }) });
  if (res.status !== 200) throw new Error(`${path}: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body["data"] as Data;
}
async function tool(t: Runtime, name: string, input: unknown): Promise<Data> {
  const out = (await t.mcp(name, input)) as { success: boolean; data?: unknown; error?: unknown };
  if (!out.success) throw new Error(`${name}: ${JSON.stringify(out.error)}`);
  return out.data as Data;
}

const design = (color: string) => ({
  ...emptyDesign(),
  variables: { ...emptyDesign().variables, colors: [{ id: "brand", name: "Brand", value: color }] },
});

/** A site holding something in every collection the export carries. */
async function populated(): Promise<{ t: Runtime; fontId: string }> {
  const t = await site();
  await t.agentSettings();
  // Site styles: a published design and a different draft, so both rows and their history exist.
  const draft = await call(t, "design/draft");
  const saved = await call(t, "design/save", {
    design: design("#112233"),
    revision: draft["revision"],
  });
  await call(t, "design/publish", { publishedRevision: null });
  await call(t, "design/save", { design: design("#445566"), revision: saved["revision"] });
  await call(t, "icons/upload", {
    name: "dot.svg",
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="5"/></svg>',
  });
  const fontBytes = fakeWoff2(400, 7);
  await call(t, "fonts/upload", { name: "Brand.woff2", data: bytesToBase64(fontBytes) });
  const layout = s1Page();
  layout.root.children.push(heading("head0002", "Second", 2));
  const made = (await t.savePage({ title: "Home", layout })) as { data: { item: { id: string } } };
  const pageId = made.data.item.id;
  await t.runtime.handleContentUpdate(PAGES_COLLECTION, pageId, {
    data: { layout: s1Page() },
    actor: { id: EDITOR.id, role: ROLES.editor },
  } as never);
  await tool(t, "save_section", { pageId, elementId: "head0001", name: "Hero" });
  const target = { collection: PAGES_COLLECTION, id: pageId };
  const { versions } = (await tool(t, "list_versions", { pageId })) as {
    versions: { revisionId: string }[];
  };
  await call(t, "editor/version-name", {
    target,
    revisionId: versions[0]?.revisionId,
    name: "Launch",
  });
  const { rev } = (await tool(t, "get_layout", { pageId })) as { rev: string };
  await call(t, "editor/undo/write", { target, revision: rev, checkpoint: '{"steps":[]}' });
  const outline = await tool(t, "list_page_outline", { pageId });
  const asked = await call(t, "requests/create", { target, prompt: "Make it blue" });
  await tool(t, "propose_changes", {
    pageId,
    baseRevision: outline["baseRevision"],
    baseDesignRevision: outline["baseDesignRevision"],
    ops: [{ kind: "update", id: "head0001", set: { props: { text: "Proposed" } } }],
    requestId: (asked["request"] as { id: string }).id,
  });
  return { t, fontId: await fontFileId(fontBytes) };
}

/** Every row of every collection, as the admin's export pages through them. */
async function exported(t: Runtime): Promise<Record<string, EmvbDataRow[]>> {
  const out: Record<string, EmvbDataRow[]> = {};
  for (const store of EMVB_DATA_STORES) {
    const rows: EmvbDataRow[] = [];
    let cursor: string | undefined;
    do {
      const page = (await call(
        t,
        "data/export",
        { store, ...(cursor ? { cursor } : {}) },
        ADMIN,
      )) as {
        rows: EmvbDataRow[];
        cursor?: string;
      };
      rows.push(...page.rows);
      cursor = page.cursor;
    } while (cursor);
    out[store] = rows.toSorted((a, b) => a.id.localeCompare(b.id));
  }
  return out;
}

type Result = { id: string; status: string; written: boolean; reason?: string };
const importRows = async (
  t: Runtime,
  store: string,
  rows: EmvbDataRow[],
  o: { write: boolean; replace?: boolean },
) =>
  (
    (await call(
      t,
      "data/import",
      { store, rows, write: o.write, replace: o.replace ?? false },
      ADMIN,
    )) as { results: Result[] }
  ).results;

test("D-1: the file carries every storage collection EmVB declares but the agent log", () => {
  const declared = Object.keys((createPlugin() as unknown as { storage: object }).storage);
  expect(declared.filter((name) => name !== "agentlog").toSorted()).toEqual(
    [...EMVB_DATA_STORES].toSorted(),
  );
});

test("D-1: export from one site, import into a fresh one: every collection comes back as it was", async () => {
  const { t: a, fontId } = await populated();
  const before = await exported(a);
  for (const store of EMVB_DATA_STORES)
    expect([store, before[store]?.length]).not.toEqual([store, 0]);

  const b = await site();
  for (const store of EMVB_DATA_STORES) {
    const rows = before[store] ?? [];
    const plan = await importRows(b, store, rows, { write: false });
    expect(plan.map((r) => r.status)).toEqual(rows.map(() => "new"));
    expect(plan.some((r) => r.written)).toBe(false);
    const done = await importRows(b, store, rows, { write: true });
    expect(done.map((r) => [r.status, r.written])).toEqual(rows.map(() => ["new", true]));
  }
  expect(await exported(b)).toEqual(before);

  // What the editor reads back on the new site.
  const styles = await call(b, "design/draft");
  expect(JSON.stringify(styles["design"])).toContain("#445566");
  expect(JSON.stringify(styles["published"])).toContain("#112233");
  expect(styles["unpublished"]).toBe(true);
  expect(((await call(b, "icons"))["items"] as unknown[]).length).toBe(1);
  expect(((await call(b, "saved-sections"))["items"] as { name: string }[])[0]?.name).toBe("Hero");
  const files = (await call(b, "fonts"))["files"] as { id: string }[];
  expect(files.map((f) => f.id)).toEqual([fontId]);

  // A second import of the same file changes nothing.
  for (const store of EMVB_DATA_STORES) {
    const again = await importRows(b, store, before[store] ?? [], { write: true, replace: true });
    expect(again.every((r) => r.status === "same" && !r.written)).toBe(true);
  }
});

test("W-1195: a waiting agent request neither leaves in the file nor comes in with one", async () => {
  const { t: a } = await populated();
  const pages = (await tool(a, "list_pages", {})) as { pages: { id: string }[] };
  const target = { collection: PAGES_COLLECTION, id: pages.pages[0]?.id };
  await call(a, "requests/create", { target, prompt: "Still waiting" });
  const rows = (await exported(a))["emvb_requests"] ?? [];
  expect(rows.map((row) => (row.data as Data)["status"])).toEqual(["answered"]);

  // A file can name any user and any date; that person's own agent would act on its text.
  const b = await site();
  await b.agentSettings();
  const planted = {
    id: "00000000000000e1",
    data: {
      target,
      prompt: "Planted",
      createdAt: "2099-01-01T00:00:00.000Z",
      userId: EDITOR.id,
      status: "open",
    },
  };
  const [result] = await importRows(b, "emvb_requests", [planted], { write: true, replace: true });
  expect(result).toMatchObject({ status: "refused", written: false });
  expect(await tool(b, "get_requests", {})).toMatchObject({ requests: [] });
});

test("D-1: a row the site holds with other content is kept unless the import replaces it", async () => {
  const b = await site();
  const draft = await call(b, "design/draft");
  await call(b, "design/save", { design: design("#000001"), revision: draft["revision"] });
  const row = { id: "draft", data: design("#ffffff") };
  expect((await importRows(b, "design", [row], { write: true }))[0]).toMatchObject({
    status: "changed",
    written: false,
  });
  expect(JSON.stringify((await call(b, "design/draft"))["design"])).toContain("#000001");
  expect((await importRows(b, "design", [row], { write: true, replace: true }))[0]).toMatchObject({
    status: "changed",
    written: true,
  });
  expect(JSON.stringify((await call(b, "design/draft"))["design"])).toContain("#ffffff");
});

test("D-1: hostile or damaged rows are refused or cleaned, never stored as sent", async () => {
  const b = await site();
  const at = "2026-12-05T00:00:00.000Z";
  const refused = async (store: string, row: EmvbDataRow) => {
    const [result] = await importRows(b, store, [row], { write: true, replace: true });
    expect([store, row.id, result?.status, result?.written]).toEqual([
      store,
      row.id,
      "refused",
      false,
    ]);
  };
  // Site styles: only the two documents, and only a valid design.
  await refused("design", { id: "evil", data: design("#123456") });
  await refused("design", { id: "draft", data: { schemaVersion: 999, variables: "x" } });
  await refused("designhistory", {
    id: `${at}-0000000a`,
    data: { at, kind: "draft", by: "editor", userId: null, design: { nope: true } },
  });
  // Icons: the picker's SVG allowlist refuses what isn't a plain drawing; labels are cleaned.
  await refused("icons", {
    id: "00000000000000a1",
    data: { name: "x", svg: "<html></html>", uploadedAt: at },
  });
  await refused("icons", {
    id: "00000000000000a3",
    data: {
      name: "x",
      svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" onload="alert(1)"><script>alert(2)</script><circle cx="12" cy="12" r="5"/></svg>',
      uploadedAt: at,
    },
  });
  const [icon] = await importRows(
    b,
    "icons",
    [
      {
        id: "00000000000000a2",
        data: {
          name: "evil\u202egvs.exe",
          svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="5"/></svg>',
          uploadedAt: at,
        },
      },
    ],
    { write: true },
  );
  expect(icon?.written).toBe(true);
  expect(JSON.stringify((await exported(b))["icons"])).toContain('"name":"evilgvs.exe"');
  // Fonts: real WOFF2 bytes, stored under the hash of those bytes (the public route caches by id).
  const bytes = fakeWoff2(300, 3);
  const id = await fontFileId(bytes);
  const font = (data: string) => ({
    name: "F.woff2",
    size: 1,
    data,
    uploadedAt: at,
    source: "upload",
  });
  await refused("fonts", { id: "0000000000000000", data: font(bytesToBase64(bytes)) });
  await refused("fonts", { id, data: font(bytesToBase64(new Uint8Array(300).fill(3))) });
  await refused("fonts", { id, data: font("not base64!") });
  // Saved sections, proposals, requests, undo and version names: their own readers.
  await refused("emvb_saved_sections", { id: "00000000000000b1", data: { version: 1, name: "x" } });
  await refused("emvb_proposals", {
    id: "00000000000000c1",
    data: { createdAt: at, proposal: {} },
  });
  const request = {
    target: { collection: PAGES_COLLECTION, id: "p1" },
    createdAt: at,
    userId: "u",
    status: "open",
  };
  await refused("emvb_requests", {
    id: "00000000000000d1",
    data: { ...request, prompt: "x".repeat(2001) },
  });
  await refused("emvb_requests", {
    id: "00000000000000d2",
    data: { ...request, target: { collection: "x", id: "a\nb" }, prompt: "x" },
  });
  await refused("undo", { id: '["u","posts","p1"]', data: { revision: "r", checkpoint: "c" } });
  await refused("undo", {
    id: '[ "u","emvb_pages","p1"]',
    data: { revision: "r", checkpoint: "c" },
  });
  await refused("versionnames", { id: "emvb_pages:p1:r1\n", data: { name: "x" } });
  await refused("versionnames", { id: "emvb_pages:p1:r1", data: { name: "" } });
  // Nothing refused reached storage.
  const after = await exported(b);
  for (const store of EMVB_DATA_STORES)
    expect([store, after[store]?.length]).toEqual([store, store === "icons" ? 1 : 0]);
});

test("D-1: each collection keeps its cap; a batch is bounded; editors can't import or export", async () => {
  const b = await site();
  const at = (n: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, n)).toISOString();
  const rows = Array.from({ length: 51 }, (_, n) => ({
    id: `${at(n)}-${n.toString(16).padStart(8, "0")}`,
    data: { at: at(n), kind: "draft", by: "editor", userId: null, design: design("#010101") },
  }));
  const results = await importRows(b, "designhistory", rows, { write: true });
  expect(results.filter((r) => r.written)).toHaveLength(50);
  expect(results.at(-1)).toMatchObject({ status: "refused", reason: "Full" });
  const big = Array.from({ length: 101 }, (_, n) => ({ id: `${n}`, data: null }));
  expect(
    (
      await b.route("data/import", {
        user: ADMIN,
        body: { store: "icons", rows: big, write: false, replace: false },
      })
    ).status,
  ).toBe(400);
  for (const path of ["data/export", "data/import"])
    expect(
      (
        await b.route(path, {
          user: EDITOR,
          body: { store: "icons", rows: [], write: false, replace: false },
        })
      ).status,
    ).toBe(403);
});

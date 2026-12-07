import { readFileSync, writeFileSync } from "node:fs";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { emptyDesign, snapshotSection } from "../packages/emvb/src/core/index.ts";
import { heading, s1Page } from "../packages/emvb/test/fixtures/layouts.ts";
import { api, setUpEmvbOnce } from "./support/api.ts";
import { loadDraft, saveDesign } from "./support/design.ts";
import { downloadedFile, unique } from "./support/helpers.ts";

/**
 * QA_1.7 D-1: EmDash's site export leaves EmVB's plugin storage out, so a site moved that way lost
 * its Site styles, saved sections, uploaded icons and fonts. Export EmVB data downloads them from
 * the Pages page; after they are gone, Import EmVB data brings them back.
 */
setUpEmvbOnce();

const PLUGIN = "/_emdash/api/plugins/emvb";
type Row = { id: string; data: unknown };
type DataFile = { format: string; version: number; stores: Record<string, Row[]> };

const dataOf = <T>(res: { json: Record<string, unknown> | null }) => res.json?.["data"] as T;

async function ok(request: APIRequestContext, path: string, body?: unknown) {
  const res = await api(request, body === undefined ? "GET" : "POST", `${PLUGIN}/${path}`, body);
  expect([path, res.status]).toEqual([path, 200]);
  return res;
}

test("D-1: Export EmVB data, lose it, Import EmVB data: Site styles, sections, icons and fonts come back", async ({
  page,
  request,
}, info) => {
  const tag = unique();
  const color = `move-${tag}`;
  // An icon, a font file, a saved section and a Site styles variable of this test's own.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect x="2" y="2" width="${(Date.now() % 19) + 1}" height="7"/></svg>`;
  const iconId = dataOf<{ item: { id: string } }>(
    await ok(request, "icons/upload", { name: `move-${tag}.svg`, svg }),
  ).item.id;
  const bytes = new Uint8Array(2048);
  crypto.getRandomValues(bytes);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x774f4632);
  view.setUint32(4, 0x00010000);
  view.setUint32(8, bytes.byteLength);
  const fontId = dataOf<{ file: { id: string } }>(
    await ok(request, "fonts/upload", {
      name: `move-${tag}.woff2`,
      data: Buffer.from(bytes).toString("base64"),
    }),
  ).file.id;
  const layout = s1Page();
  layout.root.children.push(heading("head0002", `Moved ${tag}`, 2));
  const snap = snapshotSection(
    layout,
    "head0002",
    emptyDesign(),
    `Moved ${tag}`,
    new Date().toISOString(),
  );
  if (!snap.ok) throw new Error(snap.reason);
  const sectionId = dataOf<{ id: string }>(
    await ok(request, "saved-sections/save", { record: snap.record }),
  ).id;
  const before = await loadDraft(request);
  await saveDesign(
    request,
    {
      ...before.design,
      variables: {
        ...before.design.variables,
        colors: [...before.design.variables.colors, { id: color, name: color, value: "#123456" }],
      },
    },
    before.revision,
  );

  // Export from the Pages page.
  await page.goto("/_emdash/admin/plugins/emvb/pages");
  const card = page.locator("[data-emvb-data]");
  await expect(card).toBeVisible({ timeout: 20_000 });
  const downloading = page.waitForEvent("download");
  await card.getByRole("button", { name: "Export EmVB data" }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/^emvb-data-\d{4}-\d\d-\d\d\.json$/);
  const file = JSON.parse(readFileSync(await downloadedFile(download), "utf8")) as DataFile;
  expect([file.format, file.version]).toEqual(["emvb-data", 1]);
  const ids = (store: string) => file.stores[store]?.map((r) => r.id) ?? [];
  expect(ids("icons")).toContain(iconId);
  expect(ids("fonts")).toContain(fontId);
  expect(ids("emvb_saved_sections")).toContain(sectionId);
  const draftRow = file.stores["design"]?.find((r) => r.id === "draft");
  expect(JSON.stringify(draftRow?.data)).toContain(color);

  // Gone, as on a site restored from EmDash's export alone.
  await ok(request, "icons/delete", { id: iconId });
  await ok(request, "fonts/delete", { id: fontId });
  await ok(request, "saved-sections/delete", { id: sectionId });
  const now = await loadDraft(request);
  await saveDesign(
    request,
    {
      ...now.design,
      variables: {
        ...now.design.variables,
        colors: now.design.variables.colors.filter((c) => c.id !== color),
      },
    },
    now.revision,
  );

  // Import only this test's rows (other specs share the site), with today's draft plus the
  // exported variable, so Replace changes nothing another spec saved meanwhile.
  const exportedColor = (
    draftRow?.data as { variables?: { colors?: { id: string }[] } } | undefined
  )?.variables?.colors?.find((c) => c.id === color);
  if (!exportedColor) throw new Error("the export lost the variable");
  const current = await loadDraft(request);
  const own: DataFile = {
    ...file,
    stores: {
      design: [
        {
          id: "draft",
          data: {
            ...current.design,
            variables: {
              ...current.design.variables,
              colors: [...current.design.variables.colors, exportedColor],
            },
          },
        },
      ],
      icons: file.stores["icons"]?.filter((r) => r.id === iconId) ?? [],
      fonts: file.stores["fonts"]?.filter((r) => r.id === fontId) ?? [],
      emvb_saved_sections:
        file.stores["emvb_saved_sections"]?.filter((r) => r.id === sectionId) ?? [],
    },
  };
  const path = info.outputPath(`emvb-data-${tag}.json`);
  writeFileSync(path, JSON.stringify(own));
  await card.locator("[data-emvb-data-file]").setInputFiles(path);
  const confirm = card.locator("[data-emvb-data-confirm]");
  await expect(confirm).toBeVisible();
  const plan = confirm.locator("[data-emvb-data-plan]");
  await expect(plan.locator('[data-emvb-data-store="design"]')).toHaveText(
    "Site styles (published and draft): 1 different on this site",
  );
  await expect(plan.locator('[data-emvb-data-store="icons"]')).toHaveText("Uploaded icons: 1 new");
  await expect(plan.locator('[data-emvb-data-store="fonts"]')).toHaveText("Font files: 1 new");
  await expect(plan.locator('[data-emvb-data-store="emvb_saved_sections"]')).toHaveText(
    "Saved sections: 1 new",
  );
  // Nothing was written by the preview.
  expect(JSON.stringify((await loadDraft(request)).design)).not.toContain(color);
  await confirm.getByText("Replace them with the file's").click();
  await confirm.getByRole("button", { name: "Import", exact: true }).click();
  await expect(card.locator("[data-emvb-data-status]")).toContainText("Imported 4 items.");

  // Back on the site.
  expect(JSON.stringify((await loadDraft(request)).design)).toContain(color);
  const icons = dataOf<{ items: { id: string }[] }>(await ok(request, "icons")).items;
  expect(icons.map((i) => i.id)).toContain(iconId);
  const fonts = dataOf<{ files: { id: string }[] }>(await ok(request, "fonts")).files;
  expect(fonts.map((f) => f.id)).toContain(fontId);
  const sections = dataOf<{ items: { id: string; name: string }[] }>(
    await ok(request, "saved-sections"),
  ).items;
  expect(sections.find((s) => s.id === sectionId)?.name).toBe(`Moved ${tag}`);
  const served = await request.get(`${PLUGIN}/font?id=${fontId}`);
  expect(served.status()).toBe(200);
  expect(Buffer.from(await served.body()).equals(Buffer.from(bytes))).toBe(true);
});

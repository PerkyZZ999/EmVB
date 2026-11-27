import { afterEach, expect, test } from "bun:test";
import { act } from "react";
import { cleanup, mount, settle } from "../../../../test/dom/mount.ts";
import { emptyDesign, type DesignSystem } from "../../../core/index.ts";
import { FontFiles } from "./FontFiles.tsx";

// W-1126: the stored font files, which fonts use each, and deleting an unused one.

afterEach(cleanup);

const A = "aaaaaaaaaaaaaaaa";
const B = "bbbbbbbbbbbbbbbb";
const C = "cccccccccccccccc";
const file = (id: string, name: string, draft: unknown[] = []) => ({
  id,
  name,
  size: 20480,
  uploadedAt: "2026-11-26T00:00:00.000Z",
  source: "upload",
  published: [],
  draft,
});

function setup(design: DesignSystem = emptyDesign()) {
  let stored = [
    file(A, "Brand-Bold.woff2", [
      { variable: "Brand", family: "Brand", weight: 700, style: "normal" },
    ]),
    file(B, "Spare.woff2"),
    file(C, "Local.woff2"),
  ];
  const deletes: string[] = [];
  const fetcher = async (path: string, init?: RequestInit) => {
    if (path.endsWith("/fonts")) {
      return Response.json({ data: { files: stored, limit: 300, checked: true } });
    }
    if (path.endsWith("/fonts/delete")) {
      const { id } = JSON.parse(String(init?.body)) as { id: string };
      deletes.push(id);
      stored = stored.filter((f) => f.id !== id);
      return Response.json({ data: { id } });
    }
    return new Response("{}", { status: 404 });
  };
  return { fetcher, deletes, design };
}

const buttons = (host: HTMLElement, text: string) =>
  [...host.querySelectorAll<HTMLButtonElement>("button")].filter(
    (b) => b.textContent === text || b.getAttribute("aria-label") === text,
  );

async function click(el: HTMLElement | undefined) {
  expect(el?.tagName ?? null).toBe("BUTTON");
  await act(async () => el?.click());
  await settle();
}

test("W-1126: lists files with their uses; only an unused one can be deleted, after a confirm", async () => {
  // The editor's own copy of Site styles uses Local.woff2 before it is saved.
  const design = emptyDesign();
  design.variables.fonts = [
    {
      id: "local",
      name: "Local",
      value: "'Local', serif",
      family: "Local",
      faces: [{ weight: 400, style: "italic", src: `/_emdash/api/plugins/emvb/font?id=${C}` }],
    },
  ];
  const { fetcher, deletes } = setup(design);
  const host = await mount(<FontFiles fetcher={fetcher} design={design} />);
  await click(buttons(host, "Stored font files")[0]);
  const row = (id: string) => host.querySelector(`[data-emvb-font-file="${id}"]`);
  expect(row(A)?.textContent).toContain("20 KB · Brand 700 · used by Brand");
  expect(row(B)?.textContent).toContain("not used");
  expect(row(C)?.textContent).toContain("Local 400 italic · used by Local");
  expect(buttons(host, "Delete Brand-Bold.woff2").length).toBe(0);
  expect(buttons(host, "Delete Local.woff2").length).toBe(0);
  expect(host.textContent).toContain("3 of 300 files");

  await click(buttons(host, "Delete Spare.woff2")[0]);
  expect(host.querySelector('[role="alertdialog"]')?.textContent).toContain("Delete Spare.woff2?");
  await click(buttons(host, "Cancel")[0]);
  expect(deletes).toEqual([]);
  expect(host.querySelector('[role="alertdialog"]') === null).toBe(true);

  await click(buttons(host, "Delete Spare.woff2")[0]);
  await click(buttons(host, "Delete file")[0]);
  expect(deletes).toEqual([B]);
  expect(row(B) === null).toBe(true);
  expect(host.textContent).toContain("Deleted Spare.woff2.");
});

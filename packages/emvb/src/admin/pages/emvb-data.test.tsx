/* oxlint-disable no-await-in-loop -- each tick lets the previous one's renders run */
import { afterEach, expect, spyOn, test } from "bun:test";
import { act } from "react";
import type { Fetcher } from "../api.ts";
import { EMVB_DATA_STORES } from "../../core/emvb-data.ts";
import { EmvbDataCard } from "./EmvbData.tsx";
import { cleanup, mount, settle } from "../../../test/dom/mount.ts";

afterEach(cleanup);

type Sent = { store: string; rows: { id: string }[]; write: boolean; replace: boolean };

/** The data routes: this site already has a different draft and none of the file's icons. */
function fakeSite() {
  const imports: Sent[] = [];
  const exports: string[] = [];
  const fetcher: Fetcher = async (path, init) => {
    const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
    if (path.endsWith("/data/export")) {
      exports.push(String(body["store"]));
      return Response.json({
        data: { rows: body["store"] === "icons" ? [{ id: "00000000000000a1", data: {} }] : [] },
      });
    }
    if (path.endsWith("/data/import")) {
      const sent = body as Sent;
      imports.push(sent);
      const results = sent.rows.map(({ id }) => {
        const status = id === "draft" ? "changed" : id === "bad" ? "refused" : "new";
        const written = sent.write && (status === "new" || (status === "changed" && sent.replace));
        return { id, status, written };
      });
      return Response.json({ data: { results } });
    }
    return Response.json({ error: { code: "NOT_FOUND" } }, { status: 404 });
  };
  return { fetcher, imports, exports };
}

const file = (text: string) => new File([text], "emvb-data-2026-12-05.json");
const data = JSON.stringify({
  format: "emvb-data",
  version: 1,
  emvbVersion: "1.7.0",
  exportedAt: "2026-12-05T10:00:00.000Z",
  stores: {
    design: [{ id: "draft", data: {} }],
    icons: [
      { id: "00000000000000a1", data: {} },
      { id: "bad", data: {} },
    ],
  },
});

async function pick(f: File) {
  const input = document.querySelector<HTMLInputElement>("[data-emvb-data-file]");
  if (!input) throw new Error("no file input");
  Object.defineProperty(input, "files", { value: [f], configurable: true });
  await act(async () => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  for (let i = 0; i < 10; i += 1) await settle();
}
const button = (selector: string) => {
  const el = document.querySelector<HTMLButtonElement>(selector);
  if (!el) throw new Error(`no ${selector}`);
  return el;
};

test("D-1: Import shows what would change, writes nothing until asked, and keeps this site's version by default", async () => {
  const site = fakeSite();
  await mount(<EmvbDataCard fetcher={site.fetcher} role={50} />);
  await pick(file(data));
  const plan = document.querySelector("[data-emvb-data-plan]")?.textContent ?? "";
  expect(plan).toContain("Site styles (published and draft): 1 different on this site");
  expect(plan).toContain("Uploaded icons: 1 new, 1 can't be used");
  expect(site.imports.map((s) => s.write)).toEqual([false, false]);
  expect(document.body.textContent).toContain("Exported from EmVB 1.7.0 on 2026-12-05.");
  // Cancel is focused first: the safe answer.
  expect(document.activeElement?.textContent).toBe("Cancel");

  await act(async () => button("[data-emvb-data-run]").click());
  for (let i = 0; i < 10; i += 1) await settle();
  expect(site.imports.slice(2).map((s) => [s.store, s.write, s.replace])).toEqual([
    ["design", true, false],
    ["icons", true, false],
  ]);
  const status = document.querySelector("[data-emvb-data-status]")?.textContent ?? "";
  expect(status).toContain("Imported 1 items.");
  expect(status).toContain("1 couldn't be used and were left out.");
  expect(document.querySelector("[data-emvb-data-confirm]")).toBeNull();
});

test("D-1: Replace sends the file's version of the items that differ", async () => {
  const site = fakeSite();
  await mount(<EmvbDataCard fetcher={site.fetcher} role={50} />);
  await pick(file(data));
  const replace = [...document.querySelectorAll('[role="radio"], input[type="radio"]')].find((el) =>
    (el.closest("label")?.textContent ?? el.parentElement?.textContent ?? "").includes(
      "Replace them with the file's",
    ),
  );
  if (!(replace instanceof HTMLElement)) throw new Error("Replace option is missing");
  await act(async () => replace.click());
  await act(async () => button("[data-emvb-data-run]").click());
  for (let i = 0; i < 10; i += 1) await settle();
  expect(site.imports.slice(2).map((s) => [s.store, s.write, s.replace])).toEqual([
    ["design", true, true],
    ["icons", true, true],
  ]);
  expect(document.querySelector("[data-emvb-data-status]")?.textContent).toContain(
    "Imported 2 items.",
  );
});

test("D-1: a file that isn't an EmVB export, or from a newer EmVB, is refused before anything is sent", async () => {
  const site = fakeSite();
  await mount(<EmvbDataCard fetcher={site.fetcher} role={50} />);
  await pick(file('{"schemaVersion":17,"variables":{}}'));
  expect(document.body.textContent).toContain("This file isn't an EmVB data export.");
  await pick(file(JSON.stringify({ ...JSON.parse(data), version: 2 })));
  expect(document.body.textContent).toContain("This file comes from a newer EmVB.");
  expect(site.imports).toEqual([]);
  expect(document.querySelector("[data-emvb-data-confirm]")).toBeNull();
});

test("D-1: Export downloads one versioned JSON file with every collection", async () => {
  const site = fakeSite();
  const created = spyOn(URL, "createObjectURL").mockImplementation(() => "blob:data");
  const clicked = spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
  try {
    await mount(<EmvbDataCard fetcher={site.fetcher} role={50} />);
    await act(async () => button("[data-emvb-data-export]").click());
    for (let i = 0; i < 20; i += 1) await settle();
    expect(site.exports).toEqual([...EMVB_DATA_STORES]);
    const blob = created.mock.calls[0]?.[0] as Blob;
    const out = JSON.parse(await blob.text()) as Record<string, unknown>;
    expect(out["format"]).toBe("emvb-data");
    expect(out["version"]).toBe(1);
    expect(typeof out["emvbVersion"]).toBe("string");
    expect((out["stores"] as Record<string, unknown[]>)["icons"]).toHaveLength(1);
    expect(clicked).toHaveBeenCalledTimes(1);
  } finally {
    created.mockRestore();
    clicked.mockRestore();
  }
});

test("D-1: only administrators see EmVB data", async () => {
  await mount(<EmvbDataCard fetcher={fakeSite().fetcher} role={40} />);
  expect(document.querySelector("[data-emvb-data]")).toBeNull();
  await mount(<EmvbDataCard fetcher={fakeSite().fetcher} role={50} />);
  expect(document.querySelector("[data-emvb-data]")).not.toBeNull();
});

// W-979: the editor on a large page in a real browser, against a running Node demo
// (`bun run demo:node`, then `bun scripts/bench-editor.ts [sections…]`; for the production build,
// also `bun run demo:node:build && bun run demo:node:prod` and EMVB_DEMO=http://127.0.0.1:4421). Prints load, duplicate,
// undo and device-switch times; docs/system/performance.md holds the numbers.
// W-1180: `benchEditor` is also the bench job's editor part (scripts/quality/bench.ts), on its own demo.
import { chromium, type Page } from "@playwright/test";
import { countNodes, largeLayout } from "./bench-large.ts";

export type EditorTimes = {
  elements: number;
  openMs: number;
  duplicateMs: number;
  undoMs: number;
  mobileMs: number;
  desktopMs: number;
};

const since = (start: number) => Math.round(performance.now() - start);

/** Opens a large page of `sections` sections in the editor and times the usual actions on it. */
export async function benchEditor(
  page: Page,
  base: string,
  sections: number,
): Promise<EditorTimes> {
  const canvas = page.frameLocator("iframe[data-emvb-canvas]");
  const layout = largeLayout(sections);
  const created = await page.request.post(`${base}/_emdash/api/content/emvb_pages`, {
    headers: { "X-EmDash-Request": "1", "content-type": "application/json" },
    data: JSON.stringify({
      data: { title: `Perf ${sections}`, layout },
      slug: `perf-${sections}-${Date.now()}`,
    }),
  });
  const id = ((await created.json()) as { data: { item: { id: string } } }).data.item.id;
  const last = `Section ${sections}`;
  let start = performance.now();
  await page.goto(`${base}/_emdash/admin/plugins/emvb/editor?entry=${id}`);
  await canvas.getByRole("heading", { name: last, exact: true }).waitFor({ timeout: 120_000 });
  const openMs = since(start);
  await canvas.getByRole("heading", { name: "Section 1", exact: true }).click();
  await page.waitForTimeout(500);
  const sections1 = canvas.getByRole("heading", { name: "Section 1", exact: true });
  start = performance.now();
  await page.keyboard.press("Control+d");
  await sections1.nth(1).waitFor();
  const duplicateMs = since(start);
  await page.waitForTimeout(300);
  start = performance.now();
  await page.keyboard.press("Control+z");
  await page.waitForFunction(
    () => {
      const doc = document.querySelector<HTMLIFrameElement>(
        "iframe[data-emvb-canvas]",
      )?.contentDocument;
      return (
        [...(doc?.querySelectorAll("h2") ?? [])].filter((h) => h.textContent === "Section 1")
          .length === 1
      );
    },
    undefined,
    { polling: "raf" },
  );
  const undoMs = since(start);
  const device = async (tab: string, value: string) => {
    const at = performance.now();
    await page.getByRole("tab", { name: tab }).click();
    await page.waitForFunction(
      (want) =>
        document.querySelector("[data-emvb-device]")?.getAttribute("data-emvb-device") === want,
      value,
      { polling: "raf" },
    );
    await canvas.getByRole("heading", { name: last, exact: true }).waitFor();
    return since(at);
  };
  const mobileMs = await device("Mobile", "mobile");
  const desktopMs = await device("Desktop", "desktop");
  await page.request.delete(`${base}/_emdash/api/content/emvb_pages/${id}`, {
    headers: { "X-EmDash-Request": "1" },
  });
  return { elements: countNodes(layout), openMs, duplicateMs, undoMs, mobileMs, desktopMs };
}

if (import.meta.main) {
  const BASE = process.env["EMVB_DEMO"] ?? "http://127.0.0.1:4411";
  /** A production build has no dev sign-in: sign in on the dev server that shares its database. */
  const LOGIN = process.env["EMVB_LOGIN"] ?? BASE;
  const sizes = process.argv.slice(2).map(Number).filter(Boolean);
  const browser = await chromium.launch({
    executablePath: process.env["EMVB_CHROMIUM"] ?? "/usr/bin/chromium",
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(`${LOGIN}/_emdash/api/setup/dev-bypass?redirect=/_emdash/admin`);
  await page.waitForURL("**/_emdash/admin**");
  const rows = [
    "| Elements | open (canvas ready) | duplicate | undo | to Mobile | back to Desktop |",
    "| --- | --- | --- | --- | --- | --- |",
  ];
  for (const sections of sizes.length > 0 ? sizes : [7, 33, 66]) {
    // oxlint-disable-next-line no-await-in-loop -- one page at a time, on one browser page
    const t = await benchEditor(page, BASE, sections);
    rows.push(
      `| ${t.elements} | ${t.openMs} ms | ${t.duplicateMs} ms | ${t.undoMs} ms | ${t.mobileMs} ms | ${t.desktopMs} ms |`,
    );
  }
  await browser.close();
  process.stdout.write(`${rows.join("\n")}\n`);
}

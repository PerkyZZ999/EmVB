import { readFileSync } from "node:fs";
import { expect, test, type Cookie, type FrameLocator, type Page } from "@playwright/test";
import { DEVICE_PREVIEW_PX } from "../packages/emvb/src/core/index.ts";
import { buildSiteExport } from "../packages/emvb/src/core/export/site.ts";
import { api, createPage, getPage, publishPage, setUpEmvbOnce } from "./support/api.ts";
import { loadDesign, loadDraft, publishStyles } from "./support/design.ts";
import { CANVAS_ONLY_CSS } from "./support/differential-allowlist.ts";
import { comparable, differences, generatedLayouts, snapshot } from "./support/differential.ts";
import { openEditor, unique } from "./support/helpers.ts";
import { loadSite, siteLayouts, siteNames } from "../scripts/quality/sites.ts";

test.describe.configure({ mode: "serial" });

setUpEmvbOnce();

/** Nested 3-deep flex layout (W-023). */
const nestedLayout = {
  schemaVersion: 17,
  root: {
    id: "root0001",
    type: "container",
    props: {},
    style: { flexDirection: "column", gap: { value: 8, unit: "px" } },
    children: [
      {
        id: "mid00001",
        type: "container",
        props: {},
        style: { flexDirection: "row", gap: { value: 12, unit: "px" } },
        children: [
          {
            id: "inn00001",
            type: "container",
            props: {},
            style: {
              flexDirection: "column",
              gap: { value: 4, unit: "px" },
              justifyContent: "center",
            },
            children: [{ id: "head0001", type: "heading", props: { text: "Deep", level: 2 } }],
          },
        ],
      },
    ],
  },
};

const readFlex = async (page: Page, selector: string, frame?: FrameLocator) => {
  const loc = frame ? frame.locator(selector) : page.locator(selector);
  return loc.evaluate((el) => {
    const style = getComputedStyle(el);
    return {
      direction: style.flexDirection,
      gap: style.columnGap || style.gap,
      justify: style.justifyContent,
    };
  });
};

test("nested 3-deep flex styles match in the canvas and on the published page", async ({
  page,
  request,
}) => {
  const slug = `parity-${unique()}`;
  const id = await createPage(request, "Parity nest", nestedLayout, slug);

  await openEditor(page, id);
  const frame = page.frameLocator("iframe[data-emvb-canvas]");
  await expect(frame.locator(".emvb-heading")).toHaveText("Deep");

  expect(await readFlex(page, ".emvb-root", frame)).toEqual({
    direction: "column",
    gap: "8px",
    justify: "normal",
  });
  expect(await readFlex(page, ".emvb-e-mid00001", frame)).toEqual({
    direction: "row",
    gap: "12px",
    justify: "normal",
  });
  expect(await readFlex(page, ".emvb-e-inn00001", frame)).toEqual({
    direction: "column",
    gap: "4px",
    justify: "center",
  });

  const { rev } = await getPage(request, id);
  expect(
    (await api(request, "POST", `/_emdash/api/content/emvb_pages/${id}/publish`, { _rev: rev }))
      .status,
  ).toBe(200);

  await page.goto(`/${slug}`);
  await expect(page.locator(".emvb-heading")).toHaveText("Deep");
  expect(await readFlex(page, ".emvb-root")).toEqual({
    direction: "column",
    gap: "8px",
    justify: "normal",
  });
  expect(await readFlex(page, ".emvb-e-mid00001")).toEqual({
    direction: "row",
    gap: "12px",
    justify: "normal",
  });
  expect(await readFlex(page, ".emvb-e-inn00001")).toEqual({
    direction: "column",
    gap: "4px",
    justify: "center",
  });
});

/**
 * W-1171: generated layouts (W-1160's `layoutArb`, deterministic for `EMVB_DIFF_SEED`, sized by
 * `EMVB_DIFF_LAYOUTS`) rendered in the editor canvas, the preview, the published page and the
 * static HTML export, compared by normalized DOM, computed styles and element boxes. Pages and the
 * export open with scripts off, as the canvas runs none: the renderers' output is compared, not
 * what widget scripts do later. Intentional differences: e2e/support/differential-allowlist.ts.
 * Both platforms run it, each against the same core renderer, so node and Cloudflare agree too.
 */
const DIFF_SEED = Number(process.env["EMVB_DIFF_SEED"] ?? 1171);
const DIFF_LAYOUTS = Number(process.env["EMVB_DIFF_LAYOUTS"] ?? 4);
/**
 * W-1185: EMVB_DIFF_FIXTURES=1 adds every ecosystem fixture's pages (scripts/quality/sites.ts),
 * less what the allowlist removes from generated layouts too.
 */
const DIFF_FIXTURES = process.env["EMVB_DIFF_FIXTURES"] === "1";
const diffLayouts = async () => [
  ...(await generatedLayouts(DIFF_SEED, DIFF_LAYOUTS)),
  ...(DIFF_FIXTURES
    ? siteNames().flatMap((n) =>
        siteLayouts(loadSite(n)).flatMap((p) => comparable(p.layout) ?? []),
      )
    : []),
];

test(`W-1171: generated layouts render alike in canvas, preview, published page and export (seed ${DIFF_SEED})`, async ({
  page,
  request,
  browser,
}, testInfo) => {
  const layouts = await diffLayouts();
  test.setTimeout(60_000 + layouts.length * 30_000);
  // The canvas shows the style draft and the page the published styles: alike only when equal.
  // Other specs on the shared demo can leave a style draft behind; publish it so both match.
  // (Draft and published styles are separate keys: their revisions never match, `unpublished` says.)
  let draft = await loadDraft(request);
  if (draft.unpublished) {
    await publishStyles(request, draft.publishedRevision);
    draft = await loadDraft(request);
  }
  const published = await loadDesign(request);
  expect(draft.unpublished).toBe(false);
  const failures: string[] = [];
  for (const [index, layout] of layouts.entries()) {
    const slug = `diff-${DIFF_SEED}-${index}-${unique()}`;
    const title = `Diff ${index}`;
    const id = await createPage(request, title, layout, slug);
    const { rev } = await getPage(request, id);
    const blank = await api(request, "PUT", `/_emdash/api/content/emvb_pages/${id}`, {
      data: { canvas_mode: "blank" },
      _rev: rev,
    });
    expect(blank.status).toBe(200);
    await publishPage(request, id);
    const preview = await api(
      request,
      "POST",
      `/_emdash/api/content/emvb_pages/${id}/preview-url`,
      {},
    );
    const previewUrl = String((preview.json?.["data"] as { url?: string } | undefined)?.url);

    await openEditor(page, id);
    const frame = page.frameLocator("iframe[data-emvb-canvas]");
    await expect(frame.locator(".emvb-root")).toBeAttached();
    await frame
      .locator("head")
      .evaluate(
        (head, css) => head.insertAdjacentHTML("beforeend", `<style>${css}</style>`),
        Object.keys(CANVAS_ONLY_CSS).join(""),
      );
    const canvasSnap = await snapshot(frame);
    // A desktop page is laid out 1440 px wide on the canvas (D-046, W1171-2), less its own scrollbar.
    const canvasScrollbar = await frame
      .locator("html")
      .evaluate((html) => window.innerWidth - html.clientWidth);
    // vh units resolve against the canvas frame's height, so the other targets get the same one.
    const canvasHeight = await frame.locator("html").evaluate(() => window.innerHeight);
    const context = await browser.newContext({
      baseURL: testInfo.project.use.baseURL,
      // Cookies only: Firefox writes a state's localStorage with a script, and scripts are off.
      storageState: {
        cookies: (
          JSON.parse(readFileSync(String(testInfo.project.use.storageState), "utf8")) as {
            cookies: Cookie[];
          }
        ).cookies,
        origins: [],
      },
      javaScriptEnabled: false,
      // The width the canvas lays a desktop page out at (D-025, W-158).
      viewport: { width: DEVICE_PREVIEW_PX.desktop, height: 900 },
    });
    const { files } = buildSiteExport({
      pages: [{ id, title, slug, layout }],
      parts: [],
      design: published.design as never,
    });
    await context.route("http://export.test/**", (route) => {
      const file = files.find((f) => `http://export.test/${f.path}` === route.request().url());
      return file
        ? route.fulfill({
            body: typeof file.data === "string" ? file.data : Buffer.from(file.data),
            contentType: file.path.endsWith(".css") ? "text/css" : "text/html",
          })
        : route.fulfill({ status: 404 });
    });
    const other = await context.newPage();
    const take = async (url: string) => {
      await other.goto(url);
      // The same content width as the canvas's, whatever each scrollbar takes.
      const scrollbar = await other.evaluate(
        () => window.innerWidth - document.documentElement.clientWidth,
      );
      await other.setViewportSize({
        width: DEVICE_PREVIEW_PX.desktop - canvasScrollbar + scrollbar,
        height: canvasHeight,
      });
      return snapshot(other);
    };
    const targets = {
      preview: await take(previewUrl),
      published: await take(`/${slug}`),
      export: await take(`http://export.test/${slug}/index.html`),
    };
    await context.close();
    const replay = `EMVB_DIFF_SEED=${DIFF_SEED} (layout ${index}): ${JSON.stringify(layout)}`;
    for (const [name, snap] of Object.entries(targets)) {
      const found = differences(canvasSnap, snap);
      if (found.length > 0) failures.push(`canvas vs ${name}, ${replay}\n  ${found.join("\n  ")}`);
    }
  }
  expect(failures).toEqual([]);
});

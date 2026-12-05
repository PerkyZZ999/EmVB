import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import {
  api,
  createPage,
  createThemePart,
  publishPage,
  publishThemePart,
  setUpEmvbOnce,
  storedLayout,
} from "./support/api.ts";
import { canvas, openEditor, overlay, saveDraft, unique } from "./support/helpers.ts";

/**
 * W-1172: what has to work in every engine. Run here on Chromium like every spec, and in Firefox,
 * WebKit and on touch phones by `bun run e2e:browsers e2e/engines.e2e.ts` (the phones take the
 * tests tagged @touch). Real devices are not covered: see docs/guides/browsers.md.
 * W1172-1: WebKit runs no listener in the script-less canvas frame, so the canvas takes pointer,
 * drag and key events on its input layer in the editor document; these tests are its proof.
 */

setUpEmvbOnce();

type Node = {
  id: string;
  type: string;
  props: Record<string, unknown>;
  htmlId?: string;
  children?: Node[];
};
type Tree = { id: string; type: string; props?: { text?: string }; children?: Tree[] };

const heading = (id: string, text: string, level = 2): Node => ({
  id,
  type: "heading",
  props: { text, level },
});
const text = (id: string, value: string): Node => ({ id, type: "text", props: { text: value } });
const layoutOf = (children: Node[]) => ({
  schemaVersion: 18,
  root: { id: "root0001", type: "container", props: {}, children },
});

test("a click on the canvas selects an element, and Delete removes it", async ({
  page,
  request,
}) => {
  const id = await createPage(
    request,
    "Engines click",
    layoutOf([heading("head0001", "Pick me", 1), heading("head0002", "Stay")]),
    `engines-click-${unique()}`,
  );
  await openEditor(page, id, "Pick me");
  await canvas(page).getByRole("heading", { name: "Pick me" }).click();
  await expect(overlay(page).locator('[data-emvb-selected="head0001"]')).toBeVisible();
  await page.keyboard.press("Delete");
  await expect(canvas(page).getByRole("heading", { name: "Pick me" })).toHaveCount(0);
});

test("the canvas shows hover outlines, scrolls by wheel, selects text by drag and edits by double-click", async ({
  page,
  request,
}) => {
  const id = await createPage(
    request,
    "Engines canvas input",
    layoutOf([
      heading("head0001", "Hover me", 1),
      ...Array.from({ length: 120 }, (_, n) =>
        text(`text${String(n).padStart(4, "0")}`, `Row ${n}`),
      ),
      heading("head0002", "Bottom"),
    ]),
    `engines-input-${unique()}`,
  );
  await openEditor(page, id, "Hover me");
  const frame = canvas(page);
  const top = frame.getByRole("heading", { name: "Hover me" });
  const box = await top.boundingBox();
  if (!box) throw new Error("no heading box");

  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect(overlay(page).locator(".emvb-outline-hover")).toBeVisible();

  // Drag across the heading's text: the canvas text is selected, as in a page.
  await page.mouse.move(box.x + 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 2, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  const selected = () =>
    frame.locator("body").evaluate((body) => body.ownerDocument.getSelection()?.toString() ?? "");
  await expect.poll(selected).toContain("Hover");

  const scrolled = () =>
    frame.locator("body").evaluate((body) => body.ownerDocument.scrollingElement?.scrollTop ?? 0);
  expect(await scrolled()).toBe(0);
  await page.mouse.wheel(0, 400);
  await expect.poll(scrolled).toBeGreaterThan(0);
  await page.mouse.wheel(0, -2000);
  await expect.poll(scrolled).toBe(0);

  await top.dblclick();
  const field = overlay(page).getByRole("textbox", { name: "Edit text" });
  await expect(field).toBeVisible();
  await field.fill("Edited in place");
  await field.press("Enter");
  await expect(frame.getByRole("heading", { name: "Edited in place" })).toBeVisible();
});

test("editor smoke: add, move, delete, undo, save, publish and preview", async ({
  page,
  request,
  context,
}) => {
  const slug = `engines-${unique()}`;
  const id = await createPage(
    request,
    "Engines smoke",
    layoutOf([
      heading("head0001", "Alpha", 1),
      heading("head0002", "Beta"),
      { id: "box00001", type: "container", props: {}, children: [heading("head0003", "Inside")] },
    ]),
    slug,
  );
  await openEditor(page, id, "Alpha");
  const frame = canvas(page);

  // Add: native drag and drop from the Heading tile to just below Alpha.
  const tile = overlay(page).locator('[data-emvb-add-tile="heading"]');
  await tile.scrollIntoViewIfNeeded();
  const tileBox = await tile.boundingBox();
  const alphaBox = await frame.getByRole("heading", { name: "Alpha" }).boundingBox();
  if (!tileBox || !alphaBox) throw new Error("no tile or Alpha box");
  await page.mouse.move(tileBox.x + tileBox.width / 2, tileBox.y + tileBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(alphaBox.x + alphaBox.width / 2, alphaBox.y + alphaBox.height + 8, {
    steps: 16,
  });
  await page.mouse.up();
  await expect(frame.getByRole("heading", { name: "Heading", exact: true })).toBeVisible();

  // Move: Beta by its move handle onto Inside.
  await frame.getByRole("heading", { name: "Beta" }).click();
  const handle = overlay(page).getByRole("button", { name: "Move element" });
  await expect(handle).toBeVisible();
  const handleBox = await handle.boundingBox();
  const insideBox = await frame.getByRole("heading", { name: "Inside" }).boundingBox();
  if (!handleBox || !insideBox) throw new Error("no handle or Inside box");
  await page.mouse.move(handleBox.x + handleBox.width / 2, handleBox.y + handleBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(insideBox.x + insideBox.width / 2, insideBox.y + insideBox.height / 2, {
    steps: 16,
  });
  await page.mouse.up();

  // Delete Alpha, then undo it.
  await frame.getByRole("heading", { name: "Alpha" }).click();
  await overlay(page).getByRole("button", { name: "Delete element" }).click();
  await expect(frame.getByRole("heading", { name: "Alpha" })).toHaveCount(0);
  await overlay(page).locator("[data-emvb-canvas-input]").press("ControlOrMeta+z");
  await expect(frame.getByRole("heading", { name: "Alpha" })).toBeVisible();

  await saveDraft(page);
  const stored = await storedLayout<{ root: Tree }>(request, id);
  const texts = (nodes: Tree[] = []) => nodes.map((n) => n.props?.text ?? n.id);
  expect(texts(stored.root.children)).toEqual(["Alpha", "Heading", "box00001"]);
  const box = stored.root.children?.find((n) => n.id === "box00001");
  expect(texts(box?.children).toSorted()).toEqual(["Beta", "Inside"]);

  // Nightly specs on the shared demo may leave a Site styles draft: the button then reads "Publish (site styles unpublished)".
  await overlay(page)
    .getByRole("button", { name: /^Publish( \(|$)/ })
    .click();
  await expect(overlay(page).locator(".emvb-status")).toHaveText("Published");

  // The preview (the draft) and the published page show the saved tree in its order.
  const expected = ["Alpha", "Heading", ...texts(box?.children)];
  const popup = context.waitForEvent("page");
  await overlay(page)
    .getByRole("button", { name: "Preview (opens in a new tab)", exact: true })
    .click();
  const preview = await popup;
  await expect(preview.getByRole("heading")).toHaveText(expected);
  await preview.close();
  await page.goto(`/${slug}`);
  await expect(page.getByRole("heading")).toHaveText(expected);
});

async function publish(page: Page, request: APIRequestContext, children: Node[], query = "") {
  const slug = `touch-${unique()}`;
  await publishPage(request, await createPage(request, "Touch", layoutOf(children), slug));
  await page.goto(`/${slug}${query}`);
}

test.describe("touch", () => {
  // A phone-sized touch screen; the phone projects add mobile emulation where the engine has it.
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test("tabs, accordion and menu open by tap @touch", async ({ page, request }) => {
    await publish(page, request, [
      {
        id: "menu0001",
        type: "menu",
        props: { direction: "row", label: "Primary" },
        children: [
          {
            id: "item0001",
            type: "menu-item",
            props: { text: "Shop" },
            children: [
              {
                id: "item0002",
                type: "menu-item",
                props: { text: "Boots", href: "/boots" },
                children: [],
              },
            ],
          },
        ],
      },
      {
        id: "tabs0001",
        type: "tabs",
        props: {},
        children: [
          {
            id: "tabp0001",
            type: "tab-panel",
            props: { label: "First" },
            children: [text("tx01", "One")],
          },
          {
            id: "tabp0002",
            type: "tab-panel",
            props: { label: "Second" },
            children: [text("tx02", "Two")],
          },
        ],
      },
      {
        id: "acco0001",
        type: "accordion",
        props: {},
        children: [
          {
            id: "acci0001",
            type: "accordion-item",
            props: { summary: "Shipping" },
            children: [text("tx03", "Ships in two days")],
          },
        ],
      },
    ]);
    const nav = page.getByRole("navigation", { name: "Primary" });
    const boots = nav.getByRole("link", { name: "Boots" });
    await expect(boots).toBeHidden();
    const shop = nav.locator("summary", { hasText: "Shop" });
    await shop.tap();
    await expect(boots).toBeVisible();
    // A second tap closes it (the open panel covers the content under the menu).
    await shop.tap();
    await expect(boots).toBeHidden();

    await page.getByRole("tab", { name: "Second" }).tap();
    await expect(page.getByRole("tab", { name: "Second" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.getByText("Two", { exact: true })).toBeVisible();
    await expect(page.getByText("One", { exact: true })).toBeHidden();

    const body = page.getByText("Ships in two days");
    await expect(body).toBeHidden();
    await page.locator("summary", { hasText: "Shipping" }).tap();
    await expect(body).toBeVisible();
  });

  test("a carousel steps by tapping Next and its dots @touch", async ({ page, request }) => {
    await publish(page, request, [
      {
        id: "caro0001",
        type: "carousel",
        props: { label: "Stories", dots: true, arrows: true },
        children: [1, 2, 3].map((n) => ({
          id: `slid000${n}`,
          type: "carousel-slide",
          props: {},
          children: [text(`slte000${n}`, `Slide ${n}`)],
        })),
      },
    ]);
    const region = page.getByRole("region", { name: "Stories" });
    const current = () =>
      region
        .locator(".emvb-carousel-dots button")
        .evaluateAll((all) => all.findIndex((b) => b.getAttribute("aria-current") === "true"));
    await expect.poll(current).toBe(0);
    await region.getByRole("button", { name: "Next slide" }).tap();
    await expect.poll(current).toBe(1);
    await region.locator(".emvb-carousel-dots button").nth(2).tap();
    await expect.poll(current).toBe(2);
    await expect(region.getByText("Slide 3")).toBeInViewport();
  });

  test("a popup opens on a tap of its trigger and closes on a tap of Close @touch", async ({
    page,
    request,
  }) => {
    const tag = unique();
    const title = `Touch promo ${tag}`;
    const popupId = await createThemePart(request, {
      title,
      partType: "popup",
      slug: `touch-promo-${tag}`,
      triggers: {
        schemaVersion: 1,
        open: [{ type: "click", selector: "#open-offer" }],
        advanced: { urlParams: [{ name: "touch", value: tag }] },
      },
    });
    try {
      await publishThemePart(request, popupId);
      await publish(
        page,
        request,
        [{ id: "butn0001", type: "button", props: { text: "Open offer" }, htmlId: "open-offer" }],
        `?touch=${tag}`,
      );
      const dialog = page.getByRole("dialog", { name: title });
      await expect(dialog).toBeHidden();
      await page.getByRole("button", { name: "Open offer" }).tap();
      await expect(dialog).toBeVisible();
      await dialog.getByRole("button", { name: "Close" }).tap();
      await expect(dialog).toBeHidden();
    } finally {
      // A published popup for the whole site would sit on every later spec's pages.
      await api(request, "DELETE", `/_emdash/api/content/emvb_theme_parts/${popupId}`);
    }
  });
});

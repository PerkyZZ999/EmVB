import { expect, test } from "@playwright/test";
import { createPage, setUpEmvbOnce } from "./support/api.ts";
import { openEditor, openLayers, overlay, unique } from "./support/helpers.ts";

setUpEmvbOnce();

const tallLayout = (text: string) => ({
  schemaVersion: 17,
  root: {
    id: "root0001",
    type: "container",
    props: {},
    children: [
      { id: "head0001", type: "heading", props: { text, level: 1 } },
      {
        id: "space0001",
        type: "div-block",
        props: {},
        children: [],
        style: { minHeight: { value: 2400, unit: "px" } },
      },
      { id: "head0002", type: "heading", props: { text: "Far down heading", level: 2 } },
      {
        id: "space0002",
        type: "div-block",
        props: {},
        children: [],
        style: { minHeight: { value: 800, unit: "px" } },
      },
    ],
  },
});

test("wheel scrolling over the canvas stays instant when host CSS asks for smooth scrolling (W-1196)", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  const text = `Smooth host ${unique()}`;
  const id = await createPage(request, text, tallLayout(text), `smooth-host-${unique()}`);
  await openEditor(page, id, text);

  const iframe = page.locator("iframe[data-emvb-canvas]");
  // Kameli and many sites set this globally; the canvas loads the host's stylesheets (W-327).
  await iframe.evaluate((el: HTMLIFrameElement) => {
    const doc = el.contentDocument;
    if (!doc) return;
    const style = doc.createElement("style");
    style.textContent = "html { scroll-behavior: smooth; }";
    doc.head.append(style);
    if (doc.scrollingElement) doc.scrollingElement.scrollTop = 0;
  });
  const box = await iframe.boundingBox();
  if (!box) throw new Error("no canvas box");
  await page.mouse.move(box.x + box.width / 2, box.y + 200);
  for (let i = 0; i < 5; i += 1) await page.mouse.wheel(0, 120);
  await page.waitForTimeout(150);
  const scrollTop = await iframe.evaluate(
    (el: HTMLIFrameElement) => el.contentDocument?.scrollingElement?.scrollTop ?? -1,
  );
  expect(scrollTop).toBeGreaterThan(550);
});

test("selecting an off-screen layer scrolls the canvas to it (W-1196)", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  const text = `Layer reveal ${unique()}`;
  const id = await createPage(request, text, tallLayout(text), `layer-reveal-${unique()}`);
  await openEditor(page, id, text);
  await openLayers(page);

  const iframe = page.locator("iframe[data-emvb-canvas]");
  await iframe.evaluate((el: HTMLIFrameElement) => {
    if (el.contentDocument?.scrollingElement) el.contentDocument.scrollingElement.scrollTop = 0;
  });
  await overlay(page).locator('[data-emvb-layer="head0002"] .emvb-layer-select').click();
  await expect(overlay(page).locator("[data-emvb-selected]")).toHaveAttribute(
    "data-emvb-selected",
    "head0002",
  );
  await expect
    .poll(() =>
      iframe.evaluate(
        (el: HTMLIFrameElement) => el.contentDocument?.scrollingElement?.scrollTop ?? -1,
      ),
    )
    .toBeGreaterThan(500);
  const gapBelow = await iframe.evaluate((el: HTMLIFrameElement) => {
    const selected = el.contentDocument?.querySelector('[data-emvb-id="head0002"]');
    const view = el.contentWindow;
    if (!selected || !view) return -1;
    return view.innerHeight - selected.getBoundingClientRect().bottom;
  });
  expect(Math.abs(gapBelow - 24)).toBeLessThan(2);
});

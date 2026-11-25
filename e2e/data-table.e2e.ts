import { expect, test } from "@playwright/test";
import { api, createPage, publishPage, setUpEmvbOnce } from "./support/api.ts";
import { canvas, openEditor, overlay, saveDraft, unique } from "./support/helpers.ts";

setUpEmvbOnce();

const layout = (children: unknown[] = []) => ({
  schemaVersion: 18,
  root: { id: "root0001", type: "container", props: {}, children },
});

test("W-1113: edit a manual table and scroll its columns at a phone width", async ({
  page,
  request,
}) => {
  const slug = `data-table-${unique()}`;
  const id = await createPage(request, "Data table", layout(), slug);
  await openEditor(page, id);
  await overlay(page).getByRole("tab", { name: "Add", exact: true }).click();
  await overlay(page).locator('[data-emvb-add-tile="data-table"]').click();
  const panel = overlay(page);
  await panel.getByLabel("Caption", { exact: true }).fill("Plans and coverage");
  await panel
    .getByLabel("Column headings", { exact: true })
    .fill("Plan\nPrice\nBilling\nUsers\nSpaces");
  await panel.getByLabel("Manual rows", { exact: true }).fill("Team | $20 | Monthly | 10 | 2");
  await panel.getByLabel("Caption", { exact: true }).focus();
  await expect(canvas(page).getByRole("table", { name: "Plans and coverage" })).toBeVisible();
  await saveDraft(page);
  await publishPage(request, id);

  await page.setViewportSize({ width: 390, height: 820 });
  await page.goto(`/${slug}`);
  const table = page.getByRole("table", { name: "Plans and coverage" });
  await expect(table.getByRole("columnheader")).toHaveCount(5);
  await expect(table.getByRole("cell", { name: "Monthly" })).toBeVisible();
  const scroller = page.getByRole("region", { name: "Scrollable data table" });
  await scroller.focus();
  await expect(scroller).toBeFocused();
  expect(await scroller.evaluate((region) => region.scrollWidth > region.clientWidth)).toBe(true);
  expect(await page.locator("html").evaluate((html) => html.scrollWidth)).toBeLessThanOrEqual(390);
});

test("W-1113: a collection table maps published entries to their columns", async ({
  page,
  request,
}) => {
  const slug = `collection-table-${unique()}`;
  const draftTitle = `Draft ${slug}`;
  const draft = await api(request, "POST", "/_emdash/api/content/posts", {
    slug,
    data: { title: draftTitle, excerpt: "The reader should never see this draft." },
  });
  expect(draft.status).toBe(201);
  const id = await createPage(
    request,
    "Published entries",
    layout([
      {
        id: "table001",
        type: "data-table",
        props: {
          caption: "Published articles",
          columns: ["Title", "Excerpt"],
          collection: "posts",
          fields: ["title", "excerpt"],
          limit: 50,
        },
      },
    ]),
    slug,
  );
  await publishPage(request, id);
  await page.goto(`/${slug}`);
  const table = page.getByRole("table", { name: "Published articles" });
  await expect(table.getByRole("cell", { name: "Welcome", exact: true })).toBeVisible();
  await expect(table.getByRole("cell", { name: draftTitle })).toHaveCount(0);
});

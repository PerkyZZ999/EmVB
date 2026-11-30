import { expect, test } from "@playwright/test";
import { createPage, setUpEmvbOnce } from "./support/api.ts";
import { openEditor, openLayers, overlay, unique } from "./support/helpers.ts";

setUpEmvbOnce();

test("W-1138: a Loop's Collection is picked from the site's collections with the keyboard", async ({
  page,
  request,
}) => {
  const layout = {
    schemaVersion: 18,
    root: {
      id: "root0001",
      type: "container",
      props: {},
      children: [{ id: "loop0001", type: "loop", props: {}, children: [] }],
    },
  };
  const pageId = await createPage(request, "Collection picker", layout, `w1138-${unique()}`);
  await openEditor(page, pageId);
  await openLayers(page);
  await overlay(page).locator(".emvb-layer-select", { hasText: /^Loop/ }).first().click();
  const picker = overlay(page).locator('[data-emvb-collection-picker="list"]');
  const list = picker.getByRole("combobox", { name: "Collection", exact: true });
  await expect(list).toContainText("No collection");
  await list.focus();
  await page.keyboard.press("Enter");
  const posts = page.getByRole("option", { name: "Posts", exact: true });
  await expect(posts).toBeVisible();
  // EmVB's own hidden collections are not offered.
  await expect(page.getByRole("option", { name: /EmVB/ })).toHaveCount(0);
  await posts.focus();
  await page.keyboard.press("Enter");
  await expect(list).toContainText("Posts");
  await expect(picker.getByRole("textbox", { name: "Collection slug" })).toHaveValue("posts");
});

test("W-1148: a Loop filter condition is added from the collection's fields with the keyboard", async ({
  page,
  request,
}) => {
  const layout = {
    schemaVersion: 18,
    root: {
      id: "root0001",
      type: "container",
      props: {},
      children: [{ id: "loop0001", type: "loop", props: { collection: "posts" }, children: [] }],
    },
  };
  const pageId = await createPage(request, "Filter picker", layout, `w1148-${unique()}`);
  await openEditor(page, pageId);
  await openLayers(page);
  await overlay(page).locator(".emvb-layer-select", { hasText: /^Loop/ }).first().click();
  const picker = overlay(page).locator('[data-emvb-filter-picker="list"]');
  const fieldList = picker.getByRole("combobox", { name: "Filter field", exact: true });
  await fieldList.focus();
  await page.keyboard.press("Enter");
  const title = page.getByRole("option", { name: "Title", exact: true });
  await expect(title).toBeVisible();
  await title.focus();
  await page.keyboard.press("Enter");
  await expect(fieldList).toContainText("Title");
  const value = picker.getByRole("textbox", { name: "Filter value", exact: true });
  await value.fill("Hello world");
  await value.press("Enter");
  await expect(
    picker.getByRole("textbox", { name: "Only entries where", exact: true }),
  ).toHaveValue("title=Hello world");
});

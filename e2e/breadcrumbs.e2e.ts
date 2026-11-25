import { expect, test } from "@playwright/test";
import { createPage, publishPage, setUpEmvbOnce } from "./support/api.ts";
import { canvas, openEditor, overlay, saveDraft, unique } from "./support/helpers.ts";

setUpEmvbOnce();

test("W-1110: add and publish Breadcrumbs for the current page", async ({ page, request }) => {
  const slug = `breadcrumb-${unique()}`;
  const id = await createPage(
    request,
    "Example page",
    { schemaVersion: 18, root: { id: "root0001", type: "container", props: {}, children: [] } },
    slug,
  );
  await openEditor(page, id);
  await overlay(page).getByRole("tab", { name: "Add", exact: true }).click();
  await overlay(page).locator('[data-emvb-add-tile="breadcrumbs"]').click();
  await expect(
    canvas(page).getByRole("navigation", { name: "Breadcrumb", exact: true }),
  ).toBeVisible();
  await saveDraft(page);
  await publishPage(request, id);
  await page.goto(`/${slug}`);

  const trail = page.getByRole("navigation", { name: "Breadcrumb", exact: true });
  await expect(trail.getByRole("link", { name: "Home", exact: true })).toHaveAttribute("href", "/");
  await expect(trail.locator('[aria-current="page"]')).toHaveText("Example page");
  await expect(trail.locator('[itemtype="https://schema.org/BreadcrumbList"]')).toHaveCount(1);
  await expect(trail.locator('data[itemprop="position"]')).toHaveCount(2);
});

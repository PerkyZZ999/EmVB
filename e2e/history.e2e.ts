import { expect, test } from "@playwright/test";
import { createPage, setUpEmvbOnce, storedLayout } from "./support/api.ts";
import { signInSecondDevUser } from "./support/roles.ts";
import { canvas, openEditor, overlay, saveDraft, unique } from "./support/helpers.ts";

const layoutFor = () => ({
  schemaVersion: 17,
  root: {
    id: "root0001",
    type: "container",
    props: {},
    style: { flexDirection: "column", gap: { value: 16, unit: "px" } },
    children: [
      { id: "head0001", type: "heading", props: { text: "Keep me", level: 1 } },
      { id: "head0002", type: "heading", props: { text: "Other", level: 2 } },
    ],
  },
});

test.describe.configure({ mode: "serial" });

setUpEmvbOnce();

test("Ctrl+Z restores a deleted element and Ctrl+Y removes it again", async ({ page, request }) => {
  const id = await createPage(request, "Undo", layoutFor(), `undo-${unique()}`);
  await openEditor(page, id);
  await canvas(page).getByRole("heading", { name: "Keep me" }).click();
  await page.keyboard.press("Delete");
  await expect(canvas(page).getByRole("heading", { name: "Keep me" })).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(canvas(page).getByRole("heading", { name: "Keep me" })).toBeVisible();
  await saveDraft(page);
  const restored = await storedLayout<{
    root: { children: Array<{ id: string }> };
  }>(request, id);
  expect(restored.root.children.map((child) => child.id)).toEqual(["head0001", "head0002"]);

  await page.keyboard.press("ControlOrMeta+y");
  await expect(canvas(page).getByRole("heading", { name: "Keep me" })).toHaveCount(0);
  await saveDraft(page);
  const redone = await storedLayout<{
    root: { children: Array<{ id: string }> };
  }>(request, id);
  expect(redone.root.children.map((child) => child.id)).toEqual(["head0002"]);
});

test("W-1109: saved undo survives reopening, and discarded edits and other accounts are isolated", async ({
  page,
  request,
  browser,
}, testInfo) => {
  const suffix = unique();
  const id = await createPage(request, "Saved undo", layoutFor(), `saved-undo-${suffix}`);
  const previous = () => canvas(page).getByRole("heading", { name: "Keep me" });
  const other = () => canvas(page).getByRole("heading", { name: "Other" });
  await openEditor(page, id);
  await previous().click();
  await page.keyboard.press("Delete");
  await expect(previous()).toHaveCount(0);
  await saveDraft(page);

  await openEditor(page, id, "Other");
  await other().click();
  await page.keyboard.press("Delete");
  await expect(other()).toHaveCount(0);
  await overlay(page).getByRole("button", { name: "Exit", exact: true }).click();
  await page.getByRole("button", { name: "Discard changes", exact: true }).click();
  await expect(page).not.toHaveURL(/\/editor\?/);

  await openEditor(page, id, "Other");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(previous()).toBeVisible();
  await expect(other()).toBeVisible();

  // Start signed out: a context inherits the project's sign-in, and the dev sign-in would then
  // move the primary admin's shared server session to the second account.
  const second = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  try {
    await signInSecondDevUser(second, testInfo.project.name, suffix);
    const secondPage = await second.newPage();
    await openEditor(secondPage, id, "Other");
    await expect(
      overlay(secondPage).getByRole("button", { name: "Undo", exact: true }),
    ).toBeDisabled();
    await expect(canvas(secondPage).getByRole("heading", { name: "Keep me" })).toHaveCount(0);
  } finally {
    await second.close();
  }
});

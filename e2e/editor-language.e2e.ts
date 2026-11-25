import { expect, test } from "@playwright/test";
import { createPage, setUpEmvbOnce } from "./support/api.ts";
import { canvas, openEditor, overlay, unique } from "./support/helpers.ts";

setUpEmvbOnce();

test("W-1116: follow the French EmDash locale when adding and publishing an element", async ({
  context,
  page,
  request,
}, info) => {
  const url = info.project.use.baseURL;
  if (!url) throw new Error("No base URL for the EmDash demo.");
  await context.addCookies([{ name: "emdash-locale", value: "fr", url }]);
  const slug = `editor-fr-${unique()}`;
  const id = await createPage(
    request,
    "Présentation",
    { schemaVersion: 18, root: { id: "root0001", type: "container", props: {}, children: [] } },
    slug,
  );
  await openEditor(page, id);
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");

  const editor = overlay(page);
  await expect(editor.getByRole("button", { name: "Quitter", exact: true })).toBeVisible();
  const styles = editor.getByRole("button", { name: "Styles du site", exact: true });
  await styles.click();
  await expect(editor.getByRole("heading", { name: "Styles du site" })).toBeVisible();
  await editor.getByRole("button", { name: "Fermer les styles du site" }).click();
  await expect(styles).toBeFocused();
  await editor.getByRole("tab", { name: "Ajouter", exact: true }).click();
  await editor.getByRole("searchbox", { name: "Rechercher des éléments" }).fill("Titre");
  const tile = editor.locator('[data-emvb-add-tile="heading"]');
  await expect(tile).toHaveText("Titre");
  await tile.click();
  await editor.getByLabel("Texte", { exact: true }).fill("Bienvenue à Montréal");
  await editor.getByLabel("Niveau", { exact: true }).focus();
  await expect(editor.getByRole("heading", { name: "Données dynamiques" })).toBeVisible();
  await expect(canvas(page).getByRole("heading", { name: "Bienvenue à Montréal" })).toBeVisible();
  await editor.getByRole("tab", { name: "Calques", exact: true }).click();
  await expect(editor.getByRole("tree", { name: "Calques" })).toBeVisible();
  await editor.getByRole("button", { name: /^Enregistrer le brouillon/ }).click();
  await expect(editor.locator('[data-emvb-save="saved"]')).toHaveText("Enregistré");
  await editor.getByRole("button", { name: "Publier", exact: true }).click();
  await expect(editor.locator('[data-status="published"]')).toHaveText("Publié");
  await page.goto(`/${slug}`);
  await expect(page.getByRole("heading", { name: "Bienvenue à Montréal" })).toBeVisible();
});

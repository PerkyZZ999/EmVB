import { expect, type Page, test } from "@playwright/test";
import { englishIn } from "../packages/emvb/test/dom/english.ts";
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

/** The editor's text and accessible names, with its portaled dialogs, menus and lists. */
const editorStrings = (page: Page) =>
  page.evaluate(() => {
    const roots = document.querySelectorAll(
      '[data-emvb-editor], .emvb-pages, [role="dialog"], [role="menu"], [role="listbox"]',
    );
    const out = new Set<string>();
    for (const root of roots) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode())
        if (!node.parentElement?.closest("script, style, iframe, code, pre, textarea"))
          out.add(node.textContent ?? "");
      for (const el of [root, ...root.querySelectorAll("*")])
        for (const name of ["aria-label", "title", "placeholder", "alt"])
          out.add(el.getAttribute(name) ?? "");
    }
    return [...out].map((s) => s.replace(/\s+/g, " ").trim()).filter((s) => /\p{L}/u.test(s));
  });

test("W-1125: no English in the French editor's panels, Style sections, palette and dialogs", async ({
  context,
  page,
  request,
}, info) => {
  const url = info.project.use.baseURL;
  if (!url) throw new Error("No base URL for the EmDash demo.");
  await context.addCookies([{ name: "emdash-locale", value: "fr", url }]);
  const id = await createPage(
    request,
    "Accueil",
    {
      schemaVersion: 18,
      root: {
        id: "root0001",
        type: "container",
        props: {},
        children: [{ id: "head0001", type: "heading", props: { text: "Bonjour", level: 2 } }],
      },
    },
    `editor-fr-all-${unique()}`,
  );
  await openEditor(page, id, "Bonjour");
  const editor = overlay(page);
  // Stored data, and the labels the demos' sample extensions bring in their own words.
  const allow = [
    "Accueil",
    "Bonjour",
    "EmVB",
    "About Hello",
    // Site styles variables the type scale created on the demo: stored names.
    ...["XS", "S", "M", "L"].map((size) => `Text ${size}`),
    ...["S", "M", "L"].map((size) => `Heading ${size}`),
    "This panel comes from the emvb-ext-hello sample. It cannot inject global admin CSS.",
    "title",
  ];
  // The UI kits the demos install name their elements in English; extension labels stay as declared.
  allow.push(
    ...(await editor.locator("[data-emvb-extensions] [data-emvb-add-tile]").allInnerTexts()),
  );
  const check = async (surface: string) =>
    expect({ surface, english: englishIn(await editorStrings(page), allow) }).toEqual({
      surface,
      english: [],
    });

  await check("Page settings and Add");
  await editor.getByRole("tab", { name: "Calques", exact: true }).click();
  await editor.getByRole("treeitem").filter({ hasText: "Bonjour" }).click();
  await check("Layers and Content");
  await editor.getByRole("tab", { name: "Style", exact: true }).click();
  const sections = editor.locator("[data-emvb-section]");
  for (let i = 0; i < (await sections.count()); i++) {
    const section = sections.nth(i);
    // oxlint-disable-next-line no-await-in-loop -- opens each Style section in turn
    if ((await section.getAttribute("aria-expanded")) !== "true") await section.click();
  }
  await check("Style sections");
  await editor.getByRole("button", { name: "Styles du site", exact: true }).click();
  await expect(editor.getByRole("heading", { name: "Styles du site" })).toBeVisible();
  await check("Site styles");
  await editor.getByRole("button", { name: "Fermer les styles du site" }).click();
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("dialog")).toBeVisible();
  await check("Command palette");
  await page.keyboard.press("Escape");
  await editor.getByRole("button", { name: "Raccourcis clavier", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Raccourcis clavier" })).toBeVisible();
  await check("Keyboard shortcuts");
  await page.keyboard.press("Escape");
  await editor.locator("[data-emvb-a11y-open]").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await check("Accessibility check");
});

test("W-1125: no English on the French admin pages and their dialogs", async ({
  context,
  page,
  request,
}, info) => {
  const url = info.project.use.baseURL;
  if (!url) throw new Error("No base URL for the EmDash demo.");
  await context.addCookies([{ name: "emdash-locale", value: "fr", url }]);
  const title = `Accueil ${unique()}`;
  await createPage(
    request,
    title,
    { schemaVersion: 18, root: { id: "root0001", type: "container", props: {}, children: [] } },
    `admin-fr-${unique()}`,
  );
  // Stored data: the pages, theme parts and collections other specs leave on the shared demo.
  const stored = async () =>
    page
      .locator(".emvb-row-title, .emvb-row-slug, [data-emvb-collection] td:first-child")
      .allInnerTexts();
  const check = async (surface: string) => {
    const data = (await stored()).flatMap((text) => text.split("\n").map((line) => line.trim()));
    const allow = [
      "EmVB",
      "Theme Builder",
      "site-settings.json",
      ...data,
      ...data.map((text) => text.replace(/^\//, "")),
    ];
    expect({ surface, english: englishIn(await editorStrings(page), allow) }).toEqual({
      surface,
      english: [],
    });
  };
  const dialog = page.getByRole("dialog");
  const close = async () => {
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  };

  await page.goto("/_emdash/admin/plugins/emvb/pages");
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  await expect(page.getByRole("link", { name: title, exact: true })).toBeVisible();
  await check("Visual pages");
  for (const name of ["Nouvelle page", "Importer du HTML", "Importer depuis Elementor"]) {
    // oxlint-disable-next-line no-await-in-loop -- opens each dialog in turn
    await page.getByRole("button", { name, exact: true }).click();
    // oxlint-disable-next-line no-await-in-loop -- opens each dialog in turn
    await expect(dialog).toBeVisible();
    // oxlint-disable-next-line no-await-in-loop -- opens each dialog in turn
    await check(name);
    // oxlint-disable-next-line no-await-in-loop -- opens each dialog in turn
    await close();
  }
  await page.getByRole("button", { name: "Exporter des pages", exact: true }).click();
  await expect(dialog).toBeVisible();
  await check("Export pages");
  await close();

  await page.goto("/_emdash/admin/plugins/emvb/theme");
  await expect(page.getByRole("button", { name: "Nouvelle partie de thème" })).toBeVisible();
  await check("Theme Builder");
  await page.getByRole("button", { name: "Nouvelle partie de thème", exact: true }).click();
  await expect(dialog).toBeVisible();
  await check("New theme part");
  await close();

  await page.goto("/_emdash/admin/plugins/emvb/agents");
  await expect(page.locator('[data-emvb-agents="ready"]')).toBeVisible();
  await check("AI agents");

  await page.goto("/_emdash/admin/plugins/emvb/collections");
  // The rows are the stored data the check allows: wait until they are listed, not just loading.
  await expect(page.locator('[data-emvb-collections="ready"]')).toBeVisible();
  await check("Collections");
});

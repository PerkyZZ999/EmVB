import { expect, test, type APIRequestContext } from "@playwright/test";
import { api, publishPage, setUpEmvbOnce } from "./support/api.ts";
import { canvas, openEditor, overlay, unique } from "./support/helpers.ts";

/**
 * W-935 (D-068): one EmVB page row per locale. Both demos are English at / and French at /fr/;
 * a page without a French translation falls back to English and says so.
 */

test.describe.configure({ mode: "serial" });
setUpEmvbOnce();

const layoutSaying = (text: string, switcher = false) => ({
  schemaVersion: 18,
  root: {
    id: "root0001",
    type: "container",
    props: {},
    children: [
      { id: "head0001", type: "heading", props: { text, level: 1 } },
      ...(switcher ? [{ id: "lang0001", type: "language-switcher", props: {} }] : []),
    ],
  },
});

async function createIn(
  request: APIRequestContext,
  slug: string,
  text: string,
  locale: string,
  translationOf?: string,
  options: { switcher?: boolean; publish?: boolean; layout?: unknown } = {},
) {
  const created = await api(request, "POST", "/_emdash/api/content/emvb_pages", {
    data: { title: text, layout: options.layout ?? layoutSaying(text, options.switcher) },
    slug,
    locale,
    ...(translationOf ? { translationOf } : {}),
  });
  expect(created.status, JSON.stringify(created.json)).toBe(201);
  const id = (created.json?.["data"] as { item?: { id?: string } } | undefined)?.item?.id;
  if (!id) throw new Error("no id");
  if (options.publish !== false) await publishPage(request, id);
  return id;
}

test("each language gets its own layout, and a missing translation falls back to English", async ({
  page,
  request,
}) => {
  const slug = `bonjour-${unique()}`;
  const en = await createIn(request, slug, "Hello in English", "en");
  await createIn(request, slug, "Bonjour en français", "fr", en);
  const onlyEnglish = `only-en-${unique()}`;
  await createIn(request, onlyEnglish, "English only", "en");

  await page.goto(`/${slug}`);
  await expect(page.getByRole("heading", { level: 1, name: "Hello in English" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");

  await page.goto(`/fr/${slug}`);
  await expect(page.getByRole("heading", { level: 1, name: "Bonjour en français" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  await expect(page.locator("[data-emvb-fallback]")).toHaveCount(0);

  await page.goto(`/fr/${onlyEnglish}`);
  await expect(page.getByRole("heading", { level: 1, name: "English only" })).toBeVisible();
  await expect(page.locator("[data-emvb-fallback]")).toHaveAttribute("data-emvb-fallback", "en");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});

test("W-936: Translate this page makes a linked French draft with the layout and asks the agent", async ({
  page,
  request,
}) => {
  const slug = `traduire-${unique()}`;
  const en = await createIn(request, slug, "Translate me", "en");
  await openEditor(page, en, "Translate me");
  const ui = overlay(page);
  // The editor opens with nothing selected, so the right panel shows Page settings.
  const languages = ui.locator("[data-emvb-languages]");
  await expect(languages).toBeVisible({ timeout: 15_000 });
  await expect(languages.locator('[data-emvb-language="en"]')).toContainText("This page");
  await languages.locator('[data-emvb-language="fr"] [data-emvb-language-translate]').click();

  await expect(page).not.toHaveURL(new RegExp(`entry=${en}`), { timeout: 15_000 });
  await expect(canvas(page).getByRole("heading", { name: "Translate me" })).toBeVisible({
    timeout: 20_000,
  });
  const frId = new URL(page.url()).searchParams.get("entry");
  expect(frId).toBeTruthy();
  expect(frId).not.toBe(en);
  const linked = await api(request, "GET", `/_emdash/api/content/emvb_pages/${frId}/translations`);
  const locales = (
    (linked.json?.["data"] as { translations?: { locale: string }[] } | undefined)?.translations ??
    []
  ).map((t) => t.locale);
  expect(locales.toSorted()).toEqual(["en", "fr"]);
  await ui.getByRole("tab", { name: /^Agent/ }).click();
  await expect(ui.locator('[data-emvb-agent-request="open"]')).toContainText("into French");
});

test("W-937: the Language switcher links published translations only, with hreflang", async ({
  page,
  request,
}) => {
  const slug = `langues-${unique()}`;
  const en = await createIn(request, slug, "Switch me", "en", undefined, { switcher: true });
  await createIn(request, slug, "Change-moi", "fr", en, { switcher: true });
  await page.goto(`/${slug}`);
  const nav = page.getByRole("navigation", { name: "Languages" });
  await expect(nav.getByRole("link", { name: "English" })).toHaveAttribute("aria-current", "page");
  const french = nav.getByRole("link", { name: "Français" });
  await expect(french).toHaveAttribute("hreflang", "fr");
  await french.click();
  await expect(page).toHaveURL(new RegExp(`/fr/${slug}$`));
  await expect(page.getByRole("heading", { level: 1, name: "Change-moi" })).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Languages" }).getByRole("link", { name: "Français" }),
  ).toHaveAttribute("aria-current", "page");

  const draftSlug = `brouillon-${unique()}`;
  const onlyEn = await createIn(request, draftSlug, "Draft sibling", "en", undefined, {
    switcher: true,
  });
  await createIn(request, draftSlug, "Brouillon", "fr", onlyEn, { switcher: true, publish: false });
  await page.goto(`/${draftSlug}`);
  await expect(page.getByRole("heading", { level: 1, name: "Draft sibling" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Languages" })).toHaveCount(0);
});

test("W-1128: Loop filters, Data tables and Breadcrumbs speak the page's language", async ({
  page,
  request,
}) => {
  const layout = {
    schemaVersion: 18,
    root: {
      id: "root0001",
      type: "container",
      props: {},
      children: [
        { id: "trail001", type: "breadcrumbs", props: {} },
        {
          id: "loop0001",
          type: "loop",
          props: {
            collection: "nothing_here",
            filterTaxonomy: "category",
            sortControls: true,
            instantFilters: true,
          },
          children: [{ id: "title001", type: "post-title", props: { level: 2 } }],
        },
        {
          id: "table001",
          type: "data-table",
          props: { collection: "nothing_here", columns: ["Title"], fields: ["title"] },
        },
      ],
    },
  };
  const slug = `filtres-${unique()}`;
  const en = await createIn(request, slug, "Filters", "en", undefined, { layout });
  await createIn(request, slug, "Filtres", "fr", en, { layout });

  await page.goto(`/fr/${slug}`);
  const trail = page.getByRole("navigation", { name: "Fil d’Ariane", exact: true });
  await expect(trail.getByRole("link", { name: "Accueil", exact: true })).toBeVisible();
  const filters = page.getByRole("form", { name: "Filtrer les entrées" });
  await expect(filters.getByRole("combobox", { name: "Catégorie" })).toContainText(
    "Toutes les catégories",
  );
  await filters.getByRole("combobox", { name: "Trier par" }).selectOption("oldest");
  await expect(page.getByText("Aucune entrée correspondante.")).toBeVisible();
  await expect(page.getByText("Aucune entrée à afficher.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Tableau de données défilant" })).toBeVisible();
  await filters.getByRole("button", { name: "Appliquer les filtres" }).click();
  await expect(page.locator('[data-emvb-loop-filter="loop0001"]').getByRole("status")).toHaveText(
    "Résultats mis à jour.",
  );

  await page.goto(`/${slug}`);
  await expect(
    page
      .getByRole("navigation", { name: "Breadcrumb", exact: true })
      .getByRole("link", { name: "Home", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Apply filters" })).toBeVisible();
  await expect(page.getByText("No entries to display.")).toBeVisible();
});

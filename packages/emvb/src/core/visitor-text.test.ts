import { expect, test } from "bun:test";
import { renderPage } from "./render/index.ts";
import { emptyDesign } from "./schema/design.ts";
import type { Layout } from "./schema/layout.ts";
import { breadcrumbsForPage } from "./theme/breadcrumbs.ts";

const layout = (trailLabel?: string): Layout => ({
  schemaVersion: 18,
  root: {
    id: "root0001",
    type: "container",
    props: {},
    children: [
      { id: "trail001", type: "breadcrumbs", props: trailLabel ? { label: trailLabel } : {} },
      {
        id: "loop0001",
        type: "loop",
        props: { collection: "posts", filterTaxonomy: "category", sortControls: true },
        children: [{ id: "title001", type: "post-title", props: { level: 2 } }],
      },
      {
        id: "table001",
        type: "data-table",
        props: { collection: "posts", columns: ["Title"], fields: ["title"] },
      },
    ],
  },
});

const render = (lang: string, trailLabel?: string) =>
  renderPage(layout(trailLabel), emptyDesign(), {
    mode: "public",
    lang,
    dynamic: {
      breadcrumbs: breadcrumbsForPage("/posts/premier", "Premier", "posts", undefined, lang),
      loopFilters: {
        loop0001: {
          action: "/posts",
          preserved: [],
          taxonomy: { name: "t", kind: "category", selected: "", options: [] },
          sort: { name: "o", selected: "newest" },
        },
      },
    },
  }).html;

test("W-1128: Loop filters, Data tables and Breadcrumbs follow the page's language", () => {
  const html = render("fr-CA");
  for (const text of [
    "Catégorie",
    "Toutes les catégories",
    "Trier par",
    "Du plus récent au plus ancien",
    ">Appliquer les filtres</button>",
    'aria-label="Filtrer les entrées"',
    "Aucune entrée correspondante.",
    "Aucune entrée à afficher.",
    'aria-label="Fil d’Ariane"',
    ">Accueil</span>",
    ">Articles</span>",
  ])
    expect(html).toContain(text);
  expect(html.includes("Apply filters") || html.includes("No entries to display.")).toBe(false);
});

test("W-1128: other languages fall back to English, and an editor's label is kept", () => {
  const html = render("de", "Pfad");
  for (const text of ["Apply filters", "No matching entries.", "No entries to display.", ">Home<"])
    expect(html).toContain(text);
  expect(render("fr", "Vous êtes ici")).toContain('aria-label="Vous êtes ici"');
});

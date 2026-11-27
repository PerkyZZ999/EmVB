// W-1128: built-in visitor-facing words that have no editor setting, in the page's language.
const FRENCH: Record<string, string> = {
  Category: "Catégorie",
  Tag: "Étiquette",
  "All categories": "Toutes les catégories",
  "All tags": "Toutes les étiquettes",
  "Sort by": "Trier par",
  "Newest first": "Du plus récent au plus ancien",
  "Oldest first": "Du plus ancien au plus récent",
  "By title": "Par titre",
  "Apply filters": "Appliquer les filtres",
  "Filter entries": "Filtrer les entrées",
  "No matching entries.": "Aucune entrée correspondante.",
  "Results updated.": "Résultats mis à jour.",
  "No entries to display.": "Aucune entrée à afficher.",
  "Scrollable data table": "Tableau de données défilant",
  "Data table": "Tableau de données",
  Breadcrumb: "Fil d’Ariane",
  Home: "Accueil",
  Posts: "Articles",
};

/** The English text in the page's language ("fr", "fr-CA"…), or English when there is none. */
export function visitorText(text: string, lang: string | undefined): string {
  return /^fr(?:-|$)/i.test(lang ?? "") && Object.hasOwn(FRENCH, text)
    ? (FRENCH[text] ?? text)
    : text;
}

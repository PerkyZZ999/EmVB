import type { FieldDescriptor } from "../../core/index.ts";
import { FRENCH_A11Y } from "./french/a11y.ts";
import { FRENCH_ADMIN } from "./french/admin.ts";
import { FRENCH_ELEMENTS } from "./french/elements.ts";
import { FRENCH_IMAGE_EDITOR } from "./french/image-editor.ts";
import { FRENCH_PAGES_IMPORT } from "./french/pages-import.ts";
import { FRENCH_PAGES_LISTS } from "./french/pages-lists.ts";
import { FRENCH_PANELS } from "./french/panels.ts";
import { FRENCH_SETTINGS } from "./french/settings.ts";
import { FRENCH_STYLE } from "./french/style.ts";
import { FRENCH_TOP } from "./french/top.ts";

/** W-1116's labels; the W-1125 catalogs in `./french/` cover the rest of the editor. */
export const FRENCH_COMMON: Record<string, string> = {
  Exit: "Quitter",
  "Untitled page": "Page sans titre",
  Draft: "Brouillon",
  Published: "Publié",
  Changes: "Modifications",
  "Unpublished changes": "Modifications non publiées",
  Changed: "Modifié",
  Scheduled: "Planifié",
  Archived: "Archivé",
  "Publishing…": "Publication…",
  "Saving…": "Enregistrement…",
  Retry: "Réessayer",
  "Unsaved changes": "Modifications non enregistrées",
  Saved: "Enregistré",
  "Keyboard shortcuts": "Raccourcis clavier",
  "Site styles": "Styles du site",
  Preview: "Aperçu",
  Apply: "Appliquer",
  "Preview size": "Taille de l’aperçu",
  "(opens in a new tab)": "(s’ouvre dans un nouvel onglet)",
  "Revert to published": "Rétablir la version publiée",
  "No changes since the last publish": "Aucune modification depuis la dernière publication",
  Revert: "Rétablir",
  "Save draft": "Enregistrer le brouillon",
  "Save draft (unsaved changes)": "Enregistrer le brouillon (modifications non enregistrées)",
  "Change schedule": "Modifier la planification",
  Schedule: "Planifier",
  "Change scheduled publishing": "Modifier la publication planifiée",
  "Schedule publishing": "Planifier la publication",
  "Publish (site styles unpublished)": "Publier (styles du site non publiés)",
  "Site styles have unpublished changes. After publishing the page, you can publish them too.":
    "Les styles du site contiennent des modifications non publiées. Vous pourrez les publier après la page.",
  Publish: "Publier",
  Publishes: "Publication le",
  "Wide screen": "Grand écran",
  Desktop: "Ordinateur",
  Laptop: "Portable",
  Tablet: "Tablette",
  Mobile: "Mobile",
  Device: "Appareil",
  Fit: "Ajusté",
  "fit to canvas": "ajuster au canevas",
  "Scaled to fit. Show at 100%": "Ajusté au canevas. Afficher à 100 %",
  "At 100%. Scale to fit": "Affiché à 100 %. Ajuster au canevas",
  "(follows Desktop)": "(comme sur ordinateur)",
  Add: "Ajouter",
  Elements: "Éléments",
  Templates: "Modèles",
  Layers: "Calques",
  Agent: "Agent",
  Layout: "Mise en page",
  Content: "Contenu",
  Dynamic: "Dynamique",
  Form: "Formulaire",
  "Search elements": "Rechercher des éléments",
  "Search elements…": "Rechercher des éléments…",
  "No elements match": "Aucun élément ne correspond à",
  "Clear search": "Effacer la recherche",
  "Adds a small script to the page": "Ajoute un petit script à la page",
  "Adds a small script to the page; everything else is zero-JS":
    "Ajoute un petit script à la page. Les autres éléments fonctionnent sans JavaScript.",
  Extensions: "Extensions",
  "Section recipes": "Compositions de section",
  "Whole sections that use your Site styles colours, sizes and classes.":
    "Des sections complètes qui reprennent les couleurs, tailles et classes du site.",
  "Element path": "Chemin de l’élément",
  Page: "Page",
  "Element settings": "Réglages de l’élément",
  "Page settings": "Réglages de la page",
  "Theme part settings": "Réglages de la partie de thème",
  Style: "Style",
  "A container holds other elements. Arrange them in Style.":
    "Un conteneur regroupe des éléments. Disposez-les dans l’onglet Style.",
  "This element has no content settings.": "Cet élément n’a aucun réglage de contenu.",
  "The forms plugin is not installed. Form elements can't submit until it is added.":
    "Installez l’extension de formulaires pour permettre leur envoi.",
  Typography: "Typographie",
  Spacing: "Espacement",
  Size: "Dimensions",
  Position: "Position",
  Borders: "Bordures",
  Backgrounds: "Arrière-plans",
  Effects: "Effets",
  Advanced: "Avancé",
  Options: "Options",
  Link: "Lien",
  "Open in a new tab": "Ouvrir dans un nouvel onglet",
  Text: "Texte",
  Title: "Titre",
  Level: "Niveau",
  Heading: "Titre",
  Container: "Conteneur",
  "Div block": "Bloc div",
  Flexbox: "Flexbox",
  Grid: "Grille",
  Section: "Section",
  Spacer: "Espaceur",
  Divider: "Séparateur",
  Label: "Libellé",
  Button: "Bouton",
  List: "Liste",
  Image: "Image",
  Icon: "Icône",
  Video: "Vidéo",
  "Alt text": "Texte de remplacement",
  Decorative: "Décoratif",
  Width: "Largeur",
  Height: "Hauteur",
  Caption: "Légende",
  Items: "Éléments",
  "Post title": "Titre de l’article",
  "Post excerpt": "Extrait de l’article",
  "Post content": "Contenu de l’article",
  "Post image": "Image de l’article",
  "Post author": "Auteur de l’article",
  "Post link": "Lien vers l’article",
  "Post date": "Date de l’article",
  Loop: "Boucle",
  "Empty state": "État vide",
  Pagination: "Pagination",
  Breadcrumbs: "Fil d’Ariane",
  "Language switcher": "Sélecteur de langue",
  Tabs: "Onglets",
  Accordion: "Accordéon",
  "Accordion item": "Volet d’accordéon",
  "Menu item": "Élément de menu",
  "Table of contents": "Table des matières",
  Rating: "Note",
  Alert: "Alerte",
  "Icon box": "Encadré avec icône",
  "Image box": "Encadré avec image",
  Testimonial: "Témoignage",
  "Social icons": "Icônes de réseaux sociaux",
  "Social link": "Lien de réseau social",
  Gallery: "Galerie",
  "Gallery image": "Image de la galerie",
  Carousel: "Carrousel",
  "Carousel slide": "Diapositive",
  Counter: "Compteur",
  Progress: "Progression",
  Countdown: "Compte à rebours",
  Map: "Carte",
  "Price table": "Tableau de prix",
  "Price list": "Liste de prix",
  "Price list item": "Article de la liste de prix",
  "Call to action": "Appel à l’action",
  "Flip box": "Encadré réversible",
  Headline: "Titre animé",
  "Share buttons": "Boutons de partage",
  "Share link": "Lien de partage",
  Hotspots: "Zones interactives",
  Hotspot: "Zone interactive",
  "Search form": "Formulaire de recherche",
  "Theme toggle": "Sélecteur de thème",
  "Form step": "Étape du formulaire",
  "Text input": "Champ de texte",
  Textarea: "Zone de texte",
  Select: "Liste déroulante",
  Checkbox: "Case à cocher",
  Radio: "Bouton radio",
  Submit: "Envoyer",
  "Code block": "Bloc de code",
  "Data table": "Tableau de données",
  "Column headings": "En-têtes de colonnes",
  "Manual rows": "Lignes manuelles",
  Collection: "Collection",
  "Collection field keys": "Clés des champs de la collection",
  "Maximum collection rows": "Nombre maximal de lignes",
  "Only entries where": "Filtrer les entrées",
  "Related posts by": "Articles associés par",
  "Shared category": "Catégorie commune",
  "Shared tag": "Étiquette commune",
  "One heading per line.": "Un en-tête par ligne.",
  "Link to the post": "Lier au contenu de l’article",
  "Link to the author's website": "Lier au site de l’auteur",
  "Show the author's bio": "Afficher la biographie de l’auteur",
  "Show the author's photo": "Afficher la photo de l’auteur",
  "Display width (px)": "Largeur d’affichage (px)",
  "Content length (blocks)": "Longueur du contenu (blocs)",
  "Filter visitors can choose": "Filtre proposé aux visiteurs",
  "Visitors can change the sort order": "Les visiteurs peuvent modifier l’ordre de tri",
  "Update filters without a page reload": "Actualiser les filtres sans recharger la page",
  Category: "Catégorie",
  Tag: "Étiquette",
  Order: "Ordre",
  "Newest first": "Du plus récent au plus ancien",
  "Oldest first": "Du plus ancien au plus récent",
  "By title": "Par titre",
  "Show as": "Afficher sous forme de",
  Columns: "Colonnes",
  Cards: "Cartes",
  "Entries to show": "Nombre d’entrées à afficher",
  "Link pattern": "Modèle de lien",
  "Image field": "Champ d’image",
  "Excerpt field": "Champ d’extrait",
  "Posts per page": "Articles par page",
  "Dynamic data": "Données dynamiques",
  "Typed value": "Valeur saisie",
  "Post field": "Champ de l’entrée",
  "Site setting": "Réglage du site",
  "URL parameter": "Paramètre d’URL",
  Cancel: "Annuler",
  Close: "Fermer",
  Remove: "Retirer",
  Delete: "Supprimer",
  Rename: "Renommer",
  "Move up": "Déplacer vers le haut",
  "Move down": "Déplacer vers le bas",
  Duplicate: "Dupliquer",
  Undo: "Annuler",
  Redo: "Rétablir",
  "Version history": "Historique des versions",
  "Compare versions": "Comparer les versions",
  SEO: "Référencement",
  Slug: "Identifiant URL",
  Name: "Nom",
  Description: "Description",
  Color: "Couleur",
  Background: "Arrière-plan",
  None: "Aucun",
  Default: "Par défaut",
  "Style settings": "Réglages de style",
  "Changes not published": "Modifications non publiées",
  "Hide on wide": "Masquer sur grand écran",
  "Hide on desktop": "Masquer sur ordinateur",
  "Hide on laptop": "Masquer sur portable",
  "Hide on tablet": "Masquer sur tablette",
  "Hide on mobile": "Masquer sur mobile",
  "Hide on Wide screen": "Masquer sur grand écran",
  "Hide on Desktop": "Masquer sur ordinateur",
  "Hide on Laptop": "Masquer sur portable",
  "Hide on Tablet": "Masquer sur tablette",
  "Hide on Mobile": "Masquer sur mobile",
  Expand: "Développer",
  Collapse: "Réduire",
  "Layer name": "Nom du calque",
  "Actions for": "Actions pour",
  "Page layout": "Mise en page",
  "Site layout": "Mise en page du site",
  Blank: "Page vierge",
  "Chosen when the part was created.": "Défini lors de la création de la partie.",
  "Meta title": "Titre SEO",
  "Meta description": "Description SEO",
  "Shown in search results and browser tabs.":
    "Affiché dans les résultats de recherche et les onglets.",
  "Canonical URL": "URL canonique",
  "Social image": "Image de partage",
  "Hide from search engines": "Masquer aux moteurs de recherche",
  Place: "Emplacement",
  "Close button": "Bouton de fermeture",
  "Variables manager": "Gestionnaire de variables",
  "Classes manager": "Gestionnaire de classes",
  Defaults: "Valeurs par défaut",
  Variables: "Variables",
  Classes: "Classes",
  "Close site styles": "Fermer les styles du site",
  "Site styles actions": "Actions des styles du site",
  "Compare styles": "Comparer les styles",
  History: "Historique",
  "Site styles history": "Historique des styles du site",
  "The last 50 style drafts and publishes. Previews use the layout open in the editor.":
    "Les 50 derniers brouillons et publications de styles. Les aperçus utilisent la mise en page ouverte dans l’éditeur.",
  "Back to editing": "Retour à l’édition",
  "Loading history…": "Chargement de l’historique…",
  "No Site styles saved yet. Each style save and publish adds one.":
    "Aucun style du site enregistré pour l’instant. Chaque enregistrement ou publication de styles en ajoute un.",
  "Recorded Site styles": "Styles du site enregistrés",
  "AI agent": "Agent IA",
  "Unknown user": "Utilisateur inconnu",
  "Current draft styles": "Styles du brouillon actuel",
  "Same as the current draft.": "Identique au brouillon actuel.",
  "Restoring replaces the style draft; the published styles don't change until you publish them. The current draft stays in this history.":
    "La restauration remplace le brouillon de styles ; les styles publiés ne changent pas tant que vous ne les publiez pas. Le brouillon actuel reste dans cet historique.",
  "Restore as draft": "Restaurer comme brouillon",
  "Restored as the style draft. Publish styles when you're ready.":
    "Restauré comme brouillon de styles. Publiez les styles quand vous êtes prêt.",
  "Publish styles": "Publier les styles",
  "Site styles status": "État des styles du site",
  Export: "Exporter",
  Import: "Importer",
  "Show live data instead of the typed value. The typed value is used when there is none.":
    "Affichez des données dynamiques. À défaut, la valeur saisie est utilisée.",
  "Text source": "Source du texte",
  "Title source": "Source du titre",
  "Link source": "Source du lien",
  "Image source": "Source de l’image",
  "Alt text source": "Source du texte de remplacement",
  "Caption source": "Source de la légende",
  "URL source": "Source de l’URL",
  "Name source": "Source du nom",
  "Role source": "Source du rôle",
  "Quote source": "Source de la citation",
  "Message source": "Source du message",
  "Not a link on this site, so the typed value shows.":
    "Ce lien pointe ailleurs. La valeur saisie est affichée.",
  "Not a usable URL, so the typed value shows.":
    "L’URL est inutilisable. La valeur saisie est affichée.",
  "No value here, so the typed value shows.": "Aucune donnée. La valeur saisie est affichée.",
  "Live:": "Valeur affichée :",
};

export const FRENCH: Record<string, string> = {
  ...FRENCH_COMMON,
  ...FRENCH_TOP,
  ...FRENCH_PANELS,
  ...FRENCH_SETTINGS,
  ...FRENCH_STYLE,
  ...FRENCH_ELEMENTS,
  ...FRENCH_A11Y,
  ...FRENCH_IMAGE_EDITOR,
  ...FRENCH_PAGES_LISTS,
  ...FRENCH_PAGES_IMPORT,
  ...FRENCH_ADMIN,
};

function frenchAdmin(): boolean {
  return /^fr(?:-|$)/i.test(globalThis.document?.documentElement.lang ?? "");
}

/**
 * W-1186: the pseudo-locale, for tests only (EmDash never sets it): with `lang="en-XA"` on the
 * page, every message is accented, 40 % longer and between right-to-left marks and brackets, so
 * text that skips this module shows as plain English and a box too small for longer words clips
 * its bracket.
 */
function pseudoAdmin(): boolean {
  return /^en-XA$/i.test(globalThis.document?.documentElement.lang ?? "");
}

const ACCENTED: Record<string, string> = Object.fromEntries(
  [..."abcdefghijklmnopqrstuvwxyz"].map((c, i) => [c, [..."àƀçðéƒĝĥîĵķļɱñöþǫŕšţûṽŵẋýž"][i] ?? c]),
);

/** A message in the pseudo-locale; its `{name}` slots stay as they are. */
export function pseudoText(message: string): string {
  const words = message
    .split(/(\{\w+\})/)
    .map((part, i) =>
      i % 2
        ? part
        : part.replace(/[a-z]/gi, (c) => {
            const accented = ACCENTED[c.toLowerCase()] ?? c;
            return c === c.toLowerCase() ? accented : accented.toUpperCase();
          }),
    )
    .join("");
  const longer = "~".repeat(Math.ceil(fixedLength(message) * 0.4));
  return `\u200f[${words}${longer}]\u200f`;
}

/** The admin's locale for dates and numbers; undefined lets the browser choose. */
export function editorLocale(): string | undefined {
  return globalThis.document?.documentElement.lang || undefined;
}

type Values = Record<string, string | number>;

// One pass, so a value that itself holds "{name}" is never substituted again.
const fill = (text: string, values: Values) =>
  text.replace(/\{(\w+)\}/g, (whole, key: string) =>
    Object.hasOwn(values, key) ? String(values[key]) : whole,
  );

/**
 * The EmDash admin shell sets the language of the document from its locale resolution.
 * `values` fill the `{name}` slots of the message after translation; they are never translated.
 */
export function editorText(message: string, values?: Values): string {
  const text = pseudoAdmin()
    ? pseudoText(message)
    : frenchAdmin() && Object.hasOwn(FRENCH, message)
      ? (FRENCH[message] ?? message)
      : message;
  return values ? fill(text, values) : text;
}

const fixedLength = (template: string) => template.replace(/\{\w+\}/g, "").length;

/**
 * `editorText` for a word whose French depends on where it shows: a catalog key
 * "context|message" wins over the plain message ("fontWeight|Medium" is "Moyen", "Medium" is
 * "Moyenne").
 */
export function editorTextIn(context: string, message: string, values?: Values): string {
  const key = `${context}|${message}`;
  return editorText(frenchAdmin() && Object.hasOwn(FRENCH, key) ? key : message, values);
}

/** Names for the scroll buttons Kumo's Tabs adds when the tabs overflow. */
export const tabScrollLabels = () => ({
  scrollStart: editorText("Scroll tabs left"),
  scrollEnd: editorText("Scroll tabs right"),
});

/**
 * A template can stand for a finished message only with some words of its own, not only slots at
 * both ends: "{list} and {last}" would otherwise take any English sentence holding " and ".
 */
const anchored = (english: string) =>
  !/^\{\w+\}[\s\S]*\{\w+\}$/.test(english) &&
  (english.replace(/\{\w+\}/g, "").match(/\p{L}/gu)?.length ?? 0) >= 3;

let patterns: { match: RegExp; keys: string[]; french: string }[] | undefined;

/**
 * Translates a finished message built elsewhere (the core accessibility check, server errors):
 * an exact catalog entry, else a catalog template whose `{name}` slots match the message.
 * The slots' text is carried over unchanged.
 */
export function editorMessage(message: string): string {
  if (pseudoAdmin()) return pseudoText(message);
  if (!frenchAdmin()) return message;
  if (Object.hasOwn(FRENCH, message)) return FRENCH[message] ?? message;
  // The template with the most fixed text wins, so "{a} or {b}" never shadows a whole sentence.
  patterns ??= Object.entries(FRENCH)
    .filter(([english]) => /\{\w+\}/.test(english) && anchored(english))
    .toSorted(([a], [b]) => fixedLength(b) - fixedLength(a))
    .map(([english, french]) => ({
      keys: [...english.matchAll(/\{(\w+)\}/g)].map((m) => m[1] ?? ""),
      match: new RegExp(
        `^${english
          .split(/\{\w+\}/)
          .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
          .join("([\\s\\S]+?)")}$`,
      ),
      french,
    }));
  for (const { match, keys, french } of patterns) {
    const found = match.exec(message);
    if (found)
      return fill(french, Object.fromEntries(keys.map((key, i) => [key, found[i + 1] ?? ""])));
  }
  return message;
}

export function editorField(field: FieldDescriptor): FieldDescriptor {
  if (!frenchAdmin() && !pseudoAdmin()) return field;
  return {
    ...field,
    label: editorText(field.label),
    ...(field.message ? { message: editorText(field.message) } : {}),
    ...(field.options
      ? { options: field.options.map(({ value, label }) => ({ value, label: editorText(label) })) }
      : {}),
  };
}

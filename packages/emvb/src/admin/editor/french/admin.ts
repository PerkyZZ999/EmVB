/**
 * W-1125: French for the errors EmVB's own routes send to the admin. Keys are the English text the
 * server writes; `{name}` slots stay as they are. The admin shows them through `editorMessage`.
 */
export const FRENCH_ADMIN: Record<string, string> = {
  "The design system is {bytes} bytes; the limit is {limit}.":
    "Les styles du site pèsent {bytes} octets. La limite est de {limit}.",
  "The design system is invalid. {summary}": "Les styles du site ne sont pas valides. {summary}",
  "There are no style changes to publish.": "Aucune modification de style à publier.",
  "My uploads holds up to {n} icons. Delete one you no longer use, then upload again.":
    "Mes envois contient au plus {n} icônes. Supprimez-en une que vous n’utilisez plus, puis recommencez l’envoi.",
  "That upload is not in My uploads.": "Cet envoi ne se trouve pas dans Mes envois.",
  "No such page.": "Cette page n’existe pas.",
  "No such proposal.": "Cette proposition n’existe pas.",
  "No saved version to label.": "Aucune version enregistrée à nommer.",
  "This export cursor isn't valid.": "Ce curseur d’exportation n’est pas valide.",
  "No such request.": "Cette demande n’existe pas.",
  "This site keeps up to {n} font files.": "Ce site conserve au plus {n} fichiers de police.",
  "No such font.": "Cette police n’existe pas.",
  "The file didn't arrive whole.": "Le fichier n’est pas arrivé en entier.",
  "Fonts are only downloaded from Google.": "Les polices ne sont téléchargées que depuis Google.",
  "Couldn't reach Google Fonts. Try again.": "Impossible de joindre Google Fonts. Réessayez.",
  "Google Fonts sent a file that is too large.": "Google Fonts a envoyé un fichier trop lourd.",
  "Google Fonts didn't send a font file.": "Google Fonts n’a pas envoyé de fichier de police.",
  'Google Fonts has no "{family}" in weight {weight}.':
    "Google Fonts n’a pas « {family} » en graisse {weight}.",
  'Google Fonts has no "{family}" in weight {weight} italic.':
    "Google Fonts n’a pas « {family} » en graisse {weight} italique.",
  "Google Fonts didn't answer. Try again.": "Google Fonts n’a pas répondu. Réessayez.",
  'Google Fonts has no WOFF2 file of "{family}" for these subsets.':
    "Google Fonts n’a pas de fichier WOFF2 de « {family} » pour ces sous-ensembles.",
  '"{family}" comes in {n} files per weight. Pick fewer subsets.':
    "« {family} » est fourni en {n} fichiers par graisse. Choisissez moins de sous-ensembles.",
  "Site styles couldn't be read, so EmVB can't tell whether this font is in use.":
    "Impossible de lire les styles du site. EmVB ne peut donc pas savoir si cette police est utilisée.",
  "{names} still uses this font file. Remove it from that font first.":
    "{names} utilise encore ce fichier de police. Retirez-le d’abord de cette police.",
  "Undo history is unavailable.": "L’historique d’annulation n’est pas disponible.",
  "Sign in to access undo history.": "Connectez-vous pour accéder à l’historique d’annulation.",
  "This undo history exceeds the storage limit.":
    "Cet historique d’annulation dépasse la limite de stockage.",
  "Version names are unavailable.": "Les noms de version ne sont pas disponibles.",
  "No such EmVB entry.": "Cette entrée EmVB n’existe pas.",
  "No such saved version of this entry.": "Cette version enregistrée de l’entrée n’existe pas.",
  // Agent activity summaries the server stores in English; the AI agents page and the timeline
  // show them through `editorMessage`.
  "Agent settings: access on, publish pages on, publish styles on":
    "Réglages des agents : accès activé, publication des pages activé, publication des styles activé",
  "Agent settings: access on, publish pages on, publish styles off":
    "Réglages des agents : accès activé, publication des pages activé, publication des styles désactivé",
  "Agent settings: access on, publish pages off, publish styles on":
    "Réglages des agents : accès activé, publication des pages désactivé, publication des styles activé",
  "Agent settings: access on, publish pages off, publish styles off":
    "Réglages des agents : accès activé, publication des pages désactivé, publication des styles désactivé",
  "Agent settings: access off, publish pages on, publish styles on":
    "Réglages des agents : accès désactivé, publication des pages activé, publication des styles activé",
  "Agent settings: access off, publish pages on, publish styles off":
    "Réglages des agents : accès désactivé, publication des pages activé, publication des styles désactivé",
  "Agent settings: access off, publish pages off, publish styles on":
    "Réglages des agents : accès désactivé, publication des pages désactivé, publication des styles activé",
  "Agent settings: access off, publish pages off, publish styles off":
    "Réglages des agents : accès désactivé, publication des pages désactivé, publication des styles désactivé",
  "Proposed {n} change for review": "{n} modification proposée pour relecture",
  "Proposed {n} changes for review": "{n} modifications proposées pour relecture",
  "Withdrew a proposal": "Proposition retirée",
  "Reviewed a proposal: {accepted} accepted, {rejected} rejected":
    "Proposition relue : {accepted} acceptée(s), {rejected} refusée(s)",
  "Saved {n} change accepted from an agent proposal":
    "{n} modification acceptée d’une proposition d’agent enregistrée",
  "Saved {n} changes accepted from an agent proposal":
    "{n} modifications acceptées d’une proposition d’agent enregistrées",
  "Published page {id}": "Page {id} publiée",
  "Published the site styles": "Styles du site publiés",
  'Saved {id} as the section "{name}"': "{id} enregistré comme section « {name} »",
  'Added the saved section "{name}" as {id}':
    "Section enregistrée « {name} » ajoutée en tant que {id}",
  "Deleted the saved section. Pages that already use a copy keep it.":
    "Section enregistrée supprimée. Les pages qui en utilisent déjà une copie la gardent.",
  "Nothing changed ({tool})": "Aucune modification ({tool})",
  'Created page "{title}"': "Page « {title} » créée",
  "Added {type} {id}": "{type} {id} ajouté",
  "Added {type} {id}; removed the page's title heading {removed} (the new element has the page's H1)":
    "{type} {id} ajouté ; titre de la page {removed} retiré (le nouvel élément porte le H1 de la page)",
  "Moved {id}": "{id} déplacé",
  "Updated {id}": "{id} modifié",
  "Updated {id}; removed the page's title heading {removed} (this element is now the page's H1)":
    "{id} modifié ; titre de la page {removed} retiré (cet élément porte désormais le H1 de la page)",
  "Removed {type} {id}": "{type} {id} supprimé",
  "Added the {recipe} section {id}": "Section {recipe} {id} ajoutée",
  "Added the {template} template {id}": "Modèle {template} {id} ajouté",
  "Restored version {id}": "Version {id} restaurée",
  "Nothing changed in the site styles draft": "Aucune modification du brouillon des styles du site",
  "Site styles draft: {changes}": "Brouillon des styles du site : {changes}",
};

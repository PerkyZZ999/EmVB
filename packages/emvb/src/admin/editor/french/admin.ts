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
};

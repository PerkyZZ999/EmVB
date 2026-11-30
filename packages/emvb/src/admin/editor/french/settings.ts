/** W-1125: French for settings. Keys are the English text; `{name}` slots stay as they are. */
export const FRENCH_SETTINGS: Record<string, string> = {
  "This URL isn't allowed, so the button does nothing on the live page. Use a full URL or a path such as /contact.":
    "Cette URL n’est pas autorisée : le bouton ne fait rien sur la page en ligne. Saisissez une URL complète ou un chemin, comme /contact.",
  "No URL: this button does nothing on the live page. Add a URL, or give it an HTML id (Advanced) for a popup's click trigger.":
    "Aucune URL : ce bouton ne fait rien sur la page en ligne. Ajoutez une URL, ou donnez-lui un identifiant HTML (Avancé) pour le déclencheur au clic d’une fenêtre surgissante.",
  "This URL isn't allowed, so the link only jumps to the top of the page. Use a full URL or a path such as /contact.":
    "Cette URL n’est pas autorisée : le lien ramène seulement en haut de la page. Saisissez une URL complète ou un chemin, comme /contact.",
  "No URL: this link only jumps to the top of the page. Add a URL.":
    "Aucune URL : ce lien ramène seulement en haut de la page. Ajoutez une URL.",
  "This image has no alt text, so screen readers skip it. Describe it, or turn on Decorative if it only decorates.":
    "Cette image n’a pas de texte de remplacement : les lecteurs d’écran l’ignorent. Décrivez-la, ou activez Décoratif si elle ne fait que décorer.",
  "“{alt}” doesn't say what the image shows. Describe it for people who can't see it.":
    "« {alt} » ne dit pas ce que montre l’image. Décrivez-la pour les personnes qui ne la voient pas.",
  "Links can't contain spaces. Replace each space with %20.":
    "Un lien ne peut pas contenir d’espaces. Remplacez chaque espace par %20.",
  "Only web (https://), email (mailto:) and phone (tel:) links are allowed.":
    "Seuls les liens web (https://), courriel (mailto:) et téléphone (tel:) sont autorisés.",
  "This Loop lists its own collection, so it shows the same entries on every page of the archive and ignores the archive's category or tag. To list the archive's posts page by page, leave Collection empty.":
    "Cette boucle liste sa propre collection : elle affiche les mêmes entrées sur chaque page de l’archive et ignore sa catégorie ou son étiquette. Pour lister les articles de l’archive page par page, laissez Collection vide.",
  "Pagination pages through the archive's posts, but the Loop here lists its own collection, so every page would show the same entries. To page through the archive, leave its Collection empty.":
    "La pagination parcourt les articles de l’archive, mais la boucle ici liste sa propre collection : chaque page afficherait les mêmes entrées. Pour paginer l’archive, laissez sa Collection vide.",
  "A Loop lists posts only in an Archive template. Here the editor shows sample posts, but the live page shows nothing. Build post lists in Theme Builder › Archive, or pick a Collection to list its entries here.":
    "Une boucle ne liste des articles que dans un modèle Archive. Ici, l’éditeur affiche des exemples, mais la page en ligne n’affiche rien. Créez les listes d’articles dans Theme Builder › Archive, ou choisissez une Collection pour lister ses entrées ici.",
  "Pagination shows only in an Archive template with more than one page. Here the live page shows nothing.":
    "La pagination ne s’affiche que dans un modèle Archive de plus d’une page. Ici, la page en ligne n’affiche rien.",
  "Left out 1 external image. An SVG can only show pictures from the media library or embedded PNG, JPEG, WebP or GIF data.":
    "1 image externe a été omise. Un SVG ne peut afficher que des images de la médiathèque ou des données PNG, JPEG, WebP ou GIF intégrées.",
  "Left out {count} external images. An SVG can only show pictures from the media library or embedded PNG, JPEG, WebP or GIF data.":
    "{count} images externes ont été omises. Un SVG ne peut afficher que des images de la médiathèque ou des données PNG, JPEG, WebP ou GIF intégrées.",
  "Paste SVG markup to show a graphic here.": "Collez du code SVG pour afficher un graphique ici.",
  "This SVG can't be shown, so visitors see an empty box. Check that it is complete and has no scripts, event handlers (onload…), styles, links or outside URLs.":
    "Ce SVG ne peut pas être affiché : les visiteurs voient un cadre vide. Vérifiez qu’il est complet et ne contient ni script, ni gestionnaire d’événement (onload…), ni style, ni lien, ni URL externe.",
  "One of these lines can't be saved.": "Une de ces lignes ne peut pas être enregistrée.",
  "One per line.": "Un par ligne.",
  "Enter {min} or more.": "Saisissez {min} ou plus.",
  "Enter a number from {min} to {max}.": "Saisissez un nombre de {min} à {max}.",
  "Enter a whole number from {min} to {max}.": "Saisissez un nombre entier de {min} à {max}.",
  "Enter 0 or a positive whole number.": "Saisissez 0 ou un nombre entier positif.",
  "Enter a positive whole number.": "Saisissez un nombre entier positif.",
  "Enter 0 or more.": "Saisissez 0 ou plus.",
  "Enter a number up to {max}.": "Saisissez un nombre jusqu’à {max}.",
  "Text can be up to {max} characters. Shorten it.":
    "Le texte peut compter jusqu’à {max} caractères. Raccourcissez-le.",
  "{label} can't be empty.": "Le champ {label} ne peut pas être vide.",
  "This value can't be saved.": "Cette valeur ne peut pas être enregistrée.",
  "Inline section": "Section intégrée",
  "No mega panel": "Aucun méga-panneau",
  "Another field in this form uses this name, so only one value is submitted. Give each field its own name.":
    "Un autre champ de ce formulaire porte ce nom : une seule valeur est envoyée. Donnez à chaque champ son propre nom.",
  "Media library needs a signed-in session.": "La médiathèque nécessite une session connectée.",
  "Tablet {value}": "Tablette : {value}",
  "Mobile {value}": "Mobile : {value}",
  "{values}. Switch the canvas to Tablet or Mobile to change them.":
    "{values}. Passez le canevas en Tablette ou Mobile pour les modifier.",
  "Same as tablet ({value})": "Comme sur tablette ({value})",
  "Same as desktop ({value})": "Comme sur ordinateur ({value})",
  "{label} on tablet": "{label} sur tablette",
  "{label} on mobile": "{label} sur mobile",
  "For images that add nothing to the text. Screen readers skip them.":
    "Pour les images qui n’ajoutent rien au texte. Les lecteurs d’écran les ignorent.",
  "For the first large image on the page. Others load as they scroll into view.":
    "Pour la première grande image de la page. Les autres se chargent à leur apparition à l’écran.",
  "For icons that repeat nearby text. Screen readers skip them.":
    "Pour les icônes qui répètent un texte voisin. Les lecteurs d’écran les ignorent.",
  "For graphics that add nothing to the text. Screen readers skip them.":
    "Pour les graphiques qui n’ajoutent rien au texte. Les lecteurs d’écran les ignorent.",
  "The dropdown spans the width of the menu.": "Le menu déroulant occupe toute la largeur du menu.",
  "has no field on this form ({field}).": "n’a aucun champ dans ce formulaire ({field}).",
  "is hidden on every device.": "est masqué sur tous les appareils.",
  "is hidden on {devices}.": "est masqué sur {devices}.",
  desktop: "ordinateur",
  laptop: "portable",
  tablet: "tablette",
  mobile: "mobile",
  and: "et",
  "is shown only to some visitors: {who}.": "n’est affiché qu’à certains visiteurs : {who}.",
  "A field needs a choice element": "Un champ nécessite un élément à choix",
  "{count} fields need a choice element": "{count} champs nécessitent un élément à choix",
  "only accepts one of its options in Forms, so typed or ticked answers are refused. Use a Select or Radio element for it.":
    "n’accepte qu’une de ses options dans l’extension de formulaires : les réponses saisies ou cochées sont refusées. Utilisez un élément Liste déroulante ou Bouton radio.",
  "A field's limits can't be met": "Les limites d’un champ sont impossibles à respecter",
  "{count} fields' limits can't be met":
    "Les limites de {count} champs sont impossibles à respecter",
  "has a minimum length above its maximum length, so no answer is accepted. Fix the limits in Forms.":
    "a une longueur minimale supérieure à sa longueur maximale : aucune réponse n’est acceptée. Corrigez les limites dans l’extension de formulaires.",
  "has a minimum length above its maximum length and a minimum value above its maximum, so no answer is accepted. Fix the limits in Forms.":
    "a une longueur minimale supérieure à sa longueur maximale et une valeur minimale supérieure à sa maximale : aucune réponse n’est acceptée. Corrigez les limites dans l’extension de formulaires.",
  "has a minimum value above its maximum, so no answer is accepted. Fix the limits in Forms.":
    "a une valeur minimale supérieure à sa maximale : aucune réponse n’est acceptée. Corrigez les limites dans l’extension de formulaires.",
  "A required field can't be filled in": "Un champ obligatoire ne peut pas être rempli",
  "{count} required fields can't be filled in":
    "{count} champs obligatoires ne peuvent pas être remplis",
  "Visitors who can't fill a required field can't send the form. Show the field to everyone, or make it optional in Forms.":
    "Les visiteurs qui ne peuvent pas remplir un champ obligatoire ne peuvent pas envoyer le formulaire. Affichez le champ pour tous, ou rendez-le facultatif dans l’extension de formulaires.",
  "“{label}” is required by the form but has no field here, so the form can't be sent. Add a field bound to {field}, or make it optional in Forms.":
    "« {label} » est exigé par le formulaire mais n’a aucun champ ici : le formulaire ne peut pas être envoyé. Ajoutez un champ lié à {field}, ou rendez-le facultatif dans l’extension de formulaires.",
  "“{label}” is required but shown only to some visitors ({who}), so everyone else can't send the form. Remove the rule from the field, or make it optional in Forms.":
    "« {label} » est obligatoire mais n’est affiché qu’à certains visiteurs ({who}) : les autres ne peuvent pas envoyer le formulaire. Retirez la règle du champ, ou rendez-le facultatif dans l’extension de formulaires.",
  "“{label}” is required but hidden on every device, so visitors there can't send the form. Show the field there, or make it optional in Forms.":
    "« {label} » est obligatoire mais masqué sur tous les appareils : les visiteurs ne peuvent pas envoyer le formulaire. Affichez le champ, ou rendez-le facultatif dans l’extension de formulaires.",
  "“{label}” is required but hidden on {devices}, so visitors there can't send the form. Show the field there, or make it optional in Forms.":
    "« {label} » est obligatoire mais masqué ({devices}) : les visiteurs concernés ne peuvent pas envoyer le formulaire. Affichez le champ, ou rendez-le facultatif dans l’extension de formulaires.",
  "Variant {arm} of A/B test {test}": "Variante {arm} du test A/B {test}",
  "Give the field a name.": "Donnez un nom au champ.",
  "Use at most {max} characters.": "Utilisez au plus {max} caractères.",
  "Start with a letter, then use letters, digits, - or _ (no spaces).":
    "Commencez par une lettre, puis utilisez des lettres, des chiffres, - ou _ (sans espace).",
  "Choose a field…": "Choisissez un champ…",
  "Choose a form on the parent Form element to list its fields, or enter a field name manually.":
    "Choisissez un formulaire dans l’élément Formulaire parent pour lister ses champs, ou saisissez un nom de champ.",
  "Loading form fields… You can enter a field name.":
    "Chargement des champs du formulaire… Vous pouvez saisir un nom de champ.",
  "Could not load form fields. Enter a field name manually.":
    "Impossible de charger les champs du formulaire. Saisissez un nom de champ.",
  "This form has no fields yet. Enter a field name manually.":
    "Ce formulaire n’a encore aucun champ. Saisissez un nom de champ.",
  Field: "Champ",
  "Form fields status": "État des champs du formulaire",
  "{name} (paused)": "{name} (en pause)",
  "The forms plugin is not installed. Form elements are unavailable until it is added to the site.":
    "L’extension de formulaires n’est pas installée. Les éléments de formulaire sont indisponibles tant qu’elle n’est pas ajoutée au site.",
  "Current id (not in list)": "Identifiant actuel (absent de la liste)",
  "Choose a form…": "Choisissez un formulaire…",
  "Create or edit forms": "Créer ou modifier des formulaires",
  "Open Forms": "Ouvrir les formulaires",
  draft: "brouillon",
  changed: "modifié",
  scheduled: "planifié",
  archived: "archivé",
  "Use nested elements": "Utiliser les éléments imbriqués",
  "{label} part id": "Identifiant de la partie {label}",
  "Optional published {label} theme part. Leave blank to use nested elements.":
    "Partie de thème {label} publiée, facultative. Laissez vide pour utiliser les éléments imbriqués.",
  "Open Theme Builder": "Ouvrir Theme Builder",
  "Could not load {name} parts. Paste a theme-part id, or ":
    "Impossible de charger les parties {name}. Collez l’identifiant d’une partie de thème, ou ",
  "Could not load {name} parts. Paste a theme-part id.":
    "Impossible de charger les parties {name}. Collez l’identifiant d’une partie de thème.",
  "No {name} theme parts yet. Paste an id, or ":
    "Aucune partie de thème {name} pour l’instant. Collez un identifiant, ou ",
  "No {name} theme parts yet. Paste an id.":
    "Aucune partie de thème {name} pour l’instant. Collez un identifiant.",
  "create one in Theme Builder": "créez-en une dans Theme Builder",
  "The canvas shows this part's unpublished changes. Visitors see the published version until you publish it in Theme Builder.":
    "Le canevas affiche les modifications non publiées de cette partie. Les visiteurs voient la version publiée tant que vous ne la publiez pas dans Theme Builder.",
  "The canvas shows this part as scheduled. Visitors see it once it goes live.":
    "Le canevas affiche cette partie telle que planifiée. Les visiteurs la verront une fois en ligne.",
  "This part isn't published yet. The canvas shows its draft, but visitors see nothing here until you publish it in Theme Builder.":
    "Cette partie n’est pas encore publiée. Le canevas affiche son brouillon, mais les visiteurs ne voient rien ici tant que vous ne la publiez pas dans Theme Builder.",
  "Automatic ({name})": "Automatique ({name})",
  "{name} (not an image field here)": "{name} (pas un champ d’image ici)",
  "The image Post image shows. Automatic uses the featured image, or else the collection's first image field.":
    "L’image qu’affiche Image de l’article. Automatique utilise l’image mise en avant, ou à défaut le premier champ d’image de la collection.",
  "Up to {max} extra sources.": "Jusqu’à {max} sources supplémentaires.",
  '"{line}": write the URL, a space, then its width in px (1–8000).':
    "« {line} » : saisissez l’URL, une espace, puis sa largeur en px (1–8000).",
  '"{src}" isn\'t a URL or site path the page can use.':
    "« {src} » n’est ni une URL ni un chemin du site utilisable par la page.",
  "One of these sources can't be saved.": "Une de ces sources ne peut pas être enregistrée.",
  "One per line: the URL of a smaller or larger copy, a space, then its width in px. Set Width (px) so the main image is listed too.":
    "Une par ligne : l’URL d’une copie plus petite ou plus grande, une espace, puis sa largeur en px. Renseignez Largeur (px) pour que l’image principale figure aussi dans la liste.",
  Visitors: "Visiteurs",
  "Show to": "Afficher pour",
  Everyone: "Tout le monde",
  "Only visitors who match": "Seulement les visiteurs correspondants",
  "Everyone except visitors who match": "Tout le monde sauf les visiteurs correspondants",
  "Countries (two-letter codes)": "Pays (codes à deux lettres)",
  Devices: "Appareils",
  Visit: "Visite",
  "New or returning": "Nouveau ou de retour",
  "First visit": "Première visite",
  "Returning visitor": "Visiteur de retour",
  "Segments (from your site)": "Segments (fournis par votre site)",
  "{name} isn't a segment name. Use letters, numbers, and : _ -":
    "{name} n’est pas un nom de segment valide. Utilisez des lettres, des chiffres et : _ -",
  "Add a country, device, segment, or time. Until then, everyone sees this.":
    "Ajoutez un pays, un appareil, un segment ou une plage horaire. D’ici là, tout le monde voit cet élément.",
  "Add a country, device, segment, or time. Until then, this is hidden from every visitor.":
    "Ajoutez un pays, un appareil, un segment ou une plage horaire. D’ici là, cet élément est masqué pour tous les visiteurs.",
  "Hours (24 h, empty = all day)": "Heures (24 h, vide = toute la journée)",
  "From hour": "Heure de début",
  "To hour": "Heure de fin",
  "Days (none = every day)": "Jours (aucun = tous les jours)",
  Sun: "dim.",
  Mon: "lun.",
  Tue: "mar.",
  Wed: "mer.",
  Thu: "jeu.",
  Fri: "ven.",
  Sat: "sam.",
  "Time zone": "Fuseau horaire",
  "Unknown time zone. Use a name such as America/Toronto.":
    "Fuseau horaire inconnu. Utilisez un nom comme America/Toronto.",
  "Add a rule: with none, every visitor matches.":
    "Ajoutez une règle : sans règle, tous les visiteurs correspondent.",
  "The server checks these on each visit, with no script. A rule it can't check (no country from the host, or segments your site doesn't pass) doesn't match. The canvas shows this element to you either way.":
    "Le serveur vérifie ces règles à chaque visite, sans script. Une règle impossible à vérifier (pays non fourni par l’hébergeur, ou segments que votre site ne transmet pas) ne correspond pas. Le canevas vous montre cet élément dans tous les cas.",
  "Allow outside sites for {label}": "Autoriser d’autres sites pour {label}",
  "Phishing risk: anyone can share a link to this page that sends visitors to any site or shows any image under your address. Only allow this if you trust where those links come from.":
    "Risque d’hameçonnage : n’importe qui peut partager un lien vers cette page qui envoie les visiteurs vers un autre site ou affiche n’importe quelle image sous votre adresse. N’autorisez cette option que si vous faites confiance à la provenance de ces liens.",
  "Only links and images on this site are used. Others show the typed value.":
    "Seuls les liens et images de ce site sont utilisés. Pour les autres, la valeur saisie est affichée.",
  "{label} parameter name": "{label} : nom du paramètre",
  "{label} field name": "{label} : nom du champ",
  "Preview URL parameters (editor only)": "Paramètres d’URL de l’aperçu (éditeur uniquement)",
  Rotate: "Rotation",
  "Rotate slider": "Curseur de rotation",
  Flip: "Retourner",
  "Flip horizontal": "Retourner horizontalement",
  "Flip vertical": "Retourner verticalement",
  "Drop shadow": "Ombre",
  "Drop shadow color": "Couleur de l’ombre",
  Blur: "Flou",
  "drop shadow": "ombre",
  "Add drop shadow": "Ajouter une ombre",
  Animation: "Animation",
  Spin: "Rotation continue",
  Pulse: "Pulsation",
  Duration: "Durée",
  "Loop forever": "Boucler indéfiniment",
  "Keeps going, for a loading spinner. Off for visitors who prefer reduced motion.":
    "Continue sans fin, comme un indicateur de chargement. Désactivé pour les visiteurs qui préfèrent réduire les animations.",
  "Stops on its own after about 5 seconds. Off for visitors who prefer reduced motion.":
    "S’arrête seul après environ 5 secondes. Désactivé pour les visiteurs qui préfèrent réduire les animations.",
  "Inherited from a wider device ({animation}, {duration} ms, loops forever). Pick None to stop it on this one.":
    "Hérité d’un appareil plus large ({animation}, {duration} ms, en boucle). Choisissez Aucun pour l’arrêter sur celui-ci.",
  "Inherited from a wider device ({animation}, {duration} ms). Pick None to stop it on this one.":
    "Hérité d’un appareil plus large ({animation}, {duration} ms). Choisissez Aucun pour l’arrêter sur celui-ci.",
  "Stopped on this device. Reset to inherit it again.":
    "Arrêté sur cet appareil. Réinitialisez pour en hériter à nouveau.",
  "Force single color": "Forcer une seule couleur",
  "Every part of this SVG uses the icon color, so details drawn over filled shapes can disappear.":
    "Toutes les parties de ce SVG prennent la couleur de l’icône : les détails dessinés sur des formes pleines peuvent disparaître.",
  "This SVG keeps its own colors. Turn on to paint it in the icon color.":
    "Ce SVG garde ses propres couleurs. Activez pour le peindre de la couleur de l’icône.",
  "Color, padding and border: Background, Spacing and Border below.":
    "Couleur, marge intérieure et bordure : Arrière-plan, Espacement et Bordure ci-dessous.",
  "My uploads": "Mes envois",
  "Change icon (now {name})": "Changer l’icône (actuelle : {name})",
  none: "aucune",
  "No icon": "Aucune icône",
  "Saved SVG": "SVG enregistré",
  "Not found — choose another": "Introuvable — choisissez-en une autre",
  "Choose one": "Choisissez-en une",
  "Choose…": "Choisir…",
  "Edit item {n}": "Modifier l’élément {n}",
  "Select item {n} to edit its settings and content":
    "Sélectionner l’élément {n} pour modifier ses réglages et son contenu",
  "Move item {n} up": "Déplacer l’élément {n} vers le haut",
  "Move item {n} down": "Déplacer l’élément {n} vers le bas",
  "Delete item {n}": "Supprimer l’élément {n}",
  "Add item": "Ajouter un élément",
  "Items can show up to {max} items.": "{max} éléments au maximum.",
  "Edit tab {n}": "Modifier l’onglet {n}",
  "Select tab {n} to edit its settings and content":
    "Sélectionner l’onglet {n} pour modifier ses réglages et son contenu",
  "Move tab {n} up": "Déplacer l’onglet {n} vers le haut",
  "Move tab {n} down": "Déplacer l’onglet {n} vers le bas",
  "Delete tab {n}": "Supprimer l’onglet {n}",
  "Add tab": "Ajouter un onglet",
  "Tabs can show up to {max} tabs.": "{max} onglets au maximum.",
  "Edit link {n}": "Modifier le lien {n}",
  "Select link {n} to edit its settings and content":
    "Sélectionner le lien {n} pour modifier ses réglages et son contenu",
  "Move link {n} up": "Déplacer le lien {n} vers le haut",
  "Move link {n} down": "Déplacer le lien {n} vers le bas",
  "Delete link {n}": "Supprimer le lien {n}",
  "Add link": "Ajouter un lien",
  "Items can show up to {max} links.": "{max} liens au maximum.",
  "Edit picture {n}": "Modifier l’image {n}",
  "Select picture {n} to edit its settings and content":
    "Sélectionner l’image {n} pour modifier ses réglages et son contenu",
  "Move picture {n} up": "Déplacer l’image {n} vers le haut",
  "Move picture {n} down": "Déplacer l’image {n} vers le bas",
  "Delete picture {n}": "Supprimer l’image {n}",
  "Add picture": "Ajouter une image",
  "Items can show up to {max} pictures.": "{max} images au maximum.",
  "Edit slide {n}": "Modifier la diapositive {n}",
  "Select slide {n} to edit its settings and content":
    "Sélectionner la diapositive {n} pour modifier ses réglages et son contenu",
  "Move slide {n} up": "Déplacer la diapositive {n} vers le haut",
  "Move slide {n} down": "Déplacer la diapositive {n} vers le bas",
  "Delete slide {n}": "Supprimer la diapositive {n}",
  "Add slide": "Ajouter une diapositive",
  "Items can show up to {max} slides.": "{max} diapositives au maximum.",
  "Edit marker {n}": "Modifier le repère {n}",
  "Select marker {n} to edit its settings and content":
    "Sélectionner le repère {n} pour modifier ses réglages et son contenu",
  "Move marker {n} up": "Déplacer le repère {n} vers le haut",
  "Move marker {n} down": "Déplacer le repère {n} vers le bas",
  "Delete marker {n}": "Supprimer le repère {n}",
  "Add marker": "Ajouter un repère",
  "Items can show up to {max} markers.": "{max} repères au maximum.",
  "Item {n} title": "Titre de l’élément {n}",
  "Tab {n} label": "Libellé de l’onglet {n}",
  "Link {n} address": "Adresse du lien {n}",
  "Picture {n} alt text": "Texte de remplacement de l’image {n}",
  "Slide {n} name": "Nom de la diapositive {n}",
  "Link {n} name": "Nom du lien {n}",
  "Marker {n} title": "Titre du repère {n}",
  "No tabs yet. Add a tab, then put elements in its panel on the canvas.":
    "Aucun onglet pour l’instant. Ajoutez un onglet, puis placez des éléments dans son panneau sur le canevas.",
  "No items yet. Add an item, then put elements in its body on the canvas.":
    "Aucun élément pour l’instant. Ajoutez un élément, puis placez des éléments dans son contenu sur le canevas.",
  Smooth: "Fluide",
  Ease: "Progressive",
  "Speed up": "Accélérer",
  "Slow down": "Ralentir",
  Steady: "Constante",
  Float: "Flotter",
  Breathe: "Respirer",
  Wiggle: "Frétiller",
  "Drift sideways": "Dériver de côté",
  Custom: "Personnalisé",
  "Off on this screen.": "Désactivé sur cet écran.",
  Motion: "Mouvement",
  Easing: "Accélération",
  "Back and forth": "Aller-retour",
  "Off: it jumps back to the start each time, as a spin does.":
    "Désactivé : il revient au départ à chaque fois, comme une rotation.",
  From: "De",
  To: "À",
  "Remove {name}": "Retirer {name}",
  "Add effect": "Ajouter un effet",
  "Keeps going. Moving content that never stops can distract; the accessibility check flags it. Off for visitors who prefer reduced motion.":
    "Continue sans fin. Un contenu animé qui ne s’arrête jamais peut distraire ; la vérification d’accessibilité le signale. Désactivé pour les visiteurs qui préfèrent réduire les animations.",
  "Add loop": "Ajouter une boucle",
  "Turn off loop": "Désactiver la boucle",
  Opacity: "Opacité",
  "Move sideways": "Déplacement latéral",
  "Move up/down": "Déplacement vertical",
  Scale: "Échelle",
  "The original picture was deleted from the media library, so this image can't be reset. It keeps the edited copy.":
    "L’image d’origine a été supprimée de la médiathèque : cette image ne peut pas être réinitialisée. Elle garde la copie modifiée.",
  "+{count} more": "+{count} de plus",
  Edited: "Modifiée",
  "Couldn't load the media library.": "Impossible de charger la médiathèque.",
  "Couldn't reach the media library to find the original.":
    "Impossible de joindre la médiathèque pour retrouver l’original.",
  "Upload failed.": "Échec du téléversement.",
  "Choose a library image, upload a file, or enter a URL.":
    "Choisissez une image de la médiathèque, téléversez un fichier ou saisissez une URL.",
  "No image selected yet.": "Aucune image sélectionnée.",
  "Choose from library": "Choisir dans la médiathèque",
  Upload: "Téléverser",
  "Reset to original": "Rétablir l’original",
  "Or paste a URL": "Ou collez une URL",
  "Media library": "Médiathèque",
  "Loading…": "Chargement…",
  "Couldn't load the media library": "Impossible de charger la médiathèque",
  "No images yet. Upload one to get started.":
    "Aucune image pour l’instant. Téléversez-en une pour commencer.",
  "More for {name}": "Plus d’options pour {name}",
  "Edit…": "Modifier…",
  Cropped: "Recadrée",
  Rotated: "Pivotée",
  Flipped: "Retournée",
  Perspective: "Perspective",
  Curves: "Courbes",
  Blend: "Fusion",
  "No changes": "Aucune retouche",
  Brightness: "Luminosité",
  Exposure: "Exposition",
  Gamma: "Gamma",
  Contrast: "Contraste",
  Shadows: "Ombres",
  Highlights: "Hautes lumières",
  Bloom: "Halo",
  Temperature: "Température",
  Tint: "Teinte",
  Vibrance: "Vibrance",
  Saturation: "Saturation",
  Sepia: "Sépia",
  Clarity: "Clarté",
  Grain: "Grain",
  Vignette: "Vignettage",
  "Choose a picture first, then edit it.": "Choisissez d’abord une image, puis modifiez-la.",
  "This picture is on another website, so it can't be edited here. Upload a copy to the media library to edit it.":
    "Cette image se trouve sur un autre site : elle ne peut pas être modifiée ici. Téléversez-en une copie dans la médiathèque pour la modifier.",
  "SVG and GIF pictures can't be edited. Use a JPEG, PNG, WebP or AVIF picture.":
    "Les images SVG et GIF ne peuvent pas être modifiées. Utilisez une image JPEG, PNG, WebP ou AVIF.",
  "Couldn't load the picture. Check your connection and try again.":
    "Impossible de charger l’image. Vérifiez votre connexion et réessayez.",
  "A/B test": "Test A/B",
  "Show half of your visitors a different version. The server picks the version, so nothing flickers and no script loads.":
    "Montrez une autre version à la moitié de vos visiteurs. Le serveur choisit la version : rien ne clignote et aucun script n’est chargé.",
  "Create variant B": "Créer la variante B",
  "Variant {arm} of test": "Variante {arm} du test",
  ". The canvas shows every variant; visitors see one.":
    ". Le canevas affiche toutes les variantes ; les visiteurs n’en voient qu’une.",
  "Variant {arm} was removed, so every visitor sees this one. End the test to tidy it up.":
    "La variante {arm} a été supprimée : tous les visiteurs voient celle-ci. Terminez le test pour faire le ménage.",
  "Visitors who see B (%)": "Visiteurs qui voient B (%)",
  "Keep this variant and end the test": "Garder cette variante et terminer le test",
  "{label} source": "Source : {label}",
  "plan=pro&name=Ada": "plan=pro&prenom=Ada",
};

/** W-1125: French for the import, export, bulk and create dialogs of the admin pages. Keys are the English text; `{name}` slots stay as they are. */
export const FRENCH_PAGES_IMPORT: Record<string, string> = {
  // Bulk actions on the lists
  entry: "entrée",
  entries: "entrées",
  pages: "pages",
  "theme parts": "parties de thème",
  "Select all {noun} shown": "Sélectionner tout ce qui est affiché ({noun})",
  "Select {title}": "Sélectionner {title}",
  "Published {count}.": "Publication effectuée : {count}.",
  "Moved to the trash: {count}.": "Déplacement vers la corbeille : {count}.",
  "Not published: {list}.": "Échec de la publication : {list}.",
  "Not deleted: {list}.": "Échec de la suppression : {list}.",
  "Restored {count}.": "Restauration effectuée : {count}.",
  "Not restored: {list}.": "Échec de la restauration : {list}.",
  "Selected {nouns}": "Sélection ({nouns})",
  "{count} selected": "Sélection : {count}",
  "Moving to the trash…": "Déplacement vers la corbeille…",
  "Restoring…": "Restauration…",
  "Delete {count}?": "Supprimer {count} ?",
  "Delete {count}": "Supprimer {count}",
  "{titles} goes to EmDash's trash and leaves the site.":
    "{titles} sera déplacé vers la corbeille d’EmDash et retiré du site.",
  "{titles} go to EmDash's trash and leave the site.":
    "{titles} seront déplacés vers la corbeille d’EmDash et retirés du site.",
  "They go to EmDash's trash and leave the site.":
    "Ils seront déplacés vers la corbeille d’EmDash et retirés du site.",
  "You can restore them right after, or later from the trash.":
    "Vous pourrez les restaurer tout de suite, ou plus tard depuis la corbeille.",
  "{title} is used on {where} and {n} more; it will show nothing there.":
    "{title} est utilisé sur {where} et {n} autres. Rien ne s’y affichera plus.",
  "{title} is used on {where}; it will show nothing there.":
    "{title} est utilisé sur {where}. Rien ne s’y affichera plus.",

  // New page, new theme part and the import dialogs' shared form
  "Couldn't create the {noun}. {reason}": "Impossible de créer la {noun}. {reason}",
  "Couldn't create the {noun}. Check your connection and try again.":
    "Impossible de créer la {noun}. Vérifiez votre connexion et réessayez.",
  "Enter a slug using letters, digits or -.":
    "Saisissez un identifiant URL composé de lettres, de chiffres ou de -.",
  "Creation status": "État de la création",
  "Creating {noun}…": "Création de la {noun}…",
  "Enter a title.": "Saisissez un titre.",
  "Enter a title for the page.": "Saisissez un titre pour la page.",
  "The page's address on your site.": "L’adresse de la page sur votre site.",
  "Tells theme parts apart. Theme parts have no public address.":
    "Distingue les parties de thème entre elles. Les parties de thème n’ont pas d’adresse publique.",
  "Create page": "Créer la page",
  "Create theme part": "Créer la partie de thème",
  "{name} (starter)": "{name} (modèle de départ)",
  "Landing page": "Page d’accueil",
  "About page": "Page À propos",
  "Contact page": "Page Contact",
  "The selected page template couldn't be loaded. Try again or choose Blank page.":
    "Impossible de charger le modèle de page choisi. Réessayez ou choisissez Page vierge.",
  "Blank page": "Page vierge",
  "Previously selected template": "Modèle choisi précédemment",
  "Error 404": "Erreur 404",
  "Single page": "Page individuelle",
  "Single post": "Article individuel",
  Archive: "Archive",
  "Page template": "Modèle de page",
  Popup: "Fenêtre surgissante",

  // Export pages
  "Export pages": "Exporter des pages",
  "Downloaded {n} page.": "{n} page téléchargée.",
  "Downloaded {n} pages.": "{n} pages téléchargées.",
  "Downloaded {n} entry.": "{n} entrée téléchargée.",
  "Downloaded {n} entries.": "{n} entrées téléchargées.",
  "{n} page couldn't be read and is left out.":
    "{n} page n’a pas pu être lue et n’est pas incluse.",
  "{n} pages couldn't be read and are left out.":
    "{n} pages n’ont pas pu être lues et ne sont pas incluses.",
  "{n} page has parts that need the live site, such as loops or forms.":
    "{n} page contient des parties qui ont besoin du site en ligne, comme des boucles ou des formulaires.",
  "{n} pages have parts that need the live site, such as loops or forms.":
    "{n} pages contiennent des parties qui ont besoin du site en ligne, comme des boucles ou des formulaires.",
  "{n} media file copied.": "{n} fichier multimédia copié.",
  "{n} media files copied.": "{n} fichiers multimédias copiés.",
  "{n} media file couldn't be copied and stays linked.":
    "{n} fichier multimédia n’a pas pu être copié et reste lié.",
  "{n} media files couldn't be copied and stay linked.":
    "{n} fichiers multimédias n’ont pas pu être copiés et restent liés.",
  "EXPORT-REPORT.md in the zip has the details.": "EXPORT-REPORT.md, dans le zip, donne le détail.",
  "Created {n} draft in {target}.": "{n} brouillon créé dans {target}.",
  "Created {n} drafts in {target}.": "{n} brouillons créés dans {target}.",
  "Not copied: {list}.": "Non copié : {list}.",
  "Left out, as rich text can't hold them: {list}.":
    "Non repris, car le texte enrichi ne peut pas les contenir : {list}.",
  "Copying didn't finish: {reason}. Try again.": "La copie n’a pas abouti : {reason}. Réessayez.",
  "All published entries ({n})": "Toutes les entrées publiées ({n})",
  "All published pages ({n})": "Toutes les pages publiées ({n})",
  "There's nothing published to export yet.": "Rien n’est encore publié à exporter.",
  "The export didn't finish: {reason}. Try again.":
    "L’exportation n’a pas abouti : {reason}. Réessayez.",
  "Take your published pages elsewhere. Drafts and unpublished changes aren't included, and your EmVB pages aren't changed.":
    "Emportez vos pages publiées ailleurs. Les brouillons et les modifications non publiées ne sont pas inclus, et vos pages EmVB ne sont pas modifiées.",
  "Export from": "Exporter depuis",
  "EmVB pages": "Pages EmVB",
  "Published entries with an EmVB layout, as HTML and CSS. Entries without a layout use your site's own template, so they aren't included.":
    "Les entrées publiées qui ont une mise en page EmVB, en HTML et CSS. Les entrées sans mise en page utilisent le modèle de votre site et ne sont donc pas incluses.",
  "Export as": "Exporter en",
  "HTML and CSS files": "Fichiers HTML et CSS",
  "A zip you can host anywhere, with the header, footer and popups each page shows.":
    "Un zip à héberger où vous voulez, avec l’en-tête, le pied de page et les fenêtres surgissantes de chaque page.",
  "Rich text in a collection": "Texte enrichi dans une collection",
  "A draft entry per page in one of your collections, with its words, headings, lists, links and images. The design doesn't come across.":
    "Une entrée en brouillon par page dans l’une de vos collections, avec son texte, ses titres, ses listes, ses liens et ses images. La mise en forme n’est pas reprise.",
  "Finding entries…": "Recherche des entrées…",
  Entries: "Entrées",
  Pages: "Pages",
  Entry: "Entrée",
  "Selected pages ({n})": "Pages sélectionnées ({n})",
  "Copy this site's images and files into the export":
    "Copier les images et les fichiers de ce site dans l’exportation",
  "Finding collections…": "Recherche des collections…",
  "None of your collections has a rich-text field to copy into.":
    "Aucune de vos collections n’a de champ de texte enrichi où copier.",
  "Choose a collection": "Choisissez une collection",
  "Copying…": "Copie…",
  "Exporting…": "Exportation…",
  "Copy pages": "Copier les pages",

  // Import from Elementor, Import HTML
  "Import HTML": "Importer du HTML",
  "Import from Elementor": "Importer depuis Elementor",
  "Import from WordPress or HTML": "Importer depuis WordPress ou du HTML",
  "Import report": "Rapport d’importation",
  "Not recognised": "Non reconnu",
  "Left out": "Non repris",
  "Changed to fit EmVB": "Adapté à EmVB",
  "Ready to import {mapped} of {elements} Elementor elements as a {type}.":
    "Prêt à importer {mapped} des {elements} éléments Elementor (type : {type}).",
  "Ready to import {mapped} of {elements} Elementor elements.":
    "Prêt à importer {mapped} des {elements} éléments Elementor.",
  "Ready to import {mapped} of {elements} WordPress blocks as a {type}.":
    "Prêt à importer {mapped} des {elements} blocs WordPress (type : {type}).",
  "Ready to import {mapped} of {elements} WordPress blocks.":
    "Prêt à importer {mapped} des {elements} blocs WordPress.",
  "Ready to import {mapped} of {elements} HTML elements as a {type}.":
    "Prêt à importer {mapped} des {elements} éléments HTML (type : {type}).",
  "Ready to import {mapped} of {elements} HTML elements.":
    "Prêt à importer {mapped} des {elements} éléments HTML.",
  "Fonts used: {fonts}. Make sure your site loads them.":
    "Polices utilisées : {fonts}. Vérifiez que votre site les charge.",
  "Fetched {n} SVG file.": "{n} fichier SVG récupéré.",
  "Fetched {n} SVG files.": "{n} fichiers SVG récupérés.",
  "Fetched {n} of {total}. Your old site didn't allow the rest to be read from here: download them from its media library and add them with Add SVG files.":
    "{n} sur {total} récupérés. Votre ancien site n’a pas permis de lire les autres depuis ici : téléchargez-les depuis sa médiathèque et ajoutez-les avec Ajouter des fichiers SVG.",
  "Added {n} SVG file.": "{n} fichier SVG ajouté.",
  "Added {n} SVG files.": "{n} fichiers SVG ajoutés.",
  "Not used (not in this export, or over 64 KB): {files}.":
    "Non utilisés (absents de cette exportation ou de plus de 64 Ko) : {files}.",
  "Choose or paste an Elementor export first.":
    "Choisissez ou collez d’abord une exportation Elementor.",
  "In Elementor, export the page or template (Templates → Saved Templates → Export), then choose the .json file or paste its contents. You see what will be kept before anything is created.":
    "Dans Elementor, exportez la page ou le modèle (Modèles → Modèles enregistrés → Exporter), puis choisissez le fichier .json ou collez son contenu. Vous voyez ce qui sera conservé avant toute création.",
  "Choose file": "Choisir un fichier",
  "No file chosen": "Aucun fichier choisi",
  "Couldn't read that file.": "Impossible de lire ce fichier.",
  "Or paste the JSON": "Ou collez le JSON",
  "Change site kit": "Changer le kit du site",
  "Add site kit": "Ajouter le kit du site",
  "{kit}: global colours and fonts come from your kit.":
    "{kit} : les couleurs et polices globales viennent de votre kit.",
  "Optional: your kit's site-settings.json gives exact global colours and fonts.":
    "Facultatif : le fichier site-settings.json de votre kit donne les couleurs et polices globales exactes.",
  "That isn't an Elementor site kit (site-settings.json).":
    "Ce n’est pas un kit de site Elementor (site-settings.json).",
  "That file isn't valid JSON.": "Ce fichier n’est pas un JSON valide.",
  "Fetching…": "Récupération…",
  "Fetch SVG files": "Récupérer les fichiers SVG",
  "Add SVG files": "Ajouter des fichiers SVG",
  "{n} SVG file can become an icon you can recolour. Fetch it from your old site, or add the .svg file.":
    "{n} fichier SVG peut devenir une icône dont vous pouvez changer la couleur. Récupérez-le depuis votre ancien site, ou ajoutez le fichier .svg.",
  "{n} SVG files can become icons you can recolour. Fetch them from your old site, or add the .svg files.":
    "{n} fichiers SVG peuvent devenir des icônes dont vous pouvez changer la couleur. Récupérez-les depuis votre ancien site, ou ajoutez les fichiers .svg.",
  "Give unstyled widgets Elementor's default colours and fonts":
    "Donner aux widgets sans style les couleurs et polices par défaut d’Elementor",
  "Add Elementor's classes to my site's classes":
    "Ajouter les classes d’Elementor à celles de mon site",
  "This file is larger than 8 MB. Export one page or template at a time.":
    "Ce fichier dépasse 8 Mo. Exportez une page ou un modèle à la fois.",
  "This file is larger than 4 MB. Import one page at a time.":
    "Ce fichier dépasse 4 Mo. Importez une page à la fois.",
  "Choose or paste some HTML first.": "Choisissez ou collez d’abord du HTML.",
  "Paste or choose some HTML first.": "Collez ou choisissez d’abord du HTML.",
  "From WordPress, open the post or page, switch to the Code editor (⋮ → Code editor) and copy everything. Or choose an .html file, or paste any page's source. You see what will be kept before anything is created.":
    "Dans WordPress, ouvrez l’article ou la page, passez à l’éditeur de code (⋮ → Éditeur de code) et copiez tout. Ou choisissez un fichier .html, ou collez le code source de n’importe quelle page. Vous voyez ce qui sera conservé avant toute création.",
  "Or paste the HTML": "Ou collez le HTML",

  // Import errors from the importers
  "This looks like JSON. For an Elementor export, use Import from Elementor.":
    "Ceci ressemble à du JSON. Pour une exportation Elementor, utilisez Importer depuis Elementor.",
  "This is a WordPress export file (WXR). Open the post in WordPress's code editor and paste its content instead.":
    "Ceci est un fichier d’exportation WordPress (WXR). Ouvrez plutôt l’article dans l’éditeur de code de WordPress et collez son contenu.",
  "Nothing in this HTML could be imported. It has no text, images or videos.":
    "Rien dans ce HTML n’a pu être importé. Il ne contient ni texte, ni images, ni vidéos.",
  "Nothing in this HTML could be imported. ({reason})":
    "Rien dans ce HTML n’a pu être importé. ({reason})",
  "This export has no elements.": "Cette exportation ne contient aucun élément.",
  "Nothing in this export could be imported. See the report for what was left out.":
    "Rien dans cette exportation n’a pu être importé. Le rapport indique ce qui n’a pas été repris.",
  "Nothing in this export could be imported. See the report for what was left out. ({reason})":
    "Rien dans cette exportation n’a pu être importé. Le rapport indique ce qui n’a pas été repris. ({reason})",
  "The imported page couldn't be made valid: {issue}":
    "La page importée n’a pas pu être rendue valide : {issue}",
  "The imported page couldn't be made valid.": "La page importée n’a pas pu être rendue valide.",
  "This looks like a WordPress XML export. Export the page from Elementor as a template (JSON) instead.":
    "Ceci ressemble à une exportation XML de WordPress. Exportez plutôt la page depuis Elementor comme modèle (JSON).",
  "This isn't valid JSON. Paste an Elementor template export or the page's _elementor_data.":
    "Ce n’est pas un JSON valide. Collez une exportation de modèle Elementor ou le _elementor_data de la page.",
  "This is a site kit (site-settings.json). Add it under Site kit, and paste a page or template here.":
    "Ceci est un kit de site (site-settings.json). Ajoutez-le avec Ajouter le kit du site, et collez ici une page ou un modèle.",
  "No Elementor content was found. Paste an Elementor template export (.json) or the page's _elementor_data.":
    "Aucun contenu Elementor n’a été trouvé. Collez une exportation de modèle Elementor (.json) ou le _elementor_data de la page.",

  // Imported forms
  required: "obligatoire",
  Forms: "Formulaires",
  "This page has a form that needs connecting to an EmDash form. Until it is, it doesn't show on your live site.":
    "Cette page contient un formulaire à relier à un formulaire EmDash. D’ici là, il ne s’affiche pas sur votre site en ligne.",
  "This page has {n} forms that need connecting to EmDash forms. Until they are, they don't show on your live site.":
    "Cette page contient {n} formulaires à relier à des formulaires EmDash. D’ici là, ils ne s’affichent pas sur votre site en ligne.",
  "no fields": "aucun champ",
  "Success message: “{message}”": "Message de confirmation : « {message} »",
  "Install the EmDash Forms plugin, create the form there, then pick it in the Form's settings.":
    "Installez l’extension EmDash Forms, créez-y le formulaire, puis choisissez-le dans les réglages du Formulaire.",
  "Install the EmDash Forms plugin, create the forms there, then pick each in the Form's settings.":
    "Installez l’extension EmDash Forms, créez-y les formulaires, puis choisissez chacun dans les réglages du Formulaire.",
  "Create the forms in EmDash Forms": "Créer les formulaires dans EmDash Forms",
  "Each becomes an EmDash form with these fields, types and success message, connected to the page. Needs an administrator.":
    "Chacun devient un formulaire EmDash avec ces champs, ces types et ce message de confirmation, relié à la page. Nécessite un administrateur.",
  "Or create them in Forms yourself, then pick each in the Form's settings.":
    "Ou créez-les vous-même dans Formulaires, puis choisissez chacun dans les réglages du Formulaire.",

  // Copy images, page links
  "Copied {n} image to the media library.": "{n} image copiée dans la médiathèque.",
  "Copied {n} images to the media library.": "{n} images copiées dans la médiathèque.",
  "Copied {n} of {total}. The rest couldn't be read from your old site from here: download them from its media library and add them with Add image files.":
    "{n} sur {total} copiées. Les autres n’ont pas pu être lues sur votre ancien site depuis ici : téléchargez-les depuis sa médiathèque et ajoutez-les avec Ajouter des fichiers image.",
  "Not used (not in this export, not an image, or over 20 MB): {files}.":
    "Non utilisés (absents de cette exportation, pas des images ou de plus de 20 Mo) : {files}.",
  "Copy images": "Copier les images",
  "Add image files": "Ajouter des fichiers image",
  "{n} image loads from your old site. Copy it to your media library (copies stay there even if you don't import), or add the file.":
    "{n} image se charge depuis votre ancien site. Copiez-la dans votre médiathèque (les copies y restent même si vous n’importez pas), ou ajoutez le fichier.",
  "{n} images load from your old site. Copy them to your media library (copies stay there even if you don't import), or add the files.":
    "{n} images se chargent depuis votre ancien site. Copiez-les dans votre médiathèque (les copies y restent même si vous n’importez pas), ou ajoutez les fichiers.",
  "Page links": "Liens vers les pages",
  "This export links to WordPress pages by their number. Enter where each goes on this site, such as /contact, or pick one of your pages. Leave one empty to leave its links out.":
    "Cette exportation renvoie aux pages WordPress par leur numéro. Indiquez où chacune mène sur ce site, comme /contact, ou choisissez l’une de vos pages. Laissez un champ vide pour ne pas reprendre ses liens.",
  "WordPress page {id}": "Page WordPress {id}",
  "/address": "/adresse",
  "Enter an address such as /contact.": "Saisissez une adresse comme /contact.",

  // Import report notes (core importers)
  "Your WordPress theme's colour and size presets aren't on this site; those blocks take your site styles.":
    "Les couleurs et tailles prédéfinies de votre thème WordPress ne sont pas sur ce site. Ces blocs prennent les styles de votre site.",
  "WordPress builds this when the page is shown, so there is nothing to import; rebuild it with EmVB's elements (a Loop for post lists, a Menu for navigation).":
    "WordPress construit ce bloc à l’affichage de la page, il n’y a donc rien à importer. Recréez-le avec les éléments d’EmVB (une Boucle pour les listes d’articles, un Menu pour la navigation).",
  "Parallax, repeated images and gradients of covers were left out.":
    "La parallaxe, les images répétées et les dégradés des couvertures n’ont pas été repris.",
  "Embeds without a usable address were left out.":
    "Les contenus intégrés sans adresse utilisable n’ont pas été repris.",
  "Embeds other than YouTube and Vimeo became a link to the original (EmVB doesn't load other sites' frames).":
    "Les contenus intégrés autres que YouTube et Vimeo sont devenus un lien vers l’original (EmVB ne charge pas les cadres d’autres sites).",
  "Custom HTML became plain EmVB elements; scripts, styles and markup were left out.":
    "Le HTML personnalisé est devenu des éléments EmVB simples. Les scripts, styles et balises n’ont pas été repris.",
  "The search box sends visitors to this site's search page (/search).":
    "Le champ de recherche envoie les visiteurs vers la page de recherche de ce site (/search).",
  "Audio players were left out (EmVB has no audio element); link to the file instead.":
    "Les lecteurs audio n’ont pas été repris (EmVB n’a pas d’élément audio). Ajoutez plutôt un lien vers le fichier.",
  "Synced pattern": "Composition synchronisée",
  "Synced patterns (reusable blocks) are only a reference in the post; import their content separately.":
    "Les compositions synchronisées (blocs réutilisables) ne sont qu’une référence dans l’article. Importez leur contenu séparément.",
  "Galleries keep their first 60 pictures.": "Les galeries gardent leurs 60 premières images.",
  "Social Links": "Liens sociaux",
  "Social links without an address were left out.":
    "Les liens sociaux sans adresse n’ont pas été repris.",
  "Social links for services EmVB has no icon for ({service}) were left out.":
    "Les liens sociaux vers des services sans icône dans EmVB ({service}) n’ont pas été repris.",
  "Shortcodes need WordPress and were left out.":
    "Les codes courts ont besoin de WordPress et n’ont pas été repris.",
  "The shortcode {code} needs WordPress and was left out.":
    "Le code court {code} a besoin de WordPress et n’a pas été repris.",
  "EmVB has no element for this block; its text, images and links were kept in plain elements.":
    "EmVB n’a pas d’élément pour ce bloc. Son texte, ses images et ses liens ont été conservés dans des éléments simples.",
  "EmVB has no element for this block, and it had no text or images to keep.":
    "EmVB n’a pas d’élément pour ce bloc, et il n’avait ni texte ni images à conserver.",
  "Only the page's main content was imported. Its header, navigation and footer were left out; build those in Theme Builder.":
    "Seul le contenu principal de la page a été importé. Son en-tête, sa navigation et son pied de page n’ont pas été repris : créez-les dans Theme Builder.",
  "Scripts and styles": "Scripts et styles",
  "Left out: {what}.": "Non repris : {what}.",
  "Left out: {list}.": "Non repris : {list}.",
  "Markup nested very deeply was flattened.": "Les balises très imbriquées ont été aplaties.",
  "The page has more markup than one import reads; the rest was left out.":
    "La page contient plus de balises qu’une importation n’en lit. Le reste n’a pas été repris.",
  Styles: "Styles",
  "Your old site's stylesheets and classes aren't imported; the page takes your EmVB site styles.":
    "Les feuilles de style et les classes de votre ancien site ne sont pas importées. La page prend les styles de votre site EmVB.",
  "The page has more text than one EmVB page holds; the rest was left out. Import it in parts.":
    "La page contient plus de texte qu’une page EmVB n’en contient. Le reste n’a pas été repris. Importez-la en plusieurs parties.",
  Links: "Liens",
  "Links with an unsafe or unsupported address (javascript:, data: and the like) were left out; their text was kept.":
    "Les liens dont l’adresse est dangereuse ou non prise en charge (javascript:, data: et autres) n’ont pas été repris. Leur texte a été conservé.",
  Scripts: "Scripts",
  "Event handlers (onclick, onerror and the like) were left out.":
    "Les gestionnaires d’événements (onclick, onerror et autres) n’ont pas été repris.",
  "Inline styles were left out (apart from text colour and alignment); style the page in EmVB.":
    "Les styles en ligne n’ont pas été repris (sauf la couleur et l’alignement du texte). Mettez la page en forme dans EmVB.",
  "The page was larger than EmVB allows; its last parts were left out. Import them separately.":
    "La page dépassait la taille permise par EmVB. Ses dernières parties n’ont pas été reprises : importez-les séparément.",
  Audio: "Audio",
  "Forms and their fields were left out; rebuild them with a Form element (forms plugin).":
    "Les formulaires et leurs champs n’ont pas été repris. Recréez-les avec un élément Formulaire (extension de formulaires).",
  "A custom element became a plain box; only its text and images were kept.":
    "Un élément personnalisé est devenu une boîte simple. Seuls son texte et ses images ont été conservés.",
  Boxes: "Boîtes",
  "Boxes nested deeper than EmVB allows were flattened into their parent.":
    "Les boîtes plus imbriquées que ne le permet EmVB ont été fusionnées dans leur parent.",
  "Inline formatting EmVB doesn't have (underline, superscript, code, highlights) became plain text.":
    "La mise en forme qu’EmVB n’a pas (soulignement, exposant, code, surlignage) est devenue du texte simple.",
  Lists: "Listes",
  "Nested lists became one level (EmVB lists have one level).":
    "Les listes imbriquées sont devenues un seul niveau (les listes EmVB n’ont qu’un niveau).",
  "Lists keep their first {MAX_LIST_ITEMS} items.":
    "Les listes gardent leurs {MAX_LIST_ITEMS} premiers éléments.",
  "Images with an unsupported address (data:, blob: or a script) were left out.":
    "Les images dont l’adresse n’est pas prise en charge (data:, blob: ou un script) n’ont pas été reprises.",
  "Images without alt text got one from their file name; check it.":
    "Les images sans texte de remplacement en ont reçu un tiré du nom de leur fichier. Vérifiez-le.",
  "Images with addresses on the old site (/images/… without the site's name) now load from this site; upload them to the media library and pick them in the editor.":
    "Les images dont l’adresse pointe sur l’ancien site (/images/… sans le nom du site) se chargent désormais depuis ce site. Téléversez-les dans la médiathèque et choisissez-les dans l’éditeur.",
  "Links around whole boxes were left out (EmVB links text, buttons and images); their content was kept.":
    "Les liens autour de boîtes entières n’ont pas été repris (EmVB met des liens sur le texte, les boutons et les images). Leur contenu a été conservé.",
  Tables: "Tableaux",
  "Tables became a grid of text (EmVB has no table element), so screen readers no longer read them as a table.":
    "Les tableaux sont devenus une grille de texte (EmVB n’a pas d’élément tableau). Les lecteurs d’écran ne les lisent donc plus comme des tableaux.",
  "Tables keep their first {MAX_TABLE_COLUMNS} columns.":
    "Les tableaux gardent leurs {MAX_TABLE_COLUMNS} premières colonnes.",
  Embeds: "Contenus intégrés",
  "Embedded frames with their own HTML (srcdoc) were left out.":
    "Les cadres intégrés qui ont leur propre HTML (srcdoc) n’ont pas été repris.",
  "Embedded frames other than YouTube and Vimeo videos were left out (maps, forms, social posts…).":
    "Les cadres intégrés autres que les vidéos YouTube et Vimeo n’ont pas été repris (cartes, formulaires, publications sociales…).",
  Videos: "Vidéos",
  "Videos with an unsupported address were left out.":
    "Les vidéos dont l’adresse n’est pas prise en charge n’ont pas été reprises.",
  Breakpoints: "Points de rupture",
  "Extra breakpoints were folded into Tablet and Mobile.":
    "Les points de rupture supplémentaires ont été regroupés dans Tablette et Mobile.",
  "Fluid sizes": "Tailles fluides",
  "Fluid sizes use their large value on desktop and their small value on phones.":
    "Les tailles fluides utilisent leur grande valeur sur ordinateur et leur petite valeur sur téléphone.",
  "Left out a style EmVB has no setting for: {what}.":
    "Style non repris, faute de réglage dans EmVB : {what}.",
  "Links to WordPress pages were left out; choose where each page goes under Page links in the import dialog.":
    "Les liens vers des pages WordPress n’ont pas été repris. Indiquez où mène chaque page sous Liens vers les pages, dans la fenêtre d’importation.",
  "Links to WordPress pages or dynamic values were left out; set them in the editor.":
    "Les liens vers des pages WordPress ou des valeurs dynamiques n’ont pas été repris. Définissez-les dans l’éditeur.",
  "Form success and error messages come from the forms plugin; Elementor's were left out.":
    "Les messages de confirmation et d’erreur des formulaires viennent de l’extension de formulaires. Ceux d’Elementor n’ont pas été repris.",
  "An image without an address in the export was left out.":
    "Une image sans adresse dans l’exportation n’a pas été reprise.",
  "SVG files aren't in Elementor exports, so these are empty Icon elements at their size; pick each file again in the editor (Icon → My uploads).":
    "Les fichiers SVG ne sont pas inclus dans les exportations Elementor. Ce sont donc des éléments Icône vides à leur taille : choisissez de nouveau chaque fichier dans l’éditeur (Icône → Mes envois).",
  "SVG files that couldn't be read are shown as images, so colours can't change them; add the .svg files in the import dialog to make them recolourable icons.":
    "Les fichiers SVG illisibles s’affichent comme des images, dont on ne peut pas changer la couleur. Ajoutez les fichiers .svg dans la fenêtre d’importation pour en faire des icônes recolorables.",
  "Connect each imported form to a form in the forms plugin; Elementor's submit actions weren't imported.":
    "Reliez chaque formulaire importé à un formulaire de l’extension de formulaires. Les actions d’envoi d’Elementor n’ont pas été importées.",
  "A form field outside a form was left out.":
    "Un champ de formulaire placé hors d’un formulaire n’a pas été repris.",
  "Select options come from the forms plugin form; Elementor's options weren't imported.":
    "Les options des listes déroulantes viennent du formulaire de l’extension de formulaires. Celles d’Elementor n’ont pas été importées.",
  'Form steps became EmVB form steps; one Next and one Previous label serve every step, and the step indicator is EmDash\'s "Step 1 of 3".':
    "Les étapes du formulaire sont devenues des étapes de formulaire EmVB. Un seul libellé Suivant et un seul Précédent servent à toutes les étapes, et l’indicateur d’étape est celui d’EmDash (« Étape 1 sur 3 »).",
  "Images still load from their original address (your old site). Copy them to the media library in the import dialog, or upload them before that site goes away.":
    "Les images se chargent encore depuis leur adresse d’origine (votre ancien site). Copiez-les dans la médiathèque depuis la fenêtre d’importation, ou téléversez-les avant que ce site ne disparaisse.",
  "SVG files": "Fichiers SVG",
  "An SVG file is too large or has content EmVB doesn't allow (scripts, styles, links); it stays an image.":
    "Un fichier SVG est trop volumineux ou contient ce qu’EmVB n’autorise pas (scripts, styles, liens). Il reste une image.",
  "Links to pages on your old site now point to the same address on this site; import or create those pages with the same slugs.":
    "Les liens vers des pages de votre ancien site pointent désormais vers la même adresse sur ce site. Importez ou créez ces pages avec les mêmes identifiants URL.",
  "Elementor classes are added to your site's classes when you import. Existing classes are never changed: an identical one is reused, a different one with the same name is added as a numbered copy.":
    "Les classes Elementor sont ajoutées aux classes de votre site à l’importation. Les classes existantes ne sont jamais modifiées : une classe identique est réutilisée, une classe différente du même nom est ajoutée comme copie numérotée.",
  "Global colours": "Couleurs globales",
  "Global colours use Elementor's default kit; add your site kit for exact colours.":
    "Les couleurs globales utilisent le kit par défaut d’Elementor. Ajoutez le kit de votre site pour des couleurs exactes.",
  'Global colour "{id}" isn\'t in the kit; its elements keep their own colour.':
    "La couleur globale « {id} » n’est pas dans le kit. Ses éléments gardent leur propre couleur.",
  "Global fonts": "Polices globales",
  "Global fonts use Elementor's default kit; add your site kit for exact fonts.":
    "Les polices globales utilisent le kit par défaut d’Elementor. Ajoutez le kit de votre site pour des polices exactes.",
  "Custom CSS rules for inner parts or other selectors weren't imported.":
    "Les règles CSS personnalisées visant des parties internes ou d’autres sélecteurs n’ont pas été importées.",
  "Custom CSS properties left out: {join}.": "Propriétés CSS personnalisées non reprises : {join}.",
  'Form field type "{type}" was left out.': "Le type de champ « {type} » n’a pas été repris.",
  "Each form needs connecting to an EmDash form before it shows on your site; the import can create it in EmDash Forms. Email actions weren't imported.":
    "Chaque formulaire doit être relié à un formulaire EmDash pour s’afficher sur votre site. L’importation peut le créer dans EmDash Forms. Les actions d’envoi par courriel n’ont pas été importées.",
  "A checkbox list became one checkbox; its options weren't kept.":
    "Une liste de cases à cocher est devenue une seule case. Ses options n’ont pas été conservées.",
  "Call to Action boxes keep their content, not their hover effects.":
    "Les encadrés d’appel à l’action gardent leur contenu, mais pas leurs effets au survol.",
  "A price table's footer text joined its description.":
    "Le texte du pied d’un tableau de prix a rejoint sa description.",
  "Price lists keep their first 50 items.":
    "Les listes de prix gardent leurs 50 premiers articles.",
  "A flip box's front image or icon was left out.":
    "L’image ou l’icône de la face avant d’un encadré réversible n’a pas été reprise.",
  "An animated headline's link was left out.": "Le lien d’un titre animé n’a pas été repris.",
  'Border style "{borderType}" is shown as solid.':
    "Le style de bordure « {borderType} » s’affiche en trait plein.",
  "Absolute or fixed positioning was left out; the element sits in the flow.":
    "Le positionnement absolu ou fixe n’a pas été repris. L’élément suit le flux de la page.",
  "Fixed (parallax) background attachment scrolls with the page.":
    "L’arrière-plan fixe (parallaxe) défile avec la page.",
  "A YouTube or Vimeo background video was left out (EmVB plays video files only).":
    "Une vidéo d’arrière-plan YouTube ou Vimeo n’a pas été reprise (EmVB ne lit que des fichiers vidéo).",
  "A background slideshow shows its first image only.":
    "Un diaporama d’arrière-plan n’affiche que sa première image.",
  'Entrance animation "{name}" is shown as a fade.':
    "L’animation d’entrée « {name} » s’affiche comme un fondu.",
  "Inline formatting (bold, italic, coloured or linked words) became plain text.":
    "La mise en forme du texte (gras, italique, mots colorés ou avec lien) est devenue du texte simple.",
  "Elementor's own icons (eicons) have no EmVB match; pick a similar icon in the editor.":
    "Les icônes propres à Elementor (eicons) n’ont pas d’équivalent dans EmVB. Choisissez une icône proche dans l’éditeur.",
  "Icon \"{name}\" wasn't found in EmVB's Font Awesome set; pick it again in the editor.":
    "L’icône « {name} » est introuvable dans le jeu Font Awesome d’EmVB. Choisissez-la de nouveau dans l’éditeur.",
  "An image with an unsupported address was left out.":
    "Une image dont l’adresse n’est pas prise en charge n’a pas été reprise.",
  "Formatting inside a heading became plain text.":
    "La mise en forme à l’intérieur d’un titre est devenue du texte simple.",
  "Drop caps aren't shown.": "Les lettrines ne s’affichent pas.",
  "Text columns are shown as one column.":
    "Les colonnes de texte s’affichent sur une seule colonne.",
  "Media-library captions aren't in the export; add the caption in the editor.":
    "Les légendes de la médiathèque ne sont pas dans l’exportation. Ajoutez la légende dans l’éditeur.",
  "Hover animations aren't imported.": "Les animations au survol ne sont pas importées.",
  'Divider pattern "{kind}" is shown as a solid line.':
    "Le motif de séparateur « {kind} » s’affiche en trait plein.",
  "A divider's text or icon was left out.":
    "Le texte ou l’icône d’un séparateur n’a pas été repris.",
  "Icon and image boxes keep one text style; title and description fonts and colours were simplified.":
    "Les encadrés avec icône ou image gardent un seul style de texte. Les polices et couleurs du titre et de la description ont été simplifiées.",
  "{type} videos aren't supported; use YouTube, Vimeo or a video file.":
    "Les vidéos {type} ne sont pas prises en charge. Utilisez YouTube, Vimeo ou un fichier vidéo.",
  "Counters count up in 5 seconds at most.": "Les compteurs défilent en 5 secondes au plus.",
  "Text inside progress bars was left out; the title stays.":
    "Le texte à l’intérieur des barres de progression n’a pas été repris. Le titre est conservé.",
  "Testimonials keep one text style; name and job colours and fonts were simplified.":
    "Les témoignages gardent un seul style de texte. Les couleurs et polices du nom et du poste ont été simplifiées.",
  "Search forms show a field and a Search button.":
    "Les formulaires de recherche affichent un champ et un bouton Rechercher.",
  "Star ratings use EmVB's filled stars.":
    "Les notes en étoiles utilisent les étoiles pleines d’EmVB.",
  'Anchor "{value}" isn\'t a valid id; add it in the editor.':
    "L’ancre « {value} » n’est pas un identifiant valide. Ajoutez-la dans l’éditeur.",
  "Google Maps load when a visitor presses Show the map, so Google isn't contacted before.":
    "Google Maps se charge quand un visiteur appuie sur Afficher la carte. Google n’est donc pas contacté avant.",
  "Carousels keep their first 20 slides.":
    "Les carrousels gardent leurs 20 premières diapositives.",
  "Social icons draw their icons in white on the badge colour.":
    "Les icônes de réseaux sociaux sont dessinées en blanc sur la couleur du badge.",
  "Only the first {MAX_TABS} tabs are kept.":
    "Seuls les {MAX_TABS} premiers onglets sont conservés.",
  'Post info "{type}" was left out.': "L’information d’article « {type} » n’a pas été reprise.",
  "The site logo comes from WordPress settings; add your logo as an image.":
    "Le logo du site vient des réglages de WordPress. Ajoutez votre logo sous forme d’image.",
  "Carousels don't play by themselves unless you turn on Play automatically.":
    "Les carrousels ne défilent pas seuls, sauf si vous activez Lecture automatique.",
  "Evergreen countdowns (a timer per visitor) weren't imported.":
    "Les comptes à rebours permanents (un minuteur par visiteur) n’ont pas été importés.",
  "Countdown dates have no time zone in Elementor; they were read as UTC. Check the time.":
    "Les dates des comptes à rebours n’ont pas de fuseau horaire dans Elementor. Elles ont été lues en UTC : vérifiez l’heure.",
  "A countdown that redirected now shows a link instead.":
    "Un compte à rebours qui redirigeait affiche désormais un lien à la place.",
  "Share buttons for services EmVB has no link for were left out.":
    "Les boutons de partage vers des services sans lien dans EmVB n’ont pas été repris.",
  "Hotspots keep their first 20 markers.":
    "Les zones interactives gardent leurs 20 premiers repères.",
  "The code samples use plain text because their language isn't supported.":
    "Les extraits de code sont en texte brut, car leur langage n’est pas pris en charge.",
  "Long code samples became multiple Code blocks.":
    "Les longs extraits de code sont devenus plusieurs Blocs de code.",
  "Audio players became a link.": "Les lecteurs audio sont devenus un lien.",
  "Text on a path is shown as straight text.": "Le texte sur un tracé s’affiche en ligne droite.",
  'Widget "{type}" has no EmVB match and no text to keep; it was left out.':
    "Le widget « {type} » n’a pas d’équivalent dans EmVB ni de texte à conserver. Il n’a pas été repris.",
  'Widget "{type}" isn\'t known to EmVB; its text, images and buttons were kept in a plain layout.':
    "Le widget « {type} » est inconnu d’EmVB. Son texte, ses images et ses boutons ont été conservés dans une mise en page simple.",
  "Paragraphs numbered by your site's CSS (a counter) became one numbered List; check its spacing.":
    "Les paragraphes numérotés par le CSS de votre site (un compteur) sont devenus une Liste numérotée. Vérifiez son espacement.",
  "The page is larger than EmVB imports at once; the rest was left out. Import its sections separately.":
    "La page dépasse ce qu’EmVB importe en une fois. Le reste n’a pas été repris : importez ses sections séparément.",
  "Elements nested deeper than EmVB allows were left out.":
    "Les éléments plus imbriqués que ne le permet EmVB n’ont pas été repris.",
  'Element type "{value}" isn\'t known; its children were kept.':
    "Le type d’élément « {value} » est inconnu. Ses enfants ont été conservés.",
  'The CSS id "{value}" was left out (not a valid or unique id).':
    "L’identifiant CSS « {value} » n’a pas été repris (identifiant non valide ou déjà utilisé).",
  "CSS classes": "Classes CSS",
  "Elementor CSS classes weren't imported; EmVB classes are made in the editor.":
    "Les classes CSS d’Elementor n’ont pas été importées. Les classes EmVB se créent dans l’éditeur.",
  "Scrolling and mouse motion effects weren't imported; add scroll motion in the editor.":
    "Les effets de défilement et de mouvement de la souris n’ont pas été importés. Ajoutez des effets de défilement dans l’éditeur.",
  "WordPress widgets weren't imported.": "Les widgets WordPress n’ont pas été importés.",
  'Dynamic tag "{tag}" kept its fixed fallback value.':
    "La balise dynamique « {tag} » a gardé sa valeur de remplacement fixe.",
  'HTML tag "{value}" is shown as a div.': "La balise HTML « {value} » s’affiche comme un div.",
  "The page was larger than EmVB allows; its last sections were left out. Import them separately.":
    "La page dépassait la taille permise par EmVB. Ses dernières sections n’ont pas été reprises : importez-les séparément.",
  "Some style values EmVB can't use were left out.":
    "Certaines valeurs de style inutilisables par EmVB n’ont pas été reprises.",
  "An element EmVB couldn't use was left out ({value}).":
    "Un élément inutilisable par EmVB n’a pas été repris ({value}).",
  "The WordPress menu isn't on this site; add its links to the Menu in the editor.":
    "Le menu WordPress n’est pas sur ce site. Ajoutez ses liens au Menu dans l’éditeur.",
  'The WordPress menu "{name}" isn\'t on this site; add its links to the Menu in the editor.':
    "Le menu WordPress « {name} » n’est pas sur ce site. Ajoutez ses liens au Menu dans l’éditeur.",

  "Nothing in this HTML could be imported.": "Rien dans ce HTML n’a pu être importé.",
  "{n} more notes were left out of this report.":
    "{n} autres remarques ne figurent pas dans ce rapport.",
  "The shortcode needs WordPress and was left out.":
    "Le code court a besoin de WordPress et n’a pas été repris.",
  "Uploaded SVG icons that couldn't be read are left out; add the .svg files in the import dialog, or pick them again in the editor.":
    "Les icônes SVG téléversées illisibles n’ont pas été reprises. Ajoutez les fichiers .svg dans la fenêtre d’importation, ou choisissez-les de nouveau dans l’éditeur.",
  "Uploaded SVG icons aren't in the export file; pick them again in the editor.":
    "Les icônes SVG téléversées ne sont pas dans le fichier d’exportation. Choisissez-les de nouveau dans l’éditeur.",
  "Post lists and loops weren't imported; rebuild them with EmVB's Loop element.":
    "Les listes d’articles et les boucles n’ont pas été importées. Recréez-les avec l’élément Boucle d’EmVB.",
  "The site title comes from WordPress settings; add it as a Heading.":
    "Le titre du site vient des réglages de WordPress. Ajoutez-le sous forme de Titre.",
  "WordPress's Read More tag has no EmVB equivalent.":
    "La balise Lire la suite de WordPress n’a pas d’équivalent dans EmVB.",
  "WordPress sidebars weren't imported.": "Les barres latérales WordPress n’ont pas été importées.",
  "Login forms weren't imported.": "Les formulaires de connexion n’ont pas été importés.",
  "Lottie animations weren't imported.": "Les animations Lottie n’ont pas été importées.",
  "PayPal buttons weren't imported.": "Les boutons PayPal n’ont pas été importés.",
  "Reading progress bars weren't imported.":
    "Les barres de progression de lecture n’ont pas été importées.",
  "Post navigation wasn't imported.": "La navigation entre articles n’a pas été importée.",
  "Comments weren't imported.": "Les commentaires n’ont pas été importés.",
  "Author boxes weren't imported; use Post author.":
    "Les encadrés d’auteur n’ont pas été importés. Utilisez Auteur de l’article.",

  Report: "Rapport",
  "{name}:": "{name} :",

  // Admin API errors
  "The response had no data.": "La réponse ne contenait aucune donnée.",
  "Untitled entry": "Entrée sans titre",
  "Choose an .svg file.": "Choisissez un fichier .svg.",
  "This file is {size} KB. Upload an SVG up to {max} KB.":
    "Ce fichier fait {size} Ko. Téléversez un SVG de {max} Ko au plus.",
  "This file is {size}. Upload an SVG up to {max}.":
    "Ce fichier fait {size}. Téléversez un SVG de {max} au plus.",
  "This SVG is not well formed: a tag, comment or declaration in it never closes. Export it again as plain SVG and retry.":
    "Ce SVG est mal formé : une balise, un commentaire ou une déclaration n’est jamais fermé. Exportez-le de nouveau en SVG simple et réessayez.",
  "This SVG's viewBox isn't four numbers with a positive width and height, and it has no width and height in px, pt, mm, cm or in to use instead, so it can't be scaled.":
    "La viewBox de ce SVG n’est pas formée de quatre nombres avec une largeur et une hauteur positives, et il n’a pas de largeur ni de hauteur en px, pt, mm, cm ou in à utiliser à la place. Il ne peut donc pas être redimensionné.",
  "This SVG has no viewBox, nor a width and height in px, pt, mm, cm or in, so it can't be scaled.":
    "Ce SVG n’a ni viewBox, ni largeur et hauteur en px, pt, mm, cm ou in. Il ne peut donc pas être redimensionné.",
  "This SVG has nothing to draw: it has no shapes, paths or text.":
    "Ce SVG n’a rien à dessiner : il ne contient ni formes, ni tracés, ni texte.",
  "This file isn't an SVG. Choose an .svg file.":
    "Ce fichier n’est pas un SVG. Choisissez un fichier .svg.",
  "This SVG contains scripts, event handlers or embedded HTML, so EmVB won't use it.":
    "Ce SVG contient des scripts, des gestionnaires d’événements ou du HTML intégré. EmVB ne l’utilisera donc pas.",
  "This SVG styles its shapes with a <style> block, which icons can't keep. Export it with presentation attributes (Illustrator: Styling → Presentation Attributes; Inkscape: Optimized SVG) and upload it again.":
    "Ce SVG met ses formes en forme avec un bloc <style>, que les icônes ne peuvent pas garder. Exportez-le avec des attributs de présentation (Illustrator : Styling → Presentation Attributes ; Inkscape : SVG optimisé) et téléversez-le de nouveau.",
  "EmVB couldn't use this SVG: it has parts icons can't keep (links, animations or unsafe URLs) or isn't well formed. Export it again as plain SVG and retry.":
    "EmVB n’a pas pu utiliser ce SVG : il contient des parties que les icônes ne peuvent pas garder (liens, animations ou URL dangereuses) ou il est mal formé. Exportez-le de nouveau en SVG simple et réessayez.",
  "After cleaning, this SVG is {size}; an icon can be up to {max}. Simplify it (for example with SVGO) and try again.":
    "Après nettoyage, ce SVG fait {size}, alors qu’une icône peut faire {max} au plus. Simplifiez-le (par exemple avec SVGO) et réessayez.",
  "Choose a .woff2 font file.": "Choisissez un fichier de police .woff2.",
  "This font is {size} KB. Use a WOFF2 file up to {max} KB.":
    "Cette police fait {size} Ko. Utilisez un fichier WOFF2 de {max} Ko au plus.",
  "This isn't a WOFF2 font file. Convert the font to WOFF2 first.":
    "Ce n’est pas un fichier de police WOFF2. Convertissez d’abord la police en WOFF2.",

  // Layout and Canvas field widgets, Convert and Export on entries
  "This page has no content yet.": "Cette page n’a pas encore de contenu.",
  "schema {version}": "schéma {version}",
  unknown: "inconnu",
  "This page is edited in EmVB.": "Cette page se modifie dans EmVB.",
  "Open in EmVB": "Ouvrir dans EmVB",
  "Go to Visual pages": "Aller aux Pages visuelles",
  "No layout yet": "Aucune mise en page",
  "Top-level elements": "Éléments de premier niveau",
  "+{n} more": "+{n} autres",
  "{n} left out (not supported).": "{n} non repris (non pris en charge).",
  "Converted {n} block from the entry's {field} field.{left} Its original content is unchanged. Save the entry to keep the layout.":
    "{n} bloc converti depuis le champ {field} de l’entrée.{left} Son contenu d’origine n’est pas modifié. Enregistrez l’entrée pour garder la mise en page.",
  "Converted {n} blocks from the entry's {field} field.{left} Its original content is unchanged. Save the entry to keep the layout.":
    "{n} blocs convertis depuis le champ {field} de l’entrée.{left} Son contenu d’origine n’est pas modifié. Enregistrez l’entrée pour garder la mise en page.",
  "The entry's content couldn't be read. Try again.":
    "Impossible de lire le contenu de l’entrée. Réessayez.",
  "Back to the entry": "Retour à l’entrée",
  Unreadable: "Illisible",
  "This layout can't be read.": "Cette mise en page est illisible.",
  "No layout yet. The entry's own content is shown instead.":
    "Aucune mise en page pour l’instant. Le contenu de l’entrée s’affiche à la place.",
  "Only editors and administrators can change this layout.":
    "Seuls les éditeurs et les administrateurs peuvent modifier cette mise en page.",
  "Edit with EmVB": "Modifier avec EmVB",
  "Convert to EmVB": "Convertir en EmVB",
  "This collection has no EmVB layout field to export.":
    "Cette collection n’a pas de champ de mise en page EmVB à exporter.",
  "Only the published version is exported, and this entry has no published layout yet. Publish it first.":
    "Seule la version publiée est exportée, et cette entrée n’a pas encore de mise en page publiée. Publiez-la d’abord.",
  "Downloaded the published layout as HTML and CSS. EXPORT-REPORT.md in the zip lists what only works on the live site.":
    "La mise en page publiée a été téléchargée en HTML et CSS. EXPORT-REPORT.md, dans le zip, liste ce qui ne fonctionne que sur le site en ligne.",
  "Export HTML": "Exporter en HTML",
  "The entry couldn't be read. Try again.": "Impossible de lire l’entrée. Réessayez.",
  "The {field} field wasn't changed: {reason}": "Le champ {field} n’a pas été modifié : {reason}",
  "Convert to rich text": "Convertir en texte enrichi",
  "Copy this layout into {field}?": "Copier cette mise en page dans {field} ?",
  "{blocks} of words, headings, lists, links and images go into the entry's {field} field, replacing what it holds now. The design (colours, columns, spacing) doesn't come across.":
    "{blocks} de texte, titres, listes, liens et images iront dans le champ {field} de l’entrée et remplaceront son contenu actuel. La mise en forme (couleurs, colonnes, espacements) n’est pas reprise.",
  "{blocks} of words, headings, lists, links and images go into the entry's {field} field. The design (colours, columns, spacing) doesn't come across.":
    "{blocks} de texte, titres, listes, liens et images iront dans le champ {field} de l’entrée. La mise en forme (couleurs, colonnes, espacements) n’est pas reprise.",
  "{n} block": "{n} bloc",
  "{n} blocks": "{n} blocs",
  "The layout stays as it is. Save your other changes to this entry first: it reloads afterwards. To show the rich text on your site, clear the layout and save the entry.":
    "La mise en page reste telle quelle. Enregistrez d’abord vos autres modifications de cette entrée : elle se recharge ensuite. Pour afficher le texte enrichi sur votre site, videz la mise en page et enregistrez l’entrée.",
  "Replace {field}": "Remplacer {field}",
  "Copy into {field}": "Copier dans {field}",
  field: "le champ",
  "This collection has no rich-text field to convert.":
    "Cette collection n’a pas de champ de texte enrichi à convertir.",
  "The saved {field} field is empty.": "Le champ {field} enregistré est vide.",
  "Nothing in the saved body could be converted.":
    "Rien dans le contenu enregistré n’a pu être converti.",
  "This collection has no rich-text field to convert into.":
    "Cette collection n’a pas de champ de texte enrichi où convertir.",
  "This layout has no words or images to convert.":
    "Cette mise en page n’a ni texte ni images à convertir.",
  "Invalid layout.": "Mise en page non valide.",
  "This isn't available while editing a field.":
    "Ceci n’est pas disponible pendant la modification d’un champ.",
  "Only administrators can create forms in EmDash Forms. Untick “Create the forms in EmDash Forms” to import without them, then connect each form in its settings.":
    "Seuls les administrateurs peuvent créer des formulaires dans EmDash Forms. Décochez « Créer les formulaires dans EmDash Forms » pour importer sans eux, puis associez chaque formulaire dans ses réglages.",
};

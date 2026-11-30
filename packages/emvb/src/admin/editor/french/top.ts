/** W-1125: French for the editor shell, dialogs, toasts and canvas. Keys are the English text; `{name}` slots stay as they are. */
export const FRENCH_TOP: Record<string, string> = {
  "This site doesn't keep saved versions of this {noun}, so there's no timeline to show.":
    "Ce site ne conserve pas les versions enregistrées de cette {noun}. Aucun historique n’est disponible.",
  page: "page",
  "theme part": "partie de thème",
  "Couldn't load versions: {reason}": "Impossible de charger les versions : {reason}",
  "Save {n}": "Enregistrement {n}",
  "Version name saved.": "Nom de la version enregistré.",
  "Version name removed.": "Nom de la version retiré.",
  "Couldn't save the version name.": "Impossible d’enregistrer le nom de la version.",
  "Version name": "Nom de la version",
  "Save name": "Enregistrer le nom",
  "Current page": "Page actuelle",
  "Version timeline": "Historique des versions",
  "Version timeline status": "État de l’historique des versions",
  "Loading versions…": "Chargement des versions…",
  "No saved versions yet. Each save adds one.":
    "Aucune version enregistrée pour l’instant. Chaque enregistrement en ajoute une.",
  "No saved versions match this filter. Choose All to see every version.":
    "Aucune version enregistrée ne correspond à ce filtre. Choisissez Toutes pour afficher toutes les versions.",
  "Show versions by": "Afficher les versions de",
  All: "Toutes",
  People: "Personnes",
  Agents: "Agents",
  "Saved versions": "Versions enregistrées",
  "(no layout)": "(aucune mise en page)",
  "Via agent": "Par l’agent",
  "Compare with": "Comparer avec",
  "Saved version": "Version enregistrée",
  Now: "Maintenant",
  "Comparison version": "Version de comparaison",
  "Added since": "Ajouté depuis",
  "Removed since": "Retiré depuis",
  Moved: "Déplacé",
  Unchanged: "Inchangé",
  "{n} element": "{n} élément",
  "{n} elements": "{n} éléments",
  "Page styles restored": "Styles de la page restaurés",
  "Section restored": "Section restaurée",
  "Restore page styles": "Restaurer les styles de la page",
  "Restore this section": "Restaurer cette section",
  "Restoring changes the page here; undo takes it back, and nothing is saved until you save.":
    "La restauration modifie la page ici. Vous pouvez l’annuler, et rien n’est enregistré tant que vous n’enregistrez pas.",
  "Version restored": "Version restaurée",
  "Restore this whole version": "Restaurer toute cette version",
  "This version has no page layout to compare.":
    "Cette version n’a aucune mise en page à comparer.",
  "That section isn't in this version.": "Cette section ne figure pas dans cette version.",
  "The page would have too many elements.": "La page compterait trop d’éléments.",
  "Wide screen (2560 px)": "Grand écran (2560 px)",
  "Laptop (1200 px)": "Portable (1200 px)",
  "Tablet (768 px)": "Tablette (768 px)",
  "Mobile (390 px)": "Mobile (390 px)",
  "Choose a date and a time.": "Choisissez une date et une heure.",
  "Choose a time at least a minute from now.":
    "Choisissez une heure au moins une minute plus tard.",
  "This {noun} publishes on {when}. Change the time or cancel it.":
    "Cette {noun} sera publiée le {when}. Modifiez l’heure ou annulez la planification.",
  "Choose when this {noun} goes live. Your saved changes publish then; until then visitors see what is live now.":
    "Choisissez quand publier cette {noun}. Vos modifications enregistrées seront publiées à ce moment-là. D’ici là, les visiteurs voient la version en ligne.",
  "Publish on": "Publier le",
  "Time zone: {zone}.": "Fuseau horaire : {zone}.",
  "Cancel schedule": "Annuler la planification",
  "Couldn't save. {reason}": "Impossible d’enregistrer. {reason}",
  "Couldn't save. Fix the highlighted setting and save again.":
    "Impossible d’enregistrer. Corrigez le réglage mis en évidence, puis enregistrez de nouveau.",
  "Couldn't save. Check your connection and try again.":
    "Impossible d’enregistrer. Vérifiez votre connexion et réessayez.",
  "Couldn't save. This page is {size} KB and the limit is {limit} KB. Remove some content and save again.":
    "Impossible d’enregistrer. Cette page pèse {size} Ko pour une limite de {limit} Ko. Retirez du contenu, puis enregistrez de nouveau.",
  'A page with the slug "{slug}" already exists. Choose a different slug.':
    "Une page utilise déjà l’identifiant URL « {slug} ». Choisissez-en un autre.",
  "Couldn't save. You're signed out: sign in again in another tab, then Retry.":
    "Impossible d’enregistrer. Votre session a expiré : reconnectez-vous dans un autre onglet, puis cliquez sur Réessayer.",
  "Couldn't save. This was moved to Trash or deleted: restore it from the Trash, then Retry.":
    "Impossible d’enregistrer. Cet élément a été placé dans la corbeille ou supprimé : restaurez-le depuis la corbeille, puis cliquez sur Réessayer.",
  "Couldn't save. This page was changed somewhere else.":
    "Impossible d’enregistrer. Cette page a été modifiée ailleurs.",
  "Couldn't publish. You're signed out: sign in again in another tab, then publish.":
    "Impossible de publier. Votre session a expiré : reconnectez-vous dans un autre onglet, puis publiez.",
  "Couldn't publish. This was moved to Trash or deleted: restore it from the Trash, then publish.":
    "Impossible de publier. Cet élément a été placé dans la corbeille ou supprimé : restaurez-le depuis la corbeille, puis publiez.",
  "Couldn't publish. Your role can't publish pages.":
    "Impossible de publier. Votre rôle ne permet pas de publier des pages.",
  "Couldn't publish. This page was changed somewhere else.":
    "Impossible de publier. Cette page a été modifiée ailleurs.",
  "Couldn't publish. Check your connection and try again.":
    "Impossible de publier. Vérifiez votre connexion et réessayez.",
  "Your changes couldn't be saved, so nothing was scheduled.":
    "Vos modifications n’ont pas pu être enregistrées. Rien n’a été planifié.",
  "This page was changed somewhere else. Reload or overwrite it, then schedule again.":
    "Cette page a été modifiée ailleurs. Rechargez-la ou écrasez-la, puis planifiez de nouveau.",
  Element: "Élément",
  "its container": "son conteneur",
  "Moved. {name} is {place} of {count} in {where}.":
    "Déplacé. {name} : position {place} sur {count} dans {where}.",
  "{count} elements deleted": "{count} éléments supprimés",
  "{name} deleted": "Supprimé : {name}",
  Restore: "Restaurer",
  "Duplicated. {note}": "Dupliqué. {note}",
  Duplicated: "Dupliqué",
  "{name} added": "Ajouté : {name}",
  Item: "Élément",
  "the selection": "la sélection",
  "{name} added after {after} instead. {reason}": "Ajouté après {after} : {name}. {reason}",
  "{name} added inside {where}": "Ajouté dans {where} : {name}",
  "{name} section": "Section {name}",
  "{name} section added": "Section {name} ajoutée",
  "The CSS id stays on the original: CSS ids must be unique on the page.":
    "L’identifiant CSS reste sur l’original : chaque identifiant CSS doit être unique sur la page.",
  "That element can't go here.": "Cet élément ne peut pas aller ici.",
  "A container can't go inside itself.":
    "Un conteneur ne peut pas aller à l’intérieur de lui-même.",
  "Only layout containers, forms, and loops can hold other elements.":
    "Seuls les conteneurs de mise en page, les formulaires et les boucles peuvent contenir d’autres éléments.",
  "The page's outer container can't be moved.":
    "Le conteneur principal de la page ne peut pas être déplacé.",
  "The page's outer container can't be duplicated.":
    "Le conteneur principal de la page ne peut pas être dupliqué.",
  "That element is no longer on the page.": "Cet élément ne figure plus sur la page.",
  "Elements can be nested at most 24 levels deep.":
    "Les éléments peuvent être imbriqués sur 24 niveaux au maximum.",
  "A page can have at most 2000 elements.": "Une page peut contenir au maximum 2000 éléments.",
  "Tabs can show up to 12 tabs.": "Les onglets peuvent afficher jusqu’à 12 onglets.",
  "It's already first in its container.": "Il est déjà en première position dans son conteneur.",
  "It's already last in its container.": "Il est déjà en dernière position dans son conteneur.",
  "It's already at the top level.": "Il est déjà au niveau supérieur.",
  "There's no container just above it to move into.":
    "Aucun conteneur juste au-dessus ne peut l’accueillir.",
  "A form can't go inside another form.":
    "Un formulaire ne peut pas aller dans un autre formulaire.",
  "A Search form can't go inside a form.":
    "Un formulaire de recherche ne peut pas aller dans un formulaire.",
  "Form fields must be placed inside a form.":
    "Les champs de formulaire doivent se trouver dans un formulaire.",
  "Form steps can only go directly inside a form.":
    "Les étapes de formulaire doivent se trouver directement dans un formulaire.",
  "A form can only go inside a layout container.":
    "Un formulaire ne peut aller que dans un conteneur de mise en page.",
  "Tab panels can only go inside Tabs.":
    "Les panneaux d’onglet ne peuvent aller que dans des Onglets.",
  "Tabs can only hold tab panels.": "Les Onglets ne peuvent contenir que des panneaux d’onglet.",
  "Accordion items can only go inside an Accordion.":
    "Les volets d’accordéon ne peuvent aller que dans un Accordéon.",
  "An accordion can only hold accordion items.":
    "Un accordéon ne peut contenir que des volets d’accordéon.",
  "Menu items can only go inside a Menu.":
    "Les éléments de menu ne peuvent aller que dans un Menu.",
  "A menu can only hold menu items.": "Un menu ne peut contenir que des éléments de menu.",
  "Social links can only go inside Social icons.":
    "Les liens de réseaux sociaux ne peuvent aller que dans des Icônes de réseaux sociaux.",
  "Social icons can only hold social links.":
    "Les Icônes de réseaux sociaux ne peuvent contenir que des liens de réseaux sociaux.",
  "Social icons can hold up to 20 links.":
    "Les Icônes de réseaux sociaux peuvent contenir jusqu’à 20 liens.",
  "Gallery images can only go inside a Gallery.":
    "Les images de galerie ne peuvent aller que dans une Galerie.",
  "A gallery can only hold gallery images.":
    "Une galerie ne peut contenir que des images de galerie.",
  "A gallery can hold up to 60 pictures.": "Une galerie peut contenir jusqu’à 60 images.",
  "Slides can only go inside a Carousel.":
    "Les diapositives ne peuvent aller que dans un Carrousel.",
  "A carousel can only hold slides.": "Un carrousel ne peut contenir que des diapositives.",
  "A carousel can hold up to 20 slides.": "Un carrousel peut contenir jusqu’à 20 diapositives.",
  "Price list items can only go inside a Price list.":
    "Les articles de liste de prix ne peuvent aller que dans une Liste de prix.",
  "A price list can only hold price list items.":
    "Une liste de prix ne peut contenir que des articles de liste de prix.",
  "A price list can hold up to 50 items.": "Une liste de prix peut contenir jusqu’à 50 articles.",
  "Share links can only go inside Share buttons.":
    "Les liens de partage ne peuvent aller que dans des Boutons de partage.",
  "Share buttons can only hold share links.":
    "Les Boutons de partage ne peuvent contenir que des liens de partage.",
  "Share buttons can hold up to 12 links.":
    "Les Boutons de partage peuvent contenir jusqu’à 12 liens.",
  "Hotspots can only go inside a Hotspots picture.":
    "Les zones interactives ne peuvent aller que dans une image à zones interactives.",
  "A Hotspots picture can only hold hotspots.":
    "Une image à zones interactives ne peut contenir que des zones interactives.",
  "A Hotspots picture can hold up to 20 markers.":
    "Une image à zones interactives peut contenir jusqu’à 20 repères.",
  "An Empty state can only go inside a Loop.": "Un État vide ne peut aller que dans une Boucle.",
  "Nothing has been copied yet.": "Rien n’a encore été copié.",
  "The clipboard doesn't hold an EmVB element or style.":
    "Le presse-papiers ne contient aucun élément ni style EmVB.",
  "This was copied from a newer EmVB. Update EmVB to paste it.":
    "Ce contenu provient d’une version plus récente d’EmVB. Mettez EmVB à jour pour le coller.",
  "The copied element is too large to paste.":
    "L’élément copié est trop volumineux pour être collé.",
  "The clipboard holds a style, not an element. Use Paste style.":
    "Le presse-papiers contient un style, pas un élément. Utilisez Coller le style.",
  "The copied content isn't valid: {reason}": "Le contenu copié n’est pas valide : {reason}",
  "Give the section a name.": "Donnez un nom à la section.",
  "Choose an element inside the page; the page itself can't be saved as a section.":
    "Choisissez un élément de la page. La page elle-même ne peut pas être enregistrée comme section.",
  "This section is too big to save.": "Cette section est trop volumineuse pour être enregistrée.",
  "This saved section can't be read.": "Cette section enregistrée est illisible.",
  "Inserting this section would go over 100 classes on this site.":
    "Insérer cette section dépasserait la limite de 100 classes du site.",
  "{n} class": "{n} classe",
  "{n} classes": "{n} classes",
  "{n} variable": "{n} variable",
  "{n} variables": "{n} variables",
  "{n} CSS id already used on this page": "{n} identifiant CSS déjà utilisé sur cette page",
  "{n} CSS ids already used on this page": "{n} identifiants CSS déjà utilisés sur cette page",
  "{n} link, image or SVG that isn't allowed": "{n} lien, image ou SVG non autorisé",
  "{n} links, images or SVGs that aren't allowed": "{n} liens, images ou SVG non autorisés",
  "{n} external image": "{n} image externe",
  "{n} external images": "{n} images externes",
  "{list} and {last}": "{list} et {last}",
  " Classes and variables this site doesn't have were removed.":
    " Les classes et variables absentes de ce site ont été retirées.",
  "Left out {list}.{missing}": "Non repris : {list}.{missing}",
  "Copy an element first.": "Copiez d’abord un élément.",
  "Copy an element or a style first.": "Copiez d’abord un élément ou un style.",
  "This browser doesn't allow EmVB to keep a copy (local storage is blocked).":
    "Ce navigateur ne permet pas à EmVB de conserver une copie (le stockage local est bloqué).",
  "Couldn't copy": "Impossible de copier",
  "{name} copied": "Copié : {name}",
  "{name} pasted": "Collé : {name}",
  "Style pasted on {name}": "Style collé sur : {name}",
  "{name} style": "style de {name}",
  "{n} added": "{n} ajoutée(s)",
  "{n} added as a copy ({list})": "{n} ajoutée(s) en copie ({list})",
  "Classes: {parts}.": "Classes : {parts}.",
  "Couldn't load My sections.": "Impossible de charger Mes sections.",
  'Saved "{name}" to My sections': "« {name} » enregistrée dans Mes sections",
  "Choose an element inside the page.": "Choisissez un élément de la page.",
  'The theme section "{title}" was made, but this element couldn\'t be linked to it. {reason}':
    "La section de thème « {title} » a été créée, mais cet élément n’a pas pu y être lié. {reason}",
  'Made the synced section "{title}"': "Section synchronisée « {title} » créée",
  "Edit it in Theme Builder; publish it there to use it on the site.":
    "Modifiez-la dans le Theme Builder et publiez-la depuis celui-ci pour l’utiliser sur le site.",
  "This page has no elements yet.": "Cette page ne contient encore aucun élément.",
  "Couldn't save the section.": "Impossible d’enregistrer la section.",
  'Inserted "{name}"': "« {name} » insérée",
  "Couldn't insert the section.": "Impossible d’insérer la section.",
  'Renamed to "{name}"': "Renommée « {name} »",
  "Couldn't rename the section.": "Impossible de renommer la section.",
  "Section deleted. Pages that use a copy keep it.":
    "Section supprimée. Les pages qui en utilisent une copie la conservent.",
  "Couldn't delete the section.": "Impossible de supprimer la section.",
  "Hide on wide screen": "Masquer sur grand écran",
  Copy: "Copier",
  Paste: "Coller",
  "Paste inside": "Coller à l’intérieur",
  "Copy style": "Copier le style",
  "Paste style": "Coller le style",
  "Duplicate element": "Dupliquer l’élément",
  "Duplicate selected element": "Dupliquer l’élément sélectionné",
  "Delete element": "Supprimer l’élément",
  "Delete selected element": "Supprimer l’élément sélectionné",
  "Save as section…": "Enregistrer comme section…",
  "Save selected element as a section…": "Enregistrer l’élément sélectionné comme section…",
  "Wrap in Flexbox": "Envelopper dans un Flexbox",
  "Wrap in Grid": "Envelopper dans une Grille",
  "Wrap in Div block": "Envelopper dans un Bloc div",
  "Clear selection": "Effacer la sélection",
  "Open Site styles": "Ouvrir les Styles du site",
  "Check accessibility": "Vérifier l’accessibilité",
  "Share as a playground link": "Partager comme lien de bac à sable",
  "Show page weight": "Afficher le poids de la page",
  "View on wide screen": "Afficher sur grand écran",
  "View on desktop": "Afficher sur ordinateur",
  "View on laptop": "Afficher sur portable",
  "View on tablet": "Afficher sur tablette",
  "View on mobile": "Afficher sur mobile",
  "Edit image": "Modifier l’image",
  "Ctrl/Cmd+Shift+Z": "Ctrl/Cmd+Maj+Z",
  Esc: "Échap",
  "Site styles have unpublished changes, so the public page may look unstyled until you publish styles.":
    "Les styles du site contiennent des modifications non publiées : la page publique peut sembler sans style tant que vous ne les publiez pas.",
  "Publish site styles": "Publier les styles du site",
  "Site styles published": "Styles du site publiés",
  "Couldn't publish site styles": "Impossible de publier les styles du site",
  "View page": "Voir la page",
  "Couldn't open the preview": "Impossible d’ouvrir l’aperçu",
  "Site styles were changed in another tab or window ({names}). The latest styles are loaded now: make your change again.":
    "Les styles du site ont été modifiés dans un autre onglet ou une autre fenêtre ({names}). Les styles les plus récents sont maintenant chargés : refaites votre modification.",
  "Site styles were changed somewhere else. Reload the editor and try again.":
    "Les styles du site ont été modifiés ailleurs. Rechargez l’éditeur et réessayez.",
  "Couldn't save site styles. {reason}": "Impossible d’enregistrer les styles du site. {reason}",
  "Couldn't save site styles. Check your connection and try again.":
    "Impossible d’enregistrer les styles du site. Vérifiez votre connexion et réessayez.",
  "Site styles were published somewhere else. Reload the editor and try again.":
    "Les styles du site ont été publiés ailleurs. Rechargez l’éditeur et réessayez.",
  "Site styles were published in another tab or window. The latest styles are loaded now: check them, then publish again.":
    "Les styles du site ont été publiés dans un autre onglet ou une autre fenêtre. Les styles les plus récents sont maintenant chargés : vérifiez-les, puis publiez de nouveau.",
  "Couldn't publish site styles. {reason}": "Impossible de publier les styles du site. {reason}",
  "Couldn't publish site styles. Check your connection and try again.":
    "Impossible de publier les styles du site. Vérifiez votre connexion et réessayez.",
  Added: "Ajouté",
  Removed: "Retiré",
  " “{text}”": " « {text} »",
  "Add {name}{quote} to {parent}": "Ajouter {name}{quote} dans {parent}",
  "{change} ({count} elements)": "{change} ({count} éléments)",
  "Change {name} text to{quote}": "Remplacer le texte de {name} par{quote}",
  "Change {name}{quote}: {fields}": "Modifier {name}{quote} : {fields}",
  "Move {name}{quote} into {parent}": "Déplacer {name}{quote} dans {parent}",
  "Remove {name}{quote}": "Retirer {name}{quote}",
  "Remove class {id}": "Retirer la classe {id}",
  "Set class “{name}”": "Définir la classe « {name} »",
  "Remove {group} variable {id}": "Retirer la variable {group} {id}",
  "Set {group} variable “{name}”": "Définir la variable {group} « {name} »",
  "This proposal was made for an earlier version of the page. Ask the agent to propose again.":
    "Cette proposition a été faite pour une version antérieure de la page. Demandez à l’agent de proposer de nouveau.",
  "Couldn't save the accepted site styles.":
    "Impossible d’enregistrer les styles du site acceptés.",
  "Couldn't send the request. Try again.": "Impossible d’envoyer la demande. Réessayez.",
  "Insert {name}": "Insérer : {name}",
  "Insert {name} section": "Insérer la section {name}",
  Recipe: "Composition",
  "My sections": "Mes sections",
  "Page (root)": "Page (racine)",
  "“{text}”": "« {text} »",
  "Apply .{name}": "Appliquer .{name}",
  "to {name}": "sur {name}",
  Actions: "Actions",
  Insert: "Insérer",
  "Jump to": "Aller à",
  "Find text": "Rechercher du texte",
  "Apply class": "Appliquer une classe",
  "Command palette": "Palette de commandes",
  "Type a command, an element, a layer or a class":
    "Saisissez une commande, un élément, un calque ou une classe",
  "Insert, jump to a layer, apply a class, or run an action…":
    "Insérez un élément, allez à un calque, appliquez une classe ou lancez une action…",
  "Nothing matches “{query}”.": "Aucun résultat pour « {query} ».",
  "↑↓ choose · Enter run · Esc close ·": "↑↓ choisir · Entrée lancer · Échap fermer ·",
  actions: "actions",
  insert: "insérer",
  layers: "calques",
  classes: "classes",
  "Command palette: insert, jump, apply a class, run an action":
    "Palette de commandes : insérer, aller à, appliquer une classe, lancer une action",
  "Move focus between regions": "Passer d’une zone à l’autre",
  "Next or previous element": "Élément suivant ou précédent",
  "Select first child / parent": "Sélectionner le premier enfant / le parent",
  "Expand or collapse (Layers)": "Développer ou réduire (Calques)",
  "Rename (layer or class chip)": "Renommer (calque ou classe)",
  "Move up / down": "Monter / descendre",
  "Move out / in": "Sortir / entrer",
  "Copy / paste element": "Copier / coller l’élément",
  "Undo / redo": "Annuler / rétablir",
  " / ": " / ",
  " or ": " ou ",
  "Shift key": "Maj",
  "Enter key": "Entrée",
  "Esc key": "Échap",
  "Delete key": "Suppr",
  "Backspace key": "Retour arrière",
  "Shortcuts don't fire while a text field has focus, except Ctrl/Cmd+S and Ctrl/Cmd+K. In a dialog, only Ctrl/Cmd+S fires.":
    "Les raccourcis sont inactifs quand un champ de texte a le focus, sauf Ctrl/Cmd+S et Ctrl/Cmd+K. Dans une boîte de dialogue, seul Ctrl/Cmd+S fonctionne.",
  "This {noun} was changed somewhere else": "Cette {noun} a été modifiée ailleurs",
  "Someone saved this {noun} after you opened it. Reload to get their version and lose your unsaved changes, or overwrite their version with yours.":
    "Quelqu’un a enregistré cette {noun} après son ouverture. Rechargez pour obtenir sa version et perdre vos modifications non enregistrées, ou écrasez sa version avec la vôtre.",
  "Reload page": "Recharger la page",
  "Overwrite their version": "Écraser sa version",
  "Revert to the published version?": "Rétablir la version publiée ?",
  "Your saved draft and any unsaved changes are discarded, and the editor shows what is live now. This can't be undone.":
    "Votre brouillon enregistré et vos modifications non enregistrées seront supprimés, et l’éditeur affichera la version en ligne. Cette action est irréversible.",
  "Leave without saving?": "Quitter sans enregistrer ?",
  "You have unsaved changes on this {noun}.":
    "Cette {noun} contient des modifications non enregistrées.",
  "Keep editing": "Continuer la modification",
  "Discard changes": "Abandonner les modifications",
  "Save and leave": "Enregistrer et quitter",
  "Delete {label} and the {inside} element inside it?":
    "Supprimer {label} et {inside} élément qu’il contient ?",
  "Delete {label} and the {inside} elements inside it?":
    "Supprimer {label} et les {inside} éléments qu’il contient ?",
  "You can undo this with Restore right after.":
    "Vous pourrez l’annuler avec Restaurer juste après.",
  "Delete {count} elements": "Supprimer {count} éléments",
  "Save as section": "Enregistrer comme section",
  "Reuse this element and everything inside it on any page.":
    "Réutilisez cet élément et tout son contenu sur n’importe quelle page.",
  Kind: "Type",
  Synced: "Synchronisée",
  "Adds to My sections. Each insert is its own copy you edit on that page.":
    "Ajoute la section à Mes sections. Chaque insertion est une copie indépendante, modifiable sur sa page.",
  "Makes a Section theme part. Edit it once in Theme Builder and every page that uses it changes.":
    "Crée une partie de thème Section. Modifiez-la une fois dans le Theme Builder et toutes les pages qui l’utilisent changent.",
  "Saving section…": "Enregistrement de la section…",
  "Make synced section": "Créer la section synchronisée",
  "Save section": "Enregistrer la section",
  "Delete “{name}”?": "Supprimer « {name} » ?",
  "It leaves My sections. Pages that already use a copy keep it.":
    "Elle sera retirée de Mes sections. Les pages qui en utilisent déjà une copie la conservent.",
  "Delete section": "Supprimer la section",
  "Anyone with the link can open a copy of this page in the EmVB playground and edit it in their own browser. The page travels inside the link; nothing is uploaded.":
    "Toute personne disposant du lien peut ouvrir une copie de cette page dans le bac à sable EmVB et la modifier dans son navigateur. La page est contenue dans le lien : rien n’est envoyé.",
  "Include Site styles (colours, fonts, sizes, classes)":
    "Inclure les styles du site (couleurs, polices, tailles, classes)",
  "Couldn't build the link: {reason}": "Impossible de créer le lien : {reason}",
  "Building the link…": "Création du lien…",
  "{count} characters": "{count} caractères",
  ". That's long: some chat apps cut links this size, so paste it somewhere that keeps it whole.":
    ". C’est long : certaines messageries coupent les liens de cette taille. Collez-le dans un endroit qui le conserve en entier.",
  "1 image or video uses an address on this site only, so the playground shows it empty.":
    "1 image ou vidéo utilise une adresse propre à ce site : le bac à sable l’affiche vide.",
  "{count} images or videos use an address on this site only, so the playground shows them empty.":
    "{count} images ou vidéos utilisent une adresse propre à ce site : le bac à sable les affiche vides.",
  "Unsaved changes are included. Posts, forms and uploads stay on this site.":
    "Les modifications non enregistrées sont incluses. Les articles, formulaires et fichiers envoyés restent sur ce site.",
  "Copied.": "Copié.",
  "Copy didn't work here: select the link and copy it.":
    "La copie n’a pas fonctionné : sélectionnez le lien et copiez-le.",
  "Copy link": "Copier le lien",
  "EmVB needs a larger screen": "EmVB a besoin d’un écran plus grand",
  "The editor works on screens at least 1024 px wide, and 1280 px or wider is best.":
    "L’éditeur fonctionne sur les écrans d’au moins 1024 px de large, idéalement 1280 px ou plus.",
  "Back to {label}": "Retour : {label}",
  "Visual pages": "Pages visuelles",
  "Back to the entry": "Retour à l’entrée",
  "Compare Site styles": "Comparer les styles du site",
  "Both previews use the layout currently open in the editor.":
    "Les deux aperçus utilisent la mise en page ouverte dans l’éditeur.",
  "Back to editing": "Retour à l’édition",
  "Published styles": "Styles publiés",
  "Draft styles": "Styles en brouillon",
  "Your unsaved changes, as the site will show them. Apply, then save the entry, to keep them.":
    "Vos modifications non enregistrées, telles que le site les affichera. Appliquez-les, puis enregistrez l’entrée pour les conserver.",
  "There is nothing to preview yet.": "Il n’y a encore rien à prévisualiser.",
  "Preview ({device})": "Aperçu ({device})",
  "{n} B": "{n} o",
  "{n} KB": "{n} Ko",
  "{n} MB": "{n} Mo",
  "Page weight": "Poids de la page",
  Images: "Images",
  "{kind} weight": "Poids {kind}",
  "{size} of {budget}": "{size} sur {budget}",
  "Zero JavaScript: this {noun} is plain HTML and CSS.":
    "Aucun JavaScript : cette {noun} est en HTML et CSS purs.",
  "Scripts: {list}.": "Scripts : {list}.",
  "Form submission script": "Script d’envoi des formulaires",
  "Tabs keyboard script": "Script clavier des onglets",
  "Dropdown menu script": "Script des menus déroulants",
  "{kind} is {size}, over the {budget} budget.":
    "{kind} pèse {size}, au-delà du budget de {budget}.",
  "{n} video embed load a third-party player (about {size} each).":
    "{n} vidéo intégrée charge un lecteur tiers (environ {size} chacune).",
  "{n} video embeds load a third-party player (about {size} each).":
    "{n} vidéos intégrées chargent un lecteur tiers (environ {size} chacune).",
  "The first section's image isn't marked Priority, so it loads late; mark the hero image Priority.":
    "L’image de la première section n’est pas marquée Prioritaire et se charge tard. Marquez l’image d’en-tête comme Prioritaire.",
  "Heaviest sections": "Sections les plus lourdes",
  "{n} image": "{n} image",
  "{n} images": "{n} images",
  "HTML and CSS are gzipped estimates; image sizes come from their width and height.":
    "Les tailles HTML et CSS sont des estimations compressées (gzip). Celles des images viennent de leur largeur et de leur hauteur.",
  "EmVB editor": "Éditeur EmVB",
  "Saved, but couldn't keep undo history for the next session.":
    "Enregistré, mais l’historique d’annulation n’a pas pu être conservé pour la prochaine session.",
  "Couldn't restore the deleted site style.": "Impossible de restaurer le style du site supprimé.",
  "unpublished changes": "modifications non publiées",
  scheduled: "planifié",
  "not published": "non publié",
  "EmVB editor: {title}": "Éditeur EmVB : {title}",
  "An AI agent changed this {noun}.": "Un agent IA a modifié cette {noun}.",
  "This {noun} was changed somewhere else.": "Cette {noun} a été modifiée ailleurs.",
  "Reload to see the latest draft. Its changes are in the version timeline.":
    "Rechargez pour voir le dernier brouillon. Ses modifications figurent dans l’historique des versions.",
  Reload: "Recharger",
  "Undo (Ctrl/Cmd+Z)": "Annuler (Ctrl/Cmd+Z)",
  "Redo (Ctrl/Cmd+Shift+Z)": "Rétablir (Ctrl/Cmd+Maj+Z)",
  "Add and Layers": "Ajouter et Calques",
  "Previewing agent changes: new in blue, changed dashed, removed struck through. Nothing is applied until you accept.":
    "Aperçu des modifications de l’agent : ajouts en bleu, modifications en pointillés, suppressions barrées. Rien n’est appliqué avant votre acceptation.",
  "Stop preview": "Arrêter l’aperçu",
  "Theme part": "Partie de thème",
  "{Noun} not found": "{Noun} introuvable",
  "You can't open this {noun}": "Vous ne pouvez pas ouvrir cette {noun}",
  "It may have been deleted. Choose another {noun} from {place}.":
    "Elle a peut-être été supprimée. Choisissez une autre {noun} dans {place}.",
  "Your role doesn't allow editing this {noun}.":
    "Votre rôle ne permet pas de modifier cette {noun}.",
  "Go to {place}": "Aller à {place}",
  "Couldn't open this {noun}": "Impossible d’ouvrir cette {noun}",
  "Opening the {noun}…": "Ouverture de la {noun}…",
  "This page's layout can't be read.": "La mise en page de cette page est illisible.",
  "Reverted to the published version": "Version publiée rétablie",
  "Couldn't revert": "Impossible de rétablir",
  "Undo takes it back.": "Vous pouvez l’annuler.",
  "Undo takes it back. Save to keep it.": "Vous pouvez l’annuler. Enregistrez pour le conserver.",
  "Shared page": "Page partagée",
  "Page canvas": "Canevas de la page",
  "Edit text": "Modifier le texte",
  "Add a container to start": "Ajoutez un conteneur pour commencer",
  "Move element": "Déplacer l’élément",
  "Copy and paste": "Copier et coller",
  "Inside Page": "Dans la page",
  "Inside {name}": "Dans : {name}",
  "From {name}": "Fournie par {name}",
  "source “{name}”": "source « {name} »",
  "Loading values…": "Chargement des valeurs…",
  "This source's values couldn't be read on this server.":
    "Les valeurs de cette source n’ont pas pu être lues sur ce serveur.",
  "This source has no values.": "Cette source n’a aucune valeur.",
  "{name} values": "Valeurs de {name}",
  "Couldn't load uploads.": "Impossible de charger les fichiers envoyés.",
  "You already uploaded this SVG as {name}, so it's selected. Insert adds it to the page.":
    "Vous avez déjà envoyé ce SVG sous le nom {name} : il est sélectionné. Insérer l’ajoute à la page.",
  "an icon": "une icône",
  "The uploaded SVG couldn't be shown. Try another file.":
    "Le SVG envoyé ne peut pas être affiché. Essayez un autre fichier.",
  "Uploaded {name}. Insert adds it to the page.{left}":
    "{name} envoyé. Insérer l’ajoute à la page.{left}",
  " {n} outside image was left out.": " {n} image externe a été retirée.",
  " {n} outside images were left out.": " {n} images externes ont été retirées.",
  "The upload failed. Try again.": "L’envoi a échoué. Réessayez.",
  "Rename this upload": "Renommer ce fichier envoyé",
  "Renamed to {name}. Pages that already use it are unchanged.":
    "Renommé {name}. Les pages qui l’utilisent déjà ne changent pas.",
  "Couldn't rename that upload.": "Impossible de renommer ce fichier envoyé.",
  "Remove “{name}” from My uploads? Icons already on a page stay as they are.":
    "Retirer « {name} » de Mes envois ? Les icônes déjà placées sur une page restent telles quelles.",
  "Removed from My uploads. Icons already placed on a page still show.":
    "Retiré de Mes envois. Les icônes déjà placées sur une page restent affichées.",
  "Couldn't remove that upload.": "Impossible de retirer ce fichier envoyé.",
  "{name} didn't load.": "{name} n’a pas pu être chargé.",
  "Uploads didn't load.": "Les fichiers envoyés n’ont pas pu être chargés.",
  "Loading icons…": "Chargement des icônes…",
  'No icons match "{query}" in {category}.':
    "Aucune icône ne correspond à « {query} » dans {category}.",
  "No uploads yet.": "Aucun fichier envoyé pour l’instant.",
  "No icons here.": "Aucune icône ici.",
  "{n} icon": "{n} icône",
  "{n} icons": "{n} icônes",
  "Icon library": "Bibliothèque d’icônes",
  "Lucide, Font Awesome Free, Tabler and Remix. The icon you insert is saved into the page as SVG, so visitors never download an icon set.":
    "Lucide, Font Awesome Free, Tabler et Remix. L’icône insérée est enregistrée dans la page au format SVG : les visiteurs ne téléchargent jamais de jeu d’icônes.",
  "Close icon library": "Fermer la bibliothèque d’icônes",
  "Icon sets": "Jeux d’icônes",
  Solid: "Plein",
  Regular: "Normal",
  Brands: "Marques",
  Outline: "Contour",
  Filled: "Rempli",
  Line: "Trait",
  "icon style|Fill": "Plein",
  "My uploads": "Mes envois",
  "All icons": "Toutes les icônes",
  "Search icons": "Rechercher des icônes",
  "Search {category}…": "Rechercher dans {category}…",
  "all icons": "toutes les icônes",
  "Upload SVG": "Envoyer un SVG",
  "Uploading…": "Envoi…",
  "Up to 256 KB. Scripts, event handlers and outside images are removed or refused; the icon is saved with the page.":
    "Jusqu’à 256 Ko. Les scripts, gestionnaires d’événements et images externes sont retirés ou refusés. L’icône est enregistrée avec la page.",
  "Your uploads didn't load: {reason}": "Vos fichiers envoyés n’ont pas pu être chargés : {reason}",
  "Try again": "Réessayer",
  "The {name} icons didn't load. Check the connection and try again.":
    "Les icônes {name} n’ont pas pu être chargées. Vérifiez la connexion et réessayez.",
  "{category} icons": "Icônes : {category}",
  "Pick an icon, then Insert. Double-click or Enter inserts at once.":
    "Choisissez une icône, puis Insérer. Un double-clic ou Entrée l’insère directement.",
  "Scroll tabs left": "Faire défiler les onglets vers la gauche",
  "Scroll tabs right": "Faire défiler les onglets vers la droite",
  "Drop elements here": "Déposez des éléments ici",
  "Drag an element here from Add to start building":
    "Glissez ici un élément depuis Ajouter pour commencer",
  "No items yet: add them in this element's Content settings":
    "Aucun élément pour l’instant : ajoutez-en dans les réglages Contenu de cet élément",
  "Empty state: shown when there are no entries":
    "État vide : affiché quand il n’y a aucune entrée",
  "Needs a screen at least {n} px wide; the canvas shows Wide screen at any size":
    "Demande un écran d’au moins {n} px de large. Le canevas affiche la vue Grand écran quelle que soit sa taille.",
  "That Site styles version is no longer kept.":
    "Cette version des styles du site n’est plus conservée.",
  "That Site styles version can't be read.": "Cette version des styles du site est illisible.",
};

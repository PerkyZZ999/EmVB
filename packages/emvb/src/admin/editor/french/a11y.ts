/** W-1125: French for a11y. Keys are the English text; `{name}` slots stay as they are. */
export const FRENCH_A11Y: Record<string, string> = {
  // The co-pilot and its score button (A11yCopilot.tsx).
  "Accessibility: no issues found": "Accessibilité : aucun problème détecté",
  "Accessibility: {count} issue": "Accessibilité : {count} problème",
  "Accessibility: {count} issues": "Accessibilité : {count} problèmes",
  "A11y {score}: accessibility score of 100, {count} issue":
    "A11y {score} : score d’accessibilité sur 100, {count} problème",
  "A11y {score}: accessibility score of 100, {count} issues":
    "A11y {score} : score d’accessibilité sur 100, {count} problèmes",
  Accessibility: "Accessibilité",
  "No issues found. Automated checks catch some problems, not all: try the page with a keyboard and a screen reader too.":
    "Aucun problème détecté. Les vérifications automatiques ne repèrent pas tout : testez aussi la page au clavier et avec un lecteur d’écran.",
  Element: "Élément",
  Error: "Erreur",
  Warning: "Avertissement",
  ": ": " : ",
  Fix: "Corriger",
  issue: "problème",
  "Fixed: {fix}": "Corrigé : {fix}",
  "Fixed {count} accessibility issues": "{count} problèmes d’accessibilité corrigés",
  "Fix {count} issues": "Corriger les {count} problèmes",

  // One-click fixes (core/a11y/audit.ts fixLabel).
  "Mark as decorative": "Marquer comme décoratif",
  "Make it H{level}": "Passer en H{level}",
  "Use white text": "Utiliser un texte blanc",
  "Use dark text": "Utiliser un texte foncé",
  "Remove aria-hidden": "Retirer aria-hidden",

  // Issue messages (core/a11y/audit.ts message), one key per wording.
  "This image is a link but is marked decorative, so the link has no name.":
    "Cette image est un lien, mais elle est marquée comme décorative : le lien n’a donc aucun nom.",
  'The alt text "{alt}" doesn\'t describe the image.':
    "Le texte de remplacement « {alt} » ne décrit pas l’image.",
  "This image has no alt text.": "Cette image n’a pas de texte de remplacement.",
  "This SVG has no title, so screen readers can't say what it shows.":
    "Ce SVG n’a pas de titre : les lecteurs d’écran ne peuvent pas dire ce qu’il montre.",
  "This icon animates for more than 5 seconds and visitors can't pause it. Shorten the duration, or keep it only if the motion is essential.":
    "Cette icône s’anime pendant plus de 5 secondes et les visiteurs ne peuvent pas l’arrêter. Raccourcissez la durée, ou conservez l’animation seulement si le mouvement est essentiel.",
  "This element's loop keeps moving for more than 5 seconds and visitors can't pause it. Turn off Loop forever, or keep it only if the motion is essential.":
    "La boucle de cet élément bouge pendant plus de 5 secondes et les visiteurs ne peuvent pas l’arrêter. Désactivez la répétition infinie, ou conservez l’animation seulement si le mouvement est essentiel.",
  "This image has extra sizes but no Width (px), so the main image is left out of the list the browser picks from.":
    "Cette image a des tailles supplémentaires mais aucune largeur (px) : l’image principale est absente de la liste parmi laquelle le navigateur choisit.",
  "This image link opens a new tab without saying so; say so in the alt text.":
    "Ce lien d’image ouvre un nouvel onglet sans le signaler. Ajoutez « (opens in a new tab) » au texte de remplacement.",
  "This field has only a placeholder, which disappears once you type; give it a label.":
    "Ce champ n’a qu’un texte indicatif, qui disparaît dès la saisie. Donnez-lui un libellé.",
  "This field has no label, so screen readers can't say what it's for.":
    "Ce champ n’a pas de libellé : les lecteurs d’écran ne peuvent pas dire à quoi il sert.",
  "This tab's label is blank, so the tab has no name.":
    "Le libellé de cet onglet est vide : l’onglet n’a donc aucun nom.",
  "This video's title is blank, so the player has no name.":
    "Le titre de cette vidéo est vide : le lecteur vidéo n’a donc aucun nom.",
  "This accordion item's title is blank, so it has no name.":
    "Le titre de ce volet d’accordéon est vide : il n’a donc aucun nom.",
  'Another menu on this page is also named "{name}"; give each menu its own label.':
    "Un autre menu de cette page s’appelle aussi « {name} ». Donnez à chaque menu son propre libellé.",
  "This rating's text for screen readers doesn't say the rating. Add {value}, such as \"Rated {value} out of {max}\".":
    "Le texte de cette note pour les lecteurs d’écran n’indique pas la note. Ajoutez {value}, par exemple « Note : {value} sur {max} ».",
  "This box has a link but no title. The title is the link, so the link is left out.":
    "Cet encadré a un lien mais pas de titre. Le titre sert de lien : le lien est donc omis.",
  "This testimonial has no quote, so screen readers find an empty quotation.":
    "Ce témoignage n’a pas de citation : les lecteurs d’écran trouvent une citation vide.",
  "This social link has no address it can use, so it shows a dimmed icon and links nowhere.":
    "Ce lien de réseau social n’a pas d’adresse utilisable : il affiche une icône estompée et ne mène nulle part.",
  "On a light background, {names} in brand colours is under 3:1, as an icon or as a badge behind a white icon. Turn Brand colours off or put the icons on a dark background.":
    "Sur un fond clair, {names} aux couleurs de la marque reste sous 3:1, en icône comme en pastille derrière une icône blanche. Désactivez les couleurs de la marque ou placez les icônes sur un fond sombre.",
  "Slides change every {seconds} seconds; many people need longer to read them. Use 5 seconds or more.":
    "Les diapositives changent toutes les {seconds} secondes : beaucoup de personnes ont besoin de plus de temps pour les lire. Choisissez 5 secondes ou plus.",
  "This alert has no title or text, so it shows an empty box and says nothing.":
    "Cette alerte n’a ni titre ni texte : elle affiche un encadré vide et n’annonce rien.",
  'This progress bar has no title, so screen readers can\'t say what it measures. Add a title such as "Design".':
    "Cette barre de progression n’a pas de titre : les lecteurs d’écran ne peuvent pas dire ce qu’elle mesure. Ajoutez un titre, par exemple « Conception ».",
  'This counter has no title, so its number doesn\'t say what it counts. Add a title such as "Happy clients".':
    "Ce compteur n’a pas de titre : son nombre ne dit pas ce qu’il compte. Ajoutez un titre, par exemple « Clients satisfaits ».",
  'Another carousel on this page is also named "{name}"; give each carousel its own name, such as "Customer stories".':
    "Un autre carrousel de cette page s’appelle aussi « {name} ». Donnez à chaque carrousel son propre nom, par exemple « Témoignages clients ».",
  "This flip box's front has no title, so its heading is empty. Add a front title.":
    "La face avant de cet encadré réversible n’a pas de titre : son titre est vide. Ajoutez un titre à la face avant.",
  "This flip box's back is empty, so turning it over shows nothing. Add a back title, text or button.":
    "La face arrière de cet encadré réversible est vide : le retourner n’affiche rien. Ajoutez au verso un titre, un texte ou un bouton.",
  "This flip box's button has no link it can use, so the page leaves the button out. Add a button link, or clear the button text.":
    "Le bouton de cet encadré réversible n’a pas de lien utilisable : la page omet le bouton. Ajoutez un lien au bouton, ou effacez le texte du bouton.",
  'This countdown has no title, so its date doesn\'t say what ends. Add a title such as "Launch sale".':
    "Ce compte à rebours n’a pas de titre : sa date ne dit pas ce qui se termine. Ajoutez un titre, par exemple « Soldes de lancement ».",
  'Another marker on this picture is also called "{title}"; screen readers can\'t tell them apart. Give each its own title.':
    "Un autre repère de cette image s’appelle aussi « {title} » : les lecteurs d’écran ne peuvent pas les distinguer. Donnez à chacun son propre titre.",
  "This field is outside the form's steps, so it shows on every step and isn't checked before Next. Move it into a step.":
    "Ce champ se trouve hors des étapes du formulaire : il s’affiche à chaque étape et n’est pas vérifié avant le passage à l’étape suivante. Placez-le dans une étape.",
  'This form step has no title, so screen readers only hear "Step {place}". Give it a title, such as "Your details".':
    "Cette étape du formulaire n’a pas de titre : les lecteurs d’écran entendent seulement « Step {place} ». Donnez-lui un titre, par exemple « Vos coordonnées ».",
  "This form step has no fields, so Next opens an empty step. Add fields or remove it.":
    "Cette étape du formulaire n’a aucun champ : elle s’ouvre vide. Ajoutez des champs ou supprimez-la.",
  "This heading is empty; screen readers list it as a heading with no words.":
    "Ce titre est vide : les lecteurs d’écran l’annoncent comme un titre sans texte.",
  "The page already has an H1; screen readers use it as the page title.":
    "La page a déjà un H1 : les lecteurs d’écran l’utilisent comme titre de la page.",
  "This H{level} skips a level after an H{last}.": "Ce H{level} saute un niveau après un H{last}.",
  "This H{level} skips a level after the page start.":
    "Ce H{level} saute un niveau depuis le début de la page.",
  "This box is a link, but nothing inside it has text, so the link has no name.":
    "Cet encadré est un lien, mais rien à l’intérieur n’a de texte : le lien n’a donc aucun nom.",
  "This mega panel opens from inside another dropdown; put the item straight in the Menu so it opens from the menu bar.":
    "Ce méga-menu s’ouvre depuis un autre menu déroulant. Placez l’élément directement dans le menu pour qu’il s’ouvre depuis la barre de menu.",
  '"{text}" doesn\'t say what this item\'s panel holds; name it for its contents, such as "Products".':
    "« {text} » ne dit pas ce que contient le panneau de cet élément de menu. Nommez-le selon son contenu, par exemple « Produits ».",
  "This icon link has no title, so it has no name.":
    "Ce lien d’icône n’a pas de titre : il n’a donc aucun nom.",
  "This icon-only button has no text or title, so it has no name.":
    "Ce bouton composé d’une seule icône n’a ni texte ni titre : il n’a donc aucun nom.",
  "This button has no text.": "Ce bouton n’a pas de texte.",
  "This link has no text.": "Ce lien n’a pas de texte.",
  '"{text}" doesn\'t say where the link goes; screen reader users often list links alone.':
    "« {text} » ne dit pas où mène le lien. Les utilisateurs de lecteurs d’écran parcourent souvent les liens seuls, hors contexte.",
  "This link opens a new tab without saying so; add “(opens in a new tab)”.":
    "Ce lien ouvre un nouvel onglet sans le signaler. Ajoutez « (opens in a new tab) » au texte du lien.",
  "Text contrast is {shown}:1; it needs {needed}:1.":
    "Le contraste du texte est de {shown}:1 ; il faut au moins {needed}:1.",
  "Text contrast is {shown}:1; it needs {needed}:1. Opacity on this element or a parent fades it; raise the opacity.":
    "Le contraste du texte est de {shown}:1 ; il faut au moins {needed}:1. L’opacité de cet élément ou d’un parent l’atténue : augmentez l’opacité.",
  "aria-hidden hides this from screen readers, but the keyboard still reaches it.":
    "aria-hidden masque cet élément aux lecteurs d’écran, mais le clavier l’atteint toujours.",
  "This sits inside an element with aria-hidden, so screen readers skip it, but the keyboard still reaches it.":
    "Cet élément se trouve dans un élément avec aria-hidden : les lecteurs d’écran l’ignorent, mais le clavier l’atteint toujours.",
  "The page has no H1. Pages that use the site layout may get one from it.":
    "La page n’a pas de H1. Les pages qui utilisent la mise en page du site peuvent en recevoir un de celle-ci.",
};

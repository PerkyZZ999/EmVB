import { editorText } from "../../src/admin/editor/editor-language.ts";

/**
 * W-1125: common English UI words that are not French words, so any of them in the French editor
 * is untranslated text. French homographs (page, image, style, options, menu, font, place, an, or,
 * on, version, compare, change, issue, radio, via...) are left out.
 */
export const ENGLISH = new Set(
  `the and with without this that these those your you yours its into onto from for of to by at in
  is are was were be been being has have had not no yes can cannot could should would will won
  don doesn isn aren wasn couldn shouldn didn there here when where which what who why how if
  then than also only each every any all some more less most least other others same such very
  just about after before above below under over between inside outside around again still yet
  add added adds adding remove removed removes delete deleted deletes edit edits editing show
  shows shown hide hides hidden open opens opened close closes closed choose chosen pick select
  selected selects changed replace replaced move moved moves drag drop drops copy copied paste
  pasted cut undo redo save saved saves saving publish published publishes publishing draft
  drafts preview reset clear cleared apply applied applies cancel retry try upload uploaded
  uploading download loading loaded load failed fail fails error errors wrong missing empty none
  new settings setting element elements layer layers text title titles name names link links
  button buttons search searching filter filters item items list lists row rows column columns
  heading headings label labels value values field fields entry entries post posts color colour
  colors colours background backgrounds border borders size sizes width height weight line lines
  spacing shadow shadows left right top bottom center middle start end inherit custom
  default defaults first last next previous back forward up down off use used uses using set sets
  day days hour hours week weeks month months year years check checks fix fixes fixed found
  warning warnings tip tips help learn keyboard shortcut shortcuts click press typed enter
  tabs key keys mouse screen screens reader readers visitor visitors people someone something
  anything nothing everything already always never often sometimes until while during per within
  across along library icons icon files folder media video audio caption decorative loop query
  order newest oldest author authors category categories tag tags form forms submit input inputs
  checkbox dropdown textarea required optional history restore restored compared current live
  schedule scheduled device devices wide desktop laptop tablet phone phones
  `
    .split(/\s+/)
    .filter(Boolean),
);

const ATTRIBUTES = [
  "aria-label",
  "title",
  "placeholder",
  "alt",
  "aria-description",
  "aria-valuetext",
];

function strings(root: Element): string[] {
  const out: string[] = [];
  const walker = root.ownerDocument.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.parentElement?.closest("script, style, iframe, code, pre, textarea")) continue;
    out.push(node.textContent ?? "");
  }
  for (const el of [root, ...root.querySelectorAll("*")])
    for (const name of ATTRIBUTES) {
      const value = el.getAttribute(name);
      if (value) out.push(value);
    }
  return out.map((s) => s.replace(/\s+/g, " ").trim()).filter((s) => /\p{L}/u.test(s));
}

/**
 * The texts that are still English in the French editor: a catalog key shown untranslated, or
 * text holding an English word. `allow` lists stored data (page titles, class names) the fixture
 * shows on purpose.
 */
export function englishIn(texts: readonly string[], allow: readonly string[] = []): string[] {
  const leaks = new Set<string>();
  for (const text of texts) {
    if (allow.includes(text)) continue;
    let rest = text;
    for (const ok of allow) rest = rest.split(ok).join(" ");
    const words = rest.toLowerCase().split(/[^\p{L}]+/u);
    if (editorText(text) !== text || words.some((w) => ENGLISH.has(w))) leaks.add(text);
  }
  return [...leaks];
}

/** `englishIn` over the visible text and accessible names under `root`. */
export const englishLeaks = (root: Element, allow: readonly string[] = []): string[] =>
  englishIn(strings(root), allow);

/**
 * W-1186: the texts under `root` that skipped the catalog in the pseudo-locale (`lang="en-XA"`):
 * the pseudo-locale accents every letter of a message, so three plain ASCII letters in a row are
 * text written straight into the markup. `allow` lists stored data the fixture shows on purpose.
 */
export function pseudoLeaks(root: Element, allow: readonly string[] = []): string[] {
  return strings(root).filter((text) => {
    let rest = text;
    for (const ok of allow) rest = rest.split(ok).join(" ");
    return /[A-Za-z]{3}/.test(rest);
  });
}

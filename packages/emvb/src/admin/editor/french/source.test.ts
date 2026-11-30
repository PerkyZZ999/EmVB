import { describe, expect, test } from "bun:test";
import { Glob } from "bun";
import { ENGLISH } from "../../../../test/dom/english.ts";
import { FRENCH } from "../editor-language.ts";

/**
 * W-1125: the admin's source, read as text. Every message handed to the translation helpers, every
 * JSX text and UI attribute, and every English-looking string literal must have a French catalog
 * entry, so a new admin string can't ship English-only in the French admin.
 */
const ADMIN = new URL("../../", import.meta.url).pathname;

/** Text that is not admin UI, by file: "*" for the whole file, else the start of the text. */
const ALLOWED: Record<string, readonly string[]> = {
  // Default content placed on the page; content follows the page, not the admin.
  "editor/dnd/new-element.ts": ["*"],
  // Field labels of the collections EmVB creates in EmDash's schema, stored once at setup.
  "setup/spec.ts": ["*"],
  // Error text matched against EmDash's own responses.
  "forms-api.ts": ["Plugin route not found", "Form not found"],
  // The request sent to the site's AI agent, which reads English.
  "editor/panels/LanguagesSection.tsx": ["Translate this page from "],
  // Key names; the shortcuts dialog splits them and translates " or ".
  "editor/shortcuts.ts": ["Enter / Shift+Enter", "Delete or Backspace"],
  // Words slotted into "Edit {label} here", which is in the catalog whole.
  "editor/panels/settings/EffectsControls.tsx": ["box shadow", "entrance", "transition"],
  // FiltersControl's English heading, which it translates itself ("Add {heading}" needs English).
  "editor/panels/settings/StyleRow.tsx": ["Backdrop filters"],
};
/** Names, codes and placeholder examples that read the same in French. */
const SAME = new Set([
  "EmVB",
  "EmDash",
  "RGB",
  "OKLCH",
  "HEX",
  "MCP",
  "Theme Builder",
  "Pages VisualBuilder",
  "Font Awesome",
  "Open Sans",
  "Noto Sans, sans-serif",
  "Noto Sans, system-ui, sans-serif",
  "CA, US",
  "member, plan:pro",
  "UTC",
  ".open-popup",
  "16px, auto, #112233, var(--space-4)",
]);

const literal = (quoted: string) => {
  try {
    if (quoted.startsWith('"')) return JSON.parse(quoted) as string;
  } catch {
    // A JavaScript-only escape such as \0: the raw text is close enough to look up.
  }
  return quoted.slice(1, -1).replace(/\\(.)/g, "$1");
};

/** Source without comments (strings that hold `//`, like URLs, stay). */
const uncomment = (src: string) =>
  src
    .replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");

const englishWords = (text: string) =>
  text
    .replace(/\$\{[^}]*\}/g, " ")
    .toLowerCase()
    .split(/[^\p{L}']+/u)
    .filter((w) => ENGLISH.has(w));

const KEYS = Object.keys(FRENCH);

/** A template literal is covered when some catalog key reads like it, whatever its `${…}` hold. */
const coveredTemplate = (text: string) => {
  if (!text.includes("${")) return false;
  const match = new RegExp(
    `^${text
      .split(/\$\{(?:[^{}]|\{[^{}]*\})*\}/)
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join("[\\s\\S]+?")}$`,
  );
  return KEYS.some((key) => match.test(key));
};

function leaks(file: string, raw: string): string[] {
  const src = uncomment(raw);
  const out = new Set<string>();
  /** `plain`: text written straight into the UI, which no catalog entry can translate. */
  const need = (text: string, plain = false) => {
    const t = text.replace(/\s+/g, " ").trim();
    if (!t || SAME.has(t)) return;
    if (!plain && (Object.hasOwn(FRENCH, text) || Object.hasOwn(FRENCH, t) || coveredTemplate(t)))
      return;
    out.add(t);
  };
  const STRING = String.raw`("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|\`[^\`$]*\`)`;
  // 1. Messages given to the helpers.
  for (const m of src.matchAll(new RegExp(String.raw`\beditor(?:Text|Message)\(\s*${STRING}`, "g")))
    need(literal(m[1] ?? '""'));
  for (const m of src.matchAll(
    new RegExp(String.raw`\beditorTextIn\(\s*${STRING},\s*${STRING}`, "g"),
  )) {
    const message = literal(m[2] ?? '""');
    if (!Object.hasOwn(FRENCH, `${literal(m[1] ?? '""')}|${message}`)) need(message);
  }
  // 2. JSX text: after a tag's closing `>`, up to the next tag or expression.
  if (file.endsWith(".tsx"))
    for (const m of src.matchAll(
      /(?:(?<=^[ \t]*)|(?<![=\-\s]))>([^<>{}]*\p{L}[^<>{}]*)(?=<\/?[A-Za-z]|\{)/gmu,
    )) {
      const text = m[1] ?? "";
      if (!/[;()=&|`]|\b(?:const|return|await|if)\b/.test(text) && englishWords(text).length)
        need(text, true);
    }
  // 3. UI attributes written as plain strings.
  for (const m of src.matchAll(
    /\b(?:aria-label|aria-description|title|placeholder|alt|label|description)="([^"]*\p{L}[^"]*)"/gu,
  ))
    if (englishWords(m[1] ?? "").length) need(m[1] ?? "", true);
  // 4. Sentences in string literals: capitalised, two words or more, with an English word.
  // Double quotes and templates only: an apostrophe in JSX text would open a false '…' string.
  for (const m of src.matchAll(/("(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`)/g)) {
    const text = literal(m[1] ?? '""');
    const fixed = text.replace(/\$\{[^}]*\}/g, "");
    if (
      /^[A-Z][a-z’']*\s+\S/.test(fixed) &&
      !/[{}<>`]|=>|--/.test(fixed) &&
      englishWords(fixed).length
    )
      need(text);
  }
  const allowed = ALLOWED[file] ?? [];
  return allowed.includes("*")
    ? []
    : [...out].filter((t) => !allowed.some((start) => t.startsWith(start)));
}

describe("W-1125: admin source strings have French", () => {
  test("no admin string is missing from the French catalog", async () => {
    const missing: string[] = [];
    for (const file of new Glob("**/*.{ts,tsx}").scanSync(ADMIN)) {
      if (/\.test\.tsx?$|^editor\/french\/|^editor\/editor-language\.ts$/.test(file)) continue;
      // oxlint-disable-next-line no-await-in-loop -- one file at a time keeps the report ordered
      for (const text of leaks(file, await Bun.file(ADMIN + file).text()))
        missing.push(`${file}: ${text}`);
    }
    expect(missing).toEqual([]);
  });

  test("errors EmVB's own routes send the admin have French", async () => {
    // MCP routes answer agents, which read English.
    const SERVER = new URL("../../../server/", import.meta.url).pathname;
    const missing: string[] = [];
    for (const file of new Glob("*.ts").scanSync(SERVER)) {
      if (file.endsWith(".test.ts") || file === "mcp-routes.ts") continue;
      // oxlint-disable-next-line no-await-in-loop -- one file at a time keeps the report ordered
      const src = await Bun.file(SERVER + file).text();
      for (const m of src.matchAll(
        /PluginRouteError\(\s*"[A-Z_]+",\s*("(?:[^"\\]|\\.)*"|`[^`]*`)/g,
      )) {
        const message = literal(m[1] ?? '""');
        if (!Object.hasOwn(FRENCH, message) && !coveredTemplate(message))
          missing.push(`${file}: ${message}`);
      }
    }
    expect(missing).toEqual([]);
  });

  test("the scan finds an unwrapped label, an untranslated message and JSX text", () => {
    const src = `const a = <p title="Remove this row">Shown here</p>;\nconst c = <Button\n  aria-label="Close"\n>\n  Cancel\n</Button>;\nconst b = editorText("Some brand new words");\nsetError("Couldn't load the widget list.");`;
    expect(leaks("x.tsx", src)).toEqual([
      "Some brand new words",
      "Shown here",
      "Cancel",
      "Remove this row",
      "Close",
      "Couldn't load the widget list.",
    ]);
  });
});

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { ELEMENT_DESCRIPTORS } from "../../../core/index.ts";
import { editorField, FRENCH_COMMON } from "../editor-language.ts";
import { FRENCH_A11Y } from "./a11y.ts";
import { FRENCH_ADMIN } from "./admin.ts";
import { FRENCH_ELEMENTS } from "./elements.ts";
import { FRENCH_IMAGE_EDITOR } from "./image-editor.ts";
import { FRENCH_PAGES_IMPORT } from "./pages-import.ts";
import { FRENCH_PAGES_LISTS } from "./pages-lists.ts";
import { FRENCH_PANELS } from "./panels.ts";
import { FRENCH_SETTINGS } from "./settings.ts";
import { FRENCH_STYLE } from "./style.ts";
import { FRENCH_TOP } from "./top.ts";

const CATALOGS: Record<string, Record<string, string>> = {
  FRENCH_COMMON,
  FRENCH_TOP,
  FRENCH_PANELS,
  FRENCH_SETTINGS,
  FRENCH_STYLE,
  FRENCH_ELEMENTS,
  FRENCH_A11Y,
  FRENCH_IMAGE_EDITOR,
  FRENCH_PAGES_LISTS,
  FRENCH_PAGES_IMPORT,
  FRENCH_ADMIN,
};

const slots = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).toSorted();

describe("W-1125: French catalogs", () => {
  test("every French value keeps its key's {slots} and is not empty", () => {
    const bad: string[] = [];
    for (const [name, catalog] of Object.entries(CATALOGS))
      for (const [english, french] of Object.entries(catalog))
        if (!french.trim() || slots(english).join() !== slots(french).join())
          bad.push(`${name}: ${english} → ${french}`);
    expect(bad).toEqual([]);
  });

  test("a key in two catalogs has the same French in both", () => {
    const seen = new Map<string, { name: string; french: string }>();
    const clashes: string[] = [];
    for (const [name, catalog] of Object.entries(CATALOGS))
      for (const [english, french] of Object.entries(catalog)) {
        const first = seen.get(english);
        if (first && first.french !== french)
          clashes.push(`${english}: ${first.name} "${first.french}" ≠ ${name} "${french}"`);
        else if (!first) seen.set(english, { name, french });
      }
    expect(clashes).toEqual([]);
  });
});

describe("W-1125: every core element descriptor is in French", () => {
  const html = globalThis.document.documentElement;
  let lang = "";
  beforeAll(() => {
    lang = html.lang;
    html.lang = "fr";
  });
  afterAll(() => {
    html.lang = lang;
  });

  test("names, field labels, help and option labels all have a catalog entry", () => {
    const known = new Set(Object.values(CATALOGS).flatMap((catalog) => Object.keys(catalog)));
    const missing = new Set<string>();
    const need = (text: string | undefined) => {
      if (text && !known.has(text)) missing.add(text);
    };
    for (const descriptor of ELEMENT_DESCRIPTORS) {
      need(descriptor.name);
      for (const field of descriptor.fields ?? []) {
        need(field.label);
        need(field.message);
        for (const option of field.options ?? []) need(option.label);
      }
    }
    expect([...missing]).toEqual([]);
  });

  test("editorField shows a descriptor's field in French", () => {
    const heading = ELEMENT_DESCRIPTORS.find((d) => d.type === "alert");
    const kind = heading?.fields?.find((f) => f.label === "Kind");
    const shown = kind ? editorField(kind) : undefined;
    expect([shown?.label, shown?.options?.map((o) => o.label)]).toEqual([
      "Type",
      ["Information", "Réussite", "Avertissement", "Danger"],
    ]);
  });
});

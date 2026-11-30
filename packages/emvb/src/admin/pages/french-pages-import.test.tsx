import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { act } from "react";
import { s1Page } from "../../../test/fixtures/layouts.ts";
import { cleanup, mount, settle } from "../../../test/dom/mount.ts";
import { englishLeaks } from "../../../test/dom/english.ts";
import { emptyDesign, LAYOUT_SCHEMA_VERSION, type Layout } from "../../core/index.ts";
import type { Fetcher } from "../api.ts";
import { CanvasField } from "../widgets/CanvasField.tsx";
import { ConvertToRichText } from "../widgets/ConvertToRichText.tsx";
import { LayoutField } from "../widgets/LayoutField.tsx";
import { BulkBar, SelectAll, SelectRow, useSelection } from "./bulk.tsx";
import { ExportButton, ExportDialog } from "./ExportDialog.tsx";
import { ImportButton } from "./ImportButton.tsx";
import { ImportElementorDialog } from "./ImportElementorDialog.tsx";
import { ImportHtmlDialog } from "./ImportHtmlDialog.tsx";
import { NewPageDialog } from "./NewPageDialog.tsx";
import { NewThemePartDialog } from "./NewThemePartDialog.tsx";

// W-1125: the import, export, bulk and create dialogs in the French admin show no English.
// Fixture text is French; brand and file names (Elementor, WordPress, EmDash Forms, site-settings.json)
// stay as they are.
let lang = "";
let restore: (() => void)[] = [];
beforeEach(() => {
  lang = document.documentElement.lang;
  document.documentElement.lang = "fr";
});
afterEach(async () => {
  await cleanup();
  for (const undo of restore) undo();
  restore = [];
  document.documentElement.lang = lang;
});

const leaks = (allow: readonly string[] = []) =>
  englishLeaks(document.body, ["site-settings.json", "EmDash Forms", ...allow]);
const click = async (el: Element | null | undefined) => {
  await act(async () => (el as HTMLElement | null)?.click());
  await settle();
};
const button = (text: string) =>
  [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === text);
async function fill(el: HTMLTextAreaElement | HTMLInputElement | null, value: string) {
  if (!el) throw new Error("field is missing");
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto.prototype, "value")?.set?.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await settle();
}
async function until(done: () => boolean) {
  for (let i = 0; i < 40 && !done(); i += 1)
    // oxlint-disable-next-line no-await-in-loop -- waits for the requests
    await settle();
}
function noNavigation() {
  const navigation = spyOn(window.location, "assign").mockImplementation(() => undefined);
  restore.push(() => navigation.mockRestore());
}

const created: Fetcher = async () =>
  Response.json({ data: { item: { id: "made-1" }, items: [] } }, { status: 201 });

test("Import from Elementor: the form, a report with notes, and a refused export", async () => {
  noNavigation();
  await mount(
    <>
      <ImportButton onClick={() => undefined} />
      <ImportButton onClick={() => undefined} source="html" />
      <ImportElementorDialog fetcher={created} open onOpenChange={() => undefined} target="part" />
    </>,
  );
  await settle();
  expect(leaks()).toEqual([]);
  const area = document.getElementById("emvb-elementor-json") as HTMLTextAreaElement | null;
  await fill(
    area,
    JSON.stringify({
      version: "0.4",
      title: "Accueil",
      type: "page",
      content: [
        { id: "h", elType: "widget", widgetType: "heading", settings: { title: "Bonjour" } },
        { id: "s", elType: "widget", widgetType: "shortcode", settings: { shortcode: "[x]" } },
        {
          id: "c",
          elType: "widget",
          widgetType: "image",
          settings: {
            image: { url: "https://ancien.example/a.jpg" },
            motion_fx_motion_fx_scrolling: "yes",
          },
        },
        {
          id: "f",
          elType: "widget",
          widgetType: "form",
          settings: {
            form_name: "Contact",
            form_fields: [{ field_type: "email", field_label: "Courriel", required: "true" }],
          },
        },
      ],
    }),
  );
  expect(document.querySelector("[data-emvb-import-report]")).not.toBeNull();
  expect(
    leaks(["Accueil", "Contact", "Courriel", "shortcode", "image", "form", "heading"]),
  ).toEqual([]);
  await fill(area, "pas du json");
  expect(document.querySelector("[data-emvb-import-error]")?.textContent).toContain("JSON valide");
  expect(leaks()).toEqual([]);
  // The title the export suggested is kept; the refused export is named in French.
  await act(async () =>
    document
      .querySelector<HTMLFormElement>('[data-emvb-dialog="import-elementor"]')
      ?.requestSubmit(),
  );
  await settle();
  expect(document.body.textContent).toContain("Impossible de créer la partie de thème.");
  expect(leaks()).toEqual([]);
});

test("Import HTML: the form, the report and the old-site images row", async () => {
  noNavigation();
  await mount(
    <ImportHtmlDialog fetcher={created} open onOpenChange={() => undefined} target="page" />,
  );
  await settle();
  expect(leaks()).toEqual([]);
  await fill(
    document.getElementById("emvb-import-html") as HTMLTextAreaElement | null,
    [
      '<!-- wp:heading {"level":1} --><h1>Menu du printemps</h1><!-- /wp:heading -->',
      '<!-- wp:image --><figure class="wp-block-image"><img src="https://ancien.example/plat.jpg" alt="Un plat"/></figure><!-- /wp:image -->',
      "<!-- wp:latest-posts /-->",
      "<!-- wp:shortcode -->[galerie]<!-- /wp:shortcode -->",
    ].join("\n"),
  );
  expect(document.querySelector("[data-emvb-import-report]")?.textContent).toContain(
    "Prêt à importer",
  );
  expect(document.querySelector("[data-emvb-import-images]")).not.toBeNull();
  expect(leaks(["Menu du printemps", "Latest Posts", "Shortcode"])).toEqual([]);
});

test("Export pages: the choices and the finished export's summary", async () => {
  const objectUrl = spyOn(URL, "createObjectURL").mockImplementation(() => "blob:zip");
  const anchor = spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
  restore.push(
    () => objectUrl.mockRestore(),
    () => anchor.mockRestore(),
  );
  const site: Fetcher = async (path) => {
    if (path.startsWith("/_emdash/api/content/emvb_pages"))
      return Response.json({
        data: {
          items: [
            {
              id: "p1",
              slug: "accueil",
              status: "published",
              data: {
                title: "Accueil",
                layout: {
                  schemaVersion: LAYOUT_SCHEMA_VERSION,
                  root: { id: "root0001", type: "container", props: {}, children: [] },
                },
              },
            },
          ],
        },
      });
    if (path.startsWith("/_emdash/api/content/")) return Response.json({ data: { items: [] } });
    if (path === "/_emdash/api/schema/collections") return Response.json({ data: { items: [] } });
    return Response.json({ data: { design: emptyDesign() } });
  };
  const pages = [
    { id: "p1", title: "Accueil", slug: "accueil", status: "published", updatedAt: "" },
  ];
  await mount(
    <>
      <ExportButton onClick={() => undefined} />
      <ExportDialog fetcher={site} open onOpenChange={() => undefined} pages={pages} />
    </>,
  );
  await settle();
  expect(leaks()).toEqual([]);
  await click(button("Exporter"));
  await until(() => !!document.querySelector("[data-emvb-export-status]")?.textContent);
  expect(document.querySelector("[data-emvb-export-status]")?.textContent).toContain(
    "1 page téléchargée.",
  );
  expect(leaks(["EXPORT-REPORT.md"])).toEqual([]);
});

function Bulk({ fetcher }: { fetcher: Fetcher }) {
  const ids = ["01A", "01B"];
  const selection = useSelection(ids);
  return (
    <>
      <SelectAll shown={ids} selection={selection} noun="pages" />
      <SelectRow id="01A" title="À propos" selection={selection} />
      <BulkBar
        fetcher={fetcher}
        collection="emvb_pages"
        selection={selection}
        titles={
          new Map([
            ["01A", "À propos"],
            ["01B", "Contact"],
          ])
        }
        noun="page"
        nouns="pages"
        onChanged={() => undefined}
        onExport={() => undefined}
        usage={async () => new Map([["01A", ["Accueil"]]])}
      />
    </>
  );
}

test("Bulk actions: the bar, the delete confirm and the result", async () => {
  const fetcher: Fetcher = async (path, init) =>
    path.includes("01B") && init?.method === "DELETE"
      ? Response.json({ error: { code: "FORBIDDEN", message: "Accès refusé" } }, { status: 403 })
      : Response.json({ data: { item: { slug: "x" } } });
  await mount(<Bulk fetcher={fetcher} />);
  await settle();
  await click(document.querySelector("[data-emvb-select-all]"));
  expect(document.querySelector(".emvb-bulk-count")?.textContent).toBe("Sélection : 2 pages");
  expect(leaks(["À propos"])).toEqual([]);
  await click(document.querySelector('[data-emvb-bulk="delete"]'));
  await settle();
  expect(document.querySelector('[data-emvb-dialog="bulk-delete"]')?.textContent).toContain(
    "corbeille",
  );
  expect(leaks(["À propos", "Contact", "Accueil"])).toEqual([]);
  await click(document.querySelector("[data-emvb-bulk-confirm]"));
  await until(
    () => !!document.querySelector("[data-emvb-bulk-status]")?.textContent?.includes("."),
  );
  expect(document.querySelector("[data-emvb-bulk-status]")?.textContent).toContain(
    "Échec de la suppression : Contact (Accès refusé).",
  );
  expect(leaks(["À propos", "Contact"])).toEqual([]);
});

test("New page and New theme part: the forms and a refused title", async () => {
  noNavigation();
  const none: Fetcher = async () => Response.json({ data: { items: [] } });
  await mount(<NewPageDialog fetcher={none} open onOpenChange={() => undefined} />);
  await settle();
  expect(leaks()).toEqual([]);
  await act(async () =>
    document.querySelector<HTMLFormElement>('[data-emvb-dialog="new-page"]')?.requestSubmit(),
  );
  await settle();
  expect(document.body.textContent).toContain("Saisissez un titre pour la page.");
  expect(leaks()).toEqual([]);
  await cleanup();
  await mount(<NewThemePartDialog fetcher={none} open onOpenChange={() => undefined} />);
  await settle();
  expect(leaks()).toEqual([]);
});

const pageLayout: Layout = {
  schemaVersion: LAYOUT_SCHEMA_VERSION,
  root: {
    id: "root0001",
    type: "container",
    props: {},
    children: [
      { id: "head0001", type: "heading", props: { text: "À propos", level: 1 } },
      { id: "form0001", type: "form", props: { formId: "f" }, children: [] },
    ],
  },
};

test("Entry widgets: the layout and canvas cards, and Convert to rich text", async () => {
  const site: Fetcher = async (path) => {
    if (path === "/_emdash/api/auth/me") return Response.json({ data: { role: 40 } });
    if (path.startsWith("/_emdash/api/schema/"))
      return Response.json({
        data: { item: { slug: "pages", fields: [{ slug: "content", type: "portableText" }] } },
      });
    if (path.startsWith("/_emdash/api/content/"))
      return Response.json({ data: { item: { data: { content: [] } } } });
    return Response.json({}, { status: 404 });
  };
  await mount(
    <>
      <LayoutField
        value={JSON.stringify(s1Page())}
        onChange={() => undefined}
        label="Mise en page"
        id="l"
      />
      <CanvasField
        value={s1Page()}
        onChange={() => undefined}
        label="Contenu"
        id="c"
        fetcher={site}
      />
      <CanvasField value={null} onChange={() => undefined} label="Vide" id="v" fetcher={site} />
      <ConvertToRichText
        fetcher={site}
        entry={{ collection: "pages", id: "e1" }}
        layout={pageLayout}
        reload={() => undefined}
      />
    </>,
  );
  await settle();
  expect(leaks(["Mise en page", "Contenu", "Vide"])).toEqual([]);
  await click(document.querySelector("[data-emvb-convert-rich-text]"));
  await until(() => !!document.querySelector('[data-emvb-dialog="convert-rich-text"]'));
  expect(document.querySelector("[data-emvb-left-out]")?.textContent).toContain("Formulaire (1)");
  expect(leaks(["Mise en page", "Contenu", "Vide", "content"])).toEqual([]);
});

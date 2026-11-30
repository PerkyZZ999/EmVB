import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { act } from "react";
import {
  emptyDesign,
  type DesignSystem,
  type Layout,
  type LayoutNode,
} from "../../../core/index.ts";
import type { Fetcher } from "../../api.ts";
import type { PageDraft } from "../../content-api.ts";
import type { CoDesign } from "../useCoDesign.ts";
import type { SavedSectionActions } from "../useSavedSections.ts";
import { cleanup, mount, settle } from "../../../../test/dom/mount.ts";
import { englishLeaks } from "../../../../test/dom/english.ts";
import { AddPanel } from "./AddPanel.tsx";
import { CoDesignPanel } from "./CoDesignPanel.tsx";
import { ColorControl } from "./ColorControl.tsx";
import { ElementPanel } from "./ElementPanel.tsx";
import { FontFaces } from "./FontFaces.tsx";
import { LanguagesSection } from "./LanguagesSection.tsx";
import { LayersPanel } from "./LayersPanel.tsx";
import { PageSettings } from "./PageSettings.tsx";
import { SiteStylesDrawer } from "./SiteStylesDrawer.tsx";
import { TemplatesPanel } from "./TemplatesPanel.tsx";

// W-1125: the panels in the French admin show no English. Fixture text is French, so only
// brand names (Google Fonts, WOFF2, OKLCH) and the generated token names stay as they are.
let lang = "";
beforeEach(() => {
  lang = document.documentElement.lang;
  document.documentElement.lang = "fr";
});
afterEach(async () => {
  await cleanup();
  document.documentElement.lang = lang;
});

const none = () => undefined;
const click = (el: Element | null | undefined) =>
  act(async () => (el as HTMLElement | null)?.click());
const leaks = (allow: readonly string[] = []) => englishLeaks(document.body, allow);

const layout: Layout = {
  schemaVersion: 18,
  root: {
    id: "root0001",
    type: "container",
    props: {},
    children: [
      { id: "head0001", type: "heading", props: { text: "Bienvenue", level: 1 }, classes: ["k1"] },
      {
        id: "boite001",
        type: "container",
        props: {},
        editorLabel: "Bandeau",
        children: [{ id: "texte001", type: "text", props: { text: "Bonjour" } }],
      },
    ],
  },
};

const design: DesignSystem = {
  ...emptyDesign(),
  variables: {
    colors: [{ id: "marque", name: "Marque", value: "#112233" }],
    fonts: [{ id: "titres", name: "Titres", value: "Inter, sans-serif" }],
    fontSizes: [{ id: "corps", name: "Corps", value: { value: 16, unit: "px" } }],
    spacings: [{ id: "serre", name: "Serré", value: { value: 8, unit: "px" } }],
  },
  classes: [{ id: "k1", name: "carte", style: {} }],
};

const saved: SavedSectionActions = {
  list: [
    { id: "s1", name: "Ma bannière", updatedAt: "2026-11-01T00:00:00Z", classCount: 0 },
    { id: "s2", name: "Ancienne", updatedAt: "2026-11-01T00:00:00Z", classCount: 0, damaged: true },
  ],
  loadError: null,
  loaded: true,
  refresh: none,
  save: async () => null,
  insert: async () => undefined,
  rename: async () => null,
  remove: async () => null,
};

describe("W-1125: panels in the French admin", () => {
  test("Add panel: element groups, recipes, My sections and the empty search", async () => {
    await mount(<AddPanel onAdd={none} onRecipe={none} saved={{ ...saved, list: [] }} />);
    expect(leaks()).toEqual([]);
    await mount(<AddPanel onAdd={none} onRecipe={none} saved={saved} defaultQuery="zzz" />);
    expect(leaks(["zzz"])).toEqual([]);
    await mount(<AddPanel onAdd={none} onRecipe={none} saved={saved} defaultQuery="ma" />);
    expect(leaks(["Ma bannière", "Ancienne"])).toEqual([]);
  });

  test("Templates tab, with and without matches", async () => {
    await mount(<TemplatesPanel design={emptyDesign()} onInsert={none} />);
    expect(leaks()).toEqual([]);
    await mount(<TemplatesPanel design={emptyDesign()} onInsert={none} defaultQuery="zzz" />);
    expect(leaks(["zzz"])).toEqual([]);
  });

  test("Layers, with a row's menu open", async () => {
    await mount(
      <LayersPanel
        layout={{
          ...layout,
          root: {
            ...layout.root,
            children: [
              ...(layout.root.type === "container" ? layout.root.children : []),
              {
                id: "test0001",
                type: "text",
                props: { text: "Variante" },
                variant: { test: "accueil", arm: "b" },
              } as LayoutNode,
            ],
          },
        }}
        selectedId="head0001"
        onSelect={none}
        onDuplicate={none}
        onMoveUp={none}
        onMoveDown={none}
        onDelete={none}
        onRename={none}
      />,
    );
    await click(document.querySelector('[data-emvb-layer="head0001"] .emvb-layer-menu-btn'));
    expect(document.querySelector('[role="menu"]') !== null).toBe(true);
    expect(leaks(["Bienvenue", "Bandeau", "Bonjour", "Variante", "accueil"])).toEqual([]);
    await mount(
      <LayersPanel
        layout={null}
        selectedId={null}
        onSelect={none}
        onDuplicate={none}
        onMoveUp={none}
        onMoveDown={none}
        onDelete={none}
      />,
    );
    expect(leaks()).toEqual([]);
  });

  const page: PageDraft = {
    title: "À propos",
    slug: "a-propos",
    canvasMode: "site-layout",
    seoTitle: "",
    seoDescription: "Une page",
    seoCanonical: "ftp://exemple",
    layout: null,
  };
  const languages: Fetcher = async (path) => {
    if (path === "/_emdash/api/manifest")
      return Response.json({
        data: { i18n: { defaultLocale: "fr", locales: ["fr", "en", "es"] } },
      });
    if (path.endsWith("/translations"))
      return Response.json({
        data: { translations: [{ id: "EN01", locale: "en", slug: "about", status: "draft" }] },
      });
    return new Response("?", { status: 404 });
  };

  test("Page settings with SEO open and Languages", async () => {
    await mount(
      <PageSettings
        page={page}
        slugError="This slug is already used by another page."
        onChange={none}
        languages={
          <LanguagesSection
            fetcher={languages}
            collection="emvb_pages"
            entryId="FR01"
            title="À propos"
            slug="a-propos"
            layout={layout}
          />
        }
      />,
    );
    await click(document.querySelector('[data-emvb-section="seo"]'));
    // oxlint-disable-next-line no-await-in-loop -- each step waits for the one before
    for (let i = 0; i < 5; i++) await settle();
    expect(document.querySelector("[data-emvb-languages]") !== null).toBe(true);
    expect(
      leaks([
        "À propos",
        "a-propos",
        "This slug is already used by another page.",
        "ftp://exemple",
      ]),
    ).toEqual([]);
  });

  test("theme part settings: conditions, every popup trigger, advanced rules and a float", async () => {
    const triggers = {
      schemaVersion: 1 as const,
      open: [
        { type: "page_load" as const },
        { type: "delay" as const, ms: 1500 },
        { type: "scroll" as const, percent: 40 },
        { type: "click" as const, selector: "" },
        { type: "exit_intent" as const },
        { type: "inactivity" as const, ms: 30000 },
      ],
      advanced: {},
      panel: { edge: "left" as const },
    };
    await mount(
      <PageSettings
        page={{
          ...page,
          partType: "popup",
          triggers,
          conditions: {
            schemaVersion: 1,
            rules: [
              {
                id: "r1",
                op: "include",
                group: "general",
                name: "entire_site",
                args: {},
              },
              {
                id: "r2",
                op: "exclude",
                group: "archive",
                name: "taxonomy",
                args: { taxonomy: "tag", slug: "nouvelles" },
              },
            ],
          },
        }}
        slugError={null}
        kind="theme-part"
        onChange={none}
      />,
    );
    // A CSS selector and a URL parameter are code, typed as they are.
    expect(leaks(["À propos", "nouvelles", ".open-popup", "!preview"])).toEqual([]);
    await mount(
      <PageSettings
        page={{ ...page, partType: "float", conditions: { schemaVersion: 1, rules: [] } }}
        slugError={null}
        kind="theme-part"
        onChange={none}
      />,
    );
    expect(leaks(["À propos"])).toEqual([]);
    await mount(
      <PageSettings
        page={{ ...page, partType: "loop_item" }}
        slugError={null}
        kind="theme-part"
        onChange={none}
      />,
    );
    expect(leaks(["À propos"])).toEqual([]);
  });

  const drawer = (unpublished = true) => (
    <SiteStylesDrawer
      design={design}
      layout={layout}
      onDesignChange={async () => undefined}
      unpublished={unpublished}
      published={emptyDesign()}
      onPublishStyles={async () => undefined}
      onCompareStyles={none}
      onLayoutChange={none}
      onClose={none}
    />
  );
  const NAMES = ["Marque", "Titres", "Corps", "Serré", "carte", "Bienvenue"];
  // The generated scale names become stored variable names, so the preview shows them as stored.
  const TOKENS = ["Text XS", "Text S", "Text M", "Text L", "Heading S", "Heading M", "Heading L"];
  const TOKENS_MORE = ["Heading XL", "Display", "Space XS", "Space S", "Space M", "Space L"];

  test("Site styles: each tab, an open colour value and the unpublished list", async () => {
    const tab = (name: string) =>
      click([...document.querySelectorAll('[role="tab"]')].find((t) => t.textContent === name));
    await mount(drawer());
    await click(document.querySelector("[data-emvb-style-diff] summary"));
    await click(document.querySelector('[data-emvb-var-id="marque"] .emvb-site-item-main'));
    expect(leaks([...NAMES, ...TOKENS, ...TOKENS_MORE])).toEqual([]);
    await tab("Classes");
    await click(document.querySelector('[data-emvb-class-def="k1"] .emvb-site-item-main'));
    // "Centre" is French too (the detector lists the British spelling as English).
    expect(leaks([...NAMES, "Centre"])).toEqual([]);
    await tab("Valeurs par défaut");
    expect(leaks(NAMES)).toEqual([]);
  });

  test("a colour field with its custom colour and new variable forms", async () => {
    await mount(
      <ColorControl
        label="Couleur du texte"
        value="#123456"
        design={design}
        onChange={none}
        onDesignChange={async () => undefined}
      />,
    );
    await click(
      [...document.querySelectorAll("button")].find((b) => b.textContent === "Nouvelle variable"),
    );
    expect(leaks(["Couleur du texte", "Marque"])).toEqual([]);
  });

  test("a font variable's own files", async () => {
    await mount(
      <FontFaces
        font={{
          id: "titres",
          name: "Titres",
          value: "'Lora', serif",
          family: "Lora",
          source: "google",
          faces: [
            { weight: 400, style: "normal", src: "/f/a.woff2" },
            { weight: 700, style: "italic", src: "/f/b.woff2" },
          ],
        }}
        fetcher={async () => new Response("?", { status: 404 })}
        onSave={async () => undefined}
      />,
    );
    expect(leaks(["Lora", "Open Sans", "SIL Open Font License"])).toEqual([]);
  });

  test("the agent panel: request box, a proposal and the empty state", async () => {
    const proposal = {
      id: "p1",
      createdAt: "2026-11-26T10:00:00Z",
      proposal: {
        version: 1,
        target: { collection: "emvb_pages", id: "FR01" },
        baseRevision: "rev-1",
        baseDesignRevision: null,
        ops: [{ kind: "update", id: "head0001", set: { props: { text: "Salut" } } }],
      },
    };
    const co = (items: unknown[]) =>
      ({
        proposals: {
          items,
          ready: true,
          failed: false,
          refresh: none,
          requests: [
            { id: "q1", prompt: "Raccourcis le titre", createdAt: "x", status: "open" },
            { id: "q2", prompt: "Ajoute des tarifs", createdAt: "x", status: "answered" },
          ],
          agentSeenAt: null,
        },
        decisions: {},
        pending: () => [0],
        accept: none,
        reject: none,
        previewId: null,
        setPreviewId: none,
        ghost: null,
        error: null,
        clearError: none,
        unsaved: 1,
        ask: async () => null,
        cancel: async () => undefined,
      }) as unknown as CoDesign;
    await mount(<CoDesignPanel co={co([proposal])} layout={layout} />);
    const allow = ["Raccourcis le titre", "Ajoute des tarifs", "Bienvenue", "Salut"];
    // describeOp is another catalog's text; only this panel's own words are checked here.
    const own = englishLeaks(document.body, allow).filter(
      (text) => !document.querySelector(".emvb-codesign-op-text")?.textContent?.includes(text),
    );
    expect(own).toEqual([]);
    await mount(<CoDesignPanel co={co([])} layout={layout} />);
    expect(leaks(allow)).toEqual([]);
  });

  test("element panel notes: unknown element, item notes, device note, box link", async () => {
    const panel = (node: LayoutNode, device?: "tablet") =>
      mount(
        <ElementPanel
          node={node}
          layout={layout}
          design={emptyDesign()}
          rejection={null}
          fetcher={async () => new Response("?", { status: 404 })}
          onChange={none}
          onDesignChange={async () => undefined}
          onSelect={none}
          {...(device ? { device } : {})}
        />,
      );
    const notes = (selector: string) =>
      [...document.querySelectorAll(selector)].flatMap((el) => englishLeaks(el));
    await panel({ id: "x1", type: "mystery", props: {} } as unknown as LayoutNode);
    expect(leaks(["mystery"])).toEqual([]);
    await panel({ id: "x2", type: "ext:carte-cadeau", props: {} } as unknown as LayoutNode);
    expect(leaks(["ext:carte-cadeau"])).toEqual([]);
    await panel({
      id: "acc1",
      type: "accordion-item",
      props: { summary: "Question" },
      children: [],
    } as unknown as LayoutNode);
    expect(notes(".emvb-panel-title, .emvb-breadcrumb, [data-emvb-tab] > p.emvb-helper")).toEqual(
      [],
    );
    await panel(
      {
        id: "box1",
        type: "container",
        props: { link: { href: "/tarifs" } },
        children: [],
      } as unknown as LayoutNode,
      "tablet",
    );
    await click(
      [...document.querySelectorAll('[role="tab"]')].find((t) => t.textContent === "Style"),
    );
    expect(notes("[data-emvb-device-note], [data-emvb-unnamed-link]")).toEqual([]);
  });
});

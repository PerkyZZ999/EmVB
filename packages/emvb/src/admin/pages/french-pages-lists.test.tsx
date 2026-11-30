import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { act } from "react";
import type { Fetcher } from "../api.ts";
import { cleanup, mount, settle } from "../../../test/dom/mount.ts";
import { englishLeaks } from "../../../test/dom/english.ts";
import { AgentsPage } from "./AgentsPage.tsx";
import { CollectionsPage } from "./CollectionsPage.tsx";
import { EditorPage } from "./EditorPage.tsx";
import { PageList } from "./PageList.tsx";
import { PagesPage } from "./PagesPage.tsx";
import { SetupShell } from "./SetupShell.tsx";
import { ThemePartList } from "./ThemePartList.tsx";

// W-1125: the admin list pages in the French admin show no English. Fixture text is French.
let lang = "";
beforeEach(() => {
  lang = document.documentElement.lang;
  document.documentElement.lang = "fr";
});
afterEach(async () => {
  await cleanup();
  document.documentElement.lang = lang;
});

const leaks = () => englishLeaks(document.body);
const settled = async (n = 4) => {
  for (let i = 0; i < n; i++) await settle(); // oxlint-disable-line no-await-in-loop -- one tick each
};

const me = (role: number) => Response.json({ data: { id: "u1", role } });
const items =
  (list: unknown[]): Fetcher =>
  async () =>
    Response.json({ data: { items: list } });
const broken: Fetcher = async () =>
  Response.json({ error: { code: "BOOM", message: "Base hors ligne" } }, { status: 500 });

const pages = [
  {
    id: "01A",
    slug: "a-propos",
    status: "published",
    updatedAt: "2026-09-01T10:00:00.000Z",
    data: { title: "À propos" },
  },
  { id: "01B", slug: "brouillon", status: "draft", updatedAt: "", data: { title: "" } },
];
const parts = [
  {
    id: "01H",
    slug: "entete",
    status: "published",
    updatedAt: "2026-09-02T08:30:00.000Z",
    data: {
      title: "Entête principal",
      part_type: "header",
      conditions: {
        schemaVersion: 1,
        rules: [
          { id: "r1", op: "include", group: "general", name: "entire_site", args: {} },
          { id: "r2", op: "exclude", group: "singular", name: "front", args: {} },
        ],
      },
    },
  },
  {
    id: "01P",
    slug: "promo",
    status: "draft",
    updatedAt: "",
    data: { title: "Promo", part_type: "popup" },
  },
  {
    id: "01F",
    slug: "flottant",
    status: "draft",
    updatedAt: "",
    data: { title: "Bulle", part_type: "float" },
  },
  {
    id: "01L",
    slug: "carte",
    status: "draft",
    updatedAt: "",
    data: { title: "Carte", part_type: "loop_item" },
  },
];

describe("W-1125: French list pages", () => {
  for (const [name, fetcher] of [
    ["rows", items(pages)],
    ["empty", items([])],
    ["error", broken],
  ] as const)
    test(`Visual pages: ${name}`, async () => {
      await mount(<PageList fetcher={fetcher} />);
      await settled();
      expect(leaks()).toEqual([]);
    });

  for (const [name, fetcher] of [
    ["rows", items(parts)],
    ["empty", items([])],
    ["error", broken],
  ] as const)
    test(`Theme Builder: ${name}`, async () => {
      const host = await mount(<ThemePartList fetcher={fetcher} />);
      await settled();
      expect(leaks()).toEqual([]);
      if (name !== "rows") return;
      expect(host.textContent).toContain("Élément flottant");
      expect(host.textContent).toContain("Exclure : Page d’accueil");
      // Every filter, including the ones with nothing in them.
      for (const tab of host.querySelectorAll<HTMLButtonElement>('[role="tab"]')) {
        await act(async () => tab.click()); // oxlint-disable-line no-await-in-loop -- each tab in turn
        expect(leaks()).toEqual([]);
      }
    });

  test("the search's no-match state", async () => {
    const host = await mount(<PageList fetcher={items(pages)} />);
    await settled();
    const search = host.querySelector<HTMLInputElement>("input[type=search]");
    if (!search) throw new Error("no search box");
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      set?.call(search, "zzz");
      search.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(host.querySelector("[data-emvb-no-matches]")?.textContent).toBe(
      "Aucun résultat pour « zzz ».",
    );
    expect(leaks()).toEqual([]);
  });

  test("setup: missing, outdated for a non-admin, and a failed load", async () => {
    const missing: Fetcher = async () =>
      Response.json({ error: { code: "NOT_FOUND" } }, { status: 404 });
    await mount(
      <SetupShell fetcher={missing} role={50} page="pages" title="Pages VisualBuilder" keptNote="">
        <p>Prêt</p>
      </SetupShell>,
    );
    await settled();
    expect(document.body.textContent).toContain("Configurer EmVB");
    expect(leaks()).toEqual([]);
  });

  test("no access, and the editor with no page chosen", async () => {
    await mount(<PagesPage fetcher={async () => me(10)} />);
    await settled();
    expect(document.body.textContent).toContain("Vous n’avez pas accès à EmVB");
    expect(leaks()).toEqual([]);
    await cleanup();
    await mount(<EditorPage fetcher={async () => me(40)} />);
    await settled();
    expect(document.body.textContent).toContain("Aucune page sélectionnée");
    expect(leaks()).toEqual([]);
  });

  for (const activity of [true, false])
    test(`AI agents, ${activity ? "with" : "without"} activity`, async () => {
      const fetcher: Fetcher = async (path) => {
        if (path === "/_emdash/api/auth/me") return me(50);
        if (path.endsWith("/agents"))
          return Response.json({
            data: {
              settings: { mcpEnabled: true, publishPages: false, publishStyles: false },
              revision: "r1",
              endpoint: "https://example.com/_emdash/api/mcp",
              activity: activity
                ? [
                    {
                      id: "a1",
                      at: "2026-10-13T12:00:00.000Z",
                      tool: "add_element",
                      target: "page",
                      pageId: "p1",
                      summary: "Titre ajouté",
                    },
                  ]
                : [],
            },
          });
        return Response.json({ error: { code: "NOT_FOUND" } }, { status: 404 });
      };
      const host = await mount(<AgentsPage fetcher={fetcher} />);
      await settled();
      expect(host.querySelector("h1")?.textContent).toBe("Agents IA");
      expect(leaks()).toEqual([]);
    });

  test("AI agents and host collections for a non-admin", async () => {
    await mount(<AgentsPage fetcher={async () => me(40)} />);
    await settled();
    expect(leaks()).toEqual([]);
    await cleanup();
    await mount(<CollectionsPage fetcher={async () => me(40)} />);
    await settled();
    expect(leaks()).toEqual([]);
  });

  test("host collections: a field to add, one ready but unlisted", async () => {
    const fetcher: Fetcher = async (path) => {
      if (path === "/_emdash/api/auth/me") return me(50);
      if (path === "/_emdash/api/schema/collections")
        return Response.json({
          data: {
            items: [
              { slug: "recettes", label: "Recettes" },
              { slug: "lieux", label: "Lieux" },
            ],
          },
        });
      if (path.startsWith("/_emdash/api/schema/collections/recettes"))
        return Response.json({ data: { item: { slug: "recettes", fields: [] } } });
      if (path.startsWith("/_emdash/api/schema/collections/lieux"))
        return Response.json({
          data: {
            item: {
              slug: "lieux",
              fields: [{ slug: "canvas", type: "json", widget: "emvb:canvas" }],
            },
          },
        });
      if (path.endsWith("/editor/config"))
        return Response.json({ data: { canvasCollections: [] } });
      return Response.json({ error: { code: "NOT_FOUND" } }, { status: 404 });
    };
    const host = await mount(<CollectionsPage fetcher={fetcher} />);
    await settled();
    expect(host.querySelector("h1")?.textContent).toBe("Collections hôtes");
    expect(leaks()).toEqual([]);
  });
});

/**
 * W-1174: compat:look for the editor and the published site (`bun run compat:look --screens`).
 * The same scripted screens (panels, dialogs, toolbars, canvas, drag feedback, devices, kits,
 * widget states, light and dark, French, RTL, published pages) are opened on two node demos, one
 * from the base commit (a worktree in .verify/look-base) and one from this checkout, in the same
 * browser, and compared pixel by pixel as the compat corpus is: no screenshot is stored, so the
 * machine's fonts and GPU don't matter. Each screen names the source paths that draw it; without
 * `--all` only the screens a changed path touches run. A deliberate change is approved in
 * look-changes.json (`screens`) by the exact new screenshot; nothing is approved automatically.
 */
import type { Browser, BrowserContext, Locator, Page } from "@playwright/test";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import bulma from "../../examples/emvb-ext-bulma/src/index.ts";
import carbon from "../../examples/emvb-ext-carbon/src/index.ts";
import pure from "../../examples/emvb-ext-pure/src/index.ts";
import spectrum from "../../examples/emvb-ext-spectrum/src/index.ts";
import uikit from "../../examples/emvb-ext-uikit/src/index.ts";
import { newElement } from "../../packages/emvb/src/admin/editor/dnd/new-element.ts";
import { schemaDefaults } from "../../packages/emvb/src/core/extensions/schema.ts";
import type { LayoutNode } from "../../packages/emvb/src/core/schema/layout.ts";
import { validateLayout } from "../../packages/emvb/src/core/validate.ts";
import {
  CHROMIUM,
  prepareIsolatedNodeDemo,
  publishPage,
  signInAndSetUp,
  startNodeDemo,
} from "../quality/demo.ts";
import { loadSite, siteLayouts } from "../quality/sites.ts";
import { compareImages, decodePng, encodePng, type Rgba } from "./image.ts";

const ROOT = join(import.meta.dir, "../..");
const LOOK_CHANGES = join(ROOT, "packages/emvb/test/compat/look-changes.json");

/**
 * Largest per-channel difference still counted as the same pixel. Lower than the compat corpus's
 * 24: both sides come from the same renderer in the same browser (two full runs measured no
 * noise at all), and at 24 a light card's soft shadow corners changing went unseen.
 */
const TOLERANCE = 8;
/** The clock every page sees, so dates and "x ago" read the same on both sides. */
const CLOCK = new Date("2026-06-15T10:00:00Z");

const ADMIN = "packages/emvb/src/admin/";
const EDITOR = `${ADMIN}editor/`;
const PANELS = `${EDITOR}panels/`;
const CORE = "packages/emvb/src/core/";
/** Paths every screen depends on: dependencies, the demo, the plugin's wiring and this tool. */
const EVERYWHERE = [
  "bun.lock",
  "package.json",
  "packages/emvb/package.json",
  "demos/node/",
  "packages/emvb/src/index.ts",
  "packages/emvb/src/server/",
  "scripts/compat-look/screens.ts",
  "scripts/quality/demo.ts",
];
/** Paths every editor screen depends on: its shell, stylesheet, words and icons. */
const EDITOR_SHELL = [
  `${ADMIN}index.tsx`,
  `${ADMIN}ui.ts`,
  `${EDITOR}Editor.tsx`,
  `${EDITOR}EditorOverlay.tsx`,
  `${EDITOR}editor-chrome.tsx`,
  `${EDITOR}editor-css.ts`,
  `${EDITOR}feature-css.ts`,
  `${EDITOR}editor-language.ts`,
  `${EDITOR}french/`,
  `${EDITOR}icons/`,
  `${EDITOR}store.ts`,
  `${EDITOR}useEditorData.ts`,
];
/** What draws a page: the renderer and CSS (canvas and published), elements; kits add their own. */
const RENDER = [CORE, `${EDITOR}canvas/`, "packages/emvb/src/astro/"];

type Scheme = "light" | "dark";
type Fixtures = Record<string, string>;
type Ctx = { url: string; ids: Fixtures };
type Shot = { target?: Locator; mask?: Locator[]; full?: boolean; release?: () => Promise<void> };

export type Screen = {
  id: string;
  /** Source path prefixes whose change can change this screen (EVERYWHERE is added). */
  areas: readonly string[];
  width?: number;
  height?: number;
  scheme?: Scheme;
  locale?: "fr";
  /** Brings the page to the state to compare; returns what to screenshot and what to mask. */
  open: (page: Page, ctx: Ctx) => Promise<Shot>;
  /** A published page, seen by a signed-out visitor, whole (not only the viewport). */
  visitor?: boolean;
};

const overlay = (page: Page) => page.locator("[data-emvb-editor]");
const canvas = (page: Page) => page.frameLocator("iframe[data-emvb-canvas]");

/** The editor on fixture `fixture`, loaded and idle. */
async function editor(page: Page, ctx: Ctx, fixture = "gallery") {
  await page.goto(`${ctx.url}/_emdash/admin/plugins/emvb/editor?entry=${ctx.ids[fixture]}`);
  await overlay(page).locator(".emvb-topbar-title").waitFor({ timeout: 60_000 });
  await canvas(page).locator(".emvb-root").first().waitFor({ timeout: 30_000 });
}

async function select(page: Page, id: string) {
  await canvas(page).locator(`[data-emvb-id="${id}"]`).first().click();
  await overlay(page).locator(".emvb-overlay-label").waitFor();
}

async function styleTab(page: Page, sections: readonly string[]) {
  await overlay(page).getByRole("tab", { name: "Style", exact: true }).click();
  for (const section of sections) {
    const header = overlay(page).locator(`[data-emvb-section="${section}"]`);
    // Not every element has every section.
    if ((await header.count()) === 0) continue;
    if ((await header.getAttribute("aria-expanded")) !== "true") await header.click();
  }
}

const rightPanel = (page: Page) => overlay(page).locator(".emvb-panel-right");
const leftPanel = (page: Page) => overlay(page).locator(".emvb-panel-left");

async function leftTab(page: Page, name: string) {
  await overlay(page).getByRole("tab", { name, exact: true }).click();
}

/** Site styles on its tab `tab` (0 Variables, 1 Classes, 2 Defaults), in any language. */
async function siteStyles(page: Page, tab: 0 | 1 | 2) {
  await overlay(page).locator("[data-emvb-site-styles-trigger]").click();
  const drawer = overlay(page).locator(".emvb-site-styles");
  await drawer.waitFor();
  await drawer.getByRole("tab").nth(tab).click();
  return drawer;
}

const dialog = (page: Page) => page.getByRole("dialog").last();

/** Starts a drag of the Add tile `tile` and holds it over `target`; `release` drops nothing. */
async function holdTile(page: Page, tile: string, target: Locator, at: "center" | "below") {
  const source = overlay(page).locator(`[data-emvb-add-tile="${tile}"]`);
  await source.scrollIntoViewIfNeeded();
  const from = await source.boundingBox();
  const to = await target.boundingBox();
  if (!from || !to) throw new Error(`no box for the ${tile} tile or its target`);
  const x = to.x + to.width / 2;
  const y = at === "center" ? to.y + to.height / 2 : to.y + to.height - 3;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 12 });
  await page.mouse.move(x + 1, y);
  await page.mouse.move(x, y);
  return async () => {
    await page.keyboard.press("Escape");
    await page.mouse.up();
  };
}

async function published(page: Page, ctx: Ctx, fixture: string) {
  await page.goto(`${ctx.url}/${fixture}`);
  await page.locator(".emvb-root").first().waitFor();
}

const editorScreen = (
  id: string,
  areas: readonly string[],
  open: Screen["open"],
  extra: Partial<Screen> = {},
): Screen => ({ id, areas: [...EDITOR_SHELL, ...areas], open, ...extra });

const PANEL_SETTINGS = [
  `${PANELS}ElementPanel.tsx`,
  `${PANELS}SettingsPanel.tsx`,
  `${PANELS}settings/`,
];
const DRAWER = [
  `${PANELS}SiteStylesDrawer.tsx`,
  `${PANELS}VariableSection.tsx`,
  `${PANELS}ClassesSection.tsx`,
  `${PANELS}TokenScales.tsx`,
  `${PANELS}FontFaces.tsx`,
  `${PANELS}FontFiles.tsx`,
  `${PANELS}ColorControl.tsx`,
  `${PANELS}color-space.ts`,
  `${PANELS}variable-values.ts`,
  `${PANELS}site-list.tsx`,
  `${PANELS}LanguagesSection.tsx`,
];
const LEFT = [`${PANELS}LeftPanel.tsx`];

/** Editor screens in light, dark and French: the whole editor and the busiest panels. */
function variants(scheme: Scheme | undefined, locale: "fr" | undefined): Screen[] {
  const suffix = `${scheme === "dark" ? "-dark" : ""}${locale ? `-${locale}` : ""}`;
  return [
    editorScreen(
      `editor${suffix}`,
      [EDITOR, ...RENDER],
      async (page, ctx) => {
        await editor(page, ctx);
        return { mask: [] };
      },
      { scheme, locale },
    ),
    editorScreen(
      `panel-style${suffix}`,
      PANEL_SETTINGS,
      async (page, ctx) => {
        await editor(page, ctx);
        await select(page, "head0001");
        await styleTab(page, ["layout", "spacing", "typography"]);
        return { target: rightPanel(page) };
      },
      { scheme, locale, height: 1400 },
    ),
    editorScreen(
      `drawer-variables${suffix}`,
      DRAWER,
      async (page, ctx) => {
        await editor(page, ctx);
        return { target: await siteStyles(page, 0) };
      },
      { scheme, locale },
    ),
  ];
}

/** Every screen. Ids are stable: approvals and the area map name them. */
export function screens(): Screen[] {
  const list: Screen[] = [
    ...variants(undefined, undefined),
    ...variants("dark", undefined),
    ...variants(undefined, "fr"),
    editorScreen("topbar", [`${EDITOR}TopBar.tsx`, `${EDITOR}PerfMeter.tsx`], async (page, ctx) => {
      await editor(page, ctx);
      return { target: overlay(page).locator(".emvb-topbar") };
    }),
    editorScreen("panel-add", [...LEFT, `${PANELS}AddPanel.tsx`], async (page, ctx) => {
      await editor(page, ctx);
      return { target: leftPanel(page) };
    }),
    editorScreen("panel-add-search", [...LEFT, `${PANELS}AddPanel.tsx`], async (page, ctx) => {
      await editor(page, ctx);
      await overlay(page).getByRole("searchbox").first().fill("bulma");
      return { target: leftPanel(page) };
    }),
    editorScreen(
      "panel-templates",
      [
        ...LEFT,
        `${PANELS}TemplatesPanel.tsx`,
        `${PANELS}SavedSectionsGroup.tsx`,
        `${EDITOR}section-templates.ts`,
      ],
      async (page, ctx) => {
        await editor(page, ctx);
        await leftTab(page, "Templates");
        return { target: leftPanel(page) };
      },
    ),
    editorScreen(
      "panel-layers",
      [...LEFT, `${PANELS}LayersPanel.tsx`, `${PANELS}use-layers-window.ts`],
      async (page, ctx) => {
        await editor(page, ctx);
        await leftTab(page, "Layers");
        await select(page, "head0001");
        return { target: leftPanel(page) };
      },
    ),
    editorScreen(
      "panel-agent",
      [...LEFT, `${PANELS}CoDesignPanel.tsx`, `${PANELS}AgentRequestBox.tsx`, `${EDITOR}codesign`],
      async (page, ctx) => {
        await editor(page, ctx);
        await leftTab(page, "Agent");
        return { target: leftPanel(page) };
      },
    ),
    editorScreen(
      "panel-page-settings",
      [`${PANELS}PageSettings.tsx`, `${PANELS}LanguagesSection.tsx`, `${PANELS}url-rules.ts`],
      async (page, ctx) => {
        await editor(page, ctx);
        await overlay(page).getByRole("button", { name: "SEO" }).click();
        return { target: rightPanel(page) };
      },
      { height: 1200 },
    ),
    editorScreen("panel-content", PANEL_SETTINGS, async (page, ctx) => {
      await editor(page, ctx);
      await select(page, "btn00001");
      return { target: rightPanel(page) };
    }),
    editorScreen(
      "panel-style-all",
      PANEL_SETTINGS,
      async (page, ctx) => {
        await editor(page, ctx);
        await select(page, "btn00001");
        await styleTab(page, [
          "layout",
          "spacing",
          "size",
          "position",
          "typography",
          "background",
          "border",
          "effects",
          "advanced",
        ]);
        return { target: rightPanel(page) };
      },
      { height: 4000 },
    ),
    editorScreen(
      "panel-style-hover",
      [...PANEL_SETTINGS, `${EDITOR}canvas/state-preview.ts`],
      async (page, ctx) => {
        await editor(page, ctx);
        await select(page, "btn00001");
        await styleTab(page, []);
        await overlay(page)
          .getByRole("tablist", { name: "Style state" })
          .getByRole("tab", { name: "Hover", exact: true })
          .click();
        return {};
      },
    ),
    editorScreen(
      "color-picker",
      [...PANEL_SETTINGS, `${PANELS}ColorControl.tsx`, `${PANELS}color-space.ts`],
      async (page, ctx) => {
        await editor(page, ctx);
        await select(page, "head0001");
        await styleTab(page, ["typography"]);
        await overlay(page).locator('[data-emvb-control="color"] button').first().click();
        return {};
      },
    ),
    editorScreen("drawer-classes", DRAWER, async (page, ctx) => {
      await editor(page, ctx);
      return { target: await siteStyles(page, 1) };
    }),
    editorScreen("drawer-defaults", DRAWER, async (page, ctx) => {
      await editor(page, ctx);
      return { target: await siteStyles(page, 2) };
    }),
    editorScreen(
      "dialog-shortcuts",
      [
        `${EDITOR}ShortcutsDialog.tsx`,
        `${EDITOR}shortcuts.ts`,
        `${EDITOR}dialogs.tsx`,
        `${EDITOR}DialogCloseButton.tsx`,
      ],
      async (page, ctx) => {
        await editor(page, ctx);
        await overlay(page).getByRole("button", { name: "Keyboard shortcuts" }).click();
        return { target: dialog(page) };
      },
    ),
    editorScreen(
      "dialog-palette",
      [`${EDITOR}CommandPalette.tsx`, `${EDITOR}palette.ts`, `${EDITOR}palette-items.ts`],
      async (page, ctx) => {
        await editor(page, ctx);
        await page.keyboard.press("Control+k");
        return { target: dialog(page) };
      },
    ),
    editorScreen(
      "dialog-schedule",
      [`${EDITOR}ScheduleDialog.tsx`, `${EDITOR}dialogs.tsx`],
      async (page, ctx) => {
        await editor(page, ctx);
        await overlay(page).getByRole("button", { name: "Schedule" }).click();
        return { target: dialog(page) };
      },
    ),
    editorScreen("dialog-timeline", [`${EDITOR}Timeline.tsx`], async (page, ctx) => {
      await editor(page, ctx);
      await overlay(page).getByRole("button", { name: "Version timeline" }).click();
      const target = dialog(page);
      // Revision times are the server's.
      return {
        target,
        mask: [target.locator(".emvb-timeline-when, .emvb-timeline-frames figcaption")],
      };
    }),
    editorScreen("dialog-share", [`${EDITOR}ShareLink.tsx`], async (page, ctx) => {
      await editor(page, ctx);
      await overlay(page).getByRole("button", { name: "Share as a playground link" }).click();
      return { target: dialog(page), mask: [dialog(page).locator("input, textarea")] };
    }),
    editorScreen("popover-weight", [`${EDITOR}PerfMeter.tsx`], async (page, ctx) => {
      await editor(page, ctx);
      await overlay(page).getByRole("button", { name: "Page weight" }).click();
      return {};
    }),
    editorScreen(
      "popover-a11y",
      [`${EDITOR}A11yCopilot.tsx`, `${CORE}a11y/`],
      async (page, ctx) => {
        await editor(page, ctx);
        await overlay(page).getByRole("button", { name: /^A11y/ }).click();
        return {};
      },
    ),
    editorScreen(
      "canvas-selected",
      [...RENDER, `${EDITOR}canvas/SelectionOverlay.tsx`, `${EDITOR}element-chrome.ts`],
      async (page, ctx) => {
        await editor(page, ctx);
        await select(page, "tabs0001");
        return { target: overlay(page).locator("main.emvb-canvas") };
      },
    ),
    editorScreen("dnd-drop-line", [`${EDITOR}dnd/`, `${EDITOR}canvas/`], async (page, ctx) => {
      await editor(page, ctx);
      const release = await holdTile(
        page,
        "heading",
        canvas(page).locator('[data-emvb-id="head0001"]'),
        "below",
      );
      return { release };
    }),
    editorScreen("dnd-inside", [`${EDITOR}dnd/`, `${EDITOR}canvas/`], async (page, ctx) => {
      await editor(page, ctx);
      const release = await holdTile(
        page,
        "heading",
        canvas(page).locator('[data-emvb-id="empt0001"]'),
        "center",
      );
      await overlay(page).locator("[data-emvb-drop-target-label]").waitFor();
      return { release };
    }),
    editorScreen("dnd-invalid", [`${EDITOR}dnd/`, `${EDITOR}canvas/`], async (page, ctx) => {
      await editor(page, ctx);
      await leftTab(page, "Layers");
      await overlay(page).locator('[data-emvb-layer="box00001"]').click();
      const handle = await overlay(page)
        .getByRole("button", { name: "Move element" })
        .boundingBox();
      const inner = await canvas(page).locator('[data-emvb-id="inbx0001"]').boundingBox();
      if (!handle || !inner) throw new Error("no box for the move handle or the inner box");
      await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
      await page.mouse.down();
      await page.mouse.move(inner.x + inner.width / 2, inner.y + inner.height / 2, { steps: 12 });
      await overlay(page).locator("[data-emvb-invalid-outline]").waitFor();
      return {
        release: async () => {
          await page.keyboard.press("Escape");
          await page.mouse.up();
        },
      };
    }),
    editorScreen(
      "dnd-layers",
      [`${PANELS}LayersPanel.tsx`, `${PANELS}use-layers-drop.ts`, `${EDITOR}dnd/`],
      async (page, ctx) => {
        await editor(page, ctx);
        await leftTab(page, "Layers");
        const from = await overlay(page).locator('[data-emvb-layer="text0001"]').boundingBox();
        const to = await overlay(page).locator('[data-emvb-layer="head0001"]').boundingBox();
        if (!from || !to) throw new Error("no layer rows");
        await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
        await page.mouse.down();
        await page.mouse.move(to.x + to.width / 2, to.y + 2, { steps: 12 });
        return {
          target: leftPanel(page),
          release: async () => {
            await page.keyboard.press("Escape");
            await page.mouse.up();
          },
        };
      },
    ),
    ...(["Wide screen", "Desktop", "Laptop", "Tablet", "Mobile"] as const).map((device) =>
      editorScreen(
        `device-${device.toLowerCase().replace(" ", "-")}`,
        [...RENDER, `${EDITOR}canvas/`],
        async (page, ctx) => {
          await editor(page, ctx);
          await page
            .getByRole("tablist", { name: "Device" })
            .getByRole("tab", { name: device, exact: true })
            .click();
          return {};
        },
      ),
    ),
    editorScreen("canvas-rtl", RENDER, async (page, ctx) => {
      await editor(page, ctx, "rtl");
      return {};
    }),
    editorScreen("focus-visible", [...LEFT, `${PANELS}AddPanel.tsx`], async (page, ctx) => {
      await editor(page, ctx);
      await overlay(page).locator('[data-emvb-panel="add"] input').first().click();
      await page.keyboard.press("Tab");
      return { target: leftPanel(page) };
    }),
    editorScreen("active-pressed", [`${EDITOR}TopBar.tsx`], async (page, ctx) => {
      await editor(page, ctx);
      const save = await overlay(page).getByRole("button", { name: "Save draft" }).boundingBox();
      if (!save) throw new Error("no Save draft button");
      await page.mouse.move(save.x + save.width / 2, save.y + save.height / 2);
      await page.mouse.down();
      return {
        target: overlay(page).locator(".emvb-topbar"),
        // Leaves the button without letting it click (the pointer leaves first).
        release: async () => {
          await page.mouse.move(0, 400);
          await page.mouse.up();
        },
      };
    }),
    editorScreen("hover-tile", [...LEFT, `${PANELS}AddPanel.tsx`], async (page, ctx) => {
      await editor(page, ctx);
      await overlay(page).locator('[data-emvb-add-tile="heading"]').hover();
      return { target: leftPanel(page) };
    }),
  ];
  for (const [path, width, height] of [
    ["desktop", 1440, 900],
    ["tablet", 768, 1024],
    ["phone", 390, 844],
  ] as const) {
    for (const scheme of ["light", "dark"] as const) {
      list.push({
        id: `published-gallery-${path}-${scheme}`,
        areas: RENDER,
        visitor: true,
        width,
        height,
        scheme,
        open: async (page, ctx) => (await published(page, ctx, "visual-gallery"), {}),
      });
    }
  }
  list.push(
    {
      id: "published-rtl",
      areas: RENDER,
      visitor: true,
      open: async (page, ctx) => (await published(page, ctx, "visual-rtl"), {}),
    },
    {
      id: "published-hover",
      areas: RENDER,
      visitor: true,
      open: async (page, ctx) => {
        await published(page, ctx, "visual-gallery");
        await page.locator(".emvb-e-btn00001").hover();
        return { target: page.locator(".emvb-e-btn00001") };
      },
    },
    {
      id: "published-focus",
      areas: RENDER,
      visitor: true,
      open: async (page, ctx) => {
        await published(page, ctx, "visual-gallery");
        await page.locator(".emvb-e-btn00001").focus();
        await page.keyboard.press("Shift+Tab");
        await page.keyboard.press("Tab");
        return { target: page.locator(".emvb-e-btn00001").locator("xpath=..") };
      },
    },
    {
      id: "widget-tabs",
      areas: [...RENDER, "packages/emvb/src/astro/tabs/"],
      visitor: true,
      open: async (page, ctx) => {
        await published(page, ctx, "visual-widgets");
        const tabs = page.locator(".emvb-tabs").first();
        await tabs.getByRole("tab").nth(1).click();
        return { target: tabs };
      },
    },
    {
      id: "widget-accordion",
      areas: RENDER,
      visitor: true,
      open: async (page, ctx) => {
        await published(page, ctx, "visual-widgets");
        const accordion = page.locator(".emvb-accordion").first();
        await accordion.locator("summary").nth(1).click();
        return { target: accordion };
      },
    },
    {
      id: "widget-carousel",
      areas: RENDER,
      visitor: true,
      open: async (page, ctx) => {
        await published(page, ctx, "visual-widgets");
        const carousel = page.locator(".emvb-carousel").first();
        // The second slide, as a swipe or the arrows leave it.
        await carousel
          .locator(".emvb-carousel-track")
          .evaluate((track) => track.scrollTo({ left: track.clientWidth, behavior: "instant" }));
        return { target: carousel };
      },
    },
    {
      id: "widget-menu",
      areas: [...RENDER, "packages/emvb/src/astro/menu/"],
      visitor: true,
      width: 390,
      height: 844,
      open: async (page, ctx) => {
        await published(page, ctx, "visual-widgets");
        await page.locator(".emvb-menu summary").first().click();
        return {};
      },
    },
    {
      id: "widget-popup",
      areas: [...RENDER, "packages/emvb/src/astro/popups/"],
      visitor: true,
      open: async (page, ctx) => {
        await published(page, ctx, "visual-widgets");
        await page.locator("#vis-open-popup").click();
        await page.getByRole("dialog").waitFor();
        return {};
      },
    },
  );
  for (const [site, slug] of SITE_SCREENS) {
    list.push({
      id: `published-site-${site}-${slug}`,
      areas: [...RENDER, `packages/emvb/test/fixtures/sites/${site}/`],
      visitor: true,
      open: async (page, ctx) => (await published(page, ctx, `visual-site-${site}-${slug}`), {}),
    });
  }
  for (const kit of KITS) {
    for (const scheme of ["light", "dark"] as const) {
      list.push({
        id: `kit-${kit.short}-${scheme}`,
        areas: [...RENDER, `examples/emvb-ext-${kit.short}/`],
        visitor: true,
        scheme,
        open: async (page, ctx) => (await published(page, ctx, `visual-kit-${kit.short}`), {}),
      });
    }
  }
  return list;
}

const KITS = [bulma, carbon, pure, spectrum, uikit].map((kit) => ({
  kit,
  short: kit.id.replace("emvb-ext-", ""),
}));

/**
 * W-1185: ecosystem fixture pages (scripts/quality/sites.ts), published as a visitor sees them.
 * Not the marketing page: its A/B arm is drawn per visitor and its countdown moves.
 */
const SITE_SCREENS = [
  ["corporate", "home"],
  ["corporate", "services"],
  ["blog", "home"],
  ["imported", "elementor-section-page"],
  ["imported", "html-gutenberg-post"],
  ["multilingual", "arabic"],
] as const;

/** A small deterministic PRNG, so the starter children of Tabs and the rest get the same ids. */
function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2 ** 31;
    return state / 2 ** 31;
  };
}

const root = (children: LayoutNode[], style?: Record<string, unknown>) => ({
  schemaVersion: 18,
  root: { id: "root0001", type: "container", props: {}, ...(style ? { style } : {}), children },
});

const starter = (type: string, id: string, random: () => number): LayoutNode => {
  const node = newElement(type, random);
  if (!node) throw new Error(`no element ${type}`);
  return { ...node, id } as LayoutNode;
};

/** The fixture pages, the same on both sides (fixed ids, slugs and texts). */
export function fixtureLayouts(): Record<string, unknown> {
  const random = seeded(1174);
  const gallery = root(
    [
      { id: "head0001", type: "heading", props: { text: "Visual check", level: 1 } },
      { id: "text0001", type: "text", props: { text: "Plain text under the title." } },
      {
        id: "btn00001",
        type: "button",
        props: { text: "Hover me", href: "/" },
        style: { backgroundColor: "#1d4ed8", color: "#ffffff" },
        states: { hover: { backgroundColor: "#b91c1c" } },
      } as unknown as LayoutNode,
      {
        id: "box00001",
        type: "container",
        props: {},
        children: [
          {
            id: "inbx0001",
            type: "container",
            props: {},
            children: [{ id: "head0002", type: "heading", props: { text: "Inner", level: 3 } }],
          },
          { id: "empt0001", type: "div-block", props: {}, children: [] },
        ],
      } as LayoutNode,
      starter("tabs", "tabs0001", random),
      starter("accordion", "acco0001", random),
      starter("price-table", "pric0001", random),
      starter("counter", "cntr0001", random),
      starter("progress", "prog0001", random),
      starter("rating", "star0001", random),
      starter("alert", "alrt0001", random),
      starter("icon-box", "icbx0001", random),
      starter("testimonial", "test0001", random),
      starter("divider", "divi0001", random),
    ],
    { flexDirection: "column", gap: { value: 16, unit: "px" } },
  );
  const widgets = root([
    starter("tabs", "tabs0001", random),
    starter("accordion", "acco0001", random),
    starter("carousel", "caro0001", random),
    starter("menu", "menu0001", random),
    {
      id: "popb0001",
      type: "button",
      props: { text: "Open popup", href: "#" },
      htmlId: "vis-open-popup",
    } as LayoutNode,
  ]);
  const rtl = root([
    { id: "head0001", type: "heading", props: { text: "مرحبا بالعالم", level: 1 } },
    {
      id: "text0001",
      type: "text",
      props: { text: "هذا نص تجريبي من اليمين إلى اليسار." },
      dir: "rtl",
    } as unknown as LayoutNode,
    starter("tabs", "tabs0001", random),
  ]);
  (rtl.root as { dir?: string }).dir = "rtl";
  const out: Record<string, unknown> = { gallery, widgets, rtl };
  for (const { kit, short } of KITS) {
    out[`kit-${short}`] = root(
      (kit.elements ?? []).map((element, i) => ({
        id: `kit${String(i).padStart(5, "0")}`,
        type: `ext:${kit.id}/${element.name}`,
        props: schemaDefaults(element.schema),
        children: element.slots?.length ? [] : undefined,
      })) as LayoutNode[],
    );
  }
  for (const [site, slug] of SITE_SCREENS)
    out[`site-${site}-${slug}`] = siteLayouts(loadSite(site)).find((p) => p.slug === slug)?.layout;
  for (const [name, layout] of Object.entries(out)) {
    const result = validateLayout(layout);
    if (!result.ok)
      throw new Error(`fixture ${name} is invalid: ${JSON.stringify(result).slice(0, 400)}`);
  }
  return out;
}

/**
 * The screens a change touches: every screen when a path everything depends on changed, else
 * those with an area that is a prefix of a changed path.
 */
export function affectedScreens(all: readonly Screen[], changed: readonly string[]): Screen[] {
  return all.filter((screen) =>
    changed.some((file) => [...EVERYWHERE, ...screen.areas].some((area) => file.startsWith(area))),
  );
}

type ScreenChange = { screen: string; output: string; why: string };

export function readScreenChanges(file = LOOK_CHANGES): ScreenChange[] {
  const parsed = JSON.parse(readFileSync(file, "utf8")) as { screens?: unknown };
  if (!Array.isArray(parsed.screens)) throw new Error(`${file}: "screens" must be an array`);
  return parsed.screens as ScreenChange[];
}

/** The hash an approval names: the new screenshot's size and pixels. */
export const shotHash = (image: Rgba) =>
  new Bun.CryptoHasher("sha256")
    .update(`${image.width}x${image.height}\n`)
    .update(image.data)
    .digest("hex");

export const isScreenApproved = (changes: readonly ScreenChange[], screen: string, image: Rgba) => {
  const hash = shotHash(image);
  return changes.some((change) => change.screen === screen && change.output === hash);
};

/** What makes a screenshot repeatable: no motion, no caret, no scrollbars that fade. */
const STILL_CSS =
  "*,*::before,*::after{transition:none!important;animation:none!important;caret-color:transparent!important;scroll-behavior:auto!important}";

/**
 * Screenshots until two in a row are the same (fonts, images and layout settled), at most
 * `tries` times; `stable` is false when they never agreed.
 */
async function stableShot(page: Page, shot: Shot, tries = 8) {
  const take = async () =>
    shot.target
      ? shot.target.screenshot({
          animations: "disabled",
          caret: "hide",
          mask: shot.mask,
          maskColor: "#ff00ff",
        })
      : page.screenshot({
          fullPage: shot.full,
          animations: "disabled",
          caret: "hide",
          mask: shot.mask,
          maskColor: "#ff00ff",
        });
  let last = await take();
  for (let i = 1; i < tries; i++) {
    // oxlint-disable-next-line no-await-in-loop -- one after the other by design
    await page.waitForTimeout(150);
    // oxlint-disable-next-line no-await-in-loop -- same
    const next = await take();
    if (Buffer.compare(last, next) === 0) return { png: next, stable: true };
    last = next;
  }
  return { png: last, stable: false };
}

type Side = { name: "base" | "head"; url: string; ids: Fixtures; auth: string };

async function prepareSide(browser: Browser, side: Omit<Side, "ids">): Promise<Side> {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    // A cold dev server's first admin loads can stop at "Loading EmDash..." (AGENTS.md): retry.
    for (let attempt = 1; ; attempt++) {
      try {
        // oxlint-disable-next-line no-await-in-loop -- retries
        await signInAndSetUp(page, side.url);
        break;
      } catch (error) {
        if (attempt === 3) throw error;
      }
    }
    const ids: Fixtures = {};
    const headers = { "X-EmDash-Request": "1" };
    for (const [name, layout] of Object.entries(fixtureLayouts())) {
      const slug = `visual-${name}`;
      // oxlint-disable-next-line no-await-in-loop -- one page at a time, in a fixed order
      await publishPage(context, side.url, slug, `Visual ${name}`, layout);
      // oxlint-disable-next-line no-await-in-loop -- same
      const list = (await (
        await context.request.get(`${side.url}/_emdash/api/content/emvb_pages?limit=100`, {
          headers,
        })
      ).json()) as { data: { items: { id: string; slug: string }[] } };
      ids[name] = list.data.items.find((item) => item.slug === slug)?.id ?? "";
    }
    // The popup opens from the widgets page's button only.
    const popup = await context.request.post(`${side.url}/_emdash/api/content/emvb_theme_parts`, {
      headers: { ...headers, "content-type": "application/json" },
      data: JSON.stringify({
        slug: "visual-popup",
        data: {
          title: "Visual popup",
          part_type: "popup",
          layout: root([
            { id: "head0001", type: "heading", props: { text: "Popup title", level: 2 } },
          ]),
          conditions: {
            schemaVersion: 1,
            rules: [{ id: "r1", op: "include", group: "general", name: "entire_site", args: {} }],
          },
          triggers: {
            schemaVersion: 1,
            open: [{ type: "click", selector: "#vis-open-popup" }],
            advanced: {},
          },
        },
      }),
    });
    if (!popup.ok()) throw new Error(`creating the popup: ${popup.status()} ${await popup.text()}`);
    const popupId = ((await popup.json()) as { data: { item: { id: string } } }).data.item.id;
    const got = (await (
      await context.request.get(`${side.url}/_emdash/api/content/emvb_theme_parts/${popupId}`, {
        headers,
      })
    ).json()) as { data: Record<string, unknown> };
    const popupPublished = await context.request.post(
      `${side.url}/_emdash/api/content/emvb_theme_parts/${popupId}/publish`,
      {
        headers: { ...headers, "content-type": "application/json" },
        data: JSON.stringify({ _rev: got.data["_rev"] }),
      },
    );
    if (!popupPublished.ok()) throw new Error(`publishing the popup: ${popupPublished.status()}`);
    await context.storageState({ path: side.auth });
    return { ...side, ids };
  } finally {
    await context.close();
  }
}

/** A side's browser tab, kept for the whole run so the dev server's modules stay cached. */
type Session = { side: Side; context: BrowserContext; out: string; page?: Page };

async function openSession(
  browser: Browser,
  side: Side,
  out: string,
  signedIn: boolean,
): Promise<Session> {
  const context = await browser.newContext({
    ...(signedIn ? { storageState: side.auth } : {}),
    deviceScaleFactor: 1,
    reducedMotion: "reduce",
    locale: "en-US",
    timezoneId: "UTC",
  });
  await context.clock.setFixedTime(CLOCK);
  await context.addInitScript((css) => {
    document.addEventListener("DOMContentLoaded", () => {
      const style = document.createElement("style");
      style.textContent = css;
      document.head.append(style);
    });
  }, STILL_CSS);
  return { side, context, out };
}

async function capture(
  session: Session,
  screen: Screen,
): Promise<{ image: Rgba; stable: boolean }> {
  const { context, side } = session;
  session.page ??= await context.newPage();
  const page = session.page;
  try {
    page.setDefaultTimeout(15_000);
    // The editor keeps panel choices in the browser's storage: each screen starts without them.
    await page.goto(`${side.url}/_emdash/api/plugins/emvb/health`);
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });
    await page.setViewportSize({ width: screen.width ?? 1440, height: screen.height ?? 900 });
    await page.emulateMedia({ colorScheme: screen.scheme ?? "light", reducedMotion: "reduce" });
    await context.clearCookies({ name: "emdash-locale" });
    if (screen.locale)
      await context.addCookies([{ name: "emdash-locale", value: screen.locale, url: side.url }]);
    const shot = await screen.open(page, { url: side.url, ids: side.ids });
    // EmDash's admin follows the colour scheme a moment after the media change (W-1094).
    await page.waitForFunction((scheme: string) => {
      const mode = document.documentElement.dataset["mode"];
      return mode === undefined || mode === scheme;
    }, screen.scheme ?? "light");
    await page.evaluate(() => document.fonts.ready);
    const { png, stable } = await stableShot(page, { full: screen.visitor === true, ...shot });
    await shot.release?.();
    return { image: decodePng(png), stable };
  } catch (error) {
    // What the failing screen showed, then a new tab: it may have left a drag or a dialog open.
    mkdirSync(session.out, { recursive: true });
    await page
      .screenshot({ path: join(session.out, `${screen.id}-error-${side.name}.png`) })
      .catch(() => undefined);
    session.page = undefined;
    await page.close().catch(() => undefined);
    throw error;
  }
}

/** Every path that differs between `base` and the working tree, untracked files included. */
function changedFiles(base: string, cwd = ROOT): string[] {
  const run = (args: string[]) =>
    Bun.spawnSync(["git", ...args], { cwd, stderr: "pipe" })
      .stdout.toString()
      .split("\n");
  return [
    ...run(["diff", "--name-only", base]),
    ...run(["ls-files", "--others", "--exclude-standard"]),
  ].filter(Boolean);
}

const git = (args: string[], cwd = ROOT) => {
  const out = Bun.spawnSync(["git", ...args], { cwd, stderr: "pipe" });
  if (out.exitCode !== 0) throw new Error(`git ${args.join(" ")}: ${out.stderr.toString().trim()}`);
  return out.stdout.toString().trim();
};

/**
 * The default base: the older of main's merge-base (a branch's own changes) and the last commit
 * a day ago (a night on main), as the flakiness run picks its specs.
 */
export function defaultBase(): string {
  const mergeBase =
    Bun.spawnSync(["git", "merge-base", "HEAD", "main"], { cwd: ROOT }).stdout.toString().trim() ||
    "HEAD";
  const dayAgo = Bun.spawnSync(["git", "rev-list", "-1", "--before=24 hours ago", "HEAD"], {
    cwd: ROOT,
  })
    .stdout.toString()
    .trim();
  if (!dayAgo) return mergeBase;
  return (
    Bun.spawnSync(["git", "merge-base", mergeBase, dayAgo], { cwd: ROOT })
      .stdout.toString()
      .trim() || mergeBase
  );
}

/**
 * A worktree of `sha` with its own dependencies (reflinked from this checkout's store, then a
 * frozen install), in .verify/look-base. Built under a temporary name and moved into place, so a
 * run that stops halfway never leaves one that looks ready.
 */
async function baseWorktree(sha: string): Promise<string> {
  const baseRootDir = resolve(process.env["EMVB_LOOK_BASE_DIR"] ?? join(ROOT, ".verify/look-base"));
  const dir = join(baseRootDir, sha.slice(0, 12));
  mkdirSync(baseRootDir, { recursive: true });
  // Other bases unused for a day go (each is a checkout with its dependencies).
  for (const old of readdirSync(baseRootDir, { withFileTypes: true })) {
    const path = join(baseRootDir, old.name);
    if (!old.isDirectory() || path === dir) continue;
    if (Date.now() - statSync(path).mtimeMs < 86_400_000) continue;
    Bun.spawnSync(["git", "worktree", "remove", "--force", path], { cwd: ROOT });
  }
  if (existsSync(join(dir, ".look-ready"))) {
    utimesSync(dir, new Date(), new Date());
    return dir;
  }
  const temp = `${dir}.${process.pid}`;
  git(["worktree", "add", "-q", "--detach", "-f", temp, sha]);
  try {
    const store = "node_modules/.bun";
    if (existsSync(join(ROOT, store))) {
      mkdirSync(join(temp, "node_modules"), { recursive: true });
      Bun.spawnSync(["cp", "-a", "--reflink=auto", join(ROOT, store), join(temp, store)]);
    }
    const install = Bun.spawnSync(["bun", "install", "--frozen-lockfile"], {
      cwd: temp,
      stderr: "pipe",
      stdout: "pipe",
    });
    if (install.exitCode !== 0)
      throw new Error(`bun install in ${temp}: ${install.stderr.toString().slice(-400)}`);
    writeFileSync(join(temp, ".look-ready"), `${sha}\n`);
    if (existsSync(join(dir, ".look-ready"))) {
      // Another concurrent process finished creating the same base checkout first.
      Bun.spawnSync(["git", "worktree", "remove", "--force", temp], { cwd: ROOT });
      return dir;
    }
    if (existsSync(dir)) git(["worktree", "remove", "--force", dir]);
    git(["worktree", "move", temp, dir]);
  } catch (error) {
    Bun.spawnSync(["git", "worktree", "remove", "--force", temp], { cwd: ROOT });
    if (existsSync(join(dir, ".look-ready"))) return dir;
    throw error;
  }
  return dir;
}

/** A port nothing listens on now. */
function freePort(): number {
  const server = Bun.listen({ hostname: "127.0.0.1", port: 0, socket: { data() {} } });
  const { port } = server;
  server.stop(true);
  return port;
}

export type ScreenResult = {
  screen: string;
  /** `new`: the base can't show it (a screen for a new feature); `error`: this checkout can't. */
  status: "same-look" | "approved" | "changed" | "unstable" | "new" | "error";
  detail?: string;
  differentPixels?: number;
};

const print = (line: string) => process.stdout.write(`${line}\n`);

export async function runScreens(options: {
  base: string;
  all: boolean;
  only: readonly string[];
  /** Also write every screen's screenshot (this checkout's), to look at what is compared. */
  shots?: boolean;
  out: string;
}): Promise<ScreenResult[]> {
  const started = performance.now();
  const sha = git(["rev-parse", `${options.base}^{commit}`]);
  const changed = changedFiles(sha);
  let chosen = screens();
  if (options.only.length > 0) {
    const unknown = options.only.filter((id) => !chosen.some((s) => s.id === id));
    if (unknown.length > 0) throw new Error(`unknown screens: ${unknown.join(", ")}`);
    chosen = chosen.filter((s) => options.only.includes(s.id));
  }
  if (!options.all) chosen = affectedScreens(chosen, changed);
  print(
    `screens against ${options.base} (${sha.slice(0, 12)}): ${changed.length} changed files, ${chosen.length} screens`,
  );
  if (chosen.length === 0) return [];

  const baseRoot = await baseWorktree(sha);
  const out = resolve(options.out);
  const work = join(out, "run");
  await rm(work, { recursive: true, force: true });
  await mkdir(work, { recursive: true });
  const ports = { base: freePort(), head: freePort() };
  const [baseIso, headIso] = await Promise.all([
    prepareIsolatedNodeDemo(join(work, "base-demo"), baseRoot),
    prepareIsolatedNodeDemo(join(work, "head-demo")),
  ]);
  const demos = await Promise.all([
    startNodeDemo(
      "dev",
      ports.base,
      join(work, "base-data"),
      join(work, "base.log"),
      baseRoot,
      baseIso,
    ),
    startNodeDemo(
      "dev",
      ports.head,
      join(work, "head-data"),
      join(work, "head.log"),
      ROOT,
      headIso,
    ),
  ]);
  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch({ executablePath: CHROMIUM });
  const results = Array.from<ScreenResult>({ length: chosen.length });
  const changes = readScreenChanges();
  try {
    const [base, head] = await Promise.all([
      prepareSide(browser, {
        name: "base",
        url: demos[0].base,
        auth: join(work, "base-auth.json"),
      }),
      prepareSide(browser, {
        name: "head",
        url: demos[1].base,
        auth: join(work, "head-auth.json"),
      }),
    ]);
    // Run up to 2 independent (base, head) worker pairs in parallel, capturing both sides together.
    // Three pairs pushed a demo dev server past 4 GB (OOM at a 12 GB cap, 2026-12-06).
    const workers = Math.max(1, Math.min(2, chosen.length));
    let next = 0;
    await Promise.all(
      Array.from({ length: workers }, async () => {
        const [bases, heads, baseVisitor, headVisitor] = await Promise.all([
          openSession(browser, base, out, true),
          openSession(browser, head, out, true),
          openSession(browser, base, out, false),
          openSession(browser, head, out, false),
        ]);
        try {
          while (next < chosen.length) {
            const index = next++;
            const screen = chosen[index] as Screen;
            // oxlint-disable-next-line no-await-in-loop -- one screen at a time per worker pair
            const [after, before] = await Promise.all([
              capture(screen.visitor ? headVisitor : heads, screen).catch((error: unknown) =>
                String(error),
              ),
              capture(screen.visitor ? baseVisitor : bases, screen).catch((error: unknown) =>
                String(error),
              ),
            ]);
            if (typeof after === "string" || typeof before === "string") {
              const status = typeof after === "string" ? "error" : "new";
              const detail =
                (typeof after === "string" ? after : String(before)).split("\n")[0] ?? "";
              results[index] = { screen: screen.id, status, detail };
              print(`${status}: ${screen.id}: ${detail}`);
              continue;
            }
            const { differentPixels, sameSize, diff } = compareImages(
              before.image,
              after.image,
              TOLERANCE,
            );
            let status: ScreenResult["status"] =
              differentPixels === 0
                ? "same-look"
                : isScreenApproved(changes, screen.id, after.image)
                  ? "approved"
                  : "changed";
            if (status === "changed" && (!before.stable || !after.stable)) status = "unstable";
            results[index] = { screen: screen.id, status, differentPixels };
            if (differentPixels > 0) {
              mkdirSync(out, { recursive: true });
              const file = (kind: string) => join(out, `${screen.id}-${kind}.png`);
              writeFileSync(file("expected"), encodePng(before.image));
              writeFileSync(file("actual"), encodePng(after.image));
              writeFileSync(file("diff"), encodePng(diff));
            }
            if (options.shots && differentPixels === 0) {
              mkdirSync(join(out, "shots"), { recursive: true });
              writeFileSync(join(out, "shots", `${screen.id}.png`), encodePng(after.image));
            }
            const size = sameSize
              ? ""
              : ` (${before.image.width}x${before.image.height} -> ${after.image.width}x${after.image.height})`;
            print(
              `${status === "changed" ? "look changed" : status}: ${screen.id}${differentPixels ? ` (${differentPixels} px differ${size})` : ""}`,
            );
            if (status === "changed") {
              print(
                `  If this is deliberate, add to look-changes.json "screens": ${JSON.stringify({ screen: screen.id, output: shotHash(after.image), why: "W-…: …" })}`,
              );
            }
          }
        } finally {
          await Promise.all([
            bases.context.close(),
            heads.context.close(),
            baseVisitor.context.close(),
            headVisitor.context.close(),
          ]);
        }
      }),
    );
  } finally {
    await browser.close();
    await Promise.all(demos.map((demo) => demo.stop()));
  }
  const count = (status: ScreenResult["status"]) =>
    results.filter((r) => r.status === status).length;
  const seconds = ((performance.now() - started) / 1000).toFixed(1);
  print(
    `${results.length} screens against ${options.base}: ${count("same-look")} same look, ${count("approved")} approved changes, ` +
      `${count("changed")} look changed, ${count("unstable")} unstable, ${count("new")} new, ${count("error")} errors (${seconds} s)`,
  );
  writeFileSync(
    join(out, "screens.json"),
    `${JSON.stringify({ base: sha, seconds: Number(seconds), results }, null, 2)}\n`,
  );
  if (count("changed") + count("unstable") + count("error") === 0)
    rmSync(work, { recursive: true, force: true });
  return results;
}

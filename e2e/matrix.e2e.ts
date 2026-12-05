import { expect, test, type Page } from "@playwright/test";
import { matrixRows, type Row } from "../scripts/quality/pairwise.ts";
import { createPage, getPage, publishPage, setUpEmvbOnce } from "./support/api.ts";
import { canvas, emulateAdminColorScheme, openEditor, overlay } from "./support/helpers.ts";
import { ROLES, setDevRole } from "./support/roles.ts";

// W-1173: one representative smoke per pairwise row (scripts/quality/pairwise.ts) whose engine and
// runtime are this project's: the editor as the row's role, in its admin language and light or
// dark mode, then the published page as a visitor at its viewport and colour scheme. The EmDash
// version is the demo's: the stock smoke (scripts/stock-smoke/sites.ts) takes the rows' versions.
// The weekly `matrix` verify job runs it in all three engines (playwright.browsers.config.ts).

setUpEmvbOnce();

const VIEWPORTS = {
  phone: { width: 390, height: 844 },
  tablet: { width: 820, height: 1180 },
  laptop: { width: 1366, height: 768 },
  desktop: { width: 1920, height: 1080 },
} as const;
type Viewport = keyof typeof VIEWPORTS;

const HEADINGS = { en: "Matrix row", fr: "Ligne de la matrice", rtl: "صف المصفوفة" } as const;
const LINK = "Matrix link";

/** The project's runtime and engine; touch-phone projects (`node-webkit-iphone`) run no rows. */
function projectOf(name: string, browserName: string) {
  const match = /^(node|cloudflare)(?:-(chromium|firefox|webkit))?$/.exec(name);
  return match ? { runtime: match[1] ?? "", engine: browserName } : null;
}

const extensionOf = (row: Row) =>
  row["kit"] !== "none"
    ? { type: `ext:emvb-ext-${row["kit"]}/link-button`, props: { text: LINK, href: "/" } }
    : row["extension"] === "on"
      ? { type: "ext:emvb-ext-hello/greeting", props: { text: LINK } }
      : null;

function layoutOf(row: Row, n: number, title: string) {
  const ext = extensionOf(row);
  const arm = (a: "a" | "b") => ({
    id: `arm${a}0001`,
    type: "heading",
    props: { text: `Arm ${a.toUpperCase()}`, level: 2 },
    variant: { test: `matrix${n}`, arm: a },
  });
  return {
    schemaVersion: 18,
    root: {
      id: "root0001",
      type: "container",
      props: {},
      ...(row["language"] === "rtl" ? { dir: "rtl" } : {}),
      children: [
        { id: "head0001", type: "heading", props: { text: title, level: 1 } },
        { id: "thme0001", type: "theme-toggle", props: {} },
        ...(ext ? [{ id: "extn0001", ...ext }] : []),
        ...(row["personalization"] === "on" ? [arm("a"), arm("b")] : []),
      ],
    },
  };
}

/** What a visitor gets: page errors, failed responses, horizontal overflow. */
function watch(page: Page) {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(`page error: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") problems.push(`console error: ${m.text()}`);
  });
  page.on("response", (r) => {
    if (r.status() >= 500) problems.push(`HTTP ${r.status()} ${r.url()}`);
  });
  return problems;
}

const rows = matrixRows();
for (const [index, row] of rows.entries()) {
  const n = index + 1;
  const label = Object.entries(row)
    .map(([k, v]) => `${k}=${v}`)
    .join(" ");
  test(`W-1173 row ${n}: ${label}`, async ({ browser, page, request, baseURL }, info) => {
    const project = projectOf(info.project.name, info.project.use.browserName ?? "chromium");
    test.skip(
      !project || project.engine !== row["engine"] || project.runtime !== row["runtime"],
      "another engine or runtime's row",
    );
    if (!baseURL || !project) throw new Error("no base URL");
    const platform = project.runtime;
    const viewport = row["viewport"] as Viewport;
    const theme = row["theme"] as "light" | "dark";
    const language = row["language"] as keyof typeof HEADINGS;
    const title = `${HEADINGS[language]} ${n}`;
    const slug = `matrix-${n}-${Date.now().toString(36)}`;
    const id = await createPage(request, title, layoutOf(row, n, title), slug);

    if (row["role"] === "editor") setDevRole(platform, ROLES.editor);
    try {
      // The editor: the row's admin language and mode; a duplicate saved as the row's role. The
      // editor is a desktop tool, so phone and tablet rows edit at the laptop size.
      await page.setViewportSize(VIEWPORTS[viewport === "desktop" ? "desktop" : "laptop"]);
      await page
        .context()
        .addCookies([
          { name: "emdash-locale", value: language === "fr" ? "fr" : "en", url: baseURL },
        ]);
      await openEditor(page, id, title);
      await expect(page.locator("html")).toHaveAttribute("lang", language === "fr" ? "fr" : "en");
      await emulateAdminColorScheme(page, theme);
      const frame = canvas(page);
      await expect(frame.locator("html")).toHaveAttribute("data-emvb-theme", theme);
      const heading = frame.getByRole("heading", { name: title });
      expect(await heading.evaluate((el) => getComputedStyle(el).direction)).toBe(
        language === "rtl" ? "rtl" : "ltr",
      );
      if (extensionOf(row)) await expect(frame.getByText(LINK)).toBeVisible();
      await heading.click();
      await expect(overlay(page).locator('[data-emvb-selected="head0001"]')).toBeVisible();
      await page.keyboard.press("ControlOrMeta+d");
      await expect(frame.getByRole("heading", { name: title })).toHaveCount(2);
      // Ctrl+S: the Save draft button's name is in the admin's language.
      await page.keyboard.press("ControlOrMeta+s");
      await expect(overlay(page).locator('[data-emvb-save="saved"]')).toBeVisible();
      await expect(overlay(page).locator(".emvb-unsaved-dot")).toHaveCount(0);
      const stored = (await getPage(request, id)).data["layout"] as {
        root: { children: unknown[] };
      };
      expect(stored.root.children).toHaveLength(layoutOf(row, n, title).root.children.length + 1);
      // Published as the row's role.
      await publishPage(request, id);
    } finally {
      if (row["role"] === "editor") setDevRole(platform, ROLES.admin);
    }

    // The published page as a visitor: the row's viewport and colour scheme, no sign-in.
    const visitor = await browser.newContext({
      baseURL,
      viewport: VIEWPORTS[viewport],
      colorScheme: theme,
    });
    try {
      const view = await visitor.newPage();
      const problems = watch(view);
      expect((await view.goto(`/${slug}`))?.status()).toBe(200);
      const published = view.getByRole("heading", { name: title, level: 1 });
      await expect(published).toHaveCount(2);
      expect(await published.first().evaluate((el) => getComputedStyle(el).direction)).toBe(
        language === "rtl" ? "rtl" : "ltr",
      );
      await expect(view.getByRole("button", { name: "Dark mode" })).toHaveAttribute(
        "aria-pressed",
        String(theme === "dark"),
      );
      const ext = extensionOf(row);
      if (ext) await expect(view.locator(`[data-emvb-ext="${ext.type}"]`)).toContainText(LINK);
      else await expect(view.locator("[data-emvb-ext]")).toHaveCount(0);
      if (row["personalization"] === "on")
        await expect(view.getByRole("heading", { name: /^Arm [AB]$/ })).toHaveCount(1);
      const overflow = await view.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, "horizontal overflow in px").toBeLessThanOrEqual(0);
      expect(problems).toEqual([]);
    } finally {
      await visitor.close();
    }
  });
}

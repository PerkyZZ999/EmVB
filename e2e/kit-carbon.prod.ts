import { AxeBuilder } from "@axe-core/playwright";
import { expect, request as requestFactory, test, type APIRequestContext } from "@playwright/test";
import { createPage, ensureEmvbSetup, publishPage } from "./support/api.ts";
import { unique } from "./support/helpers.ts";

// W-1102: the Carbon kit's 1.5 starter elements on a built site (Node server and Cloudflare
// Worker): native cds-- classes, Carbon's look, keyboard focus, axe, and the kit's CSS only on
// pages that use it.

let author: APIRequestContext;

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser, baseURL }) => {
  const { auth } = test.info().project.metadata as { auth: string };
  const context = await browser.newContext({ baseURL, storageState: auth });
  await ensureEmvbSetup(await context.newPage());
  await context.close();
  author = await requestFactory.newContext({ baseURL, storageState: auth });
});

test.afterAll(async () => {
  await author.dispose();
});

const KIT = "ext:emvb-ext-carbon";
const layoutWith = (children: unknown[]) => ({
  schemaVersion: 18,
  root: { id: "root0001", type: "container", props: {}, children },
});
const publish = async (title: string, children: unknown[]) => {
  const slug = `kit-carbon-${unique()}`;
  await publishPage(author, await createPage(author, title, layoutWith(children), slug));
  return `/${slug}`;
};

test("W-1102: Carbon starter elements render with native classes, focus and no axe findings", async ({
  page,
}) => {
  const url = await publish("Carbon kit", [
    { id: "head0001", type: "heading", props: { text: "Carbon kit", level: 1 } },
    { id: "link0001", type: "link", props: { text: "Previous link", href: "/" } },
    {
      id: "btn00001",
      type: `${KIT}/link-button`,
      props: { text: "Primary action", href: "/guide", variant: "primary" },
    },
    {
      id: "btn00002",
      type: `${KIT}/link-button`,
      props: { text: "Delete draft", href: "/delete", variant: "danger" },
    },
    { id: "tag00001", type: `${KIT}/tag`, props: { label: "Beta", type: "blue" } },
    {
      id: "tile0001",
      type: `${KIT}/tile`,
      props: { heading: "Plan details", level: "3" },
      children: [{ id: "text0001", type: "text", props: { text: "Author copy in the tile" } }],
    },
    {
      id: "note0001",
      type: `${KIT}/inline-notification`,
      props: { kind: "error", title: "Save failed", subtitle: "Try again later." },
    },
    {
      id: "note0002",
      type: `${KIT}/inline-notification`,
      props: { kind: "success", title: "Saved", subtitle: "" },
    },
  ]);

  const response = await page.goto(url);
  const html = (await response?.text()) ?? "";
  expect(html.split("/* emvb-ext-carbon */").length - 1).toBe(1);

  const primary = page.getByRole("link", { name: "Primary action" });
  await expect(primary).toHaveClass(/\bcds--btn cds--emvb-link cds--btn--primary\b/);
  await expect(primary).toHaveCSS("background-color", "rgb(15, 98, 254)");
  const danger = page.getByRole("link", { name: "Delete draft" });
  await expect(danger).toHaveClass(/\bcds--btn--danger\b/);
  await expect(danger).toHaveCSS("background-color", "rgb(218, 30, 40)");

  await page.getByRole("link", { name: "Previous link" }).focus();
  await page.keyboard.press("Tab");
  await expect(primary).toBeFocused();
  await expect(primary).toHaveCSS("outline-style", "solid");
  await expect(primary).toHaveCSS("outline-width", "2px");
  await page.keyboard.press("Tab");
  await expect(danger).toBeFocused();
  await expect(danger).toHaveCSS("outline-style", "solid");

  const tag = page.locator(".cds--tag.cds--tag--blue");
  await expect(tag.locator(".cds--tag__label")).toHaveText("Beta");
  await expect(tag).toHaveCSS("background-color", "rgb(208, 226, 255)");

  const tile = page.locator(".cds--tile");
  await expect(tile.getByRole("heading", { name: "Plan details", level: 3 })).toBeVisible();
  await expect(tile.getByText("Author copy in the tile")).toBeVisible();
  await expect(tile).toHaveCSS("background-color", "rgb(244, 244, 244)");

  const error = page.getByRole("alert");
  await expect(error).toHaveClass(/\bcds--inline-notification--error\b/);
  await expect(error).toContainText("Save failed");
  await expect(error.locator(".cds--inline-notification__subtitle")).toHaveText("Try again later.");
  await expect(error).toHaveCSS("border-left-color", "rgb(250, 77, 86)");
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toHaveClass(
    /\bcds--inline-notification--success\b/,
  );

  const result = await new AxeBuilder({ page }).analyze();
  expect(
    result.violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
  ).toEqual([]);
});

test("W-1143: Carbon catalog elements render with native markup, work by keyboard and pass axe", async ({
  page,
}) => {
  const url = await publish("Carbon catalog", [
    { id: "head0001", type: "heading", props: { text: "Carbon catalog", level: 1 } },
    {
      id: "crumb001",
      type: `${KIT}/breadcrumb-trail`,
      props: { items: "Home | /\nGuides | /guides\nThis page", label: "Breadcrumb" },
    },
    {
      id: "acc00001",
      type: `${KIT}/accordion-group`,
      props: { align: "end" },
      children: [
        {
          id: "pan00001",
          type: `${KIT}/accordion-panel`,
          props: { title: "Shipping", open: true },
          children: [{ id: "text0001", type: "text", props: { text: "Ships in two days" } }],
        },
        {
          id: "pan00002",
          type: `${KIT}/accordion-panel`,
          props: { title: "Returns", open: false },
          children: [{ id: "text0002", type: "text", props: { text: "Thirty day returns" } }],
        },
      ],
    },
    {
      id: "link0001",
      type: `${KIT}/text-link`,
      props: { text: "Read the docs", href: "/docs", size: "md", inline: false },
    },
    {
      id: "prog0001",
      type: `${KIT}/progress-bar`,
      props: { label: "Upload", value: 40, helper: "Two of five files", size: "big" },
    },
    {
      id: "list0001",
      type: `${KIT}/structured-list`,
      props: { rows: "Plan | Storage\nLite | 5 GB\nPlus | 50 GB", condensed: false },
    },
    {
      id: "tabl0001",
      type: `${KIT}/kit-data-table`,
      props: {
        title: "Servers",
        level: "2",
        description: "Load balancers by region",
        rows: "Name | Status\nalpha | Active\nbeta | Disabled",
        size: "lg",
        zebra: true,
      },
    },
    {
      id: "code0001",
      type: `${KIT}/code-snippet`,
      props: { code: "npm i @perkyzz/emvb-kit-carbon", kind: "single", label: "Install command" },
    },
  ]);

  const response = await page.goto(url);
  const html = (await response?.text()) ?? "";
  expect(html.split("/* emvb-ext-carbon */").length - 1).toBe(1);

  const trail = page.getByRole("navigation", { name: "Breadcrumb" });
  await expect(trail.getByRole("link", { name: "Guides" })).toHaveClass(/\bcds--link\b/);
  await expect(trail.locator('[aria-current="page"]')).toHaveText("This page");
  await expect(trail.locator('[aria-current="page"]')).toHaveCSS("color", "rgb(22, 22, 22)");

  // Accordion: native details, opened and closed with the keyboard, Carbon's look.
  const shipping = page.locator("details", { hasText: "Shipping" });
  const returns = page.locator("details", { hasText: "Returns" });
  await expect(shipping.getByText("Ships in two days")).toBeVisible();
  await expect(returns.getByText("Thirty day returns")).toBeHidden();
  await trail.getByRole("link", { name: "Guides" }).focus();
  await page.keyboard.press("Tab");
  await expect(shipping.locator("summary")).toBeFocused();
  await page.keyboard.press("Tab");
  const returnsHeading = returns.locator("summary");
  await expect(returnsHeading).toBeFocused();
  await expect(returnsHeading).toHaveCSS("outline-style", "solid");
  await expect(returnsHeading).toHaveCSS("outline-width", "2px");
  await page.keyboard.press("Enter");
  await expect(returns).toHaveAttribute("open", "");
  await expect(returns.getByText("Thirty day returns")).toBeVisible();
  await expect(returns).toHaveCSS("border-top-color", "rgb(224, 224, 224)");

  await expect(page.getByRole("link", { name: "Read the docs" })).toHaveCSS(
    "color",
    "rgb(15, 98, 254)",
  );

  const progress = page.getByRole("progressbar", { name: "Upload" });
  await expect(progress).toHaveAttribute("aria-valuenow", "40");
  await expect(page.getByText("40%")).toBeVisible();
  await expect(progress.locator(".cds--progress-bar__bar")).toHaveCSS(
    "transform",
    "matrix(0.4, 0, 0, 1, 0, 0)",
  );

  const list = page.locator(".cds--structured-list");
  await expect(list.getByRole("columnheader", { name: "Storage" })).toBeVisible();
  await expect(list.getByRole("cell", { name: "50 GB" })).toBeVisible();

  await expect(page.getByRole("heading", { name: "Servers", level: 2 })).toHaveClass(
    /\bcds--data-table-header__title\b/,
  );
  const table = page.getByRole("region", { name: "Servers" }).getByRole("table");
  await expect(table.getByRole("columnheader", { name: "Status" })).toHaveCSS(
    "background-color",
    "rgb(224, 224, 224)",
  );
  await expect(table.getByRole("cell", { name: "Disabled" })).toBeVisible();

  const snippet = page.getByRole("region", { name: "Install command" });
  await expect(snippet).toHaveText("npm i @perkyzz/emvb-kit-carbon");
  await expect(snippet.locator("code")).toHaveCSS("font-family", /IBM Plex Mono/);
  await expect(page.locator(".cds--snippet")).toHaveCSS("background-color", "rgb(244, 244, 244)");

  const result = await new AxeBuilder({ page }).analyze();
  expect(
    result.violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
  ).toEqual([]);
});

test("W-1102: a built page without Carbon elements gets none of the kit's CSS", async ({
  request,
}) => {
  const url = await publish("No Carbon", [
    { id: "head0001", type: "heading", props: { text: "No Carbon", level: 1 } },
  ]);
  const response = await request.get(url);
  expect(response.status()).toBe(200);
  const html = await response.text();
  expect(html).not.toContain("/* emvb-ext-carbon */");
  expect(html).not.toContain("cds--");
});

test("W-1156: on a dark page the Carbon elements switch to Carbon's Gray 100 theme and keep contrast", async ({
  page,
}) => {
  const slug = `kit-carbon-dark-${unique()}`;
  const children = [
    {
      id: "crumb001",
      type: `${KIT}/breadcrumb-trail`,
      props: { items: "Home | /\nGuides | /guides\nThis page", label: "Breadcrumb" },
    },
    {
      id: "btn00001",
      type: `${KIT}/link-button`,
      props: { text: "Primary action", href: "/guide", variant: "primary" },
    },
    { id: "tag00001", type: `${KIT}/tag`, props: { label: "Beta", type: "blue" } },
    {
      id: "tile0001",
      type: `${KIT}/tile`,
      props: { heading: "Plan details", level: "2" },
      children: [{ id: "text0001", type: "text", props: { text: "Author copy in the tile" } }],
    },
    {
      id: "note0001",
      type: `${KIT}/inline-notification`,
      props: { kind: "error", title: "Save failed", subtitle: "Try again later." },
    },
    {
      id: "acc00001",
      type: `${KIT}/accordion-group`,
      props: { align: "end" },
      children: [
        {
          id: "pan00001",
          type: `${KIT}/accordion-panel`,
          props: { title: "Shipping", open: true },
          children: [{ id: "text0002", type: "text", props: { text: "Ships in two days" } }],
        },
      ],
    },
    {
      id: "link0001",
      type: `${KIT}/text-link`,
      props: { text: "Read the docs", href: "/docs", size: "md", inline: false },
    },
    {
      id: "prog0001",
      type: `${KIT}/progress-bar`,
      props: { label: "Upload", value: 40, helper: "Two of five files", size: "big" },
    },
    {
      id: "list0001",
      type: `${KIT}/structured-list`,
      props: { rows: "Plan | Storage\nLite | 5 GB\nPlus | 50 GB", condensed: false },
    },
    {
      id: "tabl0001",
      type: `${KIT}/kit-data-table`,
      props: {
        title: "Servers",
        level: "2",
        description: "Load balancers by region",
        rows: "Name | Status\nalpha | Active\nbeta | Disabled",
        size: "lg",
        zebra: true,
      },
    },
    {
      id: "code0001",
      type: `${KIT}/code-snippet`,
      props: { code: "npm i @perkyzz/emvb-kit-carbon", kind: "single", label: "Install command" },
    },
  ];
  // A dark host page: the root paints Carbon's Gray 100 background.
  const layout = {
    schemaVersion: 18,
    root: {
      id: "root0001",
      type: "container",
      props: {},
      style: { backgroundColor: "#161616" },
      children,
    },
  };
  await publishPage(author, await createPage(author, "Carbon dark", layout, slug));

  const current = page
    .getByRole("navigation", { name: "Breadcrumb" })
    .locator('[aria-current="page"]');
  const currentColor = () => current.evaluate((el) => getComputedStyle(el).color);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto(`/${slug}`);
  const axe = await new AxeBuilder({ page }).include(".emvb-ext--emvb-ext-carbon").analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual(
    [],
  );
  // Gray 100's primary text, not the White theme's near-black.
  await expect.poll(currentColor).toBe("rgb(244, 244, 244)");

  // A Theme toggle's light choice beats the system's dark, as it does for Site styles colours.
  await page.evaluate(() => document.documentElement.setAttribute("data-emvb-theme", "light"));
  await expect.poll(currentColor).toBe("rgb(22, 22, 22)");
  // And its dark choice applies without the system's.
  await page.emulateMedia({ colorScheme: "light" });
  await page.evaluate(() => document.documentElement.setAttribute("data-emvb-theme", "dark"));
  await expect.poll(currentColor).toBe("rgb(244, 244, 244)");
});

import { AxeBuilder } from "@axe-core/playwright";
import { expect, request as requestFactory, test, type APIRequestContext } from "@playwright/test";
import { createPage, ensureEmvbSetup, publishPage } from "./support/api.ts";
import { unique } from "./support/helpers.ts";

// W-1104: the Pure.css starter set (Table, Horizontal Menu, Grid) on production builds: native
// classes, the kit's stylesheet only where it is used, visible keyboard focus and no axe findings.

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

const T = (name: string) => `ext:emvb-ext-pure/${name}`;
const layoutWith = (children: unknown[]) => ({
  schemaVersion: 18,
  root: { id: "root0001", type: "container", props: {}, children },
});
const fontSize = (el: Element) => parseFloat(getComputedStyle(el).fontSize);
const publish = async (title: string, children: unknown[]) => {
  const slug = `kit-pure-${unique()}`;
  await publishPage(author, await createPage(author, title, layoutWith(children), slug));
  return slug;
};

test("W-1104: Pure table, menu and grid render with native classes, focus and no axe findings", async ({
  page,
}) => {
  const slug = await publish("Pure starter set", [
    { id: "head0001", type: "heading", props: { text: "Pure starter set", level: 1 } },
    {
      id: "menu0001",
      type: T("horizontal-menu"),
      props: { label: "Main", items: "Home | /\nGuide | /guide\nContact | /contact", current: 2 },
    },
    {
      id: "tabl0001",
      type: T("table"),
      props: {
        caption: "Plans",
        rows: "Plan | Price\nStarter | Free\nTeam | $8\nScale | $20",
        variant: "striped",
      },
    },
    {
      id: "grid0001",
      type: T("grid-row"),
      props: {},
      children: [
        {
          id: "unit0001",
          type: T("grid-unit"),
          props: { width: "1-3" },
          children: [{ id: "text0001", type: "text", props: { text: "Left copy" } }],
        },
        {
          id: "unit0002",
          type: T("grid-unit"),
          props: { width: "2-3" },
          children: [{ id: "text0002", type: "text", props: { text: "Right copy" } }],
        },
      ],
    },
  ]);

  const response = await page.goto(`/${slug}`);
  const html = (await response?.text()) ?? "";
  expect(html.split("/* emvb-ext-pure */").length - 1).toBe(1);

  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav).toHaveClass("pure-menu pure-menu-horizontal");
  const current = nav.getByRole("link", { name: "Guide" });
  await expect(current).toHaveAttribute("aria-current", "page");
  await expect(nav.locator("[aria-current]")).toHaveCount(1);
  await expect(current).toHaveCSS("color", "rgb(0, 0, 0)");
  // Pure's horizontal menu puts its items on one line.
  const boxes = await nav
    .getByRole("link")
    .evaluateAll((links) => links.map((a) => Math.round(a.getBoundingClientRect().top)));
  expect(new Set(boxes).size).toBe(1);
  await nav.getByRole("link", { name: "Home" }).focus();
  await page.keyboard.press("Tab");
  await expect(current).toBeFocused();
  await expect(current).toHaveCSS("outline-style", "solid");
  await expect(current).toHaveCSS("outline-width", "2px");

  const table = page.getByRole("table", { name: "Plans" });
  await expect(table).toHaveClass("pure-table pure-table-striped");
  await expect(table.getByRole("columnheader", { name: "Price" })).toHaveAttribute("scope", "col");
  await expect(table.locator("tbody td").first()).toHaveCSS(
    "background-color",
    "rgb(242, 242, 242)",
  );
  await expect(table.locator("tbody tr").nth(1).locator("td").first()).toHaveCSS(
    "background-color",
    "rgba(0, 0, 0, 0)",
  );

  const row = page.locator(".pure-g");
  await expect(row).toHaveCSS("display", "flex");
  const width = (selector: string) =>
    page.locator(selector).evaluate((el) => el.getBoundingClientRect().width);
  const full = await width(".pure-g");
  expect(Math.abs((await width(".pure-u-1-3")) - full / 3)).toBeLessThan(2);
  expect(Math.abs((await width(".pure-u-2-3")) - (full * 2) / 3)).toBeLessThan(2);
  await expect(page.locator(".pure-u-1-3")).toContainText("Left copy");

  const axe = await new AxeBuilder({ page }).include(".emvb-root").analyze();
  expect(
    axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
  ).toEqual([]);
});

test("W-1145: Pure menus, button variants, responsive units and image grid on a built site", async ({
  page,
}) => {
  const slug = await publish("Pure catalog", [
    { id: "head0001", type: "heading", props: { text: "Pure catalog", level: 1 } },
    {
      id: "drop0001",
      type: T("dropdown-menu"),
      props: {
        label: "Shop",
        items: "Home | /\nProducts\n- Widgets | /widgets\n- Gadgets | /gadgets\nContact | /contact",
        current: 0,
      },
    },
    {
      id: "vert0001",
      type: T("vertical-menu"),
      props: { label: "Docs", items: "Start | /start\nGuide | /guide", current: 1 },
    },
    {
      id: "butn0001",
      type: T("link-button"),
      props: { text: "Active", href: "/a", variant: "active", size: "large" },
    },
    {
      id: "butn0002",
      type: T("link-button"),
      props: { text: "Unavailable", href: "/b", variant: "disabled" },
    },
    {
      id: "grid0001",
      type: T("grid-row"),
      props: {},
      children: [
        {
          id: "unit0001",
          type: T("grid-unit"),
          props: { width: "1", md: "1-2" },
          children: [{ id: "text0001", type: "text", props: { text: "Responsive copy" } }],
        },
      ],
    },
    {
      id: "imgs0001",
      type: T("image-grid"),
      props: { images: "/favicon.svg | Logo one\n/favicon.svg | Logo two", width: "1", md: "1-2" },
    },
  ]);
  await page.setViewportSize({ width: 1000, height: 900 });
  await page.goto(`/${slug}`);

  // The dropdown opens from the keyboard with no script, and its links take focus.
  const shop = page.getByRole("navigation", { name: "Shop" });
  const widgets = shop.getByRole("link", { name: "Widgets" });
  await expect(widgets).toBeHidden();
  await shop.getByRole("link", { name: "Home" }).focus();
  await page.keyboard.press("Tab");
  const products = shop.locator("summary", { hasText: "Products" });
  await expect(products).toBeFocused();
  await expect(products).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Enter");
  await expect(widgets).toBeVisible();
  await expect(shop.locator(".pure-menu-children")).toHaveCSS(
    "background-color",
    "rgb(255, 255, 255)",
  );
  await page.keyboard.press("Tab");
  await expect(widgets).toBeFocused();

  const docs = page.getByRole("navigation", { name: "Docs" });
  await expect(docs).toHaveClass("pure-menu");
  const tops = await docs
    .getByRole("link")
    .evaluateAll((links) => links.map((a) => Math.round(a.getBoundingClientRect().top)));
  expect(new Set(tops).size).toBe(2);

  const active = page.getByRole("link", { name: "Active" });
  await expect(active).toHaveClass(/pure-button-active pure-button-large/);
  const disabled = page.getByRole("link", { name: "Unavailable" });
  expect(
    Math.abs((await active.evaluate(fontSize)) - (await disabled.evaluate(fontSize)) * 1.1),
  ).toBeLessThan(0.1);
  await expect(disabled).toHaveAttribute("aria-disabled", "true");
  await expect(disabled).not.toHaveAttribute("href");
  await expect(disabled).toHaveCSS("pointer-events", "none");

  // At 1000px (md and up) the unit and each image take half the row; under 768px, all of it.
  const ratio = (selector: string) =>
    page
      .locator(selector)
      .first()
      .evaluate((el) => {
        const row = el.closest(".pure-g")?.getBoundingClientRect().width ?? 0;
        return Math.round((el.getBoundingClientRect().width / row) * 100);
      });
  expect(await ratio("[data-emvb-ext] > .pure-u-md-1-2")).toBe(50);
  expect(await ratio(".pure-g > .pure-u-md-1-2")).toBe(50);
  await expect(page.getByRole("img", { name: "Logo two" })).toHaveClass("pure-img");
  await page.setViewportSize({ width: 600, height: 900 });
  expect(await ratio("[data-emvb-ext] > .pure-u-md-1-2")).toBe(100);
  expect(await ratio(".pure-g > .pure-u-md-1-2")).toBe(100);

  const axe = await new AxeBuilder({ page }).include(".emvb-root").analyze();
  expect(
    axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
  ).toEqual([]);
});

test("W-1104: a built page without Pure elements gets none of Pure's CSS", async ({ request }) => {
  const slug = await publish("No Pure", [
    { id: "head0001", type: "heading", props: { text: "No Pure", level: 1 } },
  ]);
  const html = await (await request.get(`/${slug}`)).text();
  expect(html).not.toContain("/* emvb-ext-pure */");
  expect(html).not.toContain(".pure-");
});

test("W-1156: on a dark page Pure's menu and table text switches to light shades and keeps contrast", async ({
  page,
}) => {
  const slug = `kit-pure-dark-${unique()}`;
  const children = [
    {
      id: "menu0001",
      type: T("horizontal-menu"),
      props: { label: "Main", items: "Home | /\nGuide | /guide\nContact | /contact", current: 2 },
    },
    {
      id: "drop0001",
      type: T("dropdown-menu"),
      props: {
        label: "Shop",
        items: "Home | /\nProducts\n- Widgets | /widgets\n- Gadgets | /gadgets\nContact | /contact",
        current: 0,
      },
    },
    {
      id: "vert0001",
      type: T("vertical-menu"),
      props: { label: "Docs", items: "Start | /start\nGuide | /guide", current: 1 },
    },
    {
      id: "tabl0001",
      type: T("table"),
      props: {
        caption: "Plans",
        rows: "Plan | Price\nStarter | Free\nTeam | $8\nScale | $20",
        variant: "striped",
      },
    },
    {
      id: "butn0001",
      type: T("link-button"),
      props: { text: "Read more", href: "/a", variant: "primary", size: "default" },
    },
  ];
  // A dark host page.
  const layout = {
    schemaVersion: 18,
    root: {
      id: "root0001",
      type: "container",
      props: {},
      style: { backgroundColor: "#1d1d1d" },
      children,
    },
  };
  await publishPage(author, await createPage(author, "Pure dark", layout, slug));

  const link = page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Home" });
  const linkColor = () => link.evaluate((el) => getComputedStyle(el).color);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto(`/${slug}`);
  // Open the dropdown so its list is checked too.
  await page.locator("summary", { hasText: "Products" }).click();
  const axe = await new AxeBuilder({ page }).include(".emvb-ext--emvb-ext-pure").analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual(
    [],
  );
  await expect.poll(linkColor).toBe("rgb(200, 200, 200)");

  // A Theme toggle's light choice beats the system's dark, as it does for Site styles colours.
  await page.evaluate(() => document.documentElement.setAttribute("data-emvb-theme", "light"));
  await expect.poll(linkColor).toBe("rgb(89, 89, 89)");
  // And its dark choice applies without the system's.
  await page.emulateMedia({ colorScheme: "light" });
  await page.evaluate(() => document.documentElement.setAttribute("data-emvb-theme", "dark"));
  await expect.poll(linkColor).toBe("rgb(200, 200, 200)");
});
